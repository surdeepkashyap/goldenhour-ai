import { NextResponse } from "next/server";
import { authenticateRequest, canAccessHandover } from "@/lib/auth";
import {
  getHandoverByIdAsync,
  rerouteHandoverAsync,
} from "@/lib/handover-store";
import { HOSPITAL_REGISTRY } from "@/lib/hospitals";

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

  const authCheck = canAccessHandover(session, current, "reroute");
  if (!authCheck.allowed) {
    return NextResponse.json(
      { error: authCheck.reason },
      { status: authCheck.status }
    );
  }

  try {
    const body = (await request.json()) as {
      newHospitalId?: string;
      newHospitalName?: string;
      newHospitalEtaMinutes?: number;
      reason?: string;
      expectedVersion?: number;
      idempotencyKey?: string;
    };

    if (!body.newHospitalId) {
      return NextResponse.json(
        { error: "Destination hospital ID is required for rerouting." },
        { status: 400 }
      );
    }

    const targetHospital = HOSPITAL_REGISTRY.find(
      (h) => h.id === body.newHospitalId
    );
    const resolvedName =
      body.newHospitalName || targetHospital?.shortName || body.newHospitalId;

    const outcome = await rerouteHandoverAsync(id, {
      expectedVersion: body.expectedVersion,
      idempotencyKey: body.idempotencyKey,
      actorRole: session!.role === "bystander" ? "bystander" : "er_staff",
      actorId: session!.sub,
      newHospitalId: body.newHospitalId,
      newHospitalName: resolvedName,
      newHospitalEtaMinutes:
        typeof body.newHospitalEtaMinutes === "number"
          ? body.newHospitalEtaMinutes
          : 10,
      reason: body.reason?.trim() || "Destination rerouted",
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
      { error: "Failed to reroute handover." },
      { status: 500 }
    );
  }
}
