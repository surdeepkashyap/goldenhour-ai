import { getGeminiApiKeyAsync } from "./cf-env";
import {
  KNOWN_MEDICATIONS,
  SAMPLE_MEDICATION_CARDS,
  matchMedicationsFromText,
  mergeMedications,
} from "./medications";
import { classifyEmergencyOffline, normalizeEmergencyCategory } from "./protocols";
import type {
  AIMode,
  EmergencyCategory,
  FastCheckState,
  MedicationItem,
  TriageExtraction,
} from "./types";

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

export function getAiMode(): AIMode {
  return process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
    ? "gemini"
    : "offline";
}

export async function getAiModeAsync(): Promise<AIMode> {
  const key = await getGeminiApiKeyAsync();
  return key ? "gemini" : "offline";
}

export function getServerTimestampMs(): number {
  return Date.now();
}

function parseOnsetMinutesOffline(text: string): number | null {
  const lower = text.toLowerCase();
  const minMatch = lower.match(/(\d+)\s*(?:min|mins|minute|minutes)\s*(?:ago)?/);
  if (minMatch) {
    const val = Number.parseInt(minMatch[1], 10);
    if (Number.isFinite(val) && val >= 0 && val <= 600) return val;
  }
  const hrMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\s*(?:ago)?/);
  if (hrMatch) {
    const val = Math.round(Number.parseFloat(hrMatch[1]) * 60);
    if (Number.isFinite(val) && val >= 0 && val <= 600) return val;
  }
  if (lower.includes("just now") || lower.includes("right now")) {
    return 2;
  }
  return null;
}

function parseDemographicsOffline(text: string): {
  age: string;
  sex: string;
} {
  const lower = text.toLowerCase();
  let age = "Adult (age unconfirmed)";
  const ageMatch = lower.match(/(\d{1,3})\s*(?:-?\s*year-?\s*old|yo|y\/o|m\b|f\b)/i);
  if (ageMatch) {
    age = `${ageMatch[1]} yrs (reported)`;
  } else if (
    lower.includes("father") ||
    lower.includes("grandpa") ||
    lower.includes("elderly") ||
    lower.includes("mother") ||
    lower.includes("grandma")
  ) {
    age = "Older Adult (age unconfirmed)";
  } else if (lower.includes("child") || lower.includes("kid") || lower.includes("toddler")) {
    age = "Pediatric (age unconfirmed)";
  }

  let sex = "Unspecified";
  if (
    /\b(he|his|him|father|dad|husband|male|man|boy)\b/i.test(lower) ||
    /\b\d+m\b/i.test(lower)
  ) {
    sex = "Male";
  } else if (
    /\b(she|her|mother|mom|wife|female|woman|girl)\b/i.test(lower) ||
    /\b\d+f\b/i.test(lower)
  ) {
    sex = "Female";
  }

  return { age, sex };
}

function extractSymptomsOffline(text: string): string[] {
  const lower = text.toLowerCase();
  const candidates = [
    ["slurred speech", "Slurred speech"],
    ["slurring", "Slurred speech"],
    ["droop", "Facial asymmetry / droop"],
    ["arm", "Arm weakness / unable to lift"],
    ["weakness", "Focal limb weakness"],
    ["chest pain", "Chest pain / discomfort"],
    ["chest pressure", "Chest pressure"],
    ["sweat", "Diaphoresis / sweating"],
    ["shortness of breath", "Shortness of breath"],
    ["unresponsive", "Unresponsive"],
    ["not breathing", "Absent normal breathing"],
    ["no pulse", "No reported pulse"],
    ["breathing normally", "Breathing normally while unresponsive"],
    ["bleeding", "Active bleeding"],
    ["spurting", "Rapid / pulsatile bleeding"],
    ["laceration", "Deep laceration"],
    ["swelling", "Progressive swelling"],
    ["hives", "Hives / skin reaction"],
    ["throat", "Airway / throat tightness"],
    ["choking", "Airway obstruction / choking"],
    ["snake", "Reported snakebite"],
    ["ankle", "Lower-extremity site"],
  ] as const;

  const found = new Set<string>();
  for (const [needle, label] of candidates) {
    if (lower.includes(needle)) found.add(label);
  }
  if (found.size === 0 && text.trim().length > 0) {
    found.add(text.trim().slice(0, 90));
  }
  return Array.from(found);
}

