import type {
  EmergencyCategory,
  HazardAlert,
  MedicationItem,
  SampleMedicationCard,
} from "./types";

export const KNOWN_MEDICATIONS: Array<{
  id: string;
  aliases: string[];
  name: string;
  genericName: string;
  drugClass: MedicationItem["drugClass"];
  defaultDosage?: string;
}> = [
  {
    id: "apixaban",
    aliases: ["apixaban", "eliquis"],
    name: "Eliquis (Apixaban)",
    genericName: "Apixaban",
    drugClass: "anticoagulant",
    defaultDosage: "5 mg BID",
  },
  {
    id: "warfarin",
    aliases: ["warfarin", "coumadin"],
    name: "Coumadin (Warfarin)",
    genericName: "Warfarin",
    drugClass: "anticoagulant",
    defaultDosage: "5 mg daily",
  },
  {
    id: "rivaroxaban",
    aliases: ["rivaroxaban", "xarelto"],
    name: "Xarelto (Rivaroxaban)",
    genericName: "Rivaroxaban",
    drugClass: "anticoagulant",
    defaultDosage: "20 mg daily",
  },
  {
    id: "clopidogrel",
    aliases: ["clopidogrel", "plavix"],
    name: "Plavix (Clopidogrel)",
    genericName: "Clopidogrel",
    drugClass: "antiplatelet",
    defaultDosage: "75 mg daily",
  },
  {
    id: "aspirin",
    aliases: ["aspirin", "ecosprin", "asa"],
    name: "Aspirin (ASA)",
    genericName: "Acetylsalicylic Acid",
    drugClass: "antiplatelet",
    defaultDosage: "81 mg daily",
  },
  {
    id: "metformin",
    aliases: ["metformin", "glucophage"],
    name: "Metformin",
    genericName: "Metformin HCl",
    drugClass: "antidiabetic",
    defaultDosage: "500 mg BID",
  },
  {
    id: "insulin",
    aliases: ["insulin", "lantus", "novolog", "humalog"],
    name: "Insulin",
    genericName: "Insulin",
    drugClass: "antidiabetic",
  },
  {
    id: "lisinopril",
    aliases: ["lisinopril", "zestril", "prinivil"],
    name: "Lisinopril",
    genericName: "Lisinopril",
    drugClass: "antihypertensive",
    defaultDosage: "10 mg daily",
  },
  {
    id: "penicillin_allergy",
    aliases: ["penicillin", "amoxicillin allergy", "penicillin allergy"],
    name: "Penicillin Allergy",
    genericName: "Penicillin / Beta-Lactam Allergy",
    drugClass: "allergy",
  },
  {
    id: "peanut_allergy",
    aliases: ["peanut", "tree nut", "nut allergy"],
    name: "Severe Peanut / Nut Allergy",
    genericName: "Anaphylaxis Trigger: Peanut",
    drugClass: "allergy",
  },
];

export const SAMPLE_MEDICATION_CARDS: SampleMedicationCard[] = [
  {
    id: "sample-apixaban",
    label: "Eliquis 5 mg Blister Pack",
    subtitle: "Apixaban (Factor Xa Anticoagulant)",
    badge: "HIGH STROKE / BLEED RISK",
    rawTextHint: "ELIQUIS apixaban 5 mg tablets twice daily - Bristol Myers Squibb",
    detectedItems: [
      {
        id: "apixaban",
        name: "Eliquis (Apixaban)",
        genericName: "Apixaban",
        drugClass: "anticoagulant",
        dosage: "5 mg BID",
        source: "sample_card",
      },
    ],
  },
  {
    id: "sample-warfarin-metformin",
    label: "Coumadin + Metformin Strip",
    subtitle: "Warfarin 5mg + Metformin 500mg",
    badge: "ANTICOAGULANT + CONTRAST FLAG",
    rawTextHint: "COUMADIN Warfarin Sodium 5 mg + Metformin HCl 500 mg",
    detectedItems: [
      {
        id: "warfarin",
        name: "Coumadin (Warfarin)",
        genericName: "Warfarin",
        drugClass: "anticoagulant",
        dosage: "5 mg daily",
        source: "sample_card",
      },
      {
        id: "metformin",
        name: "Metformin",
        genericName: "Metformin HCl",
        drugClass: "antidiabetic",
        dosage: "500 mg BID",
        source: "sample_card",
      },
    ],
  },
  {
    id: "sample-penicillin-id",
    label: "Wallet Medical ID Card",
    subtitle: "Penicillin Allergy + Clopidogrel 75mg",
    badge: "ALLERGY + ANTIPLATELET",
    rawTextHint: "MEDICAL ALERT: SEVERE PENICILLIN ALLERGY | DAILY MEDS: CLOPIDOGREL 75MG",
    detectedItems: [
      {
        id: "penicillin_allergy",
        name: "Penicillin Allergy",
        genericName: "Penicillin / Beta-Lactam Allergy",
        drugClass: "allergy",
        source: "sample_card",
      },
      {
        id: "clopidogrel",
        name: "Plavix (Clopidogrel)",
        genericName: "Clopidogrel",
        drugClass: "antiplatelet",
        dosage: "75 mg daily",
        source: "sample_card",
      },
    ],
  },
];

export function matchMedicationsFromText(
  text: string,
  source: MedicationItem["source"] = "voice_text"
): MedicationItem[] {
  const lower = text.toLowerCase();
  const found: MedicationItem[] = [];

  for (const med of KNOWN_MEDICATIONS) {
    if (med.aliases.some((alias) => lower.includes(alias))) {
      found.push({
        id: med.id,
        name: med.name,
        genericName: med.genericName,
        drugClass: med.drugClass,
        dosage: med.defaultDosage,
        source,
      });
    }
  }
  return found;
}

