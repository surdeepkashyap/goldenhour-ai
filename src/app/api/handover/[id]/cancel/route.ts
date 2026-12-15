import { NextResponse } from "next/server";
import { authenticateRequest, canAccessHandover } from "@/lib/auth";
import {
  cancelHandoverAsync,
  getHandoverByIdAsync,
} from "@/lib/handover-store";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await authenticateRequest(request);
  const { id } = await params;

  const current = await getHandoverByIdAsync(id);
  if (!current) {
    return NextResponse.json({ error: "Handover not found." }, { status: 404 });
  }

  const authCheck = canAccessHandover(session, current, "cancel");
  if (!authCheck.allowed) {
    return NextResponse.json(
      { error: authCheck.reason },
      { status: authCheck.status }
    );
  }

  try {
    const body = (await request.json()) as {
      reason?: string;
      expectedVersion?: number;
      idempotencyKey?: string;
    };

    const outcome = await cancelHandoverAsync(id, {
      expectedVersion: body.expectedVersion,
      idempotencyKey: body.idempotencyKey,
      actorRole: session!.role === "bystander" ? "bystander" : "er_staff",
      actorId: session!.sub,
      reason: body.reason?.trim() || "Cancelled by authorized user",
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error, handover: outcome.current },
        { status: outcome.code }
      );
    }

    return NextResponse.json({ handover: outcome.handover });
  } catch {
    return NextResponse.json(
      { error: "Failed to cancel handover." },
      { status: 500 }
    );
  }
}