export function extractTriageFactsOffline(
  text: string,
  preferredCategory?: EmergencyCategory
): TriageExtraction {
  const classified = classifyEmergencyOffline(text);
  const category = preferredCategory ?? classified.category;
  const lower = text.toLowerCase();
  const demo = parseDemographicsOffline(text);
  const onsetMinutesAgo = parseOnsetMinutesOffline(text);
  const meds = matchMedicationsFromText(text, "voice_parsed_unconfirmed");

  const fastFindings: Partial<FastCheckState> = {};
  if (lower.includes("droop") || lower.includes("face")) fastFindings.faceDrooping = true;
  if (lower.includes("arm") || lower.includes("can't lift") || lower.includes("cannot lift")) {
    fastFindings.armWeakness = true;
  }
  if (lower.includes("slur") || lower.includes("speech") || lower.includes("garbled")) {
    fastFindings.speechDifficulty = true;
  }

  const consciousness: TriageExtraction["consciousness"] =
    lower.includes("unresponsive") || lower.includes("unconscious")
      ? "unresponsive"
      : lower.includes("confused") || lower.includes("drowsy") || lower.includes("slurred")
        ? "confused"
        : "alert";

  const breathing: TriageExtraction["breathing"] = lower.includes("not breathing")
    ? "absent"
    : lower.includes("shortness of breath") ||
        lower.includes("choking") ||
        lower.includes("wheez") ||
        lower.includes("throat")
      ? "labored"
      : "normal";

  const symptoms = extractSymptomsOffline(text);

  return {
    category,
    confidence: preferredCategory ? 0.99 : classified.confidence,
    onsetMinutesAgo,
    patientAgeApprox: demo.age,
    patientSex: demo.sex,
    symptoms,
    consciousness,
    breathing,
    medicationsMentioned: meds
      .filter((m) => m.drugClass !== "allergy")
      .map((m) => m.name),
    allergiesMentioned: meds
      .filter((m) => m.drugClass === "allergy")
      .map((m) => m.name),
    fastFindings: Object.keys(fastFindings).length > 0 ? fastFindings : undefined,
    summary:
      symptoms.length > 0
        ? `Bystander-reported observations: ${symptoms.join(", ")}.`
        : "Pre-hospital intake observations captured (pending confirmation).",
    aiMode: "offline",
    requiresUserConfirmation: true,
  };
}

