export type EmergencyCategory =
  | "stroke"
  | "cardiac"
  | "trauma"
  | "anaphylaxis"
  | "snakebite"
  | "choking";

export type AIMode = "gemini" | "offline";

export type HospitalCapability =
  | "ct_stroke_unit"
  | "thrombolysis"
  | "cath_lab"
  | "level1_trauma"
  | "blood_bank"
  | "nicu"
  | "antivenom"
  | "ventilator_icu";

export interface ProtocolStep {
  id: string;
  order: number;
  title: string;
  instruction: string;
  voicePrompt: string;
  criticalNote?: string;
}

export interface ClinicalProtocol {
  category: EmergencyCategory;
  label: string;
  shortLabel: string;
  urgencyBadge: string;
  goldenWindowMinutes: number;
  goldenWindowLabel: string;
  accentColor: string;
  summaryGuidance: string;
  doNotDo: string[];
  redFlags: string[];
  steps: ProtocolStep[];
  interactiveTool?: "fast_check" | "cpr_metronome" | "bleed_timer";
  requiredCapabilities: HospitalCapability[];
  preferredCapabilities: HospitalCapability[];
  recommendedSpecialistTeam: string;
  defaultBayPrefix: string;
}

export interface FastCheckState {
  faceDrooping: boolean | null;
  armWeakness: boolean | null;
  speechDifficulty: boolean | null;
}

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
  source: "scan" | "sample_card" | "voice_text" | "manual";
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

export interface HospitalFacility {
  id: string;
  name: string;
  shortName: string;
  facilityType: string;
  address: string;
  lat: number;
  lng: number;
  capabilities: HospitalCapability[];
  icuBedsAvailable: number;
  diversionStatus: "OPEN" | "DIVERTING_ALL" | "DIVERTING_TRAUMA";
  phone: string;
  averagePrepMinutes: number;
}

export interface EvaluatedHospital {
  hospital: HospitalFacility;
  distanceKm: number;
  etaMinutes: number;
  status: "RECOMMENDED" | "CAPABLE_ALTERNATE" | "BYPASSED";
  bypassReasons: string[];
  matchedCapabilities: HospitalCapability[];
  missingRequiredCapabilities: HospitalCapability[];
  score: number;
}

export interface RoutingResult {
  category: EmergencyCategory;
  bystanderLocation: {
    lat: number;
    lng: number;
    label: string;
  };
  requiredCapabilities: HospitalCapability[];
  recommended: EvaluatedHospital | null;
  bypassedCloser: EvaluatedHospital[];
  allEvaluated: EvaluatedHospital[];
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
}

export interface CompletedActionLog {
  stepId: string;
  title: string;
  completedAt: string;
}

export type HandoverStatus =
  | "transmitted"
  | "acknowledged"
  | "specialist_alerted"
  | "bay_assigned";

export interface AtmistBrief {
  ageSex: string;
  timeOfOnset: string;
  goldenWindowRemaining: string;
  mechanismOrCategory: string;
  injuriesOrSymptoms: string[];
  signsSummary: string;
  treatmentCompleted: string[];
}

export interface HandoverRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: HandoverStatus;
  category: EmergencyCategory;
  categoryLabel: string;
  onsetTimestamp: string;
  goldenWindowMinutes: number;
  patientSummary: string;
  incidentTranscript: string;
  fastCheck?: FastCheckState;
  completedActions: CompletedActionLog[];
  doNotDoWarnings: string[];
  medications: MedicationItem[];
  hazards: HazardAlert[];
  selectedHospitalId: string;
  selectedHospitalName: string;
  selectedHospitalEtaMinutes: number;
  bypassedHospitalSummary: string | null;
  atmist: AtmistBrief;
  erAssignedBay?: string;
  erSpecialistTeamAlerted?: string;
  erAckBy?: string;
  erNotes?: string;
  erUpdatedAt?: string;
}

export interface DemoScenario {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  category: EmergencyCategory;
  incidentText: string;
  onsetMinutesAgo: number;
  location: {
    lat: number;
    lng: number;
    label: string;
  };
  sampleMedCardId: string;
  fastCheck?: FastCheckState;
  preCompletedStepCount: number;
}
