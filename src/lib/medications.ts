import type {
  EmergencyCategory,
  HazardAlert,
  LastDoseWindow,
  MedicationItem,
  MedicationProvenance,
  SampleMedicationCard,
} from "./types";

export const LAST_DOSE_LABELS: Record<LastDoseWindow, string> = {
  within_4h: "Within 4 hours",
  "4_to_12h": "4–12 hours ago",
  "12_to_24h": "12–24 hours ago",
  over_24h: "Over 24 hours ago",
  unknown: "Time unknown",
};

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
    defaultDosage: "5 mg",
  },
  {
    id: "warfarin",
    aliases: ["warfarin", "coumadin"],
    name: "Coumadin (Warfarin)",
    genericName: "Warfarin",
    drugClass: "anticoagulant",
    defaultDosage: "5 mg",
  },
  {
    id: "rivaroxaban",
    aliases: ["rivaroxaban", "xarelto"],
    name: "Xarelto (Rivaroxaban)",
    genericName: "Rivaroxaban",
    drugClass: "anticoagulant",
    defaultDosage: "20 mg",
  },
  {
    id: "dabigatran",
    aliases: ["dabigatran", "pradaxa"],
    name: "Pradaxa (Dabigatran)",
    genericName: "Dabigatran",
    drugClass: "anticoagulant",
    defaultDosage: "150 mg",
  },
  {
    id: "clopidogrel",
    aliases: ["clopidogrel", "plavix"],
    name: "Plavix (Clopidogrel)",
    genericName: "Clopidogrel",
    drugClass: "antiplatelet",
    defaultDosage: "75 mg",
  },
  {
    id: "aspirin",
    aliases: ["aspirin", "ecosprin", "asa"],
    name: "Aspirin (ASA)",
    genericName: "Acetylsalicylic Acid",
    drugClass: "antiplatelet",
    defaultDosage: "75–81 mg",
  },
  {
    id: "metformin",
    aliases: ["metformin", "glucophage"],
    name: "Metformin",
    genericName: "Metformin HCl",
    drugClass: "antidiabetic",
    defaultDosage: "500 mg",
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
    defaultDosage: "10 mg",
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
    genericName: "Allergy Trigger: Peanut / Tree Nut",
    drugClass: "allergy",
  },
];

export const SAMPLE_MEDICATION_CARDS: SampleMedicationCard[] = [
  {
    id: "sample-apixaban",
    label: "Sample: Eliquis 5 mg Pack",
    subtitle: "Apixaban (Oral Anticoagulant)",
    badge: "SAMPLE CARD • ANTICOAGULANT",
    rawTextHint: "ELIQUIS apixaban 5 mg tablets twice daily",
    detectedItems: [
      {
        id: "apixaban",
        name: "Eliquis (Apixaban)",
        genericName: "Apixaban",
        drugClass: "anticoagulant",
        dosage: "5 mg",
        lastDoseWindow: "unknown",
        source: "sample_card",
        confirmedByUser: false,
      },
    ],
  },
  {
    id: "sample-warfarin-metformin",
    label: "Sample: Coumadin + Metformin",
    subtitle: "Warfarin 5mg + Metformin 500mg",
    badge: "SAMPLE CARD • ANTICOAGULANT",
    rawTextHint: "COUMADIN Warfarin Sodium 5 mg + Metformin HCl 500 mg",
    detectedItems: [
      {
        id: "warfarin",
        name: "Coumadin (Warfarin)",
        genericName: "Warfarin",
        drugClass: "anticoagulant",
        dosage: "5 mg",
        lastDoseWindow: "unknown",
        source: "sample_card",
        confirmedByUser: false,
      },
      {
        id: "metformin",
        name: "Metformin",
        genericName: "Metformin HCl",
        drugClass: "antidiabetic",
        dosage: "500 mg",
        lastDoseWindow: "unknown",
        source: "sample_card",
        confirmedByUser: false,
      },
    ],
  },
  {
    id: "sample-penicillin-id",
    label: "Sample: Medical Alert ID",
    subtitle: "Penicillin Allergy + Clopidogrel 75mg",
    badge: "SAMPLE CARD • ALLERGY + ANTIPLATELET",
    rawTextHint: "MEDICAL ALERT: SEVERE PENICILLIN ALLERGY | DAILY MEDS: CLOPIDOGREL 75MG",
    detectedItems: [
      {
        id: "penicillin_allergy",
        name: "Penicillin Allergy",
        genericName: "Penicillin / Beta-Lactam Allergy",
        drugClass: "allergy",
        source: "sample_card",
        confirmedByUser: false,
      },
      {
        id: "clopidogrel",
        name: "Plavix (Clopidogrel)",
        genericName: "Clopidogrel",
        drugClass: "antiplatelet",
        dosage: "75 mg",
        lastDoseWindow: "unknown",
        source: "sample_card",
        confirmedByUser: false,
      },
    ],
  },
];

