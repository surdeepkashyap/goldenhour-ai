import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import {
  getCloudflareEnv,
  getRuntimeDurableObjectNamespace,
  type DurableObjectStubLike,
  type KVNamespaceLike,
} from "./cf-env";
import {
  applyHandoverCancel,
  applyHandoverPatch,
  applyHandoverReroute,
  buildNewHandoverRecord,
  type CancelHandoverInput,
  type CreateHandoverInput,
  type MutationOutcome,
  type RerouteHandoverInput,
  type UpdateHandoverPatch,
} from "./handover-logic";
import type { HandoverRecord } from "./types";

export type {
  CancelHandoverInput,
  CreateHandoverInput,
  MutationOutcome,
  RerouteHandoverInput,
  UpdateHandoverPatch,
};

export interface HandoverEvent {
  type:
    | "handover_created"
    | "handover_updated"
    | "handover_rerouted"
    | "handover_cancelled";
  handover: HandoverRecord;
  timestamp: string;
}

interface GlobalHandoverState {
  emitter: EventEmitter;
  cache: HandoverRecord[] | null;
  cachePath: string | null;
}

const HARD_ARCHIVE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const globalForStore = globalThis as unknown as {
  __goldenhourState?: GlobalHandoverState;
};

function getGlobalState(): GlobalHandoverState {
  if (!globalForStore.__goldenhourState) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(100);
    globalForStore.__goldenhourState = {
      emitter,
      cache: null,
      cachePath: null,
    };
  }
  return globalForStore.__goldenhourState;
}

function getDefaultStoreFile(): string {
  return (
    process.env.GOLDENHOUR_STORE_PATH ||
    path.join(process.cwd(), ".goldenhour-data", "handovers.json")
  );
}

function ensureStoreDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readFromDisk(filePath: string): HandoverRecord[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed)) return [];
    const hardCutoff = Date.now() - HARD_ARCHIVE_RETENTION_MS;
    return (parsed as HandoverRecord[]).filter(
      (r) => !r.expiresAt || Date.parse(r.expiresAt) > hardCutoff
    );
  } catch {
    return [];
  }
}

function writeToDisk(filePath: string, records: HandoverRecord[]): void {
  ensureStoreDir(filePath);
  fs.writeFileSync(filePath, JSON.stringify(records, null, 2), "utf8");
}

function loadRecords(customPath?: string): HandoverRecord[] {
  if (customPath) {
    return readFromDisk(customPath);
  }
  const targetFile = getDefaultStoreFile();
  // Bypass in-memory cache when an explicit env store path override is active (e.g., tests)
  if (process.env.GOLDENHOUR_STORE_PATH) {
    return readFromDisk(targetFile);
  }
  const state = getGlobalState();
  if (state.cache === null || state.cachePath !== targetFile) {
    state.cache = readFromDisk(targetFile);
    state.cachePath = targetFile;
  }
  return state.cache;
}

function saveRecords(records: HandoverRecord[], customPath?: string): void {
  const filePath = customPath || getDefaultStoreFile();
  if (!customPath && !process.env.GOLDENHOUR_STORE_PATH) {
    const state = getGlobalState();
    state.cache = records;
    state.cachePath = filePath;
  }
  writeToDisk(filePath, records);
}

function emitEvent(type: HandoverEvent["type"], handover: HandoverRecord): void {
  getGlobalState().emitter.emit("handover", {
    type,
    handover,
    timestamp: new Date().toISOString(),
  } satisfies HandoverEvent);
}

export function listHandovers(customPath?: string): HandoverRecord[] {
  const now = Date.now();
  return [...loadRecords(customPath)]
    .filter((r) => !r.expiresAt || Date.parse(r.expiresAt) > now)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getHandoverById(
  id: string,
  customPath?: string
): HandoverRecord | null {
  return loadRecords(customPath).find((r) => r.id === id) ?? null;
}

export function createHandover(
  input: CreateHandoverInput,
  customPath?: string
): HandoverRecord {
  const records = loadRecords(customPath);
  if (input.idempotencyKey) {
    const existing = records.find((r) => r.idempotencyKey === input.idempotencyKey);
    if (existing) return existing;
  }

  const record = buildNewHandoverRecord(input);
  const filtered = records.filter((r) => r.id !== record.id);
  saveRecords([record, ...filtered].slice(0, 60), customPath);

  if (!customPath) {
    emitEvent("handover_created", record);
  }
  return record;
}

export function updateHandover(
  id: string,
  patch: UpdateHandoverPatch,
  customPath?: string
): MutationOutcome {
  const records = loadRecords(customPath);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) {
    return { ok: false, code: 404, error: "Handover not found." };
  }

  const outcome = applyHandoverPatch(records[idx], patch);
  if (!outcome.ok) return outcome;

  if (!outcome.deduplicated) {
    const nextRecords = [...records];
    nextRecords[idx] = outcome.handover;
    saveRecords(nextRecords, customPath);
    if (!customPath) {
      emitEvent("handover_updated", outcome.handover);
    }
  }
  return outcome;
}

