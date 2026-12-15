import { NextResponse } from "next/server";
import { authenticateRequest, canAccessHandover } from "@/lib/auth";
import { validateTimelineTimestamps } from "@/lib/handover-logic";
import {
  getHandoverByIdAsync,
  updateHandoverAsync,
  type UpdateHandoverPatch,
} from "@/lib/handover-store";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await authenticateRequest(request);
  const { id } = await params;

  const handover = await getHandoverByIdAsync(id);
  if (!handover) {
    return NextResponse.json({ error: "Handover not found." }, { status: 404 });
  }

  const check = canAccessHandover(session, handover, "read");
  if (!check.allowed) {
    const isRevokedForEr =
      check.status === 403 &&
      session?.role === "er_staff" &&
      Boolean(session.hospitalId) &&
      handover.revokedHospitalIds.includes(session.hospitalId!);

    if (isRevokedForEr) {
      return NextResponse.json(
        {
          error: check.reason,
          accessRevoked: true,
          redacted: true,
          standDownNotice:
            "Case cancelled or rerouted to another facility — release any prepped bay. Patient clinical data has been redacted.",
          handoverId: handover.id,
          updatedAt: handover.updatedAt,
        },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: check.reason }, { status: check.status });
  }

  return NextResponse.json({ handover });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await authenticateRequest(request);
  const { id } = await params;

  const current = await getHandoverByIdAsync(id);
  if (!current) {
    return NextResponse.json({ error: "Handover not found." }, { status: 404 });
  }

  try {
    const patch = (await request.json()) as UpdateHandoverPatch;

    const touchesErFields =
      patch.erAssignedBay !== undefined ||
      patch.erSpecialistTeamAlerted !== undefined ||
      patch.erAckBy !== undefined ||
      patch.erNotes !== undefined ||
      (patch.status !== undefined &&
        [
          "received",
          "acknowledged",
          "bay_assigned",
          "specialist_alerted",
          "arrived",
        ].includes(patch.status));

    const touchesBystanderFields =
      patch.timeline !== undefined ||
      patch.vitals !== undefined ||
      patch.fastCheck !== undefined ||
      patch.completedActions !== undefined ||
      patch.medications !== undefined ||
      patch.selectedHospitalId !== undefined ||
      patch.selectedHospitalName !== undefined ||
      patch.selectedHospitalEtaMinutes !== undefined ||
      (patch.status !== undefined &&
        ["transmitted", "rerouted"].includes(patch.status));

    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (touchesErFields) {
      const checkEr = canAccessHandover(session, current, "er_update");
      if (!checkEr.allowed) {
        return NextResponse.json(
          { error: checkEr.reason },
          { status: checkEr.status }
        );
      }
    }

    if (touchesBystanderFields) {
      const checkBystander = canAccessHandover(
        session,
        current,
        "bystander_update"
      );
      if (!checkBystander.allowed) {
        return NextResponse.json(
          { error: checkBystander.reason },
          { status: checkBystander.status }
        );
      }
    }

    // Even if neither ER nor bystander-specific fields were set, verify base access
    if (!touchesErFields && !touchesBystanderFields) {
      const fallbackAction =
        session.role === "bystander" ? "bystander_update" : "er_update";
      const check = canAccessHandover(session, current, fallbackAction);
      if (!check.allowed) {
        return NextResponse.json({ error: check.reason }, { status: check.status });
      }
    }

    if (patch.timeline) {
      const tsCheck = validateTimelineTimestamps({
        lastKnownWellTimestamp: patch.timeline.lastKnownWellTimestamp,
        symptomDiscoveryTimestamp: patch.timeline.symptomDiscoveryTimestamp,
      });
      if (!tsCheck.valid) {
        return NextResponse.json({ error: tsCheck.error }, { status: 400 });
      }
    }

    const outcome = await updateHandoverAsync(id, {
      ...patch,
      actorRole: session.role === "bystander" ? "bystander" : "er_staff",
      actorId: session.sub,
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error, handover: outcome.current },
        { status: outcome.code }
      );
    }

    return NextResponse.json({
      handover: outcome.handover,
      deduplicated: outcome.deduplicated,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to update handover." },
      { status: 500 }
    );
  }
}
