export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
  getByName?(name: string): DurableObjectStubLike;
}

export interface CloudflareWorkerEnvLike {
  HANDOVERS_KV?: KVNamespaceLike;
  HANDOVER_DO?: DurableObjectNamespaceLike;
  GEMINI_API_KEY?: string;
  GOLDENHOUR_AUTH_SECRET?: string;
  ER_ACCESS_PASSCODE?: string;
  ER_HOSPITAL_PASSCODES?: string;
}

const CF_WORKERS_SPECIFIER = "cloudflare:workers";

const globalForCf = globalThis as unknown as {
  __goldenhourDoNamespace?: DurableObjectNamespaceLike;
};

export function setRuntimeDurableObjectNamespace(
  ns: DurableObjectNamespaceLike | undefined
): void {
  if (ns) {
    globalForCf.__goldenhourDoNamespace = ns;
  }
}

export function getRuntimeDurableObjectNamespace():
  | DurableObjectNamespaceLike
  | undefined {
  return globalForCf.__goldenhourDoNamespace;
}

/**
 * Safely retrieves Cloudflare Workers `env` bindings (`HANDOVERS_KV`, Durable Objects, secrets)
 * when running inside workerd / vinext, returning `null` in Node.js or Vitest.
 */
export async function getCloudflareEnv(): Promise<CloudflareWorkerEnvLike | null> {
  try {
    const mod = (await import(
      /* webpackIgnore: true */ /* @vite-ignore */ CF_WORKERS_SPECIFIER
    )) as { env?: CloudflareWorkerEnvLike };
    return mod?.env ?? null;
  } catch {
    return null;
  }
}

export async function getGeminiApiKeyAsync(): Promise<string | undefined> {
  const cfEnv = await getCloudflareEnv();
  const key = cfEnv?.GEMINI_API_KEY || process.env.GEMINI_API_KEY;
  const trimmed = key?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export async function getAuthSecretAsync(): Promise<string> {
  const cfEnv = await getCloudflareEnv();
  const secret = cfEnv?.GOLDENHOUR_AUTH_SECRET || process.env.GOLDENHOUR_AUTH_SECRET;
  if (secret && secret.trim().length >= 16) {
    return secret.trim();
  }
  // Demo fallback secret when GOLDENHOUR_AUTH_SECRET is not set in environment.
  return "goldenhour-demo-only-ephemeral-signing-secret-v1";
}

export const DEFAULT_HOSPITAL_DEMO_PASSCODES: Record<string, string> = {
  "hosp-vikram-neuro": "vikram-er-demo",
  "hosp-metro-trauma": "metro-er-demo",
  "hosp-district-tox": "district-er-demo",
  "hosp-kaveri-community": "kaveri-er-demo",
  "hosp-lakeview-diverted": "lakeview-er-demo",
  all: "goldenhour-cmd-demo",
};

export async function getHospitalPasscodeMapAsync(): Promise<
  Record<string, string>
> {
  const cfEnv = await getCloudflareEnv();
  const rawJson =
    cfEnv?.ER_HOSPITAL_PASSCODES || process.env.ER_HOSPITAL_PASSCODES;
  const map: Record<string, string> = { ...DEFAULT_HOSPITAL_DEMO_PASSCODES };

  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string" && v.trim().length > 0) {
          map[k] = v.trim();
        }
      }
    } catch {
      // ignore malformed override JSON
    }
  }

  const singleAdminOverride =
    cfEnv?.ER_ACCESS_PASSCODE || process.env.ER_ACCESS_PASSCODE;
  if (singleAdminOverride && singleAdminOverride.trim().length > 0) {
    map.all = singleAdminOverride.trim();
  }

  return map;
}

export async function verifyHospitalPasscodeAsync(
  hospitalId: string,
  passcode: string
): Promise<boolean> {
  if (!passcode || typeof passcode !== "string") return false;
  const map = await getHospitalPasscodeMapAsync();
  const expected = map[hospitalId];
  return Boolean(expected && passcode === expected);
}