export function mergeMedications(
  existing: MedicationItem[],
  incoming: MedicationItem[]
): MedicationItem[] {
  const map = new Map<string, MedicationItem>();
  for (const item of existing) {
    map.set(item.genericName.toLowerCase(), item);
  }
  for (const item of incoming) {
    const key = item.genericName.toLowerCase();
    if (!map.has(key)) {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Deterministic Clinical Hazard Rules Engine.
 * Evaluates scanned/entered medications & allergies against the active emergency category.
 */
export function evaluateMedicationHazards(
  category: EmergencyCategory,
  medications: MedicationItem[]
): HazardAlert[] {
  const alerts: HazardAlert[] = [];

  for (const med of medications) {
    const isAnticoagulant = med.drugClass === "anticoagulant";
    const isAntiplatelet = med.drugClass === "antiplatelet";

    if (isAnticoagulant && category === "stroke") {
      alerts.push({
        id: `hazard-${med.id}-stroke`,
        severity: "CRITICAL",
        medicationName: med.name,
        genericName: med.genericName,
        title: `CRITICAL: Patient takes ${med.genericName} (Anticoagulant)`,
        detail:
          "Major intracranial hemorrhage risk & IV thrombolysis (tPA/tenecteplase) contraindication flag until emergency head CT & coagulation labs/last-dose time are verified.",
        erActionRequired:
          "Immediate STAT Non-Contrast Head CT, verify last dose time, alert Stroke Team for reversal agent readiness if hemorrhagic.",
      });
    } else if (isAnticoagulant && category === "trauma") {
      alerts.push({
        id: `hazard-${med.id}-trauma`,
        severity: "CRITICAL",
        medicationName: med.name,
        genericName: med.genericName,
        title: `CRITICAL: Anticoagulated Trauma Patient (${med.genericName})`,
        detail:
          "High risk of rapid uncontrolled hemorrhage and delayed occult internal/cranial bleeding even after moderate impact.",
        erActionRequired:
          "Activate Massive Transfusion / Type & Crossmatch early; prepare targeted reversal protocol.",
      });
    } else if (isAnticoagulant && category === "snakebite") {
      alerts.push({
        id: `hazard-${med.id}-snakebite`,
        severity: "CRITICAL",
        medicationName: med.name,
        genericName: med.genericName,
        title: `CRITICAL: ${med.genericName} + Potential Venom Coagulopathy`,
        detail:
          "Baseline oral anticoagulation severely compounds hemotoxic snakebite bleeding risk.",
        erActionRequired:
          "Priority coagulation panel (PT/INR, fibrinogen) on arrival; ready polyvalent antivenom & blood products.",
      });
    } else if (isAnticoagulant) {
      alerts.push({
        id: `hazard-${med.id}-general`,
        severity: "HIGH",
        medicationName: med.name,
        genericName: med.genericName,
        title: `HIGH ALERT: Active Anticoagulant (${med.genericName})`,
        detail:
          "Patient is on systemic anticoagulation — heightened bleeding risk during invasive procedures.",
        erActionRequired: "Verify last dose timestamp and baseline coagulation panel.",
      });
    }

    if (isAntiplatelet && category === "stroke") {
      alerts.push({
        id: `hazard-${med.id}-stroke-ap`,
        severity: "HIGH",
        medicationName: med.name,
        genericName: med.genericName,
        title: `HIGH ALERT: Antiplatelet Therapy (${med.genericName})`,
        detail:
          "Increases bleeding risk if hemorrhagic stroke is found on CT; do NOT administer additional bystander aspirin.",
        erActionRequired: "Confirm CT scan before antiplatelet/thrombolytic decisions.",
      });
    } else if (isAntiplatelet && category === "trauma") {
      alerts.push({
        id: `hazard-${med.id}-trauma-ap`,
        severity: "HIGH",
        medicationName: med.name,
        genericName: med.genericName,
        title: `HIGH ALERT: Antiplatelet Use (${med.genericName})`,
        detail: "Impaired platelet aggregation may prolong traumatic bleeding.",
        erActionRequired: "Monitor hemoglobin/coagulation and consider platelet support if severe bleed.",
      });
    }

    if (med.drugClass === "antidiabetic") {
      alerts.push({
        id: `hazard-${med.id}-dm`,
        severity: "MODERATE",
        medicationName: med.name,
        genericName: med.genericName,
        title: `CAUTION: ${med.genericName} (Rule Out Hypoglycemia / Contrast Flag)`,
        detail:
          med.genericName.toLowerCase().includes("metformin")
            ? "Check point-of-care glucose immediately (hypoglycemia mimics stroke) and assess renal function before IV contrast CT."
            : "Check point-of-care capillary blood glucose immediately — hypoglycemia can mimic acute stroke or altered consciousness.",
        erActionRequired: "STAT point-of-care fingerstick glucose on triage arrival.",
      });
    }

    if (med.drugClass === "allergy") {
      alerts.push({
        id: `hazard-${med.id}-allergy`,
        severity: "HIGH",
        medicationName: med.name,
        genericName: med.genericName,
        title: `ALLERGY ALERT: ${med.name}`,
        detail:
          "Documented severe allergy — avoid offending agent class during emergency prophylaxis or anesthesia.",
        erActionRequired: "Pin allergy band & block beta-lactam / trigger orders in ER chart.",
      });
    }
  }

  // Sort CRITICAL first, then HIGH, then MODERATE
  const rank: Record<HazardAlert["severity"], number> = {
    CRITICAL: 0,
    HIGH: 1,
    MODERATE: 2,
  };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