export function matchMedicationsFromText(
  text: string,
  source: MedicationProvenance = "voice_parsed_unconfirmed"
): MedicationItem[] {
  const lower = text.toLowerCase().trim();
  if (!lower) return [];
  const found: MedicationItem[] = [];

  for (const med of KNOWN_MEDICATIONS) {
    if (med.aliases.some((alias) => lower.includes(alias))) {
      found.push({
        id: med.id,
        name: med.name,
        genericName: med.genericName,
        drugClass: med.drugClass,
        dosage: med.defaultDosage,
        lastDoseWindow: med.drugClass === "allergy" ? undefined : "unknown",
        source,
        confirmedByUser: source === "user_confirmed" || source === "manual_entry",
      });
    }
  }

  return found;
}

export function createCustomMedicationItem(params: {
  label: string;
  isAllergy?: boolean;
  lastDoseWindow?: LastDoseWindow;
}): MedicationItem[] {
  const trimmed = params.label.trim();
  if (!trimmed) return [];

  const matched = matchMedicationsFromText(trimmed, "manual_entry");
  if (matched.length > 0) {
    return matched.map((m) => ({
      ...m,
      lastDoseWindow:
        m.drugClass === "allergy"
          ? undefined
          : params.lastDoseWindow ?? m.lastDoseWindow ?? "unknown",
      confirmedByUser: true,
    }));
  }

  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  const looksLikeAllergy =
    params.isAllergy || /\ballerg/i.test(trimmed);

  return [
    {
      id: `custom-${slug || "med"}`,
      name: trimmed,
      genericName: trimmed,
      drugClass: looksLikeAllergy ? "allergy" : "other",
      lastDoseWindow: looksLikeAllergy
        ? undefined
        : params.lastDoseWindow ?? "unknown",
      source: "manual_entry",
      confirmedByUser: true,
    },
  ];
}

export function reconcileMedications(
  existing: MedicationItem[],
  incoming: MedicationItem[]
): {
  merged: MedicationItem[];
  conflictNote?: string;
} {
  const map = new Map<string, MedicationItem>();
  const conflicts: string[] = [];

  for (const item of existing) {
    map.set(item.genericName.toLowerCase(), item);
  }

  for (const item of incoming) {
    const key = item.genericName.toLowerCase();
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
      continue;
    }

    const doseMismatch =
      prev.lastDoseWindow &&
      item.lastDoseWindow &&
      prev.lastDoseWindow !== "unknown" &&
      item.lastDoseWindow !== "unknown" &&
      prev.lastDoseWindow !== item.lastDoseWindow;

    const dosageMismatch =
      prev.dosage &&
      item.dosage &&
      prev.dosage.toLowerCase() !== item.dosage.toLowerCase();

    if (doseMismatch || dosageMismatch) {
      conflicts.push(
        `Conflicting ${prev.genericName} details preserved for clinician review (${prev.lastDoseWindow ?? prev.dosage} vs ${item.lastDoseWindow ?? item.dosage}).`
      );
    }

    // Preserve confirmed status or explicit manual updates without discarding prior detail silently
    map.set(key, {
      ...prev,
      ...item,
      confirmedByUser: Boolean(prev.confirmedByUser || item.confirmedByUser),
      lastDoseWindow:
        item.lastDoseWindow && item.lastDoseWindow !== "unknown"
          ? item.lastDoseWindow
          : prev.lastDoseWindow,
    });
  }

  return {
    merged: Array.from(map.values()),
    conflictNote: conflicts.length > 0 ? conflicts.join(" ") : undefined,
  };
}

