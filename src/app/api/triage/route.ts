import { NextResponse } from "next/server";
import { extractTriageFacts } from "@/lib/ai-parser";
import { listHandoversAsync } from "@/lib/handover-store";
import {
  evaluateMedicationHazards,
  matchMedicationsFromText,
} from "@/lib/medications";
import { CLINICAL_PROTOCOLS } from "@/lib/protocols";
import type { EmergencyCategory } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      text?: string;
      category?: EmergencyCategory;
    };

    const text = typeof body.text === "string" ? body.text : "";
    const preferredCategory =
      body.category && body.category in CLINICAL_PROTOCOLS
        ? body.category
        : undefined;

    if (!text.trim() && !preferredCategory) {
      return NextResponse.json(
        { error: "Provide incident text or an emergency category." },
        { status: 400 }
      );
    }

    const extraction = await extractTriageFacts({
      text: text || CLINICAL_PROTOCOLS[preferredCategory!].label,
      preferredCategory,
    });

    const protocol = CLINICAL_PROTOCOLS[extraction.category];
    const detectedMeds = matchMedicationsFromText(
      [
        text,
        ...extraction.medicationsMentioned,
        ...extraction.allergiesMentioned,
      ].join(" "),
      "voice_text"
    );
    const hazards = evaluateMedicationHazards(extraction.category, detectedMeds);

    return NextResponse.json({
      extraction,
      protocol,
      detectedMedications: detectedMeds,
      hazards,
      aiMode: extraction.aiMode,
      activeHandovers: (await listHandoversAsync()).length,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to process triage intake." },
      { status: 500 }
    );
  }
}
