import {
  LAST_DOSE_LABELS,
  evaluateMedicationHazards,
  reconcileMedications,
} from "./medications";
import { CLINICAL_PROTOCOLS } from "./protocols";
import type {
  AuditEvent,
  CompletedActionLog,
  ConditionHandoverView,
  EmergencyCategory,
  FastCheckState,
  HandoverRecord,
  HandoverStatus,
  MedicationItem,
  TimelineRecord,
  TimelineSource,
  VitalSignsSummary,
} from "./types";

const DEMO_RETENTION_HOURS = 24;

export interface CreateHandoverInput {
  id?: string;
  idempotencyKey?: string;
  category: EmergencyCategory;
  lastKnownWellTimestamp: string | null;
  lastKnownWellStatus: TimelineRecord["lastKnownWellStatus"];
  symptomDiscoveryTimestamp: string;
  timelineSource: TimelineSource;
  patientSummary: string;
  incidentTranscript: string;
  symptoms?: string[];
  vitals?: VitalSignsSummary;
  fastCheck?: FastCheckState;
  completedActions: CompletedActionLog[];
  medications: MedicationItem[];
  selectedHospitalId: string;
  selectedHospitalName: string;
  selectedHospitalEtaMinutes: number;
  bypassedHospitalSummary?: string | null;
  actorId?: string;
}

export interface UpdateHandoverPatch {
  expectedVersion?: number;
  idempotencyKey?: string;
  actorRole?: AuditEvent["actorRole"];
  actorId?: string;
  status?: HandoverStatus;
  timeline?: Partial<TimelineRecord>;
  vitals?: Partial<VitalSignsSummary>;
  fastCheck?: FastCheckState;
  erAssignedBay?: string;
  erSpecialistTeamAlerted?: string;
  erAckBy?: string;
  erNotes?: string;
  completedActions?: CompletedActionLog[];
  medications?: MedicationItem[];
  selectedHospitalId?: string;
  selectedHospitalName?: string;
  selectedHospitalEtaMinutes?: number;
}

export interface RerouteHandoverInput {
  expectedVersion?: number;
  idempotencyKey?: string;
  actorRole: AuditEvent["actorRole"];
  actorId: string;
  newHospitalId: string;
  newHospitalName: string;
  newHospitalEtaMinutes: number;
  reason: string;
}

export interface CancelHandoverInput {
  expectedVersion?: number;
  idempotencyKey?: string;
  actorRole: AuditEvent["actorRole"];
  actorId: string;
  reason: string;
}

