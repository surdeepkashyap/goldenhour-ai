export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface CloudflareWorkerEnvLike {
  HANDOVERS_KV?: KVNamespaceLike;
  GEMINI_API_KEY?: string;
}

const CF_WORKERS_SPECIFIER = "cloudflare:workers";

/**
 * Safely retrieves Cloudflare Workers `env` bindings (`HANDOVERS_KV`, secrets)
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
