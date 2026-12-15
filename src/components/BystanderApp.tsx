"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Ambulance,
  ArrowRight,
  Bandage,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Flame,
  HeartPulse,
  LocateFixed,
  MapPin,
  Mic,
  MicOff,
  PauseCircle,
  PhoneCall,
  Pill,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
  Wind,
  XCircle,
} from "lucide-react";
import { CprMetronome } from "./CprMetronome";
import { RoutingMap } from "./RoutingMap";
import { buildConditionHandover } from "@/lib/handover-logic";
import { HOSPITAL_REGISTRY } from "@/lib/hospitals";
import {
  LAST_DOSE_LABELS,
  SAMPLE_MEDICATION_CARDS,
  createCustomMedicationItem,
  evaluateMedicationHazards,
  reconcileMedications,
} from "@/lib/medications";
import { CAPABILITY_LABELS, CLINICAL_PROTOCOLS } from "@/lib/protocols";
import { routeHospitalsForEmergency } from "@/lib/routing";
import { DEMO_SCENARIOS } from "@/lib/scenarios";
import type {
  AIMode,
  CompletedActionLog,
  DemoScenario,
  EmergencyCategory,
  EvaluatedHospital,
  FastCheckState,
  HandoverRecord,
  LastDoseWindow,
  MedicationItem,
  RoutingResult,
  TimelineRecord,
  TimelineSource,
  TriageExtraction,
} from "@/lib/types";

interface BystanderAppProps {
  initialAiMode: AIMode;
  initialTimestampMs: number;
  embedded?: boolean;
  initialScenario?: DemoScenario | null;
  onHandoverCreated?: (handover: HandoverRecord, bystanderToken: string) => void;
}

const CATEGORY_CARDS: Array<{
  category: EmergencyCategory;
  title: string;
  sub: string;
  icon: typeof Brain;
  ring: string;
}> = [
  {
    category: "stroke",
    title: "Suspected Stroke",
    sub: "FAST Check • LKW vs Discovery",
    icon: Brain,
    ring: "border-amber-500/40 hover:border-amber-400",
  },
  {
    category: "cardiac_arrest",
    title: "Cardiac Arrest (CPR)",
    sub: "Unresponsive & Not Breathing",
    icon: HeartPulse,
    ring: "border-rose-500/50 hover:border-rose-400",
  },
  {
    category: "cardiac_chest_pain",
    title: "Chest Pain (Awake)",
    sub: "Still Rest • Cath Lab Routing",
    icon: HeartPulse,
    ring: "border-pink-500/40 hover:border-pink-400",
  },
  {
    category: "trauma",
    title: "Severe Bleeding / Trauma",
    sub: "Direct Pressure • Surgical OR",
    icon: Bandage,
    ring: "border-orange-500/40 hover:border-orange-400",
  },
  {
    category: "anaphylaxis",
    title: "Severe Allergy",
    sub: "Anaphylaxis • Airway / EpiPen",
    icon: Flame,
    ring: "border-fuchsia-500/40 hover:border-fuchsia-400",
  },
  {
    category: "snakebite",
    title: "Snakebite / Venom",
    sub: "WHO Splint • Antivenom Check",
    icon: ShieldAlert,
    ring: "border-emerald-500/40 hover:border-emerald-400",
  },
  {
    category: "choking",
    title: "Choking (Conscious)",
    sub: "5 Back Blows • 5 Thrusts",
    icon: Wind,
    ring: "border-sky-500/40 hover:border-sky-400",
  },
  {
    category: "unresponsive_breathing",
    title: "Unresponsive (Breathing)",
    sub: "Recovery Position • No CPR",
    icon: PauseCircle,
    ring: "border-purple-500/40 hover:border-purple-400",
  },
];

const SPEECH_LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "ta-IN", label: "Tamil (தமிழ்)" },
  { code: "te-IN", label: "Telugu (తెలుగు)" },
  { code: "bn-IN", label: "Bengali (বাংলা)" },
  { code: "mr-IN", label: "Marathi (मराठी)" },
  { code: "en-US", label: "English (US)" },
] as const;

const SIMULATED_LOCATION_PRESETS = [
  {
    id: "bengaluru_central",
    label: "Central Bengaluru Demo Sector (Simulated)",
    lat: 12.9716,
    lng: 77.5946,
  },
  {
    id: "ring_road",
    label: "Ring Road Expressway KM 14 (Simulated)",
    lat: 12.968,
    lng: 77.601,
  },
  {
    id: "devanahalli_rural",
    label: "Devanahalli Rural Trailhead (Simulated ~27 km)",
    lat: 13.275,
    lng: 77.72,
  },
  {
    id: "indiranagar_hub",
    label: "Indiranagar East Sector (Simulated)",
    lat: 12.978,
    lng: 77.641,
  },
] as const;

