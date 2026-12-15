import { NextResponse } from "next/server";
import { extractTriageFacts } from "@/lib/ai-parser";
import {
  evaluateMedicationHazards,
  matchMedicationsFromText,
} from "@/lib/medications";
import { CLINICAL_PROTOCOLS, normalizeEmergencyCategory } from "@/lib/protocols";
import { checkRateLimit, getClientIpKey } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit({
      scope: "triage",
      key: getClientIpKey(request),
      maxRequests: 40,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many intake requests. Please wait briefly." },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSeconds) },
        }
      );
    }
    const body = (await request.json()) as {
      text?: string;
      category?: string;
    };

    const text = typeof body.text === "string" ? body.text : "";
    const preferredCategory =
      typeof body.category === "string"
        ? normalizeEmergencyCategory(body.category) ?? undefined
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
      "voice_parsed_unconfirmed"
    );
    const hazards = evaluateMedicationHazards(extraction.category, detectedMeds);

    return NextResponse.json({
      extraction,
      protocol,
      detectedMedications: detectedMeds,
      hazards,
      aiMode: extraction.aiMode,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to process triage intake." },
      { status: 500 }
    );
  }
}
