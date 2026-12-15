import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as eventsGet } from "@/app/api/events/route";
import { POST as authSessionPost } from "@/app/api/auth/session/route";
import {
  GET as handoverListGet,
  POST as handoverCreatePost,
} from "@/app/api/handover/route";
import {
  GET as handoverOneGet,
  PATCH as handoverPatch,
} from "@/app/api/handover/[id]/route";
import { POST as handoverReroutePost } from "@/app/api/handover/[id]/reroute/route";
import { POST as handoverCancelPost } from "@/app/api/handover/[id]/cancel/route";
import { POST as scanMedPost } from "@/app/api/scan-medication/route";
import { POST as triagePost } from "@/app/api/triage/route";
import { clearRateLimitBuckets } from "../rate-limit";
import {
  extractTriageFacts,
  extractTriageFactsOffline,
  parseMedicationPhotoOrSample,
} from "../ai-parser";
import {
  cancelHandover,
  createHandover,
  createHandoverAsync,
  getHandoverById,
  listHandoversAsync,
  rerouteHandover,
  updateHandover,
  updateHandoverAsync,
} from "../handover-store";
import { HOSPITAL_REGISTRY } from "../hospitals";
import {
  createCustomMedicationItem,
  evaluateMedicationHazards,
  matchMedicationsFromText,
  reconcileMedications,
} from "../medications";
import {
  CLINICAL_PROTOCOLS,
  classifyEmergencyOffline,
  computeProtocolSha256,
  normalizeEmergencyCategory,
} from "../protocols";
import { routeHospitalsForEmergency } from "../routing";
import { DEMO_SCENARIOS } from "../scenarios";

describe("1. Emergency Decision Rules, Governance & Separated Pathways", () => {
  it("separates cardiac arrest, cardiac chest pain, choking, and unresponsive-breathing cleanly", () => {
    expect(
      classifyEmergencyOffline("Collapsed, unresponsive and not breathing").category
    ).toBe("cardiac_arrest");
    expect(
      classifyEmergencyOffline("Awake with crushing chest pain and cold sweat").category
    ).toBe("cardiac_chest_pain");
    expect(
      classifyEmergencyOffline("Unresponsive but breathing normally, recovery position").category
    ).toBe("unresponsive_breathing");
    expect(
      classifyEmergencyOffline("Food stuck in throat, choking, cannot cough").category
    ).toBe("choking");
    expect(normalizeEmergencyCategory("cardiac")).toBe("cardiac_chest_pain");
  });

  it("enforces pending clinician review, stroke aspiration/aspirin precautions, and distinct WHO snakebite guidance", async () => {
    const stroke = CLINICAL_PROTOCOLS.stroke;
    expect(stroke.governance.approvalStatus).toBe("pending_clinician_review");
    expect(stroke.doNotDo.some((d) => d.toLowerCase().includes("aspirin"))).toBe(true);
    expect(stroke.doNotDo.some((d) => d.toLowerCase().includes("swallowing safety"))).toBe(
      true
    );

    const snake = CLINICAL_PROTOCOLS.snakebite;
    expect(snake.doNotDo.some((d) => d.toLowerCase().includes("tourniquet"))).toBe(true);
    expect(snake.steps.some((s) => s.instruction.toLowerCase().includes("below heart"))).toBe(
      false
    );
    expect(snake.steps.some((s) => s.instruction.toLowerCase().includes("splint"))).toBe(
      true
    );

    // Integrity hash verifies content tampering only, distinct from clinical approval
    const sha = await computeProtocolSha256(stroke);
    expect(sha).toMatch(/^[a-f0-9]{64}$/);
    expect(stroke.governance.reviewerIdentity).toBeNull();
  });

  it("marks voice-parsed extraction as requiring user confirmation", () => {
    const ext = extractTriageFactsOffline(
      "My 72-year-old father has slurred speech, noticed 20 minutes ago."
    );
    expect(ext.category).toBe("stroke");
    expect(ext.requiresUserConfirmation).toBe(true);
    expect(ext.onsetMinutesAgo).toBe(20);
  });
});

