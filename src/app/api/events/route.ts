import { NextResponse } from "next/server";
import {
  authenticateRequest,
  canAccessHandover,
  filterHandoversForSession,
} from "@/lib/auth";
import {
  listHandoversAsync,
  resolveDurableObjectStub,
  subscribeToHandoverEvents,
  type HandoverEvent,
} from "@/lib/handover-store";

export async function GET(request: Request) {
  const session = await authenticateRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized SSE subscription. Authenticate first." },
      { status: 401 }
    );
  }

  // On Cloudflare Workers, host the authoritative SSE stream directly inside the single-writer Durable Object
  // so mutations broadcast across edge isolates without isolate-local EventEmitter blind spots.
  const doStub = await resolveDurableObjectStub();
  if (doStub) {
    return doStub.fetch("https://do/events", {
      method: "GET",
      headers: { "x-gh-verified-session": JSON.stringify(session) },
      signal: request.signal,
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (eventName: string, payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // stream closed
        }
      };

      void listHandoversAsync().then((handovers) => {
        const scoped = filterHandoversForSession(session, handovers);
        send("snapshot", {
          handovers: scoped,
          timestamp: new Date().toISOString(),
        });
      });

      const unsubscribe = subscribeToHandoverEvents((evt: HandoverEvent) => {
        const check = canAccessHandover(session, evt.handover, "read");
        if (check.allowed) {
          send(evt.type, evt);
          return;
        }
        // If this ER session had access revoked by reroute/cancellation, send minimal revocation notice (no patient details)
        if (
          session.role === "er_staff" &&
          session.hospitalId &&
          evt.handover.revokedHospitalIds.includes(session.hospitalId)
        ) {
          send("access_revoked", {
            handoverId: evt.handover.id,
            reason: "Handover cancelled or rerouted to another facility.",
            timestamp: evt.timestamp,
          });
        }
      });

      const heartbeat = setInterval(() => {
        send("ping", { timestamp: new Date().toISOString() });
      }, 15000);

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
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