export function mergeMedications(
  existing: MedicationItem[],
  incoming: MedicationItem[]
): MedicationItem[] {
  return reconcileMedications(existing, incoming).merged;
}

/**
 * Deterministic Medication-History Alert Rules.
 * Surface exposure context and request clinician review — NEVER automatically
 * determine treatment contraindications or prescribe emergency interventions.
 */
export function evaluateMedicationHazards(
  category: EmergencyCategory,
  medications: MedicationItem[]
): HazardAlert[] {
  const alerts: HazardAlert[] = [];

  for (const med of medications) {
    const doseLabel = med.lastDoseWindow
      ? ` (Last dose: ${LAST_DOSE_LABELS[med.lastDoseWindow]})`
      : "";
    const confirmTag =
      med.confirmedByUser === false ? " [Unconfirmed bystander/sample entry]" : "";

    if (med.drugClass === "anticoagulant") {
      if (category === "stroke") {
        alerts.push({
          id: `hazard-${med.id}-stroke`,
          severity: "CRITICAL",
          medicationName: med.name,
          genericName: med.genericName,
          title: `ANTICOAGULANT EXPOSURE: ${med.genericName}${doseLabel}`,
          detail: `Reported ${med.genericName} use is critical context for stroke evaluation and bleeding-risk assessment${confirmTag}. Does not independently establish active bleeding or treatment eligibility.`,
          erActionRequired:
            "Request urgent clinician review, confirm last-dose timestamp, and incorporate into imaging/coagulation pathway.",
        });
      } else {
        alerts.push({
          id: `hazard-${med.id}-${category}`,
          severity: category === "trauma" || category === "snakebite" ? "CRITICAL" : "HIGH",
          medicationName: med.name,
          genericName: med.genericName,
          title: `ANTICOAGULANT EXPOSURE: ${med.genericName}${doseLabel}`,
          detail: `Reported systemic anticoagulant exposure increases bleeding risk and requires prompt clinician review${confirmTag}. Does not independently diagnose coagulopathy or dictate transfusion decisions.`,
          erActionRequired:
            "Urgent clinician review of bleeding risk and exact last-dose timing.",
        });
      }
    }

    if (med.drugClass === "antiplatelet") {
      alerts.push({
        id: `hazard-${med.id}-${category}-ap`,
        severity: "HIGH",
        medicationName: med.name,
        genericName: med.genericName,
        title: `ANTIPLATELET EXPOSURE: ${med.genericName}${doseLabel}`,
        detail: `Reported antiplatelet medication history relevant to clinician bleeding-risk assessment${confirmTag}. Does not trigger automatic transfusion orders.`,
        erActionRequired:
          "Notify receiving clinicians of antiplatelet use; avoid unprescribed bystander aspirin.",
      });
    }

    if (med.drugClass === "antidiabetic") {
      alerts.push({
        id: `hazard-${med.id}-dm`,
        severity: "MODERATE",
        medicationName: med.name,
        genericName: med.genericName,
        title: `MEDICATION HISTORY: ${med.genericName}${doseLabel}`,
        detail: `Recorded antidiabetic therapy for clinician reconciliation${confirmTag}. Metabolic/glucose testing and contrast decisions follow clinical protocol rather than medication entry alone.`,
        erActionRequired:
          "Include in receiving clinician medication reconciliation.",
      });
    }

    if (med.drugClass === "allergy") {
      alerts.push({
        id: `hazard-${med.id}-allergy`,
        severity: "HIGH",
        medicationName: med.name,
        genericName: med.genericName,
        title: `ALLERGY RECORDED: ${med.name}`,
        detail: `Reported allergy warning for receiving clinicians when selecting antibiotics, contrast, or medications${confirmTag}.`,
        erActionRequired:
          "Verify allergy history at triage and avoid offending agent class if confirmed.",
      });
    }
  }

  const rank: Record<HazardAlert["severity"], number> = {
    CRITICAL: 0,
    HIGH: 1,
    MODERATE: 2,
  };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
