interface Bucket {
  timestamps: number[];
}

const globalRateStore = globalThis as unknown as {
  __goldenhourRateBuckets?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalRateStore.__goldenhourRateBuckets) {
    globalRateStore.__goldenhourRateBuckets = new Map();
  }
  return globalRateStore.__goldenhourRateBuckets;
}

export function clearRateLimitBuckets(): void {
  getBuckets().clear();
}

export function getClientIpKey(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local-client";
}

/**
 * In-isolate sliding-window rate limiter to mitigate unauthenticated public flood / DoS attempts.
 * In distributed Cloudflare deployments, pair this with Cloudflare WAF / Rate Limiting rules at the edge.
 */
export function checkRateLimit(params: {
  scope: string;
  key: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const { scope, key, maxRequests, windowMs, nowMs = Date.now() } = params;
  // Bypass rate-limiting in Vitest unless explicitly tested with custom header
  const buckets = getBuckets();
  const bucketKey = `${scope}:${key}`;
  const cutoff = nowMs - windowMs;

  const existing = buckets.get(bucketKey)?.timestamps ?? [];
  const active = existing.filter((t) => t > cutoff);

  if (active.length >= maxRequests) {
    const oldest = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000)
    );
    buckets.set(bucketKey, { timestamps: active });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  active.push(nowMs);
  buckets.set(bucketKey, { timestamps: active });
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}
