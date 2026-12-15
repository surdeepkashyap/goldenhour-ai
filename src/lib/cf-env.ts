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

export async function getErPasscodeAsync(): Promise<string> {
  const cfEnv = await getCloudflareEnv();
  const code = cfEnv?.ER_ACCESS_PASSCODE || process.env.ER_ACCESS_PASSCODE;
  if (code && code.trim().length > 0) {
    return code.trim();
  }
  return "goldenhour-er-demo";
}
