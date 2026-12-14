import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { getCloudflareEnv, type KVNamespaceLike } from "./cf-env";
import { evaluateMedicationHazards } from "./medications";
import { CLINICAL_PROTOCOLS } from "./protocols";
import type {
  AtmistBrief,
  CompletedActionLog,
  EmergencyCategory,
  FastCheckState,
  HandoverRecord,
  HandoverStatus,
  MedicationItem,
} from "./types";

export interface HandoverEvent {
  type: "handover_created" | "handover_updated";
  handover: HandoverRecord;
  timestamp: string;
}

interface GlobalHandoverState {
  emitter: EventEmitter;
  cache: HandoverRecord[] | null;
}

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
    return Array.isArray(parsed) ? (parsed as HandoverRecord[]) : [];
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
  const state = getGlobalState();
  if (state.cache === null) {
    state.cache = readFromDisk(getDefaultStoreFile());
  }
  return state.cache;
}

function saveRecords(records: HandoverRecord[], customPath?: string): void {
  const filePath = customPath || getDefaultStoreFile();
  if (!customPath) {
    getGlobalState().cache = records;
  }
  writeToDisk(filePath, records);
}

export function buildAtmistBrief(params: {
  category: EmergencyCategory;
  onsetTimestamp: string;
  patientSummary: string;
  symptoms?: string[];
  fastCheck?: FastCheckState;
  completedActions: CompletedActionLog[];
  medications: MedicationItem[];
  consciousness?: string;
  breathing?: string;
}): AtmistBrief {
  const protocol = CLINICAL_PROTOCOLS[params.category];
  const onsetDate = new Date(params.onsetTimestamp);
  const elapsedMinutes = Math.max(
    0,
    Math.round((Date.now() - onsetDate.getTime()) / 60000)
  );
  const remainingMinutes = Math.max(0, protocol.goldenWindowMinutes - elapsedMinutes);

  const fastSummaryParts: string[] = [];
  if (params.fastCheck?.faceDrooping) fastSummaryParts.push("Face droop (+)");
  if (params.fastCheck?.armWeakness) fastSummaryParts.push("Arm weakness (+)");
  if (params.fastCheck?.speechDifficulty) fastSummaryParts.push("Speech slurred (+)");

  const injuriesOrSymptoms =
    params.symptoms && params.symptoms.length > 0
      ? params.symptoms
      : fastSummaryParts.length > 0
        ? fastSummaryParts
        : [protocol.label];

  return {
    ageSex: params.patientSummary || "Adult (field intake)",
    timeOfOnset: `${onsetDate.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })} (${elapsedMinutes} min ago)`,
    goldenWindowRemaining:
      remainingMinutes > 0
        ? `${remainingMinutes} min remaining in ${protocol.goldenWindowLabel}`
        : `Window elapsed (${elapsedMinutes} min since onset)`,
    mechanismOrCategory: protocol.label,
    injuriesOrSymptoms,
    signsSummary: [
      params.consciousness ? `Consciousness: ${params.consciousness}` : null,
      params.breathing ? `Breathing: ${params.breathing}` : null,
      fastSummaryParts.length > 0 ? `FAST: ${fastSummaryParts.join(", ")}` : null,
    ]
      .filter(Boolean)
      .join(" | ") || "Field vitals pending ER triage",
    treatmentCompleted:
      params.completedActions.length > 0
        ? params.completedActions.map((a) => `${a.title}`)
        : ["Pre-arrival stabilization guidance initiated"],
  };
}

export interface CreateHandoverInput {
  id?: string;
  category: EmergencyCategory;
  onsetTimestamp: string;
  patientSummary: string;
  incidentTranscript: string;
  symptoms?: string[];
  consciousness?: string;
  breathing?: string;
  fastCheck?: FastCheckState;
  completedActions: CompletedActionLog[];
  medications: MedicationItem[];
  selectedHospitalId: string;
  selectedHospitalName: string;
  selectedHospitalEtaMinutes: number;
  bypassedHospitalSummary?: string | null;
}