export function buildConditionHandover(params: {
  category: EmergencyCategory;
  timeline: TimelineRecord;
  patientSummary: string;
  symptoms?: string[];
  vitals: VitalSignsSummary;
  fastCheck?: FastCheckState;
  completedActions: CompletedActionLog[];
  medications: MedicationItem[];
}): ConditionHandoverView {
  const protocol = CLINICAL_PROTOCOLS[params.category];
  const discoveryDate = new Date(params.timeline.symptomDiscoveryTimestamp);
  const discoveryText = Number.isFinite(discoveryDate.getTime())
    ? `${discoveryDate.toISOString()} (${Math.max(
        0,
        Math.round((Date.now() - discoveryDate.getTime()) / 60000)
      )} min ago)`
    : params.timeline.symptomDiscoveryTimestamp;

  const lkwText =
    params.timeline.lastKnownWellStatus === "confirmed" &&
    params.timeline.lastKnownWellTimestamp
      ? `${params.timeline.lastKnownWellTimestamp} (Confirmed; source: ${params.timeline.timelineSource})`
      : params.timeline.lastKnownWellStatus === "to_be_confirmed"
        ? `To be confirmed (Source: ${params.timeline.timelineSource})`
        : "Unknown";

  const fastParts: string[] = [];
  if (params.fastCheck?.faceDrooping === true) fastParts.push("Face droop (+)");
  if (params.fastCheck?.faceDrooping === false) fastParts.push("Face droop (-)");
  if (params.fastCheck?.armWeakness === true) fastParts.push("Arm weakness (+)");
  if (params.fastCheck?.armWeakness === false) fastParts.push("Arm weakness (-)");
  if (params.fastCheck?.speechDifficulty === true) fastParts.push("Speech slurred (+)");
  if (params.fastCheck?.speechDifficulty === false) fastParts.push("Speech slurred (-)");

  const medSummary =
    params.medications.length > 0
      ? params.medications
          .map((m) => {
            const dose = m.lastDoseWindow
              ? ` [${LAST_DOSE_LABELS[m.lastDoseWindow]}]`
              : "";
            const conf = m.confirmedByUser ? "confirmed" : m.source;
            return `${m.name}${dose} (${conf})`;
          })
          .join("; ")
      : "None reported";

  const actionsSummary =
    params.completedActions.length > 0
      ? params.completedActions.map((a) => a.title).join("; ")
      : "Pre-arrival guidance initiated";

  const vitalsText = [
    `Consciousness: ${params.vitals.consciousness}`,
    `Breathing: ${params.vitals.breathing}`,
    params.vitals.pulseReported ? `Pulse: ${params.vitals.pulseReported}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  const symptomsText =
    params.symptoms && params.symptoms.length > 0
      ? params.symptoms.join(", ")
      : protocol.label;

  if (protocol.handoverFormat === "STROKE_BRIEF") {
    return {
      templateType: "STROKE_BRIEF",
      templateLabel: "Acute Stroke Pre-Arrival Brief",
      sections: [
        { heading: "Patient Context", value: params.patientSummary },
        { heading: "Last Known Well (LKW)", value: lkwText },
        { heading: "Symptom Discovery", value: discoveryText },
        {
          heading: "F-A-S-T Observations",
          value: fastParts.length > 0 ? fastParts.join(" • ") : symptomsText,
        },
        { heading: "Medications & Anticoagulants", value: medSummary },
        { heading: "Vitals & Airway", value: vitalsText },
        { heading: "Pre-Arrival Steps Logged", value: actionsSummary },
      ],
    };
  }

  if (protocol.handoverFormat === "ATMIST") {
    return {
      templateType: "ATMIST",
      templateLabel: "Trauma ATMIST Handover",
      sections: [
        { heading: "A — Age / Demographics", value: params.patientSummary },
        {
          heading: "T — Time of Injury / Discovery",
          value: `Discovered: ${discoveryText} | LKW: ${lkwText}`,
        },
        { heading: "M — Mechanism", value: protocol.label },
        { heading: "I — Injuries / Findings", value: symptomsText },
        { heading: "S — Signs / Vitals", value: vitalsText },
        {
          heading: "T — Treatments & Meds/Allergies",
          value: `Actions: ${actionsSummary} | Meds/Allergies: ${medSummary}`,
        },
      ],
    };
  }

  return {
    templateType: "SBAR",
    templateLabel: `${protocol.shortLabel} SBAR Handover`,
    sections: [
      {
        heading: "S — Situation",
        value: `${protocol.label} • ${params.patientSummary} • ${symptomsText}`,
      },
      {
        heading: "B — Background & Timeline",
        value: `Discovered: ${discoveryText} | LKW: ${lkwText} | Meds/Allergies: ${medSummary}`,
      },
      { heading: "A — Assessment / Vitals", value: vitalsText },
      {
        heading: "R — Actions & Clinician Review",
        value: `Bystander steps: ${actionsSummary}. Requesting prompt clinical evaluation.`,
      },
    ],
  };
}

export function validateTimelineTimestamps(params: {
  lastKnownWellTimestamp?: string | null;
  symptomDiscoveryTimestamp?: string;
}): { valid: true } | { valid: false; error: string } {
  // Allow +/- 5 minutes client clock-skew tolerance so mobile drift never blocks genuine intake
  const maxAllowedFutureMs = Date.now() + 5 * 60_000;
  if (
    params.lastKnownWellTimestamp !== undefined &&
    params.lastKnownWellTimestamp !== null
  ) {
    const lkwMs = Date.parse(params.lastKnownWellTimestamp);
    if (!Number.isFinite(lkwMs)) {
      return {
        valid: false,
        error: "Invalid Last Known Well timestamp format (expected ISO-8601).",
      };
    }
    if (lkwMs > maxAllowedFutureMs) {
      return {
        valid: false,
        error: "Last Known Well timestamp cannot exceed server clock by more than 5 minutes.",
      };
    }
  }

  if (params.symptomDiscoveryTimestamp !== undefined) {
    const discMs = Date.parse(params.symptomDiscoveryTimestamp);
    if (!Number.isFinite(discMs)) {
      return {
        valid: false,
        error: "Invalid symptom discovery timestamp format (expected ISO-8601).",
      };
    }
    if (discMs > maxAllowedFutureMs) {
      return {
        valid: false,
        error: "Symptom discovery timestamp cannot exceed server clock by more than 5 minutes.",
      };
    }
  }

  return { valid: true };
}

export function buildNewHandoverRecord(input: CreateHandoverInput): HandoverRecord {
  const protocol = CLINICAL_PROTOCOLS[input.category];
  const now = new Date().toISOString();
  const expiresAt = new Date(
    Date.now() + DEMO_RETENTION_HOURS * 60 * 60 * 1000
  ).toISOString();

  const timeline: TimelineRecord = {
    lastKnownWellTimestamp: input.lastKnownWellTimestamp,
    lastKnownWellStatus: input.lastKnownWellStatus,
    symptomDiscoveryTimestamp: input.symptomDiscoveryTimestamp || now,
    timelineSource: input.timelineSource || "family_reported",
  };

  const vitals: VitalSignsSummary = input.vitals ?? {
    consciousness: "unknown",
    breathing: "unknown",
  };

  const hazards = evaluateMedicationHazards(input.category, input.medications);
  const id =
    input.id || `gh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const initialAudit: AuditEvent = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorRole: "bystander",
    actorId: input.actorId || "bystander-client",
    action: "handover_created",
    versionAfter: 1,
    details: `Handover generated & transmitted to ${input.selectedHospitalName} (Protocol ${protocol.governance.protocolVersion}).`,
  };

  return {
    id,
    version: 1,
    idempotencyKey: input.idempotencyKey,
    createdAt: now,
    updatedAt: now,
    expiresAt,
    status: "transmitted",
    category: input.category,
    categoryLabel: protocol.label,
    timeline,
    onsetTimestamp:
      timeline.lastKnownWellTimestamp || timeline.symptomDiscoveryTimestamp,
    targetWindowMinutes: protocol.targetWindowMinutes,
    patientSummary: input.patientSummary,
    incidentTranscript: input.incidentTranscript,
    vitals,
    fastCheck: input.fastCheck,
    completedActions: input.completedActions,
    doNotDoWarnings: protocol.doNotDo,
    medications: input.medications,
    hazards,
    selectedHospitalId: input.selectedHospitalId,
    selectedHospitalName: input.selectedHospitalName,
    selectedHospitalEtaMinutes: input.selectedHospitalEtaMinutes,
    revokedHospitalIds: [],
    bypassedHospitalSummary: input.bypassedHospitalSummary ?? null,
    conditionHandover: buildConditionHandover({
      category: input.category,
      timeline,
      patientSummary: input.patientSummary,
      symptoms: input.symptoms,
      vitals,
      fastCheck: input.fastCheck,
      completedActions: input.completedActions,
      medications: input.medications,
    }),
    auditLog: [initialAudit],
  };
}

