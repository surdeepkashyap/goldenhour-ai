import { NextResponse } from "next/server";
import {
  BYSTANDER_SESSION_COOKIE_NAME,
  authenticateRequest,
  filterHandoversForSession,
  issueSignedToken,
} from "@/lib/auth";
import { validateTimelineTimestamps } from "@/lib/handover-logic";
import {
  createHandoverAsync,
  listHandoversAsync,
  type CreateHandoverInput,
} from "@/lib/handover-store";
import { normalizeEmergencyCategory } from "@/lib/protocols";
import { checkRateLimit, getClientIpKey } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const session = await authenticateRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required to read ER handover records." },
      { status: 401 }
    );
  }

  const all = await listHandoversAsync();
  const scoped = filterHandoversForSession(session, all);

  return NextResponse.json({
    handovers: scoped,
    scope: {
      role: session.role,
      hospitalId: session.hospitalId ?? null,
      caseId: session.caseId ?? null,
    },
  });
}

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit({
      scope: "handover-create",
      key: getClientIpKey(request),
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error:
            "Rate limit reached on public handover submission. Call 112 immediately for emergencies.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }

    const body = (await request.json()) as Partial<CreateHandoverInput> & {
      onsetTimestamp?: string;
      consciousness?: string;
      breathing?: string;
    };

    const normalizedCat =
      typeof body.category === "string"
        ? normalizeEmergencyCategory(body.category)
        : null;

    if (!normalizedCat) {
      return NextResponse.json(
        { error: "Valid emergency category is required." },
        { status: 400 }
      );
    }

    if (!body.selectedHospitalId || !body.selectedHospitalName) {
      return NextResponse.json(
        { error: "Destination hospital selection is required." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const candidateLkw =
      body.lastKnownWellTimestamp !== undefined
        ? body.lastKnownWellTimestamp
        : body.onsetTimestamp ?? null;
    const candidateDiscovery =
      body.symptomDiscoveryTimestamp || body.onsetTimestamp || nowIso;

    const tsCheck = validateTimelineTimestamps({
      lastKnownWellTimestamp: candidateLkw,
      symptomDiscoveryTimestamp: candidateDiscovery,
    });
    if (!tsCheck.valid) {
      return NextResponse.json({ error: tsCheck.error }, { status: 400 });
    }

    const handover = await createHandoverAsync({
      id: body.id,
      idempotencyKey: body.idempotencyKey,
      category: normalizedCat,
      lastKnownWellTimestamp: candidateLkw,
      lastKnownWellStatus:
        body.lastKnownWellStatus ??
        (body.lastKnownWellTimestamp || body.onsetTimestamp
          ? "confirmed"
          : "to_be_confirmed"),
      symptomDiscoveryTimestamp: candidateDiscovery,
      timelineSource: body.timelineSource ?? "family_reported",
      patientSummary: body.patientSummary || "Adult (field intake)",
      incidentTranscript: body.incidentTranscript || "",
      symptoms: body.symptoms,
      vitals: body.vitals ?? {
        consciousness: body.consciousness || "unknown",
        breathing: body.breathing || "unknown",
      },
      fastCheck: body.fastCheck,
      completedActions: Array.isArray(body.completedActions)
        ? body.completedActions
        : [],
      medications: Array.isArray(body.medications) ? body.medications : [],
      selectedHospitalId: body.selectedHospitalId,
      selectedHospitalName: body.selectedHospitalName,
      selectedHospitalEtaMinutes:
        typeof body.selectedHospitalEtaMinutes === "number"
          ? body.selectedHospitalEtaMinutes
          : 12,
      bypassedHospitalSummary: body.bypassedHospitalSummary ?? null,
    });

    // Issue a case-scoped bystander capability token bound strictly to this handover ID
    const bystanderToken = await issueSignedToken({
      sub: `bystander:${handover.id}`,
      role: "bystander",
      caseId: handover.id,
    });

    const response = NextResponse.json(
      { handover, bystanderToken },
      { status: 201 }
    );
    response.cookies.set(BYSTANDER_SESSION_COOKIE_NAME, bystanderToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/api/",
      maxAge: 12 * 60 * 60,
    });
    return response;
  } catch {
    return NextResponse.json(
      { error: "Failed to create handover brief." },
      { status: 500 }
    );
  }
}