export function listHandovers(customPath?: string): HandoverRecord[] {
  return [...loadRecords(customPath)].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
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
  const protocol = CLINICAL_PROTOCOLS[input.category];
  const now = new Date().toISOString();
  const hazards = evaluateMedicationHazards(input.category, input.medications);

  const record: HandoverRecord = {
    id: input.id || `gh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
    updatedAt: now,
    status: "transmitted",
    category: input.category,
    categoryLabel: protocol.label,
    onsetTimestamp: input.onsetTimestamp,
    goldenWindowMinutes: protocol.goldenWindowMinutes,
    patientSummary: input.patientSummary,
    incidentTranscript: input.incidentTranscript,
    fastCheck: input.fastCheck,
    completedActions: input.completedActions,
    doNotDoWarnings: protocol.doNotDo,
    medications: input.medications,
    hazards,
    selectedHospitalId: input.selectedHospitalId,
    selectedHospitalName: input.selectedHospitalName,
    selectedHospitalEtaMinutes: input.selectedHospitalEtaMinutes,
    bypassedHospitalSummary: input.bypassedHospitalSummary ?? null,
    atmist: buildAtmistBrief({
      category: input.category,
      onsetTimestamp: input.onsetTimestamp,
      patientSummary: input.patientSummary,
      symptoms: input.symptoms,
      fastCheck: input.fastCheck,
      completedActions: input.completedActions,
      medications: input.medications,
      consciousness: input.consciousness,
      breathing: input.breathing,
    }),
  };

  const existing = loadRecords(customPath).filter((r) => r.id !== record.id);
  const updated = [record, ...existing].slice(0, 40);
  saveRecords(updated, customPath);

  if (!customPath) {
    getGlobalState().emitter.emit("handover", {
      type: "handover_created",
      handover: record,
      timestamp: now,
    } satisfies HandoverEvent);
  }

  return record;
}

export interface UpdateHandoverPatch {
  status?: HandoverStatus;
  erAssignedBay?: string;
  erSpecialistTeamAlerted?: string;
  erAckBy?: string;
  erNotes?: string;
  completedActions?: CompletedActionLog[];
  medications?: MedicationItem[];
  selectedHospitalId?: string;
  selectedHospitalName?: string;
  selectedHospitalEtaMinutes?: number;
}

export function updateHandover(
  id: string,
  patch: UpdateHandoverPatch,
  customPath?: string
): HandoverRecord | null {
  const records = loadRecords(customPath);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) return null;

  const prev = records[idx];
  const now = new Date().toISOString();
  const nextMeds = patch.medications ?? prev.medications;
  const nextActions = patch.completedActions ?? prev.completedActions;
  const nextHazards = patch.medications
    ? evaluateMedicationHazards(prev.category, nextMeds)
    : prev.hazards;

  const updatedRecord: HandoverRecord = {
    ...prev,
    ...patch,
    medications: nextMeds,
    completedActions: nextActions,
    hazards: nextHazards,
    updatedAt: now,
    erUpdatedAt:
      patch.status || patch.erAssignedBay || patch.erSpecialistTeamAlerted || patch.erAckBy
        ? now
        : prev.erUpdatedAt,
    atmist: {
      ...prev.atmist,
      treatmentCompleted:
        nextActions.length > 0
          ? nextActions.map((a) => a.title)
          : prev.atmist.treatmentCompleted,
    },
  };

  const nextRecords = [...records];
  nextRecords[idx] = updatedRecord;
  saveRecords(nextRecords, customPath);

  if (!customPath) {
    getGlobalState().emitter.emit("handover", {
      type: "handover_updated",
      handover: updatedRecord,
      timestamp: now,
    } satisfies HandoverEvent);
  }

  return updatedRecord;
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

const KV_HANDOVERS_KEY = "goldenhour:handovers";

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
    return Array.isArray(parsed) ? (parsed as HandoverRecord[]) : [];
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

export async function listHandoversAsync(
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord[]> {
  const kv = await resolveKv(kvOverride);
  if (!kv) return listHandovers();
  const records = await readFromKv(kv);
  return [...records].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getHandoverByIdAsync(
  id: string,
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord | null> {
  const kv = await resolveKv(kvOverride);
  if (!kv) return getHandoverById(id);
  const records = await readFromKv(kv);
  return records.find((r) => r.id === id) ?? null;
}

export async function createHandoverAsync(
  input: CreateHandoverInput,
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord> {
  const kv = await resolveKv(kvOverride);
  if (!kv) return createHandover(input);

  const protocol = CLINICAL_PROTOCOLS[input.category];
  const now = new Date().toISOString();
  const hazards = evaluateMedicationHazards(input.category, input.medications);

  const record: HandoverRecord = {
    id: input.id || `gh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
    updatedAt: now,
    status: "transmitted",
    category: input.category,
    categoryLabel: protocol.label,
    onsetTimestamp: input.onsetTimestamp,
    goldenWindowMinutes: protocol.goldenWindowMinutes,
    patientSummary: input.patientSummary,
    incidentTranscript: input.incidentTranscript,
    fastCheck: input.fastCheck,
    completedActions: input.completedActions,
    doNotDoWarnings: protocol.doNotDo,
    medications: input.medications,
    hazards,
    selectedHospitalId: input.selectedHospitalId,
    selectedHospitalName: input.selectedHospitalName,
    selectedHospitalEtaMinutes: input.selectedHospitalEtaMinutes,
    bypassedHospitalSummary: input.bypassedHospitalSummary ?? null,
    atmist: buildAtmistBrief({
      category: input.category,
      onsetTimestamp: input.onsetTimestamp,
      patientSummary: input.patientSummary,
      symptoms: input.symptoms,
      fastCheck: input.fastCheck,
      completedActions: input.completedActions,
      medications: input.medications,
      consciousness: input.consciousness,
      breathing: input.breathing,
    }),
  };

  const existing = (await readFromKv(kv)).filter((r) => r.id !== record.id);
  const updated = [record, ...existing].slice(0, 40);
  await writeToKv(kv, updated);

  getGlobalState().emitter.emit("handover", {
    type: "handover_created",
    handover: record,
    timestamp: now,
  } satisfies HandoverEvent);

  return record;
}

