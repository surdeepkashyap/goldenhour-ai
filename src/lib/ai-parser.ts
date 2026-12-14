import { getGeminiApiKeyAsync } from "./cf-env";
import {
  KNOWN_MEDICATIONS,
  SAMPLE_MEDICATION_CARDS,
  matchMedicationsFromText,
  mergeMedications,
} from "./medications";
import { classifyEmergencyOffline } from "./protocols";
import type {
  AIMode,
  EmergencyCategory,
  FastCheckState,
  MedicationItem,
  TriageExtraction,
} from "./types";

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

const VALID_CATEGORIES: EmergencyCategory[] = [
  "stroke",
  "cardiac",
  "trauma",
  "anaphylaxis",
  "snakebite",
  "choking",
];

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
    age = `${ageMatch[1]} yrs`;
  } else if (lower.includes("father") || lower.includes("grandpa") || lower.includes("elderly")) {
    age = "Older Adult (~65-75 yrs est.)";
  } else if (lower.includes("mother") || lower.includes("grandma")) {
    age = "Older Adult (~65-75 yrs est.)";
  } else if (lower.includes("child") || lower.includes("kid") || lower.includes("toddler")) {
    age = "Pediatric";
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
    ["droop", "Facial drooping"],
    ["arm", "Arm weakness / unable to lift"],
    ["weakness", "Focal limb weakness"],
    ["chest pain", "Acute chest pain / pressure"],
    ["sweat", "Diaphoresis / cold sweat"],
    ["shortness of breath", "Shortness of breath"],
    ["unresponsive", "Unresponsive / altered consciousness"],
    ["not breathing", "Absent normal breathing"],
    ["bleeding", "Active hemorrhage"],
    ["spurting", "Pulsatile arterial bleeding"],
    ["laceration", "Deep laceration"],
    ["swelling", "Rapid progressive swelling"],
    ["hives", "Generalized hives / urticaria"],
    ["throat", "Airway / throat tightness"],
    ["choking", "Airway obstruction / choking"],
    ["snake", "Suspected venomous bite"],
    ["ankle", "Lower-extremity bite site"],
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
  const meds = matchMedicationsFromText(text, "voice_text");

  const fastFindings: Partial<FastCheckState> = {};
  if (lower.includes("droop") || lower.includes("face")) fastFindings.faceDrooping = true;
  if (lower.includes("arm") || lower.includes("can't lift") || lower.includes("cannot lift")) {
    fastFindings.armWeakness = true;
  }
  if (lower.includes("slur") || lower.includes("speech") || lower.includes("garbled")) {
    fastFindings.speechDifficulty = true;
  }

  const consciousness: TriageExtraction["consciousness"] = lower.includes("unresponsive") ||
    lower.includes("unconscious")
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
        ? `Observed presentation: ${symptoms.join(", ")}.`
        : "Urgent pre-hospital triage intake captured.",
    aiMode: "offline",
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
- Valid categories are strictly: "stroke", "cardiac", "trauma", "anaphylaxis", "snakebite", "choking".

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
    const safeCategory =
      preferredCategory ??
      (parsed.category && VALID_CATEGORIES.includes(parsed.category)
        ? parsed.category
        : offlineFallback.category);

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
}> {
  const { sampleScanId, imageBase64, imageMimeType, textHint } = params;

  if (sampleScanId) {
    const sample = SAMPLE_MEDICATION_CARDS.find((c) => c.id === sampleScanId);
    if (sample) {
      return {
        medications: sample.detectedItems,
        extractedRawText: sample.rawTextHint,
        aiMode: await getAiModeAsync(),
      };
    }
  }

  const offlineMatches = textHint
    ? matchMedicationsFromText(textHint, "scan")
    : [];

  const apiKey = await getGeminiApiKeyAsync();
  if (!apiKey || !imageBase64) {
    return {
      medications: offlineMatches,
      extractedRawText:
        textHint ||
        (offlineMatches.length > 0
          ? offlineMatches.map((m) => m.name).join(", ")
          : "Offline parser scanned input text/label."),
      aiMode: "offline",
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
        extractedRawText: textHint || "Fallback offline medication match.",
        aiMode: "offline",
      };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      return {
        medications: offlineMatches,
        extractedRawText: textHint || "Fallback offline medication match.",
        aiMode: "offline",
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
          source: "scan",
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
          source: "scan",
        });
      }
    }

    const textMatchedFromRaw = parsed.rawText
      ? matchMedicationsFromText(parsed.rawText, "scan")
      : [];

    return {
      medications: mergeMedications(parsedItems, textMatchedFromRaw),
      extractedRawText: parsed.rawText || "Medication label parsed via Gemini Vision.",
      aiMode: "gemini",
    };
  } catch {
    return {
      medications: offlineMatches,
      extractedRawText: textHint || "Fallback offline medication match.",
      aiMode: "offline",
    };
  }
}
