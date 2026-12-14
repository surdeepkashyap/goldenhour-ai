import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractTriageFactsOffline } from "../ai-parser";
import {
  createHandover,
  createHandoverAsync,
  getHandoverById,
  listHandovers,
  listHandoversAsync,
  updateHandover,
  updateHandoverAsync,
} from "../handover-store";
import {
  evaluateMedicationHazards,
  matchMedicationsFromText,
} from "../medications";
import {
  CLINICAL_PROTOCOLS,
  classifyEmergencyOffline,
} from "../protocols";
import { routeHospitalsForEmergency } from "../routing";
import { DEMO_SCENARIOS } from "../scenarios";

describe("1. Deterministic Emergency Classification & Protocol Retrieval", () => {
  it("classifies panicked stroke speech accurately and enforces zero-harm Do NOT Do rules", () => {
    const result = classifyEmergencyOffline(
      "My father suddenly can't lift his left arm and his speech is slurred"
    );
    expect(result.category).toBe("stroke");
    expect(result.confidence).toBeGreaterThan(0.75);

    const protocol = CLINICAL_PROTOCOLS[result.category];
    expect(protocol.goldenWindowMinutes).toBe(270);
    expect(protocol.requiredCapabilities).toContain("ct_stroke_unit");
    expect(protocol.requiredCapabilities).toContain("thrombolysis");
    expect(protocol.doNotDo.some((d) => d.toLowerCase().includes("aspirin"))).toBe(
      true
    );
  });

  it("classifies cardiac, trauma, anaphylaxis, snakebite, and choking reliably", () => {
    expect(
      classifyEmergencyOffline("Severe crushing chest pain and cold sweat").category
    ).toBe("cardiac");
    expect(
      classifyEmergencyOffline("Highway motorcycle crash with spurting bleeding").category
    ).toBe("trauma");
    expect(
      classifyEmergencyOffline("Peanut allergy hives and tongue swelling, need epipen").category
    ).toBe("anaphylaxis");
    expect(
      classifyEmergencyOffline("Bitten by a viper snake on the trail").category
    ).toBe("snakebite");
    expect(
      classifyEmergencyOffline("Food stuck in throat, choking, cannot cough").category
    ).toBe("choking");
  });

  it("extracts onset minutes and demographics offline", () => {
    const extracted = extractTriageFactsOffline(
      "My 72-year-old father has slurred speech and facial droop, started 20 minutes ago."
    );
    expect(extracted.category).toBe("stroke");
    expect(extracted.onsetMinutesAgo).toBe(20);
    expect(extracted.patientSex).toBe("Male");
    expect(extracted.fastFindings?.faceDrooping).toBe(true);
    expect(extracted.fastFindings?.speechDifficulty).toBe(true);
    expect(extracted.aiMode).toBe("offline");
  });
});

describe("2. Deterministic Anticoagulant & Medication Hazard Engine", () => {
  it("flags Apixaban during suspected stroke as CRITICAL thrombolysis/bleeding alert", () => {
    const meds = matchMedicationsFromText("He takes Eliquis Apixaban 5mg daily");
    expect(meds.length).toBeGreaterThanOrEqual(1);
    expect(meds[0].genericName).toBe("Apixaban");

    const hazards = evaluateMedicationHazards("stroke", meds);
    expect(hazards.length).toBe(1);
    expect(hazards[0].severity).toBe("CRITICAL");
    expect(hazards[0].title).toContain("Apixaban");
    expect(hazards[0].detail.toLowerCase()).toContain("thrombolysis");
  });

  it("flags Warfarin in trauma as CRITICAL and Metformin as MODERATE", () => {
    const meds = matchMedicationsFromText("Coumadin warfarin and metformin 500mg");
    const hazards = evaluateMedicationHazards("trauma", meds);
    expect(hazards[0].severity).toBe("CRITICAL");
    expect(hazards[0].genericName).toBe("Warfarin");
    expect(hazards[1].severity).toBe("MODERATE");
    expect(hazards[1].genericName).toContain("Metformin");
  });

  it("flags Penicillin allergy as HIGH alert", () => {
    const meds = matchMedicationsFromText("Medical alert: severe penicillin allergy");
    const hazards = evaluateMedicationHazards("trauma", meds);
    expect(hazards.some((h) => h.severity === "HIGH" && h.title.includes("Penicillin"))).toBe(
      true
    );
  });
});