export function rerouteHandover(
  id: string,
  input: RerouteHandoverInput,
  customPath?: string
): MutationOutcome {
  const records = loadRecords(customPath);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) {
    return { ok: false, code: 404, error: "Handover not found." };
  }

  const outcome = applyHandoverReroute(records[idx], input);
  if (!outcome.ok) return outcome;

  const nextRecords = [...records];
  nextRecords[idx] = outcome.handover;
  saveRecords(nextRecords, customPath);

  if (!customPath) {
    emitEvent("handover_rerouted", outcome.handover);
  }
  return outcome;
}

export function cancelHandover(
  id: string,
  input: CancelHandoverInput,
  customPath?: string
): MutationOutcome {
  const records = loadRecords(customPath);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) {
    return { ok: false, code: 404, error: "Handover not found." };
  }

  const outcome = applyHandoverCancel(records[idx], input);
  if (!outcome.ok) return outcome;

  const nextRecords = [...records];
  nextRecords[idx] = outcome.handover;
  saveRecords(nextRecords, customPath);

  if (!customPath) {
    emitEvent("handover_cancelled", outcome.handover);
  }
  return outcome;
}

export function subscribeToHandoverEvents(
  listener: (event: HandoverEvent) => void
): () => void {
  const { emitter } = getGlobalState();
  emitter.on("handover", listener);
  return () => {
    emitter.off("handover", listener);
  };
}

// ---------------- Cloudflare Durable Object + KV Adapter ----------------

const COORDINATOR_DO_NAME = "goldenhour-authoritative-coordinator";
const KV_HANDOVERS_KEY = "goldenhour:handovers:v2";

export async function resolveDurableObjectStub(): Promise<DurableObjectStubLike | null> {
  const cfEnv = await getCloudflareEnv();
  const ns = cfEnv?.HANDOVER_DO ?? getRuntimeDurableObjectNamespace();
  if (!ns) return null;
  if (typeof ns.getByName === "function") {
    return ns.getByName(COORDINATOR_DO_NAME);
  }
  const id = ns.idFromName(COORDINATOR_DO_NAME);
  return ns.get(id);
}

async function resolveKv(
  kvOverride?: KVNamespaceLike
): Promise<KVNamespaceLike | null> {
  if (kvOverride) return kvOverride;
  const env = await getCloudflareEnv();
  return env?.HANDOVERS_KV ?? null;
}

