export type EmergencyCategory =
  | "stroke"
  | "cardiac_arrest"
  | "cardiac_chest_pain"
  | "trauma"
  | "anaphylaxis"
  | "snakebite"
  | "choking"
  | "unresponsive_breathing";

export type AIMode = "gemini" | "offline";

export type HospitalCapability =
  | "ct_stroke_unit"
  | "thrombolysis"
  | "thrombectomy"
  | "cath_lab"
  | "level1_trauma"
  | "surgical_or"
  | "blood_bank"
  | "nicu"
  | "antivenom"
  | "antivenom_monitoring"
  | "ventilator_icu";

export interface ProtocolStep {
  id: string;
  order: number;
  title: string;
  instruction: string;
  voicePrompt: string;
  criticalNote?: string;
}

export interface ProtocolGovernanceMetadata {
  protocolVersion: string;
  approvalStatus: "pending_clinician_review" | "approved" | "withdrawn";
  reviewerIdentity: string | null;
  reviewedAt: string | null;
  withdrawnReason?: string;
  integrityHashNote: string;
  integritySha256?: string;
}

export interface ClinicalProtocol {
  category: EmergencyCategory;
  label: string;
  shortLabel: string;
  urgencyBadge: string;
  targetWindowMinutes: number | null;
  targetWindowLabel: string;
  accentColor: string;
  summaryGuidance: string;
  clinicalDisclaimer: string;
  doNotDo: string[];
  redFlags: string[];
  steps: ProtocolStep[];
  interactiveTool?: "fast_check" | "cpr_metronome" | "bleed_timer";
  requiredCapabilities: HospitalCapability[];
  preferredCapabilities: HospitalCapability[];
  recommendedSpecialistTeam: string;
  defaultBayPrefix: string;
  handoverFormat: "STROKE_BRIEF" | "ATMIST" | "SBAR";
  governance: ProtocolGovernanceMetadata;
}

export interface FastCheckState {
  faceDrooping: boolean | null;
  armWeakness: boolean | null;
  speechDifficulty: boolean | null;
}

export type MedicationProvenance =
  | "sample_card"
  | "quick_chip"
  | "text_hint"
  | "gemini_ocr"
  | "manual_entry"
  | "voice_parsed_unconfirmed"
  | "user_confirmed";

export type LastDoseWindow =
  | "within_4h"
  | "4_to_12h"
  | "12_to_24h"
  | "over_24h"
  | "unknown";

export interface MedicationItem {
  id: string;
  name: string;
  genericName: string;
  drugClass:
    | "anticoagulant"
    | "antiplatelet"
    | "antidiabetic"
    | "antihypertensive"
    | "epinephrine"
    | "allergy"
    | "other";
  dosage?: string;
  lastDoseWindow?: LastDoseWindow;
  source: MedicationProvenance;
  confirmedByUser?: boolean;
}

export interface HazardAlert {
  id: string;
  severity: "CRITICAL" | "HIGH" | "MODERATE";
  medicationName: string;
  genericName: string;
  title: string;
  detail: string;
  erActionRequired: string;
}

export interface SampleMedicationCard {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  rawTextHint: string;
  detectedItems: MedicationItem[];
}

export interface OperationalCapabilityStatus {
  available: boolean;
  operationalStatus: "verified_operational" | "simulated_nominal" | "unavailable" | "unverified";
  specialistAvailable?: boolean;
  detail?: string;
}

export interface HospitalFacility {
  id: string;
  name: string;
  shortName: string;
  facilityType: string;
  address: string;
  lat: number;
  lng: number;
  dataSource: "simulated_demo";
  lastVerifiedAt: string;
  capabilities: HospitalCapability[];
  capabilityDetails?: Partial<Record<HospitalCapability, OperationalCapabilityStatus>>;
  icuBedsAvailable: number;
  acceptingPatients: boolean;
  diversionStatus: "OPEN" | "DIVERTING_ALL" | "DIVERTING_TRAUMA" | "REJECTING_TRANSFERS";
  strokeTier?: "comprehensive_thrombectomy" | "primary_thrombolysis" | "acute_ct_ready" | "none";
  phone: string;
  averagePrepMinutes: number;
}