export type MutationOutcome =
  | { ok: true; handover: HandoverRecord; deduplicated?: boolean }
  | { ok: false; code: 404 | 409 | 410; error: string; current?: HandoverRecord };

export function applyHandoverPatch(
  prev: HandoverRecord,
  patch: UpdateHandoverPatch
): MutationOutcome {
  if (Date.now() > Date.parse(prev.expiresAt)) {
    return { ok: false, code: 410, error: "Handover has expired.", current: prev };
  }

  if (
    patch.idempotencyKey &&
    prev.auditLog.some((a) => a.id === `idem:${patch.idempotencyKey}`)
  ) {
    return { ok: true, handover: prev, deduplicated: true };
  }

  if (
    typeof patch.expectedVersion === "number" &&
    patch.expectedVersion !== prev.version
  ) {
    return {
      ok: false,
      code: 409,
      error: `Version conflict: expected v${patch.expectedVersion}, server is at v${prev.version}. Reconcile with latest server state before retrying.`,
      current: prev,
    };
  }

  const now = new Date().toISOString();
  const nextVersion = prev.version + 1;

  const medReconciled = patch.medications
    ? reconcileMedications(prev.medications, patch.medications)
    : { merged: prev.medications, conflictNote: prev.medicationConflictNote };

  const nextMeds = medReconciled.merged;
  const nextHazards = patch.medications
    ? evaluateMedicationHazards(prev.category, nextMeds)
    : prev.hazards;

  const nextTimeline: TimelineRecord = patch.timeline
    ? { ...prev.timeline, ...patch.timeline }
    : prev.timeline;

  const nextVitals: VitalSignsSummary = patch.vitals
    ? { ...prev.vitals, ...patch.vitals }
    : prev.vitals;

  const nextActions = patch.completedActions ?? prev.completedActions;
  const nextFast = patch.fastCheck ?? prev.fastCheck;

  const auditAction: AuditEvent["action"] =
    patch.status === "arrived"
      ? "patient_arrived"
      : patch.status === "bay_assigned"
        ? "bay_assigned"
        : patch.status === "specialist_alerted"
          ? "specialist_alerted"
          : patch.status === "acknowledged"
            ? "er_acknowledged"
            : patch.status === "received"
              ? "er_received"
              : "handover_updated";

  const detailParts = [
    patch.status ? `Status -> ${patch.status}` : null,
    patch.erAssignedBay ? `Bay -> ${patch.erAssignedBay}` : null,
    patch.erSpecialistTeamAlerted
      ? `Team -> ${patch.erSpecialistTeamAlerted}`
      : null,
    patch.erNotes ? "ER notes updated" : null,
    patch.medications ? `Medications updated (${nextMeds.length})` : null,
    medReconciled.conflictNote ? `Conflict noted: ${medReconciled.conflictNote}` : null,
  ].filter(Boolean);

  const newAudit: AuditEvent = {
    id: patch.idempotencyKey
      ? `idem:${patch.idempotencyKey}`
      : `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorRole: patch.actorRole || "system",
    actorId: patch.actorId || "client",
    action: auditAction,
    versionAfter: nextVersion,
    details: detailParts.join(" | ") || "Handover updated",
  };

  const isErMutation =
    patch.actorRole === "er_staff" ||
    Boolean(
      patch.status === "received" ||
        patch.status === "acknowledged" ||
        patch.status === "bay_assigned" ||
        patch.status === "specialist_alerted" ||
        patch.erAssignedBay ||
        patch.erSpecialistTeamAlerted ||
        patch.erNotes
    );

  const updated: HandoverRecord = {
    ...prev,
    version: nextVersion,
    updatedAt: now,
    status: patch.status ?? prev.status,
    timeline: nextTimeline,
    onsetTimestamp:
      nextTimeline.lastKnownWellTimestamp || nextTimeline.symptomDiscoveryTimestamp,
    vitals: nextVitals,
    fastCheck: nextFast,
    completedActions: nextActions,
    medications: nextMeds,
    medicationConflictNote:
      medReconciled.conflictNote ?? prev.medicationConflictNote,
    hazards: nextHazards,
    erAssignedBay: patch.erAssignedBay ?? prev.erAssignedBay,
    erSpecialistTeamAlerted:
      patch.erSpecialistTeamAlerted ?? prev.erSpecialistTeamAlerted,
    erAckBy: patch.erAckBy ?? prev.erAckBy,
    erNotes: patch.erNotes ?? prev.erNotes,
    erUpdatedAt: isErMutation ? now : prev.erUpdatedAt,
    conditionHandover: buildConditionHandover({
      category: prev.category,
      timeline: nextTimeline,
      patientSummary: prev.patientSummary,
      vitals: nextVitals,
      fastCheck: nextFast,
      completedActions: nextActions,
      medications: nextMeds,
    }),
    auditLog: [...prev.auditLog, newAudit],
  };

  return { ok: true, handover: updated };
}

export function applyHandoverReroute(
  prev: HandoverRecord,
  input: RerouteHandoverInput
): MutationOutcome {
  if (Date.now() > Date.parse(prev.expiresAt)) {
    return { ok: false, code: 410, error: "Handover has expired.", current: prev };
  }
  if (
    typeof input.expectedVersion === "number" &&
    input.expectedVersion !== prev.version
  ) {
    return {
      ok: false,
      code: 409,
      error: `Version conflict on reroute: expected v${input.expectedVersion}, server is at v${prev.version}.`,
      current: prev,
    };
  }

  const now = new Date().toISOString();
  const nextVersion = prev.version + 1;
  const previousHospitalId = prev.selectedHospitalId;
  const revoked =
    previousHospitalId !== input.newHospitalId
      ? Array.from(new Set([...prev.revokedHospitalIds, previousHospitalId]))
      : prev.revokedHospitalIds;

  const rerouteAudit: AuditEvent = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorRole: input.actorRole,
    actorId: input.actorId,
    action: "handover_rerouted",
    versionAfter: nextVersion,
    details: `Rerouted from ${prev.selectedHospitalName} (${previousHospitalId}) to ${input.newHospitalName} (${input.newHospitalId}). Reason: ${input.reason}. Previous hospital access revoked.`,
  };

  const updated: HandoverRecord = {
    ...prev,
    version: nextVersion,
    updatedAt: now,
    status: "rerouted",
    selectedHospitalId: input.newHospitalId,
    selectedHospitalName: input.newHospitalName,
    selectedHospitalEtaMinutes: input.newHospitalEtaMinutes,
    revokedHospitalIds: revoked,
    erAssignedBay: undefined,
    erSpecialistTeamAlerted: undefined,
    erAckBy: undefined,
    auditLog: [...prev.auditLog, rerouteAudit],
  };

  return { ok: true, handover: updated };
}

export function applyHandoverCancel(
  prev: HandoverRecord,
  input: CancelHandoverInput
): MutationOutcome {
  if (Date.now() > Date.parse(prev.expiresAt)) {
    return { ok: false, code: 410, error: "Handover has expired.", current: prev };
  }
  if (
    typeof input.expectedVersion === "number" &&
    input.expectedVersion !== prev.version
  ) {
    return {
      ok: false,
      code: 409,
      error: `Version conflict on cancel: expected v${input.expectedVersion}, server is at v${prev.version}.`,
      current: prev,
    };
  }

  const now = new Date().toISOString();
  const nextVersion = prev.version + 1;
  const revoked = Array.from(
    new Set([...prev.revokedHospitalIds, prev.selectedHospitalId])
  );

  const cancelAudit: AuditEvent = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorRole: input.actorRole,
    actorId: input.actorId,
    action: "handover_cancelled",
    versionAfter: nextVersion,
    details: `Handover cancelled (${input.reason}). Access revoked for ${prev.selectedHospitalName}.`,
  };

  const updated: HandoverRecord = {
    ...prev,
    version: nextVersion,
    updatedAt: now,
    status: "cancelled",
    revokedHospitalIds: revoked,
    cancellationReason: input.reason,
    auditLog: [...prev.auditLog, cancelAudit],
  };

  return { ok: true, handover: updated };
}