async function readFromKv(kv: KVNamespaceLike): Promise<HandoverRecord[]> {
  try {
    const raw = await kv.get(KV_HANDOVERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const hardCutoff = Date.now() - HARD_ARCHIVE_RETENTION_MS;
    return (parsed as HandoverRecord[]).filter(
      (r) => !r.expiresAt || Date.parse(r.expiresAt) > hardCutoff
    );
  } catch {
    return [];
  }
}

async function writeToKv(
  kv: KVNamespaceLike,
  records: HandoverRecord[]
): Promise<void> {
  await kv.put(KV_HANDOVERS_KEY, JSON.stringify(records));
}

export async function getStorageBackendModeAsync(): Promise<
  "durable_object" | "kv_demo_fallback" | "local_json"
> {
  const doStub = await resolveDurableObjectStub();
  if (doStub) return "durable_object";
  const kv = await resolveKv();
  if (kv) return "kv_demo_fallback";
  return "local_json";
}

export async function listHandoversAsync(
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord[]> {
  if (!kvOverride) {
    const doStub = await resolveDurableObjectStub();
    if (doStub) {
      const res = await doStub.fetch("https://do/list");
      const data = (await res.json()) as { handovers?: HandoverRecord[] };
      return data.handovers ?? [];
    }
  }
  const kv = await resolveKv(kvOverride);
  if (!kv) return listHandovers();
  const now = Date.now();
  const records = await readFromKv(kv);
  return records
    .filter((r) => !r.expiresAt || Date.parse(r.expiresAt) > now)
    .sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}

export async function getHandoverByIdAsync(
  id: string,
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord | null> {
  if (!kvOverride) {
    const doStub = await resolveDurableObjectStub();
    if (doStub) {
      const res = await doStub.fetch(`https://do/get/${encodeURIComponent(id)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as { handover?: HandoverRecord };
      return data.handover ?? null;
    }
  }
  const kv = await resolveKv(kvOverride);
  if (!kv) return getHandoverById(id);
  const records = await readFromKv(kv);
  return records.find((r) => r.id === id) ?? null;
}

export async function createHandoverAsync(
  input: CreateHandoverInput,
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord> {
  if (!kvOverride) {
    const doStub = await resolveDurableObjectStub();
    if (doStub) {
      const res = await doStub.fetch("https://do/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { handover: HandoverRecord };
      emitEvent("handover_created", data.handover);
      return data.handover;
    }
  }

  const kv = await resolveKv(kvOverride);
  if (!kv) return createHandover(input);

  const records = await readFromKv(kv);
  if (input.idempotencyKey) {
    const existing = records.find((r) => r.idempotencyKey === input.idempotencyKey);
    if (existing) return existing;
  }

  const record = buildNewHandoverRecord(input);
  const filtered = records.filter((r) => r.id !== record.id);
  await writeToKv(kv, [record, ...filtered].slice(0, 60));
  emitEvent("handover_created", record);
  return record;
}

export async function updateHandoverAsync(
  id: string,
  patch: UpdateHandoverPatch,
  kvOverride?: KVNamespaceLike
): Promise<MutationOutcome> {
  if (!kvOverride) {
    const doStub = await resolveDurableObjectStub();
    if (doStub) {
      const res = await doStub.fetch(`https://do/update/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as {
        handover?: HandoverRecord;
        error?: string;
        deduplicated?: boolean;
      };
      if (!res.ok) {
        return {
          ok: false,
          code: (res.status as 404 | 409 | 410) || 409,
          error: data.error || "Update failed",
          current: data.handover,
        };
      }
      if (!data.deduplicated && data.handover) {
        emitEvent("handover_updated", data.handover);
      }
      return {
        ok: true,
        handover: data.handover!,
        deduplicated: data.deduplicated,
      };
    }
  }

  const kv = await resolveKv(kvOverride);
  if (!kv) return updateHandover(id, patch);

  const records = await readFromKv(kv);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) {
    return { ok: false, code: 404, error: "Handover not found." };
  }

  const outcome = applyHandoverPatch(records[idx], patch);
  if (!outcome.ok) return outcome;

  if (!outcome.deduplicated) {
    const nextRecords = [...records];
    nextRecords[idx] = outcome.handover;
    await writeToKv(kv, nextRecords);
    emitEvent("handover_updated", outcome.handover);
  }
  return outcome;
}

export async function rerouteHandoverAsync(
  id: string,
  input: RerouteHandoverInput,
  kvOverride?: KVNamespaceLike
): Promise<MutationOutcome> {
  if (!kvOverride) {
    const doStub = await resolveDurableObjectStub();
    if (doStub) {
      const res = await doStub.fetch(`https://do/reroute/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        handover?: HandoverRecord;
        error?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          code: (res.status as 404 | 409 | 410) || 409,
          error: data.error || "Reroute failed",
          current: data.handover,
        };
      }
      if (data.handover) emitEvent("handover_rerouted", data.handover);
      return { ok: true, handover: data.handover! };
    }
  }

  const kv = await resolveKv(kvOverride);
  if (!kv) return rerouteHandover(id, input);

  const records = await readFromKv(kv);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) {
    return { ok: false, code: 404, error: "Handover not found." };
  }

  const outcome = applyHandoverReroute(records[idx], input);
  if (!outcome.ok) return outcome;

  const nextRecords = [...records];
  nextRecords[idx] = outcome.handover;
  await writeToKv(kv, nextRecords);
  emitEvent("handover_rerouted", outcome.handover);
  return outcome;
}

export async function cancelHandoverAsync(
  id: string,
  input: CancelHandoverInput,
  kvOverride?: KVNamespaceLike
): Promise<MutationOutcome> {
  if (!kvOverride) {
    const doStub = await resolveDurableObjectStub();
    if (doStub) {
      const res = await doStub.fetch(`https://do/cancel/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        handover?: HandoverRecord;
        error?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          code: (res.status as 404 | 409 | 410) || 409,
          error: data.error || "Cancellation failed",
          current: data.handover,
        };
      }
      if (data.handover) emitEvent("handover_cancelled", data.handover);
      return { ok: true, handover: data.handover! };
    }
  }

  const kv = await resolveKv(kvOverride);
  if (!kv) return cancelHandover(id, input);

  const records = await readFromKv(kv);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) {
    return { ok: false, code: 404, error: "Handover not found." };
  }

  const outcome = applyHandoverCancel(records[idx], input);
  if (!outcome.ok) return outcome;

  const nextRecords = [...records];
  nextRecords[idx] = outcome.handover;
  await writeToKv(kv, nextRecords);
  emitEvent("handover_cancelled", outcome.handover);
  return outcome;
}
