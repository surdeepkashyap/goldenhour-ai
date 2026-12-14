import {
  listHandoversAsync,
  subscribeToHandoverEvents,
  type HandoverEvent,
} from "@/lib/handover-store";

export async function GET(request: Request) {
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

      // Send immediate snapshot on connect
      void listHandoversAsync().then((handovers) => {
        send("snapshot", {
          handovers,
          timestamp: new Date().toISOString(),
        });
      });

      const unsubscribe = subscribeToHandoverEvents((evt: HandoverEvent) => {
        send(evt.type, evt);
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
