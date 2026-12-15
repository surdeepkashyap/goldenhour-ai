import { DurableObject } from "cloudflare:workers";
import {
  canAccessHandover,
  filterHandoversForSession,
  type AuthTokenPayload,
} from "./auth";
import {
  applyHandoverCancel,
  applyHandoverPatch,
  applyHandoverReroute,
  buildNewHandoverRecord,
  type CancelHandoverInput,
  type CreateHandoverInput,
  type RerouteHandoverInput,
  type UpdateHandoverPatch,
} from "./handover-logic";
import type { HandoverRecord } from "./types";

interface SseSubscriber {
  session: AuthTokenPayload;
  send: (eventName: string, payload: unknown) => void;
}

/**
 * Authoritative Single-Writer Cloudflare Durable Object for live handover state.
 * Uses Durable Object SQLite storage for linearizable reads/writes, monotonic
 * version checks, idempotency deduplication, and immutable audit trails.
 *
 * NOTE: This class handles coordination & persistence only — authentication and
 * case-scoped authorization are enforced in the Worker API layer before DO calls.
 */
export class HandoverCoordinatorDO extends DurableObject {
  private subscribers = new Map<string, SseSubscriber>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS handovers (
          id TEXT PRIMARY KEY,
          version INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          data TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS idempotency_keys (
          idem_key TEXT PRIMARY KEY,
          handover_id TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    });
  }

  private purgeOldArchived(): void {
    const cutoffIso = new Date(
      Date.now() - 7 * 24 * 60 * 60 * 1000
    ).toISOString();
    this.ctx.storage.sql.exec(
      "DELETE FROM handovers WHERE expires_at <= ?",
      cutoffIso
    );
  }

  private readAllActive(): HandoverRecord[] {
    this.purgeOldArchived();
    const nowIso = new Date().toISOString();
    const rows = this.ctx.storage.sql
      .exec<{ data: string }>(
        "SELECT data FROM handovers WHERE expires_at > ? ORDER BY created_at DESC LIMIT 60",
        nowIso
      )
      .toArray();
    return rows.map((r) => JSON.parse(r.data) as HandoverRecord);
  }

  private readOne(id: string): HandoverRecord | null {
    this.purgeOldArchived();
    const rows = this.ctx.storage.sql
      .exec<{ data: string }>("SELECT data FROM handovers WHERE id = ?", id)
      .toArray();
    if (rows.length === 0) return null;
    return JSON.parse(rows[0].data) as HandoverRecord;
  }

  private writeRecord(record: HandoverRecord): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO handovers (id, version, created_at, updated_at, expires_at, data)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         version = excluded.version,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at,
         data = excluded.data`,
      record.id,
      record.version,
      record.createdAt,
      record.updatedAt,
      record.expiresAt,
      JSON.stringify(record)
    );
  }

  private broadcastEvent(
    type:
      | "handover_created"
      | "handover_updated"
      | "handover_rerouted"
      | "handover_cancelled",
    handover: HandoverRecord
  ): void {
    const ts = new Date().toISOString();
    for (const [, sub] of this.subscribers) {
      const check = canAccessHandover(sub.session, handover, "read");
      if (check.allowed) {
        sub.send(type, { type, handover, timestamp: ts });
      } else if (
        sub.session.role === "er_staff" &&
        sub.session.hospitalId &&
        handover.revokedHospitalIds.includes(sub.session.hospitalId)
      ) {
        sub.send("access_revoked", {
          handoverId: handover.id,
          reason:
            "Case cancelled or rerouted to another facility — release any prepped bay. Patient clinical data redacted.",
          standDown: true,
          timestamp: ts,
        });
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/events") {
      const sessionHeader = request.headers.get("x-gh-verified-session");
      if (!sessionHeader) {
        return Response.json({ error: "Missing session header." }, { status: 401 });
      }
      const session = JSON.parse(sessionHeader) as AuthTokenPayload;
      const encoder = new TextEncoder();
      const subId = crypto.randomUUID();

      const stream = new ReadableStream({
        start: (controller) => {
          const send = (eventName: string, payload: unknown) => {
            try {
              controller.enqueue(
                encoder.encode(
                  `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
                )
              );
            } catch {
              this.subscribers.delete(subId);
            }
          };

          this.subscribers.set(subId, { session, send });

          const scoped = filterHandoversForSession(session, this.readAllActive());
          send("snapshot", {
            handovers: scoped,
            timestamp: new Date().toISOString(),
          });

          const heartbeat = setInterval(() => {
            send("ping", { timestamp: new Date().toISOString() });
          }, 15000);

          request.signal.addEventListener("abort", () => {
            clearInterval(heartbeat);
            this.subscribers.delete(subId);
            try {
              controller.close();
            } catch {
              // stream already closed
            }
          });
        },
        cancel: () => {
          this.subscribers.delete(subId);
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/list") {
      return Response.json({ handovers: this.readAllActive() });
    }

    if (request.method === "GET" && url.pathname.startsWith("/get/")) {
      const id = decodeURIComponent(url.pathname.slice(5));
      const record = this.readOne(id);
      if (!record) {
        return Response.json({ error: "Handover not found." }, { status: 404 });
      }
      return Response.json({ handover: record });
    }

    if (request.method === "POST" && url.pathname === "/create") {
      const input = (await request.json()) as CreateHandoverInput;
      if (input.idempotencyKey) {
        const existingKey = this.ctx.storage.sql
          .exec<{ handover_id: string }>(
            "SELECT handover_id FROM idempotency_keys WHERE idem_key = ?",
            input.idempotencyKey
          )
          .toArray();
        if (existingKey.length > 0) {
          const existing = this.readOne(existingKey[0].handover_id);
          if (existing) {
            return Response.json(
              { handover: existing, deduplicated: true },
              { status: 200 }
            );
          }
        }
      }

      const record = buildNewHandoverRecord(input);
      this.writeRecord(record);

      if (input.idempotencyKey) {
        this.ctx.storage.sql.exec(
          "INSERT OR IGNORE INTO idempotency_keys (idem_key, handover_id, created_at) VALUES (?, ?, ?)",
          input.idempotencyKey,
          record.id,
          record.createdAt
        );
      }

      this.broadcastEvent("handover_created", record);
      return Response.json({ handover: record }, { status: 201 });
    }

    if (request.method === "PATCH" && url.pathname.startsWith("/update/")) {
      const id = decodeURIComponent(url.pathname.slice(8));
      const patch = (await request.json()) as UpdateHandoverPatch;
      const prev = this.readOne(id);
      if (!prev) {
        return Response.json({ error: "Handover not found." }, { status: 404 });
      }
      const outcome = applyHandoverPatch(prev, patch);
      if (!outcome.ok) {
        return Response.json(
          { error: outcome.error, handover: outcome.current },
          { status: outcome.code }
        );
      }
      if (!outcome.deduplicated) {
        this.writeRecord(outcome.handover);
        this.broadcastEvent("handover_updated", outcome.handover);
      }
      return Response.json({
        handover: outcome.handover,
        deduplicated: outcome.deduplicated,
      });
    }

    if (request.method === "POST" && url.pathname.startsWith("/reroute/")) {
      const id = decodeURIComponent(url.pathname.slice(9));
      const input = (await request.json()) as RerouteHandoverInput;
      const prev = this.readOne(id);
      if (!prev) {
        return Response.json({ error: "Handover not found." }, { status: 404 });
      }
      const outcome = applyHandoverReroute(prev, input);
      if (!outcome.ok) {
        return Response.json(
          { error: outcome.error, handover: outcome.current },
          { status: outcome.code }
        );
      }
      this.writeRecord(outcome.handover);
      this.broadcastEvent("handover_rerouted", outcome.handover);
      return Response.json({ handover: outcome.handover });
    }

    if (request.method === "POST" && url.pathname.startsWith("/cancel/")) {
      const id = decodeURIComponent(url.pathname.slice(8));
      const input = (await request.json()) as CancelHandoverInput;
      const prev = this.readOne(id);
      if (!prev) {
        return Response.json({ error: "Handover not found." }, { status: 404 });
      }
      const outcome = applyHandoverCancel(prev, input);
      if (!outcome.ok) {
        return Response.json(
          { error: outcome.error, handover: outcome.current },
          { status: outcome.code }
        );
      }
      this.writeRecord(outcome.handover);
      this.broadcastEvent("handover_cancelled", outcome.handover);
      return Response.json({ handover: outcome.handover });
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  }
}