function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function BystanderApp({
  initialAiMode,
  initialTimestampMs,
  embedded = false,
  initialScenario = null,
  onHandoverCreated,
}: BystanderAppProps) {
  const [category, setCategory] = useState<EmergencyCategory>(
    () => initialScenario?.category ?? "stroke"
  );
  const [incidentText, setIncidentText] = useState(
    () => initialScenario?.incidentText ?? ""
  );
  const [discoveryTimestamp, setDiscoveryTimestamp] = useState<string>(() =>
    new Date(
      initialTimestampMs - (initialScenario?.discoveryMinutesAgo ?? 0) * 60 * 1000
    ).toISOString()
  );
  const [lastKnownWellStatus, setLastKnownWellStatus] = useState<
    TimelineRecord["lastKnownWellStatus"]
  >(() => initialScenario?.lastKnownWellStatus ?? "to_be_confirmed");
  const [lastKnownWellTimestamp, setLastKnownWellTimestamp] = useState<string | null>(
    () =>
      initialScenario?.lastKnownWellMinutesAgo !== null &&
      initialScenario?.lastKnownWellMinutesAgo !== undefined
        ? new Date(
            initialTimestampMs -
              initialScenario.lastKnownWellMinutesAgo * 60 * 1000
          ).toISOString()
        : null
  );
  const [timelineSource, setTimelineSource] = useState<TimelineSource>(
    () => initialScenario?.timelineSource ?? "family_reported"
  );
  const [nowMs, setNowMs] = useState<number>(initialTimestampMs);
  const [patientSummary, setPatientSummary] = useState(() =>
    initialScenario ? "Reported Adult" : "Adult (details unconfirmed)"
  );
  const [symptoms, setSymptoms] = useState<string[]>(() =>
    initialScenario ? [] : []
  );
  const [consciousness, setConsciousness] = useState<string>("unknown");
  const [breathing, setBreathing] = useState<string>("unknown");
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    summary: string;
    category: EmergencyCategory;
  } | null>(null);

  const [location, setLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
    source: "preset_demo" | "browser_gps" | "manual";
  }>(() => ({
    lat: initialScenario?.location.lat ?? 12.9716,
    lng: initialScenario?.location.lng ?? 77.5946,
    label:
      initialScenario?.location.label ??
      "Central Bengaluru Demo Sector (Simulated)",
    source: "preset_demo",
  }));
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [completedActions, setCompletedActions] = useState<CompletedActionLog[]>(
    () => {
      if (!initialScenario) return [];
      const proto = CLINICAL_PROTOCOLS[initialScenario.category];
      const nowIso = new Date(initialTimestampMs).toISOString();
      return proto.steps
        .slice(0, initialScenario.preCompletedStepCount)
        .map((s) => ({
          stepId: s.id,
          title: s.title,
          completedAt: nowIso,
        }));
    }
  );
  const [fastCheck, setFastCheck] = useState<FastCheckState>(
    () =>
      initialScenario?.fastCheck ?? {
        faceDrooping: null,
        armWeakness: null,
        speechDifficulty: null,
      }
  );

  const [medications, setMedications] = useState<MedicationItem[]>(() => {
    if (!initialScenario) return [];
    const card = SAMPLE_MEDICATION_CARDS.find(
      (c) => c.id === initialScenario.sampleMedCardId
    );
    return card ? card.detectedItems : [];
  });
  const [customMedInput, setCustomMedInput] = useState("");
  const [customDoseWindow, setCustomDoseWindow] =
    useState<LastDoseWindow>("unknown");
  const [medConflictNote, setMedConflictNote] = useState<string | null>(null);
  const [scanStatusText, setScanStatusText] = useState<string | null>(() => {
    if (!initialScenario) return null;
    const card = SAMPLE_MEDICATION_CARDS.find(
      (c) => c.id === initialScenario.sampleMedCardId
    );
    return card ? `Loaded sample card: ${card.label}` : null;
  });

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isScanningMed, setIsScanningMed] = useState(false);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [aiMode, setAiMode] = useState<AIMode>(initialAiMode);

  const [isListening, setIsListening] = useState(false);
  const [speechLang, setSpeechLang] = useState<string>("en-IN");
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [readAloudEnabled, setReadAloudEnabled] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [showTriageDoorCard, setShowTriageDoorCard] = useState(false);

  const [routing, setRouting] = useState<RoutingResult>(() =>
    routeHospitalsForEmergency({
      category: initialScenario?.category ?? "stroke",
      lat: initialScenario?.location.lat ?? 12.9716,
      lng: initialScenario?.location.lng ?? 77.5946,
      locationLabel:
        initialScenario?.location.label ??
        "Central Bengaluru Demo Sector (Simulated)",
      locationSource: "preset_demo",
      referenceTimeMs: initialTimestampMs,
    })
  );
  const [lockedHospitalId, setLockedHospitalId] = useState<string | null>(
    () => routing.recommended?.hospital.id ?? null
  );

  const [activeHandover, setActiveHandover] = useState<HandoverRecord | null>(null);
  const [bystanderToken, setBystanderToken] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<
    "not_transmitted" | "synced" | "offline_pending" | "conflict"
  >("not_transmitted");
  const [conflictRecord, setConflictRecord] = useState<HandoverRecord | null>(null);
  const [pendingOfflinePatch, setPendingOfflinePatch] = useState<{
    completedActions?: CompletedActionLog[];
    medications?: MedicationItem[];
    expectedVersion: number;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const protocol = CLINICAL_PROTOCOLS[category];
  const currentStep = protocol.steps[activeStepIndex] ?? protocol.steps[0];
  const hazards = useMemo(
    () => evaluateMedicationHazards(category, medications),
    [category, medications]
  );

  // Live 1-second stopwatch tick
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const refreshRouting = useCallback(
    async (
      cat: EmergencyCategory,
      loc: {
        lat: number;
        lng: number;
        label: string;
        source: "preset_demo" | "browser_gps" | "manual";
      }
    ) => {
      const localResult = routeHospitalsForEmergency({
        category: cat,
        lat: loc.lat,
        lng: loc.lng,
        locationLabel: loc.label,
        locationSource: loc.source,
      });
      setRouting(localResult);
      setLockedHospitalId(localResult.recommended?.hospital.id ?? null);

      try {
        const res = await fetch("/api/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: cat,
            lat: loc.lat,
            lng: loc.lng,
            locationLabel: loc.label,
            locationSource: loc.source,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as RoutingResult;
          setRouting(data);
          setLockedHospitalId(data.recommended?.hospital.id ?? null);
        }
      } catch {
        // Local simulation routing remains available when offline
      }
    },
    []
  );

  // Authenticated cookie-based SSE subscription + polling fallback (no tokens in query string)
  useEffect(() => {
    if (!activeHandover?.id || !bystanderToken) return;
    const handoverId = activeHandover.id;

    const es = new EventSource("/api/events?scope=bystander");

    const handleServerEvent = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as { handover?: HandoverRecord };
        if (payload.handover && payload.handover.id === handoverId) {
          setActiveHandover((prev) =>
            !prev || payload.handover!.version >= prev.version
              ? payload.handover!
              : prev
          );
        }
      } catch {
        // ignore malformed chunk
      }
    };

    es.addEventListener("handover_updated", handleServerEvent);
    es.addEventListener("handover_rerouted", handleServerEvent);
    es.addEventListener("handover_cancelled", handleServerEvent);

    const pollTimer = setInterval(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/handover/${handoverId}`, {
            cache: "no-store",
            headers: { "x-gh-token": bystanderToken },
          });
          if (!res.ok) return;
          const data = (await res.json()) as { handover?: HandoverRecord };
          if (data.handover) {
            setActiveHandover((prev) =>
              !prev || data.handover!.version > prev.version
                ? data.handover!
                : prev
            );
          }
        } catch {
          // keep local state if offline
        }
      })();
    }, 3000);

    return () => {
      clearInterval(pollTimer);
      es.removeEventListener("handover_updated", handleServerEvent);
      es.removeEventListener("handover_rerouted", handleServerEvent);
      es.removeEventListener("handover_cancelled", handleServerEvent);
      es.close();
    };
  }, [activeHandover?.id, bystanderToken]);

  // Run async triage extraction when mounted with a pre-loaded demo scenario
  useEffect(() => {
    if (!initialScenario) return;
    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/triage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: initialScenario.incidentText,
            category: initialScenario.category,
          }),
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            extraction: TriageExtraction;
            aiMode: AIMode;
          };
          setAiMode(data.aiMode);
          setPatientSummary(
            `${data.extraction.patientAgeApprox} • ${data.extraction.patientSex}`
          );
          setSymptoms(data.extraction.symptoms);
          setConsciousness(data.extraction.consciousness);
          setBreathing(data.extraction.breathing);
        }
      } catch {
        // Ignore when offline
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialScenario]);

  const speakInstruction = useCallback(
    (text: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = speechLang;
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    },
    [speechLang]
  );

  useEffect(() => {
    if (readAloudEnabled && currentStep) {
      speakInstruction(currentStep.voicePrompt);
    }
  }, [readAloudEnabled, currentStep, speakInstruction]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, []);

  // Push update with strict optimistic concurrency (expectedVersion)
  const syncHandoverUpdate = useCallback(
    async (patch: {
      completedActions?: CompletedActionLog[];
      medications?: MedicationItem[];
      expectedVersion: number;
    }) => {
      if (!activeHandover || !bystanderToken) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncState("offline_pending");
        setPendingOfflinePatch(patch);
        return;
      }

      try {
        const res = await fetch(`/api/handover/${activeHandover.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-gh-token": bystanderToken,
          },
          body: JSON.stringify({
            ...patch,
            idempotencyKey: `bystander-${activeHandover.id}-v${patch.expectedVersion}-${Date.now()}`,
          }),
        });

        if (res.status === 409) {
          const data = (await res.json()) as {
            handover?: HandoverRecord;
            error?: string;
          };
          setSyncState("conflict");
          setConflictRecord(data.handover ?? null);
          setPendingOfflinePatch(patch);
          setErrorBanner(
            data.error ||
              "Server has a newer version from ER staff. Reconcile below so newer edits are not overwritten."
          );
          return;
        }

        if (res.ok) {
          const data = (await res.json()) as { handover: HandoverRecord };
          setActiveHandover(data.handover);
          setSyncState("synced");
          setPendingOfflinePatch(null);
          setConflictRecord(null);
        }
      } catch {
        setSyncState("offline_pending");
        setPendingOfflinePatch(patch);
      }
    },
    [activeHandover, bystanderToken]
  );

  // Auto-retry offline queued changes when browser comes back online
  useEffect(() => {
    const handleOnline = () => {
      if (pendingOfflinePatch && activeHandover) {
        void syncHandoverUpdate(pendingOfflinePatch);
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [pendingOfflinePatch, activeHandover, syncHandoverUpdate]);

  const discoveryElapsedSeconds = Math.max(
    0,
    Math.floor((nowMs - new Date(discoveryTimestamp).getTime()) / 1000)
  );
  const discoveryElapsedMinutes = Math.floor(discoveryElapsedSeconds / 60);

  const lkwElapsedMinutes =
    lastKnownWellStatus === "confirmed" && lastKnownWellTimestamp
      ? Math.max(
          0,
          Math.floor((nowMs - new Date(lastKnownWellTimestamp).getTime()) / 60000)
        )
      : null;

  const adjustDiscoveryMinutes = (deltaMinutes: number) => {
    const nextMs = new Date(discoveryTimestamp).getTime() + deltaMinutes * 60 * 1000;
    const clampedMs = Math.min(Date.now(), nextMs);
    setDiscoveryTimestamp(new Date(clampedMs).toISOString());
  };

  const handleRequestGps = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsNotice("Browser geolocation unavailable on this device.");
      return;
    }
    setGpsNotice("Requesting browser GPS location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLoc = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          label: `Device GPS (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`,
          source: "browser_gps" as const,
        };
        setLocation(nextLoc);
        setGpsNotice(
          `Using browser GPS (±${Math.round(pos.coords.accuracy)}m) against simulated hospital coordinates.`
        );
        void refreshRouting(category, nextLoc);
      },
      (err) => {
        setGpsNotice(`GPS unavailable (${err.message}). Keeping preset demo coordinates.`);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const toggleVoiceInput = () => {
    setSpeechError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((e: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((e: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechError(
        "Voice recognition is not supported in this browser. Use text input or tap an emergency category below."
      );
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = speechLang;
    rec.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        parts.push(event.results[i][0].transcript);
      }
      setIncidentText(parts.join(" "));
    };
    rec.onerror = (ev) => {
      setIsListening(false);
      setSpeechError(
        `Voice recognition unavailable (${ev?.error || "browser/network error"}). Tap or type below instead.`
      );
    };
    rec.onend = () => {
      setIsListening(false);
    };
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const handleAnalyzeIntake = async (explicitCategory?: EmergencyCategory) => {
    setErrorBanner(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: incidentText,
          category: explicitCategory,
        }),
      });
      if (!res.ok) throw new Error("Intake error");
      const data = (await res.json()) as {
        extraction: TriageExtraction;
        detectedMedications: MedicationItem[];
        aiMode: AIMode;
      };

      const nextCat = explicitCategory ?? data.extraction.category;
      setCategory(nextCat);
      setAiMode(data.aiMode);
      setActiveStepIndex(0);
      setPatientSummary(
        `${data.extraction.patientAgeApprox} • ${data.extraction.patientSex}`
      );
      setSymptoms(data.extraction.symptoms);
      setConsciousness(data.extraction.consciousness);
      setBreathing(data.extraction.breathing);
      setPendingConfirmation({
        summary: data.extraction.summary,
        category: nextCat,
      });

      if (data.extraction.onsetMinutesAgo !== null) {
        setDiscoveryTimestamp(
          new Date(Date.now() - data.extraction.onsetMinutesAgo * 60 * 1000).toISOString()
        );
      }
      if (data.extraction.fastFindings) {
        setFastCheck((prev) => ({ ...prev, ...data.extraction.fastFindings }));
      }
      if (data.detectedMedications.length > 0) {
        const rec = reconcileMedications(medications, data.detectedMedications);
        setMedications(rec.merged);
        if (rec.conflictNote) setMedConflictNote(rec.conflictNote);
      }

      await refreshRouting(nextCat, location);
    } catch {
      setErrorBanner("Intake service unreachable; loaded local deterministic protocol.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectCategory = async (cat: EmergencyCategory) => {
    setCategory(cat);
    setActiveStepIndex(0);
    setCompletedActions([]);
    setPendingConfirmation(null);
    await refreshRouting(cat, location);
  };

  const handleResetEmergency = () => {
    setIncidentText("");
    setSymptoms([]);
    setMedications([]);
    setCompletedActions([]);
    setActiveHandover(null);
    setBystanderToken(null);
    setSyncState("not_transmitted");
    setPendingConfirmation(null);
    setMedConflictNote(null);
    setScanStatusText(null);
    setErrorBanner(null);
    setDiscoveryTimestamp(new Date().toISOString());
    setLastKnownWellStatus("to_be_confirmed");
    setLastKnownWellTimestamp(null);
  };

  const handleLoadQuickSample = () => {
    const strokePreset = DEMO_SCENARIOS[0];
    setCategory(strokePreset.category);
    setIncidentText(strokePreset.incidentText);
    setDiscoveryTimestamp(
      new Date(Date.now() - strokePreset.discoveryMinutesAgo * 60 * 1000).toISOString()
    );
    setLastKnownWellStatus(strokePreset.lastKnownWellStatus);
    setLastKnownWellTimestamp(null);
    setTimelineSource(strokePreset.timelineSource);
    const card = SAMPLE_MEDICATION_CARDS.find(
      (c) => c.id === strokePreset.sampleMedCardId
    );
    setMedications(card ? card.detectedItems : []);
    setScanStatusText(card ? `Loaded sample card: ${card.label}` : null);
    void handleAnalyzeIntake(strokePreset.category);
  };

  const handleMarkStepDone = async () => {
    if (!currentStep) return;
    const already = completedActions.some((a) => a.stepId === currentStep.id);
    const updatedActions = already
      ? completedActions
      : [
          ...completedActions,
          {
            stepId: currentStep.id,
            title: currentStep.title,
            completedAt: new Date().toISOString(),
          },
        ];

    setCompletedActions(updatedActions);

    if (activeStepIndex < protocol.steps.length - 1) {
      setActiveStepIndex((i) => i + 1);
    }

    if (activeHandover) {
      await syncHandoverUpdate({
        completedActions: updatedActions,
        expectedVersion: activeHandover.version,
      });
    }
  };

  const handleScanSample = async (sampleId: string) => {
    setIsScanningMed(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/scan-medication", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          sampleScanId: sampleId,
          existingMedications: medications,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          medications: MedicationItem[];
          medicationConflictNote?: string;
          extractedRawText: string;
          aiMode: AIMode;
        };
        setMedications(data.medications);
        setMedConflictNote(data.medicationConflictNote ?? null);
        setScanStatusText(`Sample card loaded: ${data.extractedRawText}`);
        setAiMode(data.aiMode);
        if (activeHandover) {
          await syncHandoverUpdate({
            medications: data.medications,
            expectedVersion: activeHandover.version,
          });
        }
      }
    } finally {
      setIsScanningMed(false);
    }
  };

  const handleUploadMedImage = async (file: File) => {
    const allowedTypes = new Set([
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/heic",
    ]);
    if (file.type && !allowedTypes.has(file.type.toLowerCase())) {
      setErrorBanner("Unsupported image format. Please choose JPEG, PNG, or WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorBanner("Image exceeds 5 MB upload cap. Compress image or type medication name below.");
      return;
    }
    setIsScanningMed(true);
    setErrorBanner(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Read error"));
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/scan-medication", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          imageBase64: base64,
          imageMimeType: file.type || "image/jpeg",
          textHint: file.name,
          existingMedications: medications,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          medications: MedicationItem[];
          medicationConflictNote?: string;
          extractedRawText: string;
          ocrMethod: string;
          aiMode: AIMode;
        };
        setMedications(data.medications);
        setMedConflictNote(data.medicationConflictNote ?? null);
        setScanStatusText(
          `${data.ocrMethod === "gemini_ocr" ? "Gemini OCR" : "Text-hint fallback"} (${file.name}): ${data.extractedRawText}`
        );
        setAiMode(data.aiMode);
      }
    } catch {
      setErrorBanner("Could not read uploaded image. Use custom entry or sample cards.");
    } finally {
      setIsScanningMed(false);
    }
  };

  const handleAddCustomMedication = async () => {
    if (!customMedInput.trim()) return;
    const created = createCustomMedicationItem({
      label: customMedInput,
      lastDoseWindow: customDoseWindow,
    });
    const rec = reconcileMedications(medications, created);
    setMedications(rec.merged);
    setMedConflictNote(rec.conflictNote ?? null);
    setCustomMedInput("");
    if (activeHandover) {
      await syncHandoverUpdate({
        medications: rec.merged,
        expectedVersion: activeHandover.version,
      });
    }
  };

  const handleToggleQuickChip = (chipText: string) => {
    const existingIdx = medications.findIndex(
      (m) =>
        m.name.toLowerCase().includes(chipText.toLowerCase()) ||
        m.genericName.toLowerCase().includes(chipText.toLowerCase())
    );
    if (existingIdx >= 0) {
      const next = medications.filter((_, idx) => idx !== existingIdx);
      setMedications(next);
      return;
    }

    const items = createCustomMedicationItem({
      label: chipText,
      lastDoseWindow: customDoseWindow,
    }).map((m) => ({ ...m, source: "quick_chip" as const, confirmedByUser: true }));
    const rec = reconcileMedications(medications, items);
    setMedications(rec.merged);
    setMedConflictNote(rec.conflictNote ?? null);
  };

  const handleConfirmMedicationItem = (medId: string) => {
    setMedications((prev) =>
      prev.map((m) =>
        m.id === medId
          ? { ...m, confirmedByUser: true, source: "user_confirmed" }
          : m
      )
    );
  };

  const selectedHospital: EvaluatedHospital | null =
    routing.allEvaluated.find((h) => h.hospital.id === lockedHospitalId) ??
    routing.recommended;

  const previewConditionHandover = useMemo(
    () =>
      buildConditionHandover({
        category,
        timeline: {
          lastKnownWellTimestamp,
          lastKnownWellStatus,
          symptomDiscoveryTimestamp: discoveryTimestamp,
          timelineSource,
        },
        patientSummary,
        symptoms,
        vitals: { consciousness, breathing },
        fastCheck: category === "stroke" ? fastCheck : undefined,
        completedActions,
        medications,
      }),
    [
      category,
      lastKnownWellTimestamp,
      lastKnownWellStatus,
      discoveryTimestamp,
      timelineSource,
      patientSummary,
      symptoms,
      consciousness,
      breathing,
      fastCheck,
      completedActions,
      medications,
    ]
  );

  const handleTransmitHandover = async () => {
    if (!selectedHospital) return;
    setIsTransmitting(true);
    setErrorBanner(null);

    const bypassedSummary =
      routing.bypassedCloser.length > 0
        ? `${routing.bypassedCloser[0].hospital.shortName} (${routing.bypassedCloser[0].etaMinutes}m simulated) excluded: ${routing.bypassedCloser[0].bypassReasons[0]}`
        : null;

    try {
      const res = await fetch("/api/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: `create-${category}-${Date.now()}`,
          category,
          lastKnownWellTimestamp,
          lastKnownWellStatus,
          symptomDiscoveryTimestamp: discoveryTimestamp,
          timelineSource,
          patientSummary,
          incidentTranscript: incidentText,
          symptoms,
          vitals: { consciousness, breathing },
          fastCheck: category === "stroke" ? fastCheck : undefined,
          completedActions,
          medications,
          selectedHospitalId: selectedHospital.hospital.id,
          selectedHospitalName: selectedHospital.hospital.shortName,
          selectedHospitalEtaMinutes: selectedHospital.etaMinutes,
          bypassedHospitalSummary: bypassedSummary,
        }),
      });

      if (!res.ok) throw new Error("Transmission failed");
      const data = (await res.json()) as {
        handover: HandoverRecord;
        bystanderToken: string;
      };
      setActiveHandover(data.handover);
      setBystanderToken(data.bystanderToken);
      setSyncState("synced");
      onHandoverCreated?.(data.handover, data.bystanderToken);
    } catch {
      setSyncState("offline_pending");
      setErrorBanner(
        "Unable to transmit handover online. Local instructions remain available; verify connection or call 112."
      );
    } finally {
      setIsTransmitting(false);
    }
  };

  const handleRerouteToAlternate = async (target: EvaluatedHospital) => {
    setLockedHospitalId(target.hospital.id);
    if (!activeHandover || !bystanderToken) return;
    try {
      const res = await fetch(`/api/handover/${activeHandover.id}/reroute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-gh-token": bystanderToken,
        },
        body: JSON.stringify({
          expectedVersion: activeHandover.version,
          newHospitalId: target.hospital.id,
          newHospitalName: target.hospital.shortName,
          newHospitalEtaMinutes: target.etaMinutes,
          reason: "Bystander selected alternate destination",
        }),
      });
      if (res.status === 409) {
        const d = (await res.json()) as { handover?: HandoverRecord; error?: string };
        setSyncState("conflict");
        setConflictRecord(d.handover ?? null);
        setErrorBanner(d.error || "Version conflict during reroute.");
        return;
      }
      if (res.ok) {
        const d = (await res.json()) as { handover: HandoverRecord };
        setActiveHandover(d.handover);
        setSyncState("synced");
      }
    } catch {
      setErrorBanner("Failed to reroute active handover.");
    }
  };

  const handleCancelHandover = async () => {
    if (!activeHandover || !bystanderToken) return;
    try {
      const res = await fetch(`/api/handover/${activeHandover.id}/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-gh-token": bystanderToken,
        },
        body: JSON.stringify({
          expectedVersion: activeHandover.version,
          reason: "Cancelled by bystander",
        }),
      });
      if (res.ok) {
        const d = (await res.json()) as { handover: HandoverRecord };
        setActiveHandover(d.handover);
        setSyncState("synced");
      }
    } catch {
      setErrorBanner("Failed to cancel handover.");
    }
  };

  const handleReconcileConflict = async () => {
    if (!conflictRecord) return;
    const mergedMeds = pendingOfflinePatch?.medications
      ? reconcileMedications(
          conflictRecord.medications,
          pendingOfflinePatch.medications
        ).merged
      : conflictRecord.medications;

    const mergedActions = pendingOfflinePatch?.completedActions
      ? [
          ...conflictRecord.completedActions,
          ...pendingOfflinePatch.completedActions.filter(
            (a) => !conflictRecord.completedActions.some((c) => c.stepId === a.stepId)
          ),
        ]
      : conflictRecord.completedActions;

    setActiveHandover(conflictRecord);
    setConflictRecord(null);
    await syncHandoverUpdate({
      medications: mergedMeds,
      completedActions: mergedActions,
      expectedVersion: conflictRecord.version,
    });
  };

  const handleSelectSimulatedLocation = (presetId: string) => {
    const preset = SIMULATED_LOCATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const nextLoc = {
      lat: preset.lat,
      lng: preset.lng,
      label: preset.label,
      source: "preset_demo" as const,
    };
    setLocation(nextLoc);
    setGpsNotice(`Switched simulated scenario area to ${preset.label}.`);
    void refreshRouting(category, nextLoc);
  };

  const handleCopyBriefText = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    const lines = [
      `GOLDENHOUR PRE-ARRIVAL BRIEF (${previewConditionHandover.templateLabel})`,
      `Category: ${protocol.label}`,
      `Hospital (Simulated Route): ${selectedHospital?.hospital.shortName ?? "Unselected"} (~${selectedHospital?.etaMinutes ?? "--"}m)`,
      ...previewConditionHandover.sections.map((s) => `- ${s.heading}: ${s.value}`),
      hazards.length > 0
        ? `CLINICIAN REVIEW ALERTS:\n${hazards.map((h) => `* ${h.title}: ${h.erActionRequired}`).join("\n")}`
        : "Medication Exposure Alerts: None flagged",
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2500);
    } catch {
      // ignore clipboard denial
    }
  };

  const externalMapsUrl = selectedHospital
    ? `https://www.google.com/maps/dir/?api=1&destination=${selectedHospital.hospital.lat},${selectedHospital.hospital.lng}`
    : null;

  return (
    <div className={embedded ? "space-y-4" : "mx-auto max-w-5xl px-4 py-5 space-y-5"}>
      {embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-950/70 border border-rose-700/60 px-3 py-2 text-xs">
          <span className="font-semibold text-rose-100">
            Bystander Demo ({aiMode === "gemini" ? "Gemini Parser" : "Local Rule Engine"})
          </span>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 font-bold text-white"
          >
            <PhoneCall className="h-3 w-3" />
            Call 112 (India)
          </a>
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-950/60 px-4 py-2.5 text-xs font-medium text-amber-200">
          {errorBanner}
        </div>
      )}

      {/* 1. Timeline Capture (Symptom Discovery vs Last Known Well) */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-300">
                <Clock className="h-3 w-3" />
                {protocol.urgencyBadge}
              </span>
              <span className="text-xs text-slate-300 font-semibold">
                Symptom Discovery Stopwatch
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-3xl font-extrabold tracking-tight text-white">
                {formatDurationClock(discoveryElapsedSeconds)}
              </span>
              <span className="text-xs font-medium text-slate-300">
                since noticed ({discoveryElapsedMinutes} min ago)
              </span>
              <span className="text-xs font-semibold text-amber-300">
                • LKW:{" "}
                {lastKnownWellStatus === "confirmed" && lkwElapsedMinutes !== null
                  ? `Confirmed ${lkwElapsedMinutes} min ago`
                  : lastKnownWellStatus === "to_be_confirmed"
                    ? "To be confirmed by clinicians"
                    : "Unknown"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustDiscoveryMinutes(-10)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              -10m noticed
            </button>
            <button
              type="button"
              onClick={() => adjustDiscoveryMinutes(-5)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              -5m
            </button>
            <button
              type="button"
              onClick={() => adjustDiscoveryMinutes(5)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              +5m
            </button>
            <button
              type="button"
              onClick={() => setDiscoveryTimestamp(new Date().toISOString())}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
            >
              Noticed Now
            </button>
          </div>
        </div>

        {/* Distinct Last Known Well (LKW) & Source Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-300">
              Last Known Well (Distinct from Discovery Time)
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLastKnownWellStatus("confirmed");
                  setLastKnownWellTimestamp(discoveryTimestamp);
                }}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold border ${
                  lastKnownWellStatus === "confirmed"
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                Confirmed = Discovery
              </button>
              <button
                type="button"
                onClick={() => {
                  setLastKnownWellStatus("confirmed");
                  setLastKnownWellTimestamp(
                    new Date(new Date(discoveryTimestamp).getTime() - 60 * 60000).toISOString()
                  );
                }}
                className="rounded-md px-2 py-1 text-[11px] font-semibold border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              >
                LKW 1h Earlier
              </button>
              <button
                type="button"
                onClick={() => {
                  setLastKnownWellStatus("to_be_confirmed");
                  setLastKnownWellTimestamp(null);
                }}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold border ${
                  lastKnownWellStatus === "to_be_confirmed"
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                To Be Confirmed
              </button>
              <button
                type="button"
                onClick={() => {
                  setLastKnownWellStatus("unknown");
                  setLastKnownWellTimestamp(null);
                }}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold border ${
                  lastKnownWellStatus === "unknown"
                    ? "border-rose-400 bg-rose-500/20 text-rose-200"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                Unknown
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-300">
              Timeline Information Source
            </label>
            <select
              value={timelineSource}
              onChange={(e) => setTimelineSource(e.target.value as TimelineSource)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="bystander_witnessed">Bystander Witnessed Directly</option>
              <option value="family_reported">Family / Caller Reported</option>
              <option value="unknown_to_be_confirmed">Unknown — Confirm at Triage</option>
            </select>
          </div>
        </div>
      </section>

      {/* 2. Panic-to-Structure Intake & All 8 Separated Emergency Categories */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              1. Describe Situation or Select Pathway (8 Pathways)
            </h2>
            <p className="text-xs text-slate-400">
              Voice recognition is browser/connectivity-dependent; tap or text input always works offline while loaded.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!embedded && (
              <button
                type="button"
                onClick={handleLoadQuickSample}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
              >
                Load Stroke Sample
              </button>
            )}
            <button
              type="button"
              onClick={handleResetEmergency}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
            <select
              aria-label="Voice & Speech Language"
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200"
            >
              {SPEECH_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                isListening
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-sky-600 text-white hover:bg-sky-500"
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="h-4 w-4" />
                  <span>Stop Voice</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  <span>Voice Intake</span>
                </>
              )}
            </button>
          </div>
        </div>

        {speechError && (
          <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-1.5">
            {speechError}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            value={incidentText}
            onChange={(e) => setIncidentText(e.target.value)}
            rows={2}
            placeholder="Describe what happened (e.g., Person collapsed, not breathing; or Slurred speech noticed 20m ago)..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAnalyzeIntake()}
            disabled={isAnalyzing || !incidentText.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>{isAnalyzing ? "Structuring..." : "Structure & Match"}</span>
          </button>
        </div>

        {pendingConfirmation && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-950/35 px-3 py-2 text-xs">
            <span className="text-sky-100">
              <strong>Confirm Parsed Context:</strong>{" "}
              {CLINICAL_PROTOCOLS[pendingConfirmation.category].label} — {pendingConfirmation.summary}
            </span>
            <button
              type="button"
              onClick={() => setPendingConfirmation(null)}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
            >
              <Check className="h-3 w-3" />
              Confirm Details
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {CATEGORY_CARDS.map((card) => {
            const Icon = card.icon;
            const active = category === card.category;
            return (
              <button
                key={card.category}
                type="button"
                onClick={() => void handleSelectCategory(card.category)}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition ${
                  active
                    ? "border-amber-400 bg-amber-500/15 shadow-md"
                    : `border-slate-800 bg-slate-950/70 ${card.ring}`
                }`}
              >
                <div
                  className={`mt-0.5 rounded-lg p-1.5 ${
                    active
                      ? "bg-amber-500 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white leading-tight">
                    {card.title}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400 leading-snug">
                    {card.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Harm-Minimizing Stabilization Guidance + Protocol Governance */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              2. Harm-Minimizing Guidance: {protocol.label}
            </h2>
            <p className="text-xs text-slate-400">{protocol.summaryGuidance}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !readAloudEnabled;
              setReadAloudEnabled(next);
              if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              readAloudEnabled
                ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            {readAloudEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
            <span>{readAloudEnabled ? "Read Aloud ON" : "Read Aloud"}</span>
          </button>
        </div>

        {/* Protocol Governance Banner (Distinct from Integrity Hash) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200">
          <span>
            <strong>Governance Status:</strong> {protocol.clinicalDisclaimer}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {protocol.governance.protocolVersion} • {protocol.governance.integritySha256}
          </span>
        </div>

        {currentStep && (
          <div className="rounded-2xl border border-sky-500/35 bg-slate-950/90 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-sky-400">
                Step {currentStep.order} of {protocol.steps.length}
              </span>
              <span className="text-slate-400">
                {completedActions.length} of {protocol.steps.length} logged for handover
              </span>
            </div>

            <div className="flex gap-1.5">
              {protocol.steps.map((s, idx) => {
                const isDone = completedActions.some((a) => a.stepId === s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveStepIndex(idx)}
                    aria-label={`Jump to step ${s.order}`}
                    className={`h-2 flex-1 rounded-full transition ${
                      isDone
                        ? "bg-emerald-500"
                        : idx === activeStepIndex
                          ? "bg-sky-400"
                          : "bg-slate-800"
                    }`}
                  />
                );
              })}
            </div>

            <h3 className="text-lg font-extrabold text-white">
              {currentStep.title}
            </h3>
            <p className="text-sm leading-relaxed text-slate-200">
              {currentStep.instruction}
            </p>

            {currentStep.criticalNote && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200">
                Safety Note: {currentStep.criticalNote}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeStepIndex === 0}
                  onClick={() => setActiveStepIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-semibold text-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={activeStepIndex >= protocol.steps.length - 1}
                  onClick={() =>
                    setActiveStepIndex((i) =>
                      Math.min(protocol.steps.length - 1, i + 1)
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-semibold text-slate-200 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleMarkStepDone()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {completedActions.some((a) => a.stepId === currentStep.id)
                    ? "Logged to Handover ✓"
                    : "Mark Done & Log"}
                </span>
              </button>
            </div>
          </div>
        )}

        {protocol.interactiveTool === "fast_check" && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3.5 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
              F-A-S-T Observation Check (Included in Stroke Brief)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { key: "faceDrooping" as const, label: "Face Drooping?" },
                { key: "armWeakness" as const, label: "Arm Drift / Weakness?" },
                { key: "speechDifficulty" as const, label: "Speech Slurred?" },
              ].map((item) => {
                const val = fastCheck[item.key];
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2"
                  >
                    <span className="text-xs font-semibold text-slate-200">
                      {item.label}
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setFastCheck((p) => ({ ...p, [item.key]: true }))
                        }
                        className={`rounded px-2 py-1 text-[11px] font-bold ${
                          val === true
                            ? "bg-rose-600 text-white"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        YES
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFastCheck((p) => ({ ...p, [item.key]: false }))
                        }
                        className={`rounded px-2 py-1 text-[11px] font-bold ${
                          val === false
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        NO
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {protocol.interactiveTool === "cpr_metronome" && <CprMetronome />}

        <div className="rounded-xl border-2 border-rose-500/60 bg-rose-950/45 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-300">
            <AlertOctagon className="h-4 w-4 text-rose-400" />
            <span>Do NOT Do (Harm-Minimizing Precautions)</span>
          </div>
          <ul className="space-y-1.5 text-xs text-rose-100">
            {protocol.doNotDo.map((rule) => (
              <li key={rule} className="flex items-start gap-2">
                <span className="mt-0.5 font-bold text-rose-400">✕</span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Medication & Allergy History Capture */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              3. Medication &amp; Allergy Capture
            </h2>
            <p className="text-xs text-slate-400">
              Current: sample cards, chips, custom entry &amp; deterministic history alerts. Photo OCR requires <code className="font-mono">GEMINI_API_KEY</code>.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadMedImage(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isScanningMed}
              className="inline-flex items-center gap-2 rounded-xl border border-sky-500/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
            >
              <Upload className="h-4 w-4" />
              <span>
                {isScanningMed
                  ? "Reading..."
                  : aiMode === "gemini"
                    ? "Upload Photo (Gemini OCR)"
                    : "Upload Photo (Filename Hint)"}
              </span>
            </button>
          </div>
        </div>

        {/* Custom Medication / Allergy Input + Last Dose Window */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={customMedInput}
            onChange={(e) => setCustomMedInput(e.target.value)}
            placeholder="Type medication or allergy (e.g., Apixaban, Sulfa allergy)..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <select
            value={customDoseWindow}
            onChange={(e) => setCustomDoseWindow(e.target.value as LastDoseWindow)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
          >
            {Object.entries(LAST_DOSE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                Last dose: {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleAddCustomMedication()}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-800 border border-slate-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </button>
        </div>

        {/* Sample Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {SAMPLE_MEDICATION_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => void handleScanSample(card.id)}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 p-3 text-left transition hover:border-amber-400/70"
            >
              <div className="flex items-center justify-between gap-2">
                <Pill className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                  {card.badge}
                </span>
              </div>
              <div className="mt-1.5 text-xs font-bold text-white">
                {card.label}
              </div>
              <div className="text-[11px] text-slate-400">{card.subtitle}</div>
            </button>
          ))}
        </div>

        {/* Quick Toggle Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">
            Quick Add:
          </span>
          {[
            "Apixaban",
            "Warfarin",
            "Clopidogrel",
            "Aspirin",
            "Metformin",
            "Penicillin Allergy",
          ].map((chip) => {
            const active = medications.some(
              (m) =>
                m.name.toLowerCase().includes(chip.toLowerCase()) ||
                m.genericName.toLowerCase().includes(chip.toLowerCase())
            );
            return (
              <button
                key={chip}
                type="button"
                onClick={() => handleToggleQuickChip(chip)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                  active
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                }`}
              >
                {active ? `✓ ${chip}` : `+ ${chip}`}
              </button>
            );
          })}
        </div>

        {/* Logged Medications List with Confirmation Toggle */}
        {medications.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {medications.map((m) => (
              <div
                key={m.id}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                <span className="font-semibold text-white">{m.name}</span>
                {m.lastDoseWindow && (
                  <span className="text-[10px] text-slate-400">
                    ({LAST_DOSE_LABELS[m.lastDoseWindow]})
                  </span>
                )}
                {!m.confirmedByUser ? (
                  <button
                    type="button"
                    onClick={() => handleConfirmMedicationItem(m.id)}
                    className="rounded bg-sky-600/30 border border-sky-500/50 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-600/50"
                  >
                    Confirm
                  </button>
                ) : (
                  <span className="text-[10px] font-semibold text-emerald-400">
                    Confirmed
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {scanStatusText && (
          <div className="text-[11px] text-slate-300 bg-slate-950/80 rounded-lg px-3 py-1.5 border border-slate-800">
            {scanStatusText}
          </div>
        )}

        {medConflictNote && (
          <div className="rounded-lg border border-amber-500 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
            <strong>Conflicting Medication Details Preserved:</strong> {medConflictNote}
          </div>
        )}

        {hazards.length > 0 && (
          <div className="space-y-2">
            {hazards.map((hazard) => (
              <div
                key={hazard.id}
                className={`rounded-xl border-2 p-3.5 ${
                  hazard.severity === "CRITICAL"
                    ? "border-rose-500 bg-rose-950/70 text-rose-50"
                    : hazard.severity === "HIGH"
                      ? "border-amber-500 bg-amber-950/60 text-amber-50"
                      : "border-sky-500/60 bg-sky-950/40 text-sky-50"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-extrabold uppercase tracking-wide">
                      {hazard.title}
                    </div>
                    <p className="text-xs opacity-90">{hazard.detail}</p>
                    <p className="text-[11px] font-semibold text-amber-200">
                      Clinician Review Request: {hazard.erActionRequired}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Capability-Aware Facility Matching (Simulated Data) */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">
                4. Capability-Aware Facility Matching
              </h2>
              <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                SIMULATED DATA
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Required criteria:{" "}
              {protocol.requiredCapabilities
                .map((c) => CAPABILITY_LABELS[c])
                .join(" + ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Simulated Location Corridor"
              onChange={(e) => handleSelectSimulatedLocation(e.target.value)}
              defaultValue="bengaluru_central"
              className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-200"
            >
              {SIMULATED_LOCATION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  Area: {p.label.split(" (")[0]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleRequestGps}
              className="inline-flex items-center gap-1 rounded-full border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
            >
              <LocateFixed className="h-3 w-3" />
              Use Live GPS
            </button>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
              <MapPin className="h-3 w-3 text-sky-400" />
              {location.label}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200">
          {routing.dataNotice}
          {gpsNotice ? ` • ${gpsNotice}` : ""}
        </div>

        <RoutingMap
          routing={routing}
          selectedHospitalId={lockedHospitalId}
          onSelectHospital={(ev) => setLockedHospitalId(ev.hospital.id)}
        />

        {routing.noSuitableHospitalGuidance && (
          <div className="rounded-xl border-2 border-rose-500 bg-rose-950/70 p-3.5 text-xs text-rose-100">
            <strong>No Suitable Simulated Facility Available:</strong>{" "}
            {routing.noSuitableHospitalGuidance}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5 space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Excluded Closer Facilities (Simulated Demo)
            </div>
            {routing.bypassedCloser.map((ev) => (
              <div
                key={ev.hospital.id}
                className="rounded-lg border border-amber-500/25 bg-slate-950/80 p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200">
                    {ev.hospital.shortName}
                  </span>
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    ~{ev.etaMinutes}m (Sim) • EXCLUDED
                  </span>
                </div>
                <p className="text-[11px] text-amber-200/90">
                  {ev.bypassReasons.join(" • ")}
                </p>
              </div>
            ))}
          </div>

          {selectedHospital && (
            <div className="rounded-xl border-2 border-emerald-500/70 bg-emerald-950/30 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  Simulated Capable Match
                </span>
                <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                  ~{selectedHospital.etaMinutes} min (Sim)
                </span>
              </div>

              <div>
                <div className="text-sm font-extrabold text-white">
                  {selectedHospital.hospital.name}
                </div>
                <div className="text-[11px] text-slate-300">
                  {selectedHospital.hospital.address} • {selectedHospital.distanceKm} km •{" "}
                  <strong className="text-emerald-300">
                    {selectedHospital.hospital.icuBedsAvailable} simulated ICU beds
                  </strong>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Capability fixture verified:{" "}
                  {new Date(selectedHospital.hospital.lastVerifiedAt).toLocaleString()}
                </div>
              </div>

              {selectedHospital.tieBreakerNote && (
                <div className="rounded-md bg-slate-900/90 border border-slate-700 px-2.5 py-1 text-[10px] text-sky-200">
                  {selectedHospital.tieBreakerNote}
                </div>
              )}

              {selectedHospital.cautions.length > 0 && (
                <div className="rounded-md bg-amber-950/50 border border-amber-500/40 px-2.5 py-1 text-[10px] text-amber-200">
                  Caution: {selectedHospital.cautions.join(" ")}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {selectedHospital.matchedCapabilities.map((cap) => (
                  <span
                    key={cap}
                    className="rounded-md bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-200"
                  >
                    ✓ {CAPABILITY_LABELS[cap]}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {externalMapsUrl && (
                  <a
                    href={externalMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                  >
                    <Compass className="h-3 w-3" />
                    <span>Open External Maps Directions</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}

                {routing.allEvaluated.filter((h) => h.status !== "BYPASSED").length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {routing.allEvaluated
                      .filter((h) => h.status !== "BYPASSED")
                      .map((alt) => (
                        <button
                          key={alt.hospital.id}
                          type="button"
                          onClick={() => {
                            if (activeHandover) {
                              void handleRerouteToAlternate(alt);
                            } else {
                              setLockedHospitalId(alt.hospital.id);
                            }
                          }}
                          className={`rounded-md px-2 py-1 text-[10px] font-semibold border ${
                            selectedHospital.hospital.id === alt.hospital.id
                              ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                              : "border-slate-700 bg-slate-900 text-slate-300"
                          }`}
                        >
                          {activeHandover && selectedHospital.hospital.id !== alt.hospital.id
                            ? `Reroute: ${alt.hospital.shortName}`
                            : `${alt.hospital.shortName} (~${alt.etaMinutes}m)`}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. Condition-Specific Handover Transmission, Sync & Conflict Reconciliation */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                5. {previewConditionHandover.templateLabel} ({previewConditionHandover.templateType})
              </h2>
              <p className="text-xs text-slate-400">
                Condition-specific handover view • Transmitted over HTTPS, pushed to ER via SSE.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border ${
              syncState === "synced"
                ? "border-emerald-500/50 bg-emerald-950/50 text-emerald-300"
                : syncState === "conflict"
                  ? "border-rose-500 bg-rose-950/60 text-rose-200"
                  : syncState === "offline_pending"
                    ? "border-amber-500 bg-amber-950/50 text-amber-200"
                    : "border-slate-700 bg-slate-950 text-slate-400"
            }`}
          >
            {syncState === "offline_pending" && <WifiOff className="h-3 w-3" />}
            {syncState === "synced"
              ? `Synced (v${activeHandover?.version ?? 1})`
              : syncState === "conflict"
                ? "Version Conflict — Reconcile Required"
                : syncState === "offline_pending"
                  ? "Offline — Pending Sync"
                  : "Draft (Not Transmitted)"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-xs">
          {previewConditionHandover.sections.map((sec) => (
            <div key={sec.heading}>
              <span className="text-slate-400">{sec.heading}: </span>
              <span className="font-semibold text-slate-100">{sec.value}</span>
            </div>
          ))}
        </div>

        {syncState === "conflict" && conflictRecord && (
          <div className="rounded-xl border-2 border-rose-500 bg-rose-950/60 p-3.5 space-y-2 text-xs text-rose-100">
            <div className="font-bold">
              Sync Conflict Detected: Server is at v{conflictRecord.version} (Status:{" "}
              {conflictRecord.status}).
            </div>
            <p>
              To protect newer hospital updates, your offline change was NOT silently overwritten. Review and merge cleanly:
            </p>
            <button
              type="button"
              onClick={() => void handleReconcileConflict()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-rose-950"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reconcile &amp; Reapply onto Server v{conflictRecord.version}
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleTransmitHandover()}
            disabled={isTransmitting || !selectedHospital}
            className="flex-1 flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 px-6 py-4 text-sm sm:text-base font-extrabold text-slate-950 shadow-xl transition hover:brightness-110 disabled:opacity-50"
          >
            <Ambulance className="h-5 w-5" />
            <span>
              {isTransmitting
                ? "Transmitting Brief..."
                : activeHandover
                  ? `Re-Transmit New Brief to ${selectedHospital?.hospital.shortName ?? "Hospital"}`
                  : `Transmit ${previewConditionHandover.templateType} Brief to ${selectedHospital?.hospital.shortName ?? "Hospital"}`}
            </span>
            <Send className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleCopyBriefText()}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-xs font-bold text-slate-200 hover:bg-slate-800"
            title="Copy structured handover summary for offline sharing or display at ER desk"
          >
            {copiedBrief ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4 text-sky-400" />
            )}
            <span>{copiedBrief ? "Copied!" : "Copy Brief"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTriageDoorCard((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-sky-500/50 bg-sky-950/40 px-4 py-3 text-xs font-bold text-sky-200 hover:bg-sky-900/50"
            title="Works without an ER dashboard — show structured summary directly at the triage desk"
          >
            <FileText className="h-4 w-4 text-sky-400" />
            <span>{showTriageDoorCard ? "Hide Door Sheet" : "ER Door Sheet"}</span>
          </button>

          {activeHandover && activeHandover.status !== "cancelled" && (
            <button
              type="button"
              onClick={() => void handleCancelHandover()}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-500/60 bg-rose-950/50 px-4 py-3 text-xs font-bold text-rose-200 hover:bg-rose-900/60"
            >
              <XCircle className="h-4 w-4" />
              Cancel Handover
            </button>
          )}
        </div>

        {showTriageDoorCard && (
          <div className="rounded-xl border-2 border-slate-200 bg-white text-slate-950 p-4 space-y-2 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">
                  GOLDENHOUR TRIAGE DOOR SUMMARY (NO DASHBOARD REQUIRED)
                </div>
                <div className="text-sm font-extrabold">
                  {protocol.label} • {previewConditionHandover.templateType}
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-bold text-white"
              >
                Print / Save Card
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {previewConditionHandover.sections.map((sec) => (
                <div key={sec.heading}>
                  <strong>{sec.heading}:</strong> {sec.value}
                </div>
              ))}
            </div>
            {hazards.length > 0 && (
              <div className="rounded-lg bg-rose-100 border border-rose-400 p-2 text-xs text-rose-950 font-semibold">
                EXPOSURE ALERTS (CLINICIAN REVIEW):{" "}
                {hazards.map((h) => `${h.title} — ${h.erActionRequired}`).join(" | ")}
              </div>
            )}
            <div className="text-[10px] text-slate-600">
              Governance: {protocol.governance.protocolVersion} ({protocol.governance.approvalStatus}) • Target (Sim): {selectedHospital?.hospital.shortName ?? "Unselected"}
            </div>
          </div>
        )}

        {activeHandover && (
          <div
            className={`rounded-xl border-2 p-4 transition-all ${
              activeHandover.status === "cancelled"
                ? "border-rose-500/70 bg-rose-950/50"
                : activeHandover.status === "transmitted" ||
                    activeHandover.status === "rerouted"
                  ? "border-sky-500/60 bg-sky-950/40"
                  : "border-emerald-500 bg-emerald-950/50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {activeHandover.status === "cancelled" ? (
                  <XCircle className="h-5 w-5 text-rose-400" />
                ) : activeHandover.status === "transmitted" ||
                  activeHandover.status === "rerouted" ? (
                  <ArrowRight className="h-5 w-5 text-sky-400" />
                ) : (
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                )}
                <div>
                  <div className="text-sm font-extrabold text-white">
                    {activeHandover.status === "cancelled"
                      ? `Handover Cancelled (${activeHandover.cancellationReason || "Revoked"})`
                      : activeHandover.status === "transmitted"
                        ? `Transmitted to ${activeHandover.selectedHospitalName} (v${activeHandover.version})`
                        : activeHandover.status === "rerouted"
                          ? `Rerouted to ${activeHandover.selectedHospitalName} (Prior hospital access revoked)`
                          : `Confirmed by ${activeHandover.selectedHospitalName}${
                              activeHandover.erAssignedBay
                                ? ` — ${activeHandover.erAssignedBay} Prepped`
                                : ""
                            }`}
                  </div>
                  <div className="text-xs text-slate-300">
                    Case ID: <code className="font-mono">{activeHandover.id}</code> • v
                    {activeHandover.version}
                    {activeHandover.erSpecialistTeamAlerted
                      ? ` • Team Alerted: ${activeHandover.erSpecialistTeamAlerted}`
                      : activeHandover.erAssignedBay
                        ? ` • Bay Assigned: ${activeHandover.erAssignedBay}`
                        : " • Awaiting ER acknowledgement"}
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-slate-900/90 border border-slate-700 px-3 py-1 text-[11px] font-bold uppercase text-emerald-300">
                {activeHandover.status.replace("_", " ")}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Reference-only Hospital Directory Info */}
      <div className="text-[11px] text-slate-500 text-center">
        Simulated demonstration registry contains {HOSPITAL_REGISTRY.length} test facilities. Always escalate life-threatening emergencies via 112.
      </div>
    </div>
  );
}
