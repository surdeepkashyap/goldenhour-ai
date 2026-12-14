import { NextResponse } from "next/server";
import {
  createHandoverAsync,
  listHandoversAsync,
  type CreateHandoverInput,
} from "@/lib/handover-store";
import { CLINICAL_PROTOCOLS } from "@/lib/protocols";

export async function GET() {
  return NextResponse.json({
    handovers: await listHandoversAsync(),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<CreateHandoverInput>;

    if (!body.category || !(body.category in CLINICAL_PROTOCOLS)) {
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

    const handover = await createHandoverAsync({
      id: body.id,
      category: body.category,
      onsetTimestamp: body.onsetTimestamp || new Date().toISOString(),
      patientSummary: body.patientSummary || "Adult (field intake)",
      incidentTranscript: body.incidentTranscript || "",
      symptoms: body.symptoms,
      consciousness: body.consciousness,
      breathing: body.breathing,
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

    return NextResponse.json({ handover }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Failed to create ER handover." },
      { status: 500 }
    );
  }
}