export async function updateHandoverAsync(
  id: string,
  patch: UpdateHandoverPatch,
  kvOverride?: KVNamespaceLike
): Promise<HandoverRecord | null> {
  const kv = await resolveKv(kvOverride);
  if (!kv) return updateHandover(id, patch);

  const records = await readFromKv(kv);
  const idx = records.findIndex((r) => r.id === id);
  if (idx === -1) return null;

  const prev = records[idx];
  const now = new Date().toISOString();
  const nextMeds = patch.medications ?? prev.medications;
  const nextActions = patch.completedActions ?? prev.completedActions;
  const nextHazards = patch.medications
    ? evaluateMedicationHazards(prev.category, nextMeds)
    : prev.hazards;

  const updatedRecord: HandoverRecord = {
    ...prev,
    ...patch,
    medications: nextMeds,
    completedActions: nextActions,
    hazards: nextHazards,
    updatedAt: now,
    erUpdatedAt:
      patch.status ||
      patch.erAssignedBay ||
      patch.erSpecialistTeamAlerted ||
      patch.erAckBy
        ? now
        : prev.erUpdatedAt,
    atmist: {
      ...prev.atmist,
      treatmentCompleted:
        nextActions.length > 0
          ? nextActions.map((a) => a.title)
          : prev.atmist.treatmentCompleted,
    },
  };

  const nextRecords = [...records];
  nextRecords[idx] = updatedRecord;
  await writeToKv(kv, nextRecords);

  getGlobalState().emitter.emit("handover", {
    type: "handover_updated",
    handover: updatedRecord,
    timestamp: now,
  } satisfies HandoverEvent);

  return updatedRecord;
}