describe("2. Medication Exposure Alerts & Conflict Reconciliation", () => {
  it("flags Apixaban in stroke for clinician review without prescribing or determining eligibility", () => {
    const meds = createCustomMedicationItem({
      label: "Apixaban",
      lastDoseWindow: "within_4h",
    });
    const alerts = evaluateMedicationHazards("stroke", meds);
    expect(alerts[0].severity).toBe("CRITICAL");
    expect(alerts[0].title).toContain("ANTICOAGULANT EXPOSURE");
    expect(alerts[0].title).toContain("Within 4 hours");
    expect(alerts[0].detail.toLowerCase()).toContain("does not independently");
  });

  it("separates Clopidogrel and Penicillin allergy in trauma without massive transfusion commands", () => {
    const meds = matchMedicationsFromText("Clopidogrel and Penicillin allergy");
    const alerts = evaluateMedicationHazards("trauma", meds);
    expect(alerts.length).toBe(2);
    expect(alerts.some((a) => a.title.includes("ANTIPLATELET EXPOSURE"))).toBe(true);
    expect(alerts.some((a) => a.title.includes("ALLERGY RECORDED"))).toBe(true);
    expect(alerts.some((a) => a.erActionRequired.toLowerCase().includes("massive transfusion"))).toBe(
      false
    );
  });

  it("flags Warfarin bleeding risk and Metformin history in snakebite without false causal coupling", () => {
    const meds = matchMedicationsFromText("Warfarin and Metformin");
    const alerts = evaluateMedicationHazards("snakebite", meds);
    expect(alerts.some((a) => a.detail.toLowerCase().includes("venom coagulopathy"))).toBe(
      false
    );
    expect(alerts.some((a) => a.title.includes("MEDICATION HISTORY: Metformin"))).toBe(
      true
    );
  });

  it("detects and preserves conflicting medication last-dose windows instead of silent overwrite", () => {
    const first = createCustomMedicationItem({
      label: "Apixaban",
      lastDoseWindow: "within_4h",
    });
    const second = createCustomMedicationItem({
      label: "Apixaban",
      lastDoseWindow: "over_24h",
    });
    const rec = reconcileMedications(first, second);
    expect(rec.conflictNote).toBeDefined();
    expect(rec.conflictNote).toContain("within_4h");
    expect(rec.conflictNote).toContain("over_24h");
  });
});

describe("3. Capability Routing, Stale Data, Tie-Breaking & Failure Handling", () => {
  it("excludes Nagarbhavi & Kaveri Community (lacking stroke CT) and Lakeview (diverted) in Stroke Scenario", () => {
    const s = DEMO_SCENARIOS[0];
    const res = routeHospitalsForEmergency({
      category: s.category,
      lat: s.location.lat,
      lng: s.location.lng,
      referenceTimeMs: Date.parse("2026-12-15T15:40:00.000Z"),
    });
    expect(res.isSimulatedData).toBe(true);
    expect(res.recommended?.hospital.id).toBe("hosp-vikram-neuro");
    expect(res.bypassedCloser.some((b) => b.hospital.id === "clinic-nagarbhavi")).toBe(true);
    expect(res.bypassedCloser.some((b) => b.hospital.id === "hosp-kaveri-community")).toBe(
      true
    );
  });

  it("models realistic rural snakebite distances (>30m regional Tox vs closer unstocked PHC)", () => {
    const s = DEMO_SCENARIOS[2];
    const res = routeHospitalsForEmergency({
      category: s.category,
      lat: s.location.lat,
      lng: s.location.lng,
      referenceTimeMs: Date.parse("2026-12-15T15:40:00.000Z"),
    });
    expect(res.recommended?.hospital.id).toBe("hosp-district-tox");
    expect(res.recommended?.hospital.capabilities).toContain("antivenom");
    expect(res.recommended?.hospital.capabilities).toContain("antivenom_monitoring");
    expect(res.recommended?.etaMinutes).toBeGreaterThanOrEqual(45);
    expect(
      res.bypassedCloser.some((b) => b.hospital.id === "clinic-devanahalli-phc")
    ).toBe(true);
  });

  it("flags stale hospital capability data when verification age exceeds threshold", () => {
    const res = routeHospitalsForEmergency({
      category: "stroke",
      lat: 12.9716,
      lng: 77.5946,
      referenceTimeMs: Date.parse("2026-12-15T19:00:00.000Z"), // > 3 hrs later
    });
    expect(res.recommended?.isStaleData).toBe(true);
    expect(res.recommended?.cautions.some((c) => c.toLowerCase().includes("stale"))).toBe(
      true
    );
  });

  it("returns explicit 112 escalation guidance when no suitable hospital is available", () => {
    const allUnavailable = HOSPITAL_REGISTRY.map((h) => ({
      ...h,
      acceptingPatients: false,
      diversionStatus: "REJECTING_TRANSFERS" as const,
    }));
    const res = routeHospitalsForEmergency({
      category: "trauma",
      hospitals: allUnavailable,
    });
    expect(res.recommended).toBeNull();
    expect(res.noSuitableHospitalGuidance).toContain("112");
  });

  it("provides tie-breaker note when two equivalent facilities have close suitability", () => {
    const a = { ...HOSPITAL_REGISTRY[2], id: "hosp-a", shortName: "Alpha Stroke", lat: 12.956, lng: 77.608 };
    const b = { ...HOSPITAL_REGISTRY[2], id: "hosp-b", shortName: "Beta Stroke", lat: 12.957, lng: 77.609 };
    const res = routeHospitalsForEmergency({
      category: "stroke",
      lat: 12.9716,
      lng: 77.5946,
      hospitals: [a, b],
      referenceTimeMs: Date.parse("2026-12-15T15:40:00.000Z"),
    });
    expect(res.recommended?.tieBreakerNote).toBeDefined();
  });

  it("re-evaluates requirements when condition changes mid-route (chest pain -> arrest)", () => {
    const chestPainRoute = routeHospitalsForEmergency({
      category: "cardiac_chest_pain",
      hospitals: [
        {
          ...HOSPITAL_REGISTRY[3],
          icuBedsAvailable: 0,
        },
      ],
    });
    expect(chestPainRoute.recommended).not.toBeNull();

    const arrestRoute = routeHospitalsForEmergency({
      category: "cardiac_arrest",
      hospitals: [
        {
          ...HOSPITAL_REGISTRY[3],
          icuBedsAvailable: 0,
        },
      ],
    });
    expect(arrestRoute.recommended).toBeNull(); // cardiac_arrest requires ventilator_icu + ICU capacity
  });
});