describe("3. Capability-Aware Hospital Routing Engine", () => {
  it("bypasses closer clinic lacking CT/Thrombolysis in Stroke Scenario", () => {
    const strokeScenario = DEMO_SCENARIOS[0];
    const routing = routeHospitalsForEmergency({
      category: strokeScenario.category,
      lat: strokeScenario.location.lat,
      lng: strokeScenario.location.lng,
      locationLabel: strokeScenario.location.label,
    });

    expect(routing.recommended).not.toBeNull();
    expect(routing.recommended!.hospital.id).toBe("hosp-st-jude-stroke");
    expect(routing.recommended!.hospital.capabilities).toContain("ct_stroke_unit");
    expect(routing.recommended!.hospital.capabilities).toContain("thrombolysis");

    // Closer Oakridge Urgent Clinic must be bypassed with explicit reason
    const oakridgeBypass = routing.bypassedCloser.find(
      (b) => b.hospital.id === "clinic-oakridge"
    );
    expect(oakridgeBypass).toBeDefined();
    expect(oakridgeBypass!.status).toBe("BYPASSED");
    expect(oakridgeBypass!.etaMinutes).toBeLessThan(
      routing.recommended!.etaMinutes
    );
    expect(oakridgeBypass!.bypassReasons.join(" ")).toContain("24/7 Stroke CT");
  });

  it("bypasses unstocked rural post and routes to Antivenom + ICU in Snakebite Scenario", () => {
    const snakeScenario = DEMO_SCENARIOS[2];
    const routing = routeHospitalsForEmergency({
      category: snakeScenario.category,
      lat: snakeScenario.location.lat,
      lng: snakeScenario.location.lng,
    });

    expect(routing.recommended?.hospital.id).toBe("hosp-valley-tox");
    expect(routing.recommended?.hospital.capabilities).toContain("antivenom");

    const pinehurst = routing.bypassedCloser.find(
      (b) => b.hospital.id === "clinic-pinehurst-rural"
    );
    expect(pinehurst).toBeDefined();
    expect(pinehurst!.etaMinutes).toBeLessThan(routing.recommended!.etaMinutes);
    expect(pinehurst!.bypassReasons.join(" ")).toContain("Polyvalent Antivenom");
  });

  it("routes Highway Trauma to Level-1 Trauma & Blood Bank and rejects diverted hospitals", () => {
    const traumaScenario = DEMO_SCENARIOS[1];
    const routing = routeHospitalsForEmergency({
      category: "trauma",
      lat: traumaScenario.location.lat,
      lng: traumaScenario.location.lng,
    });

    expect(routing.recommended?.hospital.id).toBe("hosp-metro-trauma");
    expect(routing.recommended?.hospital.capabilities).toContain("level1_trauma");
    expect(routing.recommended?.hospital.capabilities).toContain("blood_bank");

    const diverted = routing.allEvaluated.find(
      (h) => h.hospital.id === "hosp-bayview-diverted"
    );
    expect(diverted?.status).toBe("BYPASSED");
    expect(diverted?.bypassReasons.join(" ")).toContain("Diversion");
  });
});

describe("4. Handover State Transitions & Persistence", () => {
  it("persists transmitted handover to JSON store and supports ER bay/specialist updates", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "goldenhour-test-"));
    const storePath = path.join(tempDir, "handovers.json");

    try {
      const meds = matchMedicationsFromText("Apixaban 5mg");
      const created = createHandover(
        {
          id: "gh-test-101",
          category: "stroke",
          onsetTimestamp: new Date(Date.now() - 20 * 60000).toISOString(),
          patientSummary: "72M",
          incidentTranscript: "Slurred speech and left arm weakness",
          completedActions: [
            {
              stepId: "stroke-1",
              title: "Lock 'Last Known Well' Time",
              completedAt: new Date().toISOString(),
            },
          ],
          medications: meds,
          selectedHospitalId: "hosp-st-jude-stroke",
          selectedHospitalName: "St. Jude Stroke Center",
          selectedHospitalEtaMinutes: 9,
          bypassedHospitalSummary: "Oakridge Urgent Clinic (3 min) bypassed",
        },
        storePath
      );

      expect(created.status).toBe("transmitted");
      expect(created.hazards[0].severity).toBe("CRITICAL");

      const loadedList = listHandovers(storePath);
      expect(loadedList.length).toBe(1);
      expect(loadedList[0].id).toBe("gh-test-101");

      const updated = updateHandover(
        "gh-test-101",
        {
          status: "bay_assigned",
          erAssignedBay: "Stroke CT Bay 2",
          erSpecialistTeamAlerted: "Acute Stroke & Neuro-IR Team",
          erAckBy: "Charge Nurse",
        },
        storePath
      );

      expect(updated?.status).toBe("bay_assigned");
      expect(updated?.erAssignedBay).toBe("Stroke CT Bay 2");

      const refetched = getHandoverById("gh-test-101", storePath);
      expect(refetched?.erSpecialistTeamAlerted).toBe(
        "Acute Stroke & Neuro-IR Team"
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("persists and updates handovers via Cloudflare KV binding", async () => {
    const store = new Map<string, string>();
    const mockKv = {
      async get(key: string) {
        return store.get(key) ?? null;
      },
      async put(key: string, value: string) {
        store.set(key, value);
      },
    };

    const meds = matchMedicationsFromText("Apixaban 5mg");
    const created = await createHandoverAsync(
      {
        id: "gh-kv-1",
        category: "stroke",
        onsetTimestamp: new Date(Date.now() - 15 * 60000).toISOString(),
        patientSummary: "70M",
        incidentTranscript: "Slurred speech",
        completedActions: [],
        medications: meds,
        selectedHospitalId: "hosp-st-jude-stroke",
        selectedHospitalName: "St. Jude Stroke Center",
        selectedHospitalEtaMinutes: 7,
      },
      mockKv
    );

    expect(created.id).toBe("gh-kv-1");
    expect((await listHandoversAsync(mockKv)).length).toBe(1);

    const updated = await updateHandoverAsync(
      "gh-kv-1",
      {
        status: "bay_assigned",
        erAssignedBay: "Stroke CT Bay 2",
      },
      mockKv
    );
    expect(updated?.erAssignedBay).toBe("Stroke CT Bay 2");
  });
});
