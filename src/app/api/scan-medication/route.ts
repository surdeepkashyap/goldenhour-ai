import { NextResponse } from "next/server";
import { parseMedicationPhotoOrSample } from "@/lib/ai-parser";
import {
  evaluateMedicationHazards,
  matchMedicationsFromText,
  reconcileMedications,
} from "@/lib/medications";
import { normalizeEmergencyCategory } from "@/lib/protocols";
import type { EmergencyCategory, MedicationItem } from "@/lib/types";

const MAX_BASE64_LENGTH = 7_000_000; // ~5 MB binary image cap
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      category?: string;
      sampleScanId?: string;
      imageBase64?: string;
      imageMimeType?: string;
      textHint?: string;
      existingMedications?: MedicationItem[];
    };

    if (body.imageBase64) {
      if (body.imageBase64.length > MAX_BASE64_LENGTH) {
        return NextResponse.json(
          { error: "Uploaded image exceeds 5 MB limit." },
          { status: 413 }
        );
      }
      if (
        body.imageMimeType &&
        !ALLOWED_IMAGE_MIME_TYPES.has(body.imageMimeType.toLowerCase())
      ) {
        return NextResponse.json(
          { error: "Unsupported image format. Use JPEG, PNG, or WebP." },
          { status: 400 }
        );
      }
    }

    const category: EmergencyCategory =
      (typeof body.category === "string" &&
        normalizeEmergencyCategory(body.category)) ||
      "stroke";

    const parsed = await parseMedicationPhotoOrSample({
      sampleScanId: body.sampleScanId,
      imageBase64: body.imageBase64,
      imageMimeType: body.imageMimeType,
      textHint: body.textHint,
    });

    const extraFromText = body.textHint
      ? matchMedicationsFromText(body.textHint, "manual_entry")
      : [];

    const newlyDetected = reconcileMedications(
      parsed.medications,
      extraFromText
    ).merged;

    const reconciled = reconcileMedications(
      Array.isArray(body.existingMedications) ? body.existingMedications : [],
      newlyDetected
    );
    const hazards = evaluateMedicationHazards(category, reconciled.merged);

    return NextResponse.json({
      newlyDetected,
      medications: reconciled.merged,
      medicationConflictNote: reconciled.conflictNote,
      hazards,
      extractedRawText: parsed.extractedRawText,
      ocrMethod: parsed.ocrMethod,
      aiMode: parsed.aiMode,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to process medication details." },
      { status: 500 }
    );
  }
}