describe("4. Timeline Separation, Condition Templates, Versioning & Conflict Prevention", () => {
  it("preserves separate Last Known Well vs Symptom Discovery and builds condition-specific handovers", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "goldenhour-v3-"));
    const storePath = path.join(tempDir, "handovers.json");
    try {
      const discoveryIso = new Date(Date.now() - 20 * 60000).toISOString();
      const strokeCase = createHandover(
        {
          id: "gh-lkw-1",
          category: "stroke",
          lastKnownWellTimestamp: null,
          lastKnownWellStatus: "to_be_confirmed",
          symptomDiscoveryTimestamp: discoveryIso,
          timelineSource: "family_reported",
          patientSummary: "72M",
          incidentTranscript: "Slurred speech noticed 20m ago",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-vikram-neuro",
          selectedHospitalName: "Vikram Stroke Center",
          selectedHospitalEtaMinutes: 7,
        },
        storePath
      );

      expect(strokeCase.timeline.lastKnownWellStatus).toBe("to_be_confirmed");
      expect(strokeCase.timeline.lastKnownWellTimestamp).toBeNull();
      expect(strokeCase.conditionHandover.templateType).toBe("STROKE_BRIEF");

      const traumaCase = createHandover(
        {
          id: "gh-trauma-1",
          category: "trauma",
          lastKnownWellTimestamp: discoveryIso,
          lastKnownWellStatus: "confirmed",
          symptomDiscoveryTimestamp: discoveryIso,
          timelineSource: "bystander_witnessed",
          patientSummary: "34M",
          incidentTranscript: "Crash",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-metro-trauma",
          selectedHospitalName: "Metro General Level-1",
          selectedHospitalEtaMinutes: 8,
        },
        storePath
      );
      expect(traumaCase.conditionHandover.templateType).toBe("ATMIST");
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects out-of-order / stale version updates with 409 and deduplicates idempotent retries", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "goldenhour-sync-"));
    const storePath = path.join(tempDir, "handovers.json");
    try {
      const created = createHandover(
        {
          id: "gh-sync-1",
          idempotencyKey: "idem-create-1",
          category: "trauma",
          lastKnownWellTimestamp: new Date().toISOString(),
          lastKnownWellStatus: "confirmed",
          symptomDiscoveryTimestamp: new Date().toISOString(),
          timelineSource: "bystander_witnessed",
          patientSummary: "34M",
          incidentTranscript: "Bleed",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-metro-trauma",
          selectedHospitalName: "Metro General Level-1",
          selectedHospitalEtaMinutes: 8,
        },
        storePath
      );
      expect(created.version).toBe(1);

      // Duplicate idempotent creation returns identical v1 record
      const dupCreate = createHandover(
        {
          id: "gh-sync-1-dup",
          idempotencyKey: "idem-create-1",
          category: "trauma",
          lastKnownWellTimestamp: new Date().toISOString(),
          lastKnownWellStatus: "confirmed",
          symptomDiscoveryTimestamp: new Date().toISOString(),
          timelineSource: "bystander_witnessed",
          patientSummary: "34M",
          incidentTranscript: "Bleed",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-metro-trauma",
          selectedHospitalName: "Metro General Level-1",
          selectedHospitalEtaMinutes: 8,
        },
        storePath
      );
      expect(dupCreate.id).toBe("gh-sync-1");

      // Valid update bumps to v2
      const v2 = updateHandover(
        "gh-sync-1",
        {
          expectedVersion: 1,
          idempotencyKey: "idem-patch-1",
          status: "bay_assigned",
          erAssignedBay: "Trauma Resus Bay 1",
        },
        storePath
      );
      expect(v2.ok).toBe(true);
      if (v2.ok) expect(v2.handover.version).toBe(2);

      // Duplicate patch idempotencyKey does NOT bump to v3
      const v2Dup = updateHandover(
        "gh-sync-1",
        {
          expectedVersion: 1,
          idempotencyKey: "idem-patch-1",
          status: "bay_assigned",
          erAssignedBay: "Trauma Resus Bay 1",
        },
        storePath
      );
      expect(v2Dup.ok).toBe(true);
      if (v2Dup.ok) expect(v2Dup.handover.version).toBe(2);

      // Stale client sending expectedVersion: 1 gets 409 Conflict
      const stale = updateHandover(
        "gh-sync-1",
        {
          expectedVersion: 1,
          medications: matchMedicationsFromText("Aspirin"),
        },
        storePath
      );
      expect(stale.ok).toBe(false);
      if (!stale.ok) {
        expect(stale.code).toBe(409);
        expect(stale.current?.version).toBe(2);
      }
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("handles rerouting & cancellation with access revocation and KV persistence", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "goldenhour-reroute-"));
    const storePath = path.join(tempDir, "handovers.json");
    try {
      const created = createHandover(
        {
          id: "gh-rr-1",
          category: "stroke",
          lastKnownWellTimestamp: null,
          lastKnownWellStatus: "to_be_confirmed",
          symptomDiscoveryTimestamp: new Date().toISOString(),
          timelineSource: "family_reported",
          patientSummary: "72M",
          incidentTranscript: "Slurred speech",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-vikram-neuro",
          selectedHospitalName: "Vikram Stroke Center",
          selectedHospitalEtaMinutes: 7,
        },
        storePath
      );

      const rerouted = rerouteHandover(
        created.id,
        {
          expectedVersion: 1,
          actorRole: "bystander",
          actorId: "bystander:gh-rr-1",
          newHospitalId: "hosp-metro-trauma",
          newHospitalName: "Metro Trauma Level-1",
          newHospitalEtaMinutes: 9,
          reason: "Ambulance redirected",
        },
        storePath
      );
      expect(rerouted.ok).toBe(true);
      if (rerouted.ok) {
        expect(rerouted.handover.status).toBe("rerouted");
        expect(rerouted.handover.revokedHospitalIds).toContain("hosp-vikram-neuro");
        expect(rerouted.handover.auditLog.length).toBe(2);
      }

      const cancelled = cancelHandover(
        created.id,
        {
          expectedVersion: 2,
          actorRole: "bystander",
          actorId: "bystander:gh-rr-1",
          reason: "EMS assumed direct care",
        },
        storePath
      );
      expect(cancelled.ok).toBe(true);
      if (cancelled.ok) {
        expect(cancelled.handover.status).toBe("cancelled");
        expect(cancelled.handover.revokedHospitalIds).toContain("hosp-metro-trauma");
        expect(getHandoverById(created.id, storePath)?.auditLog.length).toBe(3);
      }

      // KV async round-trip verification
      const store = new Map<string, string>();
      const mockKv = {
        async get(k: string) {
          return store.get(k) ?? null;
        },
        async put(k: string, v: string) {
          store.set(k, v);
        },
      };
      const kvCreated = await createHandoverAsync(
        {
          id: "gh-kv-2",
          category: "snakebite",
          lastKnownWellTimestamp: new Date().toISOString(),
          lastKnownWellStatus: "confirmed",
          symptomDiscoveryTimestamp: new Date().toISOString(),
          timelineSource: "bystander_witnessed",
          patientSummary: "41F",
          incidentTranscript: "Snakebite",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-district-tox",
          selectedHospitalName: "District Tox & ICU",
          selectedHospitalEtaMinutes: 60,
        },
        mockKv
      );
      expect(kvCreated.conditionHandover.templateType).toBe("SBAR");
      expect((await listHandoversAsync(mockKv)).length).toBe(1);
      const kvUpdated = await updateHandoverAsync(
        "gh-kv-2",
        { expectedVersion: 1, status: "acknowledged", erAckBy: "Triage RN" },
        mockKv
      );
      expect(kvUpdated.ok).toBe(true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("5. API Integration, Access Control, Revocation & Error Handling", () => {
  it("enforces per-hospital authentication, stand-down notices on revocation, clock-skew tolerance, and rate limits", async () => {
    clearRateLimitBuckets();
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "goldenhour-api-"));
    const prevStoreEnv = process.env.GOLDENHOUR_STORE_PATH;
    process.env.GOLDENHOUR_STORE_PATH = path.join(tempDir, "api-handovers.json");

    try {
      const unauthList = await handoverListGet(
        new Request("http://localhost/api/handover")
      );
      expect(unauthList.status).toBe(401);

      const unauthSse = await eventsGet(
        new Request("http://localhost/api/events")
      );
      expect(unauthSse.status).toBe(401);

      // Per-hospital passcode isolation: Vikram passcode cannot authenticate Metro (401)
      const crossLoginDeny = await authSessionPost(
        new Request("http://localhost/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passcode: "vikram-er-demo",
            hospitalId: "hosp-metro-trauma",
          }),
        })
      );
      expect(crossLoginDeny.status).toBe(401);

      const vikramLoginRes = await authSessionPost(
        new Request("http://localhost/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passcode: "vikram-er-demo",
            hospitalId: "hosp-vikram-neuro",
          }),
        })
      );
      const vikramToken = ((await vikramLoginRes.json()) as { token: string }).token;

      const metroLoginRes = await authSessionPost(
        new Request("http://localhost/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passcode: "metro-er-demo",
            hospitalId: "hosp-metro-trauma",
          }),
        })
      );
      const metroToken = ((await metroLoginRes.json()) as { token: string }).token;

      const createRes = await handoverCreatePost(
        new Request("http://localhost/api/handover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: "gh-api-1",
            category: "stroke",
            lastKnownWellStatus: "to_be_confirmed",
            lastKnownWellTimestamp: null,
            symptomDiscoveryTimestamp: new Date().toISOString(),
            timelineSource: "family_reported",
            patientSummary: "72M",
            incidentTranscript: "Slurred speech",
            completedActions: [],
            medications: [],
            selectedHospitalId: "hosp-vikram-neuro",
            selectedHospitalName: "Vikram Stroke Center",
            selectedHospitalEtaMinutes: 7,
          }),
        })
      );
      expect(createRes.status).toBe(201);
      expect(createRes.headers.get("set-cookie")).toContain("gh_bystander_session=");
      const { bystanderToken } = (await createRes.json()) as {
        bystanderToken: string;
      };

      const metroDeny = await handoverOneGet(
        new Request("http://localhost/api/handover/gh-api-1", {
          headers: { Authorization: `Bearer ${metroToken}` },
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(metroDeny.status).toBe(403);

      const vikramAllow = await handoverOneGet(
        new Request("http://localhost/api/handover/gh-api-1", {
          headers: { Authorization: `Bearer ${vikramToken}` },
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(vikramAllow.status).toBe(200);

      const bystanderBayDeny = await handoverPatch(
        new Request("http://localhost/api/handover/gh-api-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-gh-token": bystanderToken,
          },
          body: JSON.stringify({
            expectedVersion: 1,
            status: "bay_assigned",
            erAssignedBay: "CT Bay 1",
          }),
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(bystanderBayDeny.status).toBe(403);

      const rerouteRes = await handoverReroutePost(
        new Request("http://localhost/api/handover/gh-api-1/reroute", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-gh-token": bystanderToken,
          },
          body: JSON.stringify({
            expectedVersion: 1,
            newHospitalId: "hosp-metro-trauma",
            newHospitalName: "Metro Trauma Level-1",
            newHospitalEtaMinutes: 9,
            reason: "Diverted mid-route",
          }),
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(rerouteRes.status).toBe(200);

      const vikramRevoked = await handoverOneGet(
        new Request("http://localhost/api/handover/gh-api-1", {
          headers: { Authorization: `Bearer ${vikramToken}` },
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(vikramRevoked.status).toBe(403);
      const revokedBody = (await vikramRevoked.json()) as {
        accessRevoked?: boolean;
        redacted?: boolean;
        standDownNotice?: string;
        handover?: unknown;
      };
      expect(revokedBody.accessRevoked).toBe(true);
      expect(revokedBody.redacted).toBe(true);
      expect(revokedBody.standDownNotice).toContain("release any prepped bay");
      expect(revokedBody.handover).toBeUndefined();

      const metroAllowed = await handoverOneGet(
        new Request("http://localhost/api/handover/gh-api-1", {
          headers: { Authorization: `Bearer ${metroToken}` },
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(metroAllowed.status).toBe(200);

      const cancelRes = await handoverCancelPost(
        new Request("http://localhost/api/handover/gh-api-1/cancel", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-gh-token": bystanderToken,
          },
          body: JSON.stringify({
            expectedVersion: 2,
            reason: "EMS transfer complete",
          }),
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(cancelRes.status).toBe(200);

      const metroAfterCancel = await handoverOneGet(
        new Request("http://localhost/api/handover/gh-api-1", {
          headers: { Authorization: `Bearer ${metroToken}` },
        }),
        { params: Promise.resolve({ id: "gh-api-1" }) }
      );
      expect(metroAfterCancel.status).toBe(403);

      const emptyTriage = await triagePost(
        new Request("http://localhost/api/triage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: "" }),
        })
      );
      expect(emptyTriage.status).toBe(400);

      const slightSkewIso = new Date(Date.now() + 2 * 60_000).toISOString();
      const skewOkRes = await handoverCreatePost(
        new Request("http://localhost/api/handover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: "gh-skew-ok",
            category: "stroke",
            lastKnownWellTimestamp: slightSkewIso,
            selectedHospitalId: "hosp-vikram-neuro",
            selectedHospitalName: "Vikram Stroke Center",
          }),
        })
      );
      expect(skewOkRes.status).toBe(201);

      const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const futureLkwRes = await handoverCreatePost(
        new Request("http://localhost/api/handover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: "stroke",
            lastKnownWellTimestamp: futureIso,
            selectedHospitalId: "hosp-vikram-neuro",
            selectedHospitalName: "Vikram Stroke Center",
          }),
        })
      );
      expect(futureLkwRes.status).toBe(400);

      const badFormatLkwRes = await handoverCreatePost(
        new Request("http://localhost/api/handover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: "stroke",
            lastKnownWellTimestamp: "not-a-timestamp",
            selectedHospitalId: "hosp-vikram-neuro",
            selectedHospitalName: "Vikram Stroke Center",
          }),
        })
      );
      expect(badFormatLkwRes.status).toBe(400);

      const expCreate = createHandover(
        {
          id: "gh-expired-1",
          category: "stroke",
          lastKnownWellTimestamp: null,
          lastKnownWellStatus: "to_be_confirmed",
          symptomDiscoveryTimestamp: new Date().toISOString(),
          timelineSource: "family_reported",
          patientSummary: "65F",
          incidentTranscript: "Stroke",
          completedActions: [],
          medications: [],
          selectedHospitalId: "hosp-vikram-neuro",
          selectedHospitalName: "Vikram Stroke Center",
          selectedHospitalEtaMinutes: 7,
        },
        process.env.GOLDENHOUR_STORE_PATH
      );
      const rawStore = JSON.parse(
        fs.readFileSync(process.env.GOLDENHOUR_STORE_PATH!, "utf-8")
      ) as Array<Record<string, unknown>>;
      const expIdx = rawStore.findIndex((r) => r.id === expCreate.id);
      rawStore[expIdx].expiresAt = new Date(Date.now() - 60_000).toISOString();
      fs.writeFileSync(
        process.env.GOLDENHOUR_STORE_PATH!,
        JSON.stringify(rawStore),
        "utf-8"
      );

      const expiredGetRes = await handoverOneGet(
        new Request(`http://localhost/api/handover/${expCreate.id}`, {
          headers: { Authorization: `Bearer ${vikramToken}` },
        }),
        { params: Promise.resolve({ id: expCreate.id }) }
      );
      expect(expiredGetRes.status).toBe(410);

      const prevKey = process.env.GEMINI_API_KEY;
      const origFetch = globalThis.fetch;
      process.env.GEMINI_API_KEY = "test-simulated-key";
      globalThis.fetch = (async () => {
        throw new Error("Simulated ECONNREFUSED network failure");
      }) as typeof fetch;

      try {
        const netFallback = await extractTriageFacts({
          text: "Father has slurred speech and can't lift left arm 20 min ago",
        });
        expect(netFallback.category).toBe("stroke");
        expect(netFallback.aiMode).toBe("offline");
        expect(netFallback.requiresUserConfirmation).toBe(true);

        const scanFallback = await parseMedicationPhotoOrSample({
          imageBase64: "AQID",
          imageMimeType: "image/png",
          textHint: "Eliquis 5mg",
        });
        expect(scanFallback.ocrMethod).toBe("text_hint_fallback");
        expect(
          scanFallback.medications.some((m) => m.genericName === "Apixaban")
        ).toBe(true);
      } finally {
        globalThis.fetch = origFetch;
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = prevKey;
      }

      const hugePayload = await scanMedPost(
        new Request("http://localhost/api/scan-medication", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: "A".repeat(7_000_050),
            imageMimeType: "image/jpeg",
          }),
        })
      );
      expect(hugePayload.status).toBe(413);

      const badMime = await scanMedPost(
        new Request("http://localhost/api/scan-medication", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: "AQID",
            imageMimeType: "application/pdf",
          }),
        })
      );
      expect(badMime.status).toBe(400);

      const arriveCreate = await handoverCreatePost(
        new Request("http://localhost/api/handover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: "gh-arr-1",
            category: "stroke",
            selectedHospitalId: "hosp-vikram-neuro",
            selectedHospitalName: "Vikram Stroke Center",
          }),
        })
      );
      expect(arriveCreate.status).toBe(201);
      const { bystanderToken: arrBystander } = (await arriveCreate.json()) as {
        bystanderToken: string;
      };

      const bystanderArriveDeny = await handoverPatch(
        new Request("http://localhost/api/handover/gh-arr-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-gh-token": arrBystander,
          },
          body: JSON.stringify({ expectedVersion: 1, status: "arrived" }),
        }),
        { params: Promise.resolve({ id: "gh-arr-1" }) }
      );
      expect(bystanderArriveDeny.status).toBe(403);

      const erArriveOk = await handoverPatch(
        new Request("http://localhost/api/handover/gh-arr-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${vikramToken}`,
          },
          body: JSON.stringify({
            expectedVersion: 1,
            status: "arrived",
            erAckBy: "ER Triage Desk",
          }),
        }),
        { params: Promise.resolve({ id: "gh-arr-1" }) }
      );
      expect(erArriveOk.status).toBe(200);
      const arrivedData = (await erArriveOk.json()) as {
        handover: { status: string; auditLog: Array<{ action: string }> };
      };
      expect(arrivedData.handover.status).toBe("arrived");
      expect(arrivedData.handover.auditLog.some((a) => a.action === "patient_arrived")).toBe(
        true
      );

      let hit429 = false;
      for (let i = 0; i < 32; i += 1) {
        const res = await handoverCreatePost(
          new Request("http://localhost/api/handover", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "cf-connecting-ip": "203.0.113.99",
            },
            body: JSON.stringify({
              category: "stroke",
              selectedHospitalId: "hosp-vikram-neuro",
              selectedHospitalName: "Vikram Stroke Center",
            }),
          })
        );
        if (res.status === 429) {
          hit429 = true;
          break;
        }
      }
      expect(hit429).toBe(true);
    } finally {
      clearRateLimitBuckets();
      if (prevStoreEnv === undefined) {
        delete process.env.GOLDENHOUR_STORE_PATH;
      } else {
        process.env.GOLDENHOUR_STORE_PATH = prevStoreEnv;
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