export async function extractTriageFacts(params: {
  text: string;
  preferredCategory?: EmergencyCategory;
}): Promise<TriageExtraction> {
  const { text, preferredCategory } = params;
  const offlineFallback = extractTriageFactsOffline(text, preferredCategory);
  const apiKey = await getGeminiApiKeyAsync();

  if (!apiKey || !text.trim()) {
    return offlineFallback;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    const prompt = `You are a pre-hospital emergency intake structurer.
STRICT SAFETY RULES:
- NEVER diagnose diseases or prescribe treatments.
- ONLY extract observable facts reported by the bystander into strict JSON.
- Valid categories are strictly: "stroke", "cardiac_arrest", "cardiac_chest_pain", "trauma", "anaphylaxis", "snakebite", "choking", "unresponsive_breathing".

Return JSON with keys:
{
  "category": one of valid categories,
  "confidence": number 0..1,
  "onsetMinutesAgo": number or null,
  "patientAgeApprox": string,
  "patientSex": "Male" | "Female" | "Unspecified",
  "symptoms": string[],
  "consciousness": "alert" | "confused" | "unresponsive" | "unknown",
  "breathing": "normal" | "labored" | "absent" | "unknown",
  "medicationsMentioned": string[],
  "allergiesMentioned": string[],
  "fastFindings": { "faceDrooping": boolean | null, "armWeakness": boolean | null, "speechDifficulty": boolean | null },
  "summary": short factual 1-sentence summary of bystander report
}

Bystander report: """${text.slice(0, 1500)}"""`;

    const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    clearTimeout(timer);
    if (!res.ok) {
      return offlineFallback;
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return offlineFallback;

    const parsed = JSON.parse(raw) as Partial<TriageExtraction>;
    const normalizedParsedCat =
      typeof parsed.category === "string"
        ? normalizeEmergencyCategory(parsed.category)
        : null;
    const safeCategory =
      preferredCategory ?? normalizedParsedCat ?? offlineFallback.category;

    return {
      category: safeCategory,
      confidence:
        typeof parsed.confidence === "number"
          ? Math.min(1, Math.max(0, parsed.confidence))
          : offlineFallback.confidence,
      onsetMinutesAgo:
        typeof parsed.onsetMinutesAgo === "number"
          ? parsed.onsetMinutesAgo
          : offlineFallback.onsetMinutesAgo,
      patientAgeApprox: parsed.patientAgeApprox || offlineFallback.patientAgeApprox,
      patientSex: parsed.patientSex || offlineFallback.patientSex,
      symptoms:
        Array.isArray(parsed.symptoms) && parsed.symptoms.length > 0
          ? parsed.symptoms.slice(0, 6)
          : offlineFallback.symptoms,
      consciousness: parsed.consciousness || offlineFallback.consciousness,
      breathing: parsed.breathing || offlineFallback.breathing,
      medicationsMentioned: Array.isArray(parsed.medicationsMentioned)
        ? parsed.medicationsMentioned
        : offlineFallback.medicationsMentioned,
      allergiesMentioned: Array.isArray(parsed.allergiesMentioned)
        ? parsed.allergiesMentioned
        : offlineFallback.allergiesMentioned,
      fastFindings: parsed.fastFindings || offlineFallback.fastFindings,
      summary: parsed.summary || offlineFallback.summary,
      aiMode: "gemini",
      requiresUserConfirmation: true,
    };
  } catch {
    return offlineFallback;
  }
}

export async function parseMedicationPhotoOrSample(params: {
  sampleScanId?: string;
  imageBase64?: string;
  imageMimeType?: string;
  textHint?: string;
}): Promise<{
  medications: MedicationItem[];
  extractedRawText: string;
  aiMode: AIMode;
  ocrMethod: "sample_card" | "text_hint_fallback" | "gemini_ocr";
}> {
  const { sampleScanId, imageBase64, imageMimeType, textHint } = params;

  if (sampleScanId) {
    const sample = SAMPLE_MEDICATION_CARDS.find((c) => c.id === sampleScanId);
    if (sample) {
      return {
        medications: sample.detectedItems,
        extractedRawText: sample.rawTextHint,
        aiMode: await getAiModeAsync(),
        ocrMethod: "sample_card",
      };
    }
  }

  const offlineMatches = textHint
    ? matchMedicationsFromText(textHint, "text_hint")
    : [];

  const apiKey = await getGeminiApiKeyAsync();
  if (!apiKey || !imageBase64) {
    return {
      medications: offlineMatches,
      extractedRawText:
        textHint ||
        (offlineMatches.length > 0
          ? offlineMatches.map((m) => m.name).join(", ")
          : "No medication text matched (Gemini OCR inactive without API key)."),
      aiMode: "offline",
      ocrMethod: "text_hint_fallback",
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    const prompt = `Read this medication blister pack, pill bottle, or medical ID image.
Return strict JSON:
{
  "rawText": "text visible on label",
  "items": [
    { "name": "Brand or label name", "genericName": "Active generic ingredient or allergy", "dosage": "e.g. 5 mg", "isAllergy": boolean }
  ]
}`;

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
    const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: imageMimeType || "image/jpeg",
                  data: cleanBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    clearTimeout(timer);
    if (!res.ok) {
      return {
        medications: offlineMatches,
        extractedRawText: textHint || "Fallback text-hint medication match.",
        aiMode: "offline",
        ocrMethod: "text_hint_fallback",
      };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      return {
        medications: offlineMatches,
        extractedRawText: textHint || "Fallback text-hint medication match.",
        aiMode: "offline",
        ocrMethod: "text_hint_fallback",
      };
    }

    const parsed = JSON.parse(raw) as {
      rawText?: string;
      items?: Array<{
        name?: string;
        genericName?: string;
        dosage?: string;
        isAllergy?: boolean;
      }>;
    };

    const parsedItems: MedicationItem[] = [];
    for (const item of parsed.items ?? []) {
      const combined = `${item.name ?? ""} ${item.genericName ?? ""}`.toLowerCase();
      const matchedCatalog = KNOWN_MEDICATIONS.find((k) =>
        k.aliases.some((a) => combined.includes(a))
      );

      if (matchedCatalog) {
        parsedItems.push({
          id: matchedCatalog.id,
          name: matchedCatalog.name,
          genericName: matchedCatalog.genericName,
          drugClass: matchedCatalog.drugClass,
          dosage: item.dosage || matchedCatalog.defaultDosage,
          lastDoseWindow:
            matchedCatalog.drugClass === "allergy" ? undefined : "unknown",
          source: "gemini_ocr",
          confirmedByUser: false,
        });
      } else if (item.name || item.genericName) {
        parsedItems.push({
          id: `custom-${(item.genericName || item.name || "med")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")}`,
          name: item.name || item.genericName || "Unknown Medication",
          genericName: item.genericName || item.name || "Unknown",
          drugClass: item.isAllergy ? "allergy" : "other",
          dosage: item.dosage,
          lastDoseWindow: item.isAllergy ? undefined : "unknown",
          source: "gemini_ocr",
          confirmedByUser: false,
        });
      }
    }

    const textMatchedFromRaw = parsed.rawText
      ? matchMedicationsFromText(parsed.rawText, "gemini_ocr")
      : [];

    return {
      medications: mergeMedications(parsedItems, textMatchedFromRaw),
      extractedRawText: parsed.rawText || "Medication label parsed via Gemini Vision.",
      aiMode: "gemini",
      ocrMethod: "gemini_ocr",
    };
  } catch {
    return {
      medications: offlineMatches,
      extractedRawText: textHint || "Fallback text-hint medication match.",
      aiMode: "offline",
      ocrMethod: "text_hint_fallback",
    };
  }
}