export interface EvaluatedHospital {
  hospital: HospitalFacility;
  distanceKm: number;
  etaMinutes: number;
  isStaleData: boolean;
  status: "RECOMMENDED" | "CAPABLE_ALTERNATE" | "BYPASSED";
  bypassReasons: string[];
  cautions: string[];
  matchedCapabilities: HospitalCapability[];
  missingRequiredCapabilities: HospitalCapability[];
  tieBreakerNote?: string;
  score: number;
}

export interface RoutingResult {
  category: EmergencyCategory;
  isSimulatedData: true;
  dataNotice: string;
  evaluatedAt: string;
  bystanderLocation: {
    lat: number;
    lng: number;
    label: string;
    source: "preset_demo" | "browser_gps" | "manual";
  };
  requiredCapabilities: HospitalCapability[];
  recommended: EvaluatedHospital | null;
  bypassedCloser: EvaluatedHospital[];
  allEvaluated: EvaluatedHospital[];
  noSuitableHospitalGuidance?: string;
}

export interface TriageExtraction {
  category: EmergencyCategory;
  confidence: number;
  onsetMinutesAgo: number | null;
  patientAgeApprox: string;
  patientSex: string;
  symptoms: string[];
  consciousness: "alert" | "confused" | "unresponsive" | "unknown";
  breathing: "normal" | "labored" | "absent" | "unknown";
  medicationsMentioned: string[];
  allergiesMentioned: string[];
  fastFindings?: Partial<FastCheckState>;
  summary: string;
  aiMode: AIMode;
  requiresUserConfirmation: boolean;
}

export interface CompletedActionLog {
  stepId: string;
  title: string;
  completedAt: string;
}

export type HandoverStatus =
  | "generated"
  | "transmitted"
  | "received"
  | "acknowledged"
  | "specialist_alerted"
  | "bay_assigned"
  | "arrived"
  | "rerouted"
  | "cancelled";

export type TimelineSource =
  | "bystander_witnessed"
  | "family_reported"
  | "unknown_to_be_confirmed";

export interface TimelineRecord {
  lastKnownWellTimestamp: string | null;
  lastKnownWellStatus: "confirmed" | "to_be_confirmed" | "unknown";
  symptomDiscoveryTimestamp: string;
  timelineSource: TimelineSource;
}

export interface VitalSignsSummary {
  consciousness: string;
  breathing: string;
  pulseReported?: string;
}

export interface ConditionHandoverView {
  templateType: "STROKE_BRIEF" | "ATMIST" | "SBAR";
  templateLabel: string;
  sections: Array<{
    heading: string;
    value: string;
  }>;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actorRole: "bystander" | "er_staff" | "system";
  actorId: string;
  action:
    | "handover_created"
    | "handover_updated"
    | "er_received"
    | "er_acknowledged"
    | "bay_assigned"
    | "specialist_alerted"
    | "patient_arrived"
    | "handover_rerouted"
    | "handover_cancelled"
    | "access_revoked"
    | "conflict_rejected";
  versionAfter: number;
  details: string;
}

export interface HandoverRecord {
  id: string;
  version: number;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  status: HandoverStatus;
  category: EmergencyCategory;
  categoryLabel: string;
  timeline: TimelineRecord;
  onsetTimestamp: string;
  targetWindowMinutes: number | null;
  patientSummary: string;
  incidentTranscript: string;
  vitals: VitalSignsSummary;
  fastCheck?: FastCheckState;
  completedActions: CompletedActionLog[];
  doNotDoWarnings: string[];
  medications: MedicationItem[];
  medicationConflictNote?: string;
  hazards: HazardAlert[];
  selectedHospitalId: string;
  selectedHospitalName: string;
  selectedHospitalEtaMinutes: number;
  revokedHospitalIds: string[];
  bypassedHospitalSummary: string | null;
  conditionHandover: ConditionHandoverView;
  erAssignedBay?: string;
  erSpecialistTeamAlerted?: string;
  erAckBy?: string;
  erNotes?: string;
  erUpdatedAt?: string;
  cancellationReason?: string;
  auditLog: AuditEvent[];
}

export interface DemoScenario {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  category: EmergencyCategory;
  incidentText: string;
  discoveryMinutesAgo: number;
  lastKnownWellMinutesAgo: number | null;
  lastKnownWellStatus: TimelineRecord["lastKnownWellStatus"];
  timelineSource: TimelineSource;
  location: {
    lat: number;
    lng: number;
    label: string;
  };
  sampleMedCardId: string;
  fastCheck?: FastCheckState;
  preCompletedStepCount: number;
}
