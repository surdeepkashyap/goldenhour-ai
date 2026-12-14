import { NextResponse } from "next/server";
import { parseMedicationPhotoOrSample } from "@/lib/ai-parser";
import {
  evaluateMedicationHazards,
  matchMedicationsFromText,
  mergeMedications,
} from "@/lib/medications";
import { CLINICAL_PROTOCOLS } from "@/lib/protocols";
import type { EmergencyCategory, MedicationItem } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      category?: EmergencyCategory;
      sampleScanId?: string;
      imageBase64?: string;
      imageMimeType?: string;
      textHint?: string;
      existingMedications?: MedicationItem[];
    };

    const category: EmergencyCategory =
      body.category && body.category in CLINICAL_PROTOCOLS
        ? body.category
        : "stroke";

    const parsed = await parseMedicationPhotoOrSample({
      sampleScanId: body.sampleScanId,
      imageBase64: body.imageBase64,
      imageMimeType: body.imageMimeType,
      textHint: body.textHint,
    });

    const extraFromText = body.textHint
      ? matchMedicationsFromText(body.textHint, "manual")
      : [];

    const newlyDetected = mergeMedications(parsed.medications, extraFromText);
    const mergedAll = mergeMedications(
      Array.isArray(body.existingMedications) ? body.existingMedications : [],
      newlyDetected
    );
    const hazards = evaluateMedicationHazards(category, mergedAll);

    return NextResponse.json({
      newlyDetected,
      medications: mergedAll,
      hazards,
      extractedRawText: parsed.extractedRawText,
      aiMode: parsed.aiMode,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to scan medication." },
      { status: 500 }
    );
  }
}
