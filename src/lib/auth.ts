import { getAuthSecretAsync } from "./cf-env";
import type { HandoverRecord } from "./types";

export type SessionRole = "bystander" | "er_staff" | "admin_demo";

export interface AuthTokenPayload {
  sub: string; // caseId for bystander, staffId for ER
  role: SessionRole;
  hospitalId?: string; // specific hospitalId or "all" for regional/demo command
  caseId?: string; // case-scoped binding for bystander tokens
  exp: number; // unix epoch ms
  iat: number;
}

export const ER_SESSION_COOKIE_NAME = "gh_er_session";
export const BYSTANDER_SESSION_COOKIE_NAME = "gh_bystander_session";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function signBytes(data: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

async function verifyBytes(
  data: string,
  signatureB64: string,
  secret: string
): Promise<boolean> {
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBytes = fromBase64Url(signatureB64);
    const arrayBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;
    return await crypto.subtle.verify("HMAC", key, arrayBuffer, enc.encode(data));
  } catch {
    return false;
  }
}

export async function issueSignedToken(
  payload: Omit<AuthTokenPayload, "iat" | "exp">,
  ttlMs = 12 * 60 * 60 * 1000
): Promise<string> {
  const secret = await getAuthSecretAsync();
  const now = Date.now();
  const full: AuthTokenPayload = {
    ...payload,
    iat: now,
    exp: now + ttlMs,
  };
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(full)));
  const sig = await signBytes(body, secret);
  return `${body}.${sig}`;
}

export async function verifySignedToken(
  token: string | null | undefined
): Promise<AuthTokenPayload | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const secret = await getAuthSecretAsync();
  const valid = await verifyBytes(body, sig, secret);
  if (!valid) return null;

  try {
    const jsonText = new TextDecoder().decode(fromBase64Url(body));
    const parsed = JSON.parse(jsonText) as AuthTokenPayload;
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractCookieValue(
  cookieHeader: string | null,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const segments = cookieHeader.split(";");
  for (const seg of segments) {
    const idx = seg.indexOf("=");
    if (idx === -1) continue;
    const name = seg.slice(0, idx).trim();
    if (name === cookieName) {
      return decodeURIComponent(seg.slice(idx + 1).trim());
    }
  }
  return null;
}

/**
 * Extracts either a Bearer / x-gh-token header or HttpOnly session cookie.
 * Never reads secret tokens from URL query parameters so bearer tokens cannot leak to access logs.
 */
export async function authenticateRequest(
  request: Request
): Promise<AuthTokenPayload | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    const verified = await verifySignedToken(token);
    if (verified) return verified;
  }

  const headerToken = request.headers.get("x-gh-token");
  if (headerToken) {
    const verified = await verifySignedToken(headerToken.trim());
    if (verified) return verified;
  }

  const url = new URL(request.url);
  const preferBystander = url.searchParams.get("scope") === "bystander";
  const cookieHeader = request.headers.get("cookie");

  const primaryCookie = preferBystander
    ? BYSTANDER_SESSION_COOKIE_NAME
    : ER_SESSION_COOKIE_NAME;
  const secondaryCookie = preferBystander
    ? ER_SESSION_COOKIE_NAME
    : BYSTANDER_SESSION_COOKIE_NAME;

  const firstToken = extractCookieValue(cookieHeader, primaryCookie);
  if (firstToken) {
    const verified = await verifySignedToken(firstToken);
    if (verified) return verified;
  }

  const secondToken = extractCookieValue(cookieHeader, secondaryCookie);
  if (secondToken) {
    return verifySignedToken(secondToken);
  }

  return null;
}

export function isHandoverExpired(handover: HandoverRecord, nowMs = Date.now()): boolean {
  const expMs = Date.parse(handover.expiresAt);
  return Number.isFinite(expMs) && nowMs > expMs;
}

/**
 * Enforces case-scoped authorization & hospital revocation rules.
 */
export function canAccessHandover(
  session: AuthTokenPayload | null,
  handover: HandoverRecord,
  action: "read" | "bystander_update" | "er_update" | "reroute" | "cancel"
): { allowed: boolean; status: number; reason?: string } {
  if (!session) {
    return {
      allowed: false,
      status: 401,
      reason: "Authentication required. Sign in as ER staff or provide a valid case token.",
    };
  }

  if (isHandoverExpired(handover)) {
    return {
      allowed: false,
      status: 410,
      reason: "Handover record has expired and access links are no longer valid.",
    };
  }

  if (session.role === "bystander") {
    if (session.caseId !== handover.id) {
      return {
        allowed: false,
        status: 403,
        reason: "Case token is scoped to a different emergency handover.",
      };
    }
    if (action === "er_update") {
      return {
        allowed: false,
        status: 403,
        reason: "Bystander token cannot assign ER bays or alert specialist teams.",
      };
    }
    return { allowed: true, status: 200 };
  }

  if (session.role === "er_staff") {
    if (
      session.hospitalId &&
      session.hospitalId !== "all" &&
      handover.revokedHospitalIds.includes(session.hospitalId)
    ) {
      return {
        allowed: false,
        status: 403,
        reason:
          "Access revoked: this case was cancelled or rerouted to a different hospital.",
      };
    }
    if (
      session.hospitalId &&
      session.hospitalId !== "all" &&
      handover.selectedHospitalId !== session.hospitalId
    ) {
      return {
        allowed: false,
        status: 403,
        reason: "ER session is scoped to a different destination hospital.",
      };
    }
    if (action === "bystander_update") {
      return {
        allowed: false,
        status: 403,
        reason: "ER staff token cannot overwrite bystander field intake fields directly.",
      };
    }
    return { allowed: true, status: 200 };
  }

  // admin_demo scope (used in Split Demo Mode after authenticating)
  if (session.role === "admin_demo") {
    return { allowed: true, status: 200 };
  }

  return { allowed: false, status: 403, reason: "Insufficient permissions." };
}

export function filterHandoversForSession(
  session: AuthTokenPayload | null,
  records: HandoverRecord[]
): HandoverRecord[] {
  if (!session) return [];
  const active = records.filter((r) => !isHandoverExpired(r));
  if (session.role === "admin_demo") {
    return active;
  }
  if (session.role === "bystander") {
    return active.filter((r) => r.id === session.caseId);
  }
  if (session.role === "er_staff") {
    if (!session.hospitalId || session.hospitalId === "all") {
      return active;
    }
    return active.filter(
      (r) =>
        r.selectedHospitalId === session.hospitalId &&
        !r.revokedHospitalIds.includes(session.hospitalId!)
    );
  }
  return [];
}
