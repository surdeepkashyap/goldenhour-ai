"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Ambulance,
  ArrowRight,
  Bandage,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Flame,
  HeartPulse,
  MapPin,
  Mic,
  MicOff,
  PhoneCall,
  Pill,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { CprMetronome } from "./CprMetronome";
import { RoutingMap } from "./RoutingMap";
import { evaluateMedicationHazards, SAMPLE_MEDICATION_CARDS } from "@/lib/medications";
import { CAPABILITY_LABELS, CLINICAL_PROTOCOLS } from "@/lib/protocols";
import { routeHospitalsForEmergency } from "@/lib/routing";
import type {
  AIMode,
  CompletedActionLog,
  DemoScenario,
  EmergencyCategory,
  EvaluatedHospital,
  FastCheckState,
  HandoverRecord,
  MedicationItem,
  RoutingResult,
  TriageExtraction,
} from "@/lib/types";

interface BystanderAppProps {
  initialAiMode: AIMode;
  initialTimestampMs: number;
  embedded?: boolean;
  initialScenario?: DemoScenario | null;
  onHandoverCreated?: (handover: HandoverRecord) => void;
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
    sub: "FAST Check • Face / Arm / Speech",
    icon: Brain,
    ring: "border-amber-500/40 hover:border-amber-400",
  },
  {
    category: "cardiac",
    title: "Cardiac / Chest Pain",
    sub: "Cath Lab • 110 BPM CPR Coach",
    icon: HeartPulse,
    ring: "border-rose-500/40 hover:border-rose-400",
  },
  {
    category: "trauma",
    title: "Severe Bleeding",
    sub: "Level-1 Trauma • Blood Bank",
    icon: Bandage,
    ring: "border-orange-500/40 hover:border-orange-400",
  },
  {
    category: "anaphylaxis",
    title: "Severe Allergy",
    sub: "Anaphylaxis • Airway / EpiPen",
    icon: Flame,
    ring: "border-pink-500/40 hover:border-pink-400",
  },
  {
    category: "snakebite",
    title: "Snakebite / Venom",
    sub: "Antivenom Stock Routing",
    icon: ShieldAlert,
    ring: "border-emerald-500/40 hover:border-emerald-400",
  },
  {
    category: "choking",
    title: "Choking / Breathing",
    sub: "Airway Obstruction • CPR",
    icon: Wind,
    ring: "border-sky-500/40 hover:border-sky-400",
  },
];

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
    () =>
      initialScenario?.incidentText ??
      "My father suddenly cannot lift his left arm and his speech is slurred, started 20 minutes ago."
  );
  const [onsetTimestamp, setOnsetTimestamp] = useState<string>(() =>
    new Date(
      initialTimestampMs - (initialScenario?.onsetMinutesAgo ?? 20) * 60 * 1000
    ).toISOString()
  );
  const [nowMs, setNowMs] = useState<number>(initialTimestampMs);
  const [patientSummary, setPatientSummary] = useState("Older Adult (~72M)");
  const [symptoms, setSymptoms] = useState<string[]>([
    "Left arm weakness",
    "Slurred speech",
  ]);
  const [consciousness, setConsciousness] = useState<string>("confused");
  const [breathing, setBreathing] = useState<string>("normal");

  const [location] = useState(
    () =>
      initialScenario?.location ?? {
        lat: 37.7755,
        lng: -122.4235,
        label: "Oakridge Residential District",
      }
  );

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
        armWeakness: true,
        speechDifficulty: true,
      }
  );

  const [medications, setMedications] = useState<MedicationItem[]>(() => {
    if (!initialScenario) return [];
    const card = SAMPLE_MEDICATION_CARDS.find(
      (c) => c.id === initialScenario.sampleMedCardId
    );
    return card ? card.detectedItems : [];
  });
  const [scanStatusText, setScanStatusText] = useState<string | null>(() => {
    if (!initialScenario) return null;
    const card = SAMPLE_MEDICATION_CARDS.find(
      (c) => c.id === initialScenario.sampleMedCardId
    );
    return card ? `Scanned: ${card.label}` : null;
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isScanningMed, setIsScanningMed] = useState(false);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [aiMode, setAiMode] = useState<AIMode>(initialAiMode);

  const [isListening, setIsListening] = useState(false);
  const [speechUnsupported, setSpeechUnsupported] = useState(false);
  const [readAloudEnabled, setReadAloudEnabled] = useState(false);

  const [routing, setRouting] = useState<RoutingResult>(() =>
    routeHospitalsForEmergency({
      category: initialScenario?.category ?? "stroke",
      lat: initialScenario?.location.lat ?? 37.7755,
      lng: initialScenario?.location.lng ?? -122.4235,
      locationLabel:
        initialScenario?.location.label ?? "Oakridge Residential District",
    })
  );
  const [lockedHospitalId, setLockedHospitalId] = useState<string | null>(
    () => routing.recommended?.hospital.id ?? null
  );

  const [activeHandover, setActiveHandover] = useState<HandoverRecord | null>(null);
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

  // Recalculate routing whenever category or location changes
  const refreshRouting = useCallback(
    async (cat: EmergencyCategory, loc: { lat: number; lng: number; label: string }) => {
      // Immediate optimistic local calculation so UI never stalls
      const localResult = routeHospitalsForEmergency({
        category: cat,
        lat: loc.lat,
        lng: loc.lng,
        locationLabel: loc.label,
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
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as RoutingResult;
          setRouting(data);
          setLockedHospitalId(data.recommended?.hospital.id ?? null);
        }
      } catch {
        // Local routing already computed deterministically
      }
    },
    []
  );

  // Listen to SSE updates + lightweight cross-isolate KV sync fallback
  useEffect(() => {
    if (!activeHandover?.id) return;
    const handoverId = activeHandover.id;

    const es = new EventSource("/api/events");
    const handleUpdate = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as { handover?: HandoverRecord };
        if (payload.handover && payload.handover.id === handoverId) {
          setActiveHandover(payload.handover);
        }
      } catch {
        // ignore malformed chunk
      }
    };

    es.addEventListener("handover_updated", handleUpdate);

    const pollTimer = setInterval(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/handover/${handoverId}`, {
            cache: "no-store",
          });
          if (!res.ok) return;
          const data = (await res.json()) as { handover?: HandoverRecord };
          if (data.handover) {
            setActiveHandover((prev) =>
              !prev || prev.updatedAt !== data.handover!.updatedAt
                ? data.handover!
                : prev
            );
          }
        } catch {
          // ignore transient poll error
        }
      })();
    }, 2000);

    return () => {
      clearInterval(pollTimer);
      es.removeEventListener("handover_updated", handleUpdate);
      es.close();
    };
  }, [activeHandover?.id]);

  // Run async triage extraction when mounted with a pre-loaded scenario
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
            `${data.extraction.patientAgeApprox} (${data.extraction.patientSex})`
          );
          setSymptoms(data.extraction.symptoms);
          setConsciousness(data.extraction.consciousness);
          setBreathing(data.extraction.breathing);
        }
      } catch {
        // Fallback silently
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialScenario]);

  // SpeechSynthesis Voice Coach
  const speakInstruction = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  }, []);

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

  // Onset & Golden Hour calculations
  const elapsedSeconds = Math.max(
    0,
    Math.floor((nowMs - new Date(onsetTimestamp).getTime()) / 1000)
  );
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  const windowTotalSeconds = protocol.goldenWindowMinutes * 60;
  const remainingSeconds = Math.max(0, windowTotalSeconds - elapsedSeconds);
  const remainingMinutes = Math.ceil(remainingSeconds / 60);
  const progressPct = Math.min(
    100,
    Math.round((elapsedSeconds / Math.max(1, windowTotalSeconds)) * 100)
  );

  const adjustOnsetMinutes = (deltaMinutes: number) => {
    const nextMs = new Date(onsetTimestamp).getTime() + deltaMinutes * 60 * 1000;
    const clampedMs = Math.min(Date.now(), nextMs);
    setOnsetTimestamp(new Date(clampedMs).toISOString());
  };

  // Voice Recognition intake
  const toggleVoiceInput = () => {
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
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechUnsupported(true);
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        parts.push(event.results[i][0].transcript);
      }
      setIncidentText(parts.join(" "));
    };
    rec.onerror = () => {
      setIsListening(false);
    };
    rec.onend = () => {
      setIsListening(false);
    };
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  // Analyze natural panic input via Dual-Engine /api/triage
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

      if (data.extraction.onsetMinutesAgo !== null) {
        setOnsetTimestamp(
          new Date(Date.now() - data.extraction.onsetMinutesAgo * 60 * 1000).toISOString()
        );
      }
      if (data.extraction.fastFindings) {
        setFastCheck((prev) => ({ ...prev, ...data.extraction.fastFindings }));
      }
      if (data.detectedMedications.length > 0) {
        setMedications((prev) => {
          const map = new Map(prev.map((m) => [m.genericName.toLowerCase(), m]));
          data.detectedMedications.forEach((m) =>
            map.set(m.genericName.toLowerCase(), m)
          );
          return Array.from(map.values());
        });
      }

      await refreshRouting(nextCat, location);
    } catch {
      setErrorBanner("Could not reach triage service; switched to local protocol.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectCategory = async (cat: EmergencyCategory) => {
    setCategory(cat);
    setActiveStepIndex(0);
    setCompletedActions([]);
    await refreshRouting(cat, location);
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

    // If handover already transmitted, push live checklist update to ER!
    if (activeHandover) {
      try {
        const res = await fetch(`/api/handover/${activeHandover.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completedActions: updatedActions }),
        });
        if (res.ok) {
          const data = (await res.json()) as { handover: HandoverRecord };
          setActiveHandover(data.handover);
        }
      } catch {
        // ignore network hiccup
      }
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
          extractedRawText: string;
          aiMode: AIMode;
        };
        setMedications(data.medications);
        setScanStatusText(`Extracted: ${data.extractedRawText}`);
        setAiMode(data.aiMode);
      }
    } finally {
      setIsScanningMed(false);
    }
  };

  const handleUploadMedImage = async (file: File) => {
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
          extractedRawText: string;
          aiMode: AIMode;
        };
        setMedications(data.medications);
        setScanStatusText(`Label parsed (${file.name}): ${data.extractedRawText}`);
        setAiMode(data.aiMode);
      }
    } catch {
      setErrorBanner("Could not read uploaded image. Try a sample strip or quick chip.");
    } finally {
      setIsScanningMed(false);
    }
  };

  const handleToggleQuickChip = (chipText: string) => {
    const existingIdx = medications.findIndex(
      (m) => m.name.toLowerCase().includes(chipText.toLowerCase()) || m.genericName.toLowerCase().includes(chipText.toLowerCase())
    );
    if (existingIdx >= 0) {
      setMedications((prev) => prev.filter((_, idx) => idx !== existingIdx));
      return;
    }

    void (async () => {
      const res = await fetch("/api/scan-medication", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          textHint: chipText,
          existingMedications: medications,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { medications: MedicationItem[] };
        setMedications(data.medications);
      }
    })();
  };

  const selectedHospital: EvaluatedHospital | null =
    routing.allEvaluated.find((h) => h.hospital.id === lockedHospitalId) ??
    routing.recommended;

  const handleTransmitHandover = async () => {
    if (!selectedHospital) return;
    setIsTransmitting(true);
    setErrorBanner(null);

    const bypassedSummary =
      routing.bypassedCloser.length > 0
        ? `${routing.bypassedCloser[0].hospital.shortName} (${routing.bypassedCloser[0].etaMinutes} min) bypassed: ${routing.bypassedCloser[0].bypassReasons[0]}`
        : null;

    try {
      const res = await fetch("/api/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          onsetTimestamp,
          patientSummary,
          incidentTranscript: incidentText,
          symptoms,
          consciousness,
          breathing,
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
      const data = (await res.json()) as { handover: HandoverRecord };
      setActiveHandover(data.handover);
      onHandoverCreated?.(data.handover);
    } catch {
      setErrorBanner("Failed to transmit handover. Please verify server connection.");
    } finally {
      setIsTransmitting(false);
    }
  };

  return (
    <div className={embedded ? "space-y-4" : "mx-auto max-w-5xl px-4 py-5 space-y-5"}>
      {embedded && (
        <div className="flex items-center justify-between rounded-xl bg-rose-950/70 border border-rose-700/60 px-3 py-2 text-xs">
          <span className="font-semibold text-rose-100">
            Bystander View ({aiMode === "gemini" ? "Live Gemini AI" : "Offline Safety Engine"})
          </span>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 font-bold text-white"
          >
            <PhoneCall className="h-3 w-3" />
            Call 112 / 911
          </a>
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-amber-500/50 bg-amber-950/60 px-4 py-2.5 text-xs font-medium text-amber-200">
          {errorBanner}
        </div>
      )}

      {/* 1. Golden-Hour Stopwatch & Onset Window Tracker */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-300">
                <Clock className="h-3 w-3" />
                {protocol.urgencyBadge}
              </span>
              <span className="text-xs text-slate-400">
                Last Known Well / Onset Clock
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-3xl font-extrabold tracking-tight text-white">
                {formatDurationClock(elapsedSeconds)}
              </span>
              <span className="text-sm font-medium text-slate-300">
                elapsed ({elapsedMinutes} min ago)
              </span>
              <span
                className={`text-sm font-bold ${
                  remainingMinutes <= 30 ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                • {remainingMinutes} min left in {protocol.goldenWindowLabel}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustOnsetMinutes(-10)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 active:scale-95"
            >
              -10m earlier
            </button>
            <button
              type="button"
              onClick={() => adjustOnsetMinutes(-5)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 active:scale-95"
            >
              -5m
            </button>
            <button
              type="button"
              onClick={() => adjustOnsetMinutes(5)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 active:scale-95"
            >
              +5m
            </button>
            <button
              type="button"
              onClick={() => setOnsetTimestamp(new Date().toISOString())}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 active:scale-95"
            >
              Just Now
            </button>
          </div>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full transition-all duration-500 ${
              progressPct > 75
                ? "bg-rose-500"
                : progressPct > 45
                  ? "bg-amber-400"
                  : "bg-emerald-400"
            }`}
            style={{ width: `${Math.max(4, progressPct)}%` }}
          />
        </div>
      </section>

      {/* 2. Panic-to-Structure Intake & Category Quick Cards */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              1. Describe What Happened (Voice or Tap)
            </h2>
            <p className="text-xs text-slate-400">
              Speak naturally under stress or tap an emergency card below.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition active:scale-95 ${
              isListening
                ? "bg-rose-600 text-white animate-pulse shadow-lg shadow-rose-900/50"
                : "bg-sky-600 text-white hover:bg-sky-500"
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="h-4 w-4" />
                <span>Listening... Tap to Stop</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span>Hands-Free Voice Intake</span>
              </>
            )}
          </button>
        </div>

        {speechUnsupported && (
          <p className="text-xs text-amber-300">
            Browser SpeechRecognition unavailable in this window — type or use quick-tap cards below.
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            value={incidentText}
            onChange={(e) => setIncidentText(e.target.value)}
            rows={2}
            placeholder="e.g., My father suddenly can't lift his left arm and his speech is slurred, started 20 minutes ago..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAnalyzeIntake()}
            disabled={isAnalyzing}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-950/40 transition hover:bg-amber-400 active:scale-95 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>{isAnalyzing ? "Structuring..." : "Structure & Route"}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
          {CATEGORY_CARDS.map((card) => {
            const Icon = card.icon;
            const active = category === card.category;
            return (
              <button
                key={card.category}
                type="button"
                onClick={() => void handleSelectCategory(card.category)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-amber-400 bg-amber-500/15 shadow-md shadow-amber-950/30"
                    : `border-slate-800 bg-slate-950/70 ${card.ring}`
                }`}
              >
                <div
                  className={`mt-0.5 rounded-lg p-2 ${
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
                  <div className="mt-0.5 text-[11px] text-slate-400 leading-snug">
                    {card.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Calm Step-by-Step Stabilization Coach + Do NOT Do */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              2. Zero-Harm Stabilization Coach: {protocol.label}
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
            <span>{readAloudEnabled ? "Voice Coach ON" : "Read Aloud"}</span>
          </button>
        </div>

        {/* Single Active Step Card (One-Thumb UX) */}
        {currentStep && (
          <div className="rounded-2xl border border-sky-500/35 bg-slate-950/90 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-sky-400">
                Step {currentStep.order} of {protocol.steps.length}
              </span>
              <span className="text-slate-400">
                {completedActions.length} of {protocol.steps.length} logged for ER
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
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-emerald-950/40 transition hover:bg-emerald-400 active:scale-95"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {completedActions.some((a) => a.stepId === currentStep.id)
                    ? "Logged to ER Brief ✓"
                    : "Mark Done & Log to ER"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Interactive Mini-Tools: FAST Check or CPR 110 BPM Metronome */}
        {protocol.interactiveTool === "fast_check" && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3.5 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Interactive F-A-S-T Observation Check (Sent to ER Stroke Team)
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

        {/* Prominent Do NOT Do Harm Prevention Callout */}
        <div className="rounded-xl border-2 border-rose-500/60 bg-rose-950/45 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-300">
            <AlertOctagon className="h-4 w-4 text-rose-400" />
            <span>Do NOT Do (Zero-Harm Guardrails)</span>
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

      {/* 4. Multimodal Medication & Allergy Scanner */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              3. Medication &amp; Allergy Scanner
            </h2>
            <p className="text-xs text-slate-400">
              Snap/upload a pill strip or tap a sample card to catch fatal blood-thinner or allergy traps.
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
              className="inline-flex items-center gap-2 rounded-xl border border-sky-500/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 active:scale-95"
            >
              <Upload className="h-4 w-4" />
              <span>{isScanningMed ? "Scanning..." : "Upload / Snap Med Photo"}</span>
            </button>
          </div>
        </div>

        {/* Sample Pill-Strip / Medical ID Test Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {SAMPLE_MEDICATION_CARDS.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => void handleScanSample(card.id)}
              className="rounded-xl border border-slate-700/80 bg-slate-950/90 p-3 text-left transition hover:border-amber-400/70 active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <Pill className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300">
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

        {/* Quick Manual Toggle Chips */}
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

        {scanStatusText && (
          <div className="text-[11px] text-slate-300 bg-slate-950/80 rounded-lg px-3 py-1.5 border border-slate-800">
            {scanStatusText}
          </div>
        )}

        {/* Deterministic Clinical Hazard Alerts */}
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
                      ER Flag: {hazard.erActionRequired}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Capability-Aware Hospital Routing Engine */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              4. Capability-Aware Hospital Routing
            </h2>
            <p className="text-xs text-slate-400">
              Required for {protocol.shortLabel}:{" "}
              {protocol.requiredCapabilities
                .map((c) => CAPABILITY_LABELS[c])
                .join(" + ")}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
            <MapPin className="h-3 w-3 text-sky-400" />
            {location.label}
          </span>
        </div>

        <RoutingMap
          routing={routing}
          selectedHospitalId={lockedHospitalId}
          onSelectHospital={(ev) => setLockedHospitalId(ev.hospital.id)}
        />

        {/* Bypassed vs Recommended Contrast Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Bypassed Closer Clinics */}
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5 space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Bypassed Closer Facilities (Avoid Turn-Away Delay)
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
                    {ev.etaMinutes} min • BYPASSED
                  </span>
                </div>
                <p className="text-[11px] text-amber-200/90">
                  Reason: {ev.bypassReasons.join(" • ")}
                </p>
              </div>
            ))}
          </div>

          {/* Recommended Capable Facility */}
          {selectedHospital && (
            <div className="rounded-xl border-2 border-emerald-500/70 bg-emerald-950/30 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  Recommended Capable Hospital
                </span>
                <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                  {selectedHospital.etaMinutes} min ETA
                </span>
              </div>

              <div>
                <div className="text-sm font-extrabold text-white">
                  {selectedHospital.hospital.name}
                </div>
                <div className="text-[11px] text-slate-300">
                  {selectedHospital.hospital.address} • {selectedHospital.distanceKm} km •{" "}
                  <strong className="text-emerald-300">
                    {selectedHospital.hospital.icuBedsAvailable} ICU beds available
                  </strong>
                </div>
              </div>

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

              {/* Alternate capable selector if multiple */}
              {routing.allEvaluated.filter((h) => h.status !== "BYPASSED").length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-400">Capable options:</span>
                  {routing.allEvaluated
                    .filter((h) => h.status !== "BYPASSED")
                    .map((alt) => (
                      <button
                        key={alt.hospital.id}
                        type="button"
                        onClick={() => setLockedHospitalId(alt.hospital.id)}
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold border ${
                          selectedHospital.hospital.id === alt.hospital.id
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-700 bg-slate-900 text-slate-300"
                        }`}
                      >
                        {alt.hospital.shortName} ({alt.etaMinutes}m)
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 6. One-Tap ER Pre-Arrival Handover Transmission */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                5. ER Pre-Arrival Handover (ATMIST Brief)
              </h2>
              <p className="text-xs text-slate-400">
                Pushes structured timeline, hazard flags, and checklist live to {selectedHospital?.hospital.shortName}.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-300">
            {completedActions.length} actions • {medications.length} meds • {hazards.length} flags
          </span>
        </div>

        {/* Compact ATMIST Summary Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-xs">
          <div>
            <span className="text-slate-400">A / T (Patient &amp; Onset): </span>
            <span className="font-semibold text-white">
              {patientSummary} • {elapsedMinutes} min ago
            </span>
          </div>
          <div>
            <span className="text-slate-400">M (Category): </span>
            <span className="font-semibold text-amber-300">{protocol.label}</span>
          </div>
          <div>
            <span className="text-slate-400">I / S (Symptoms): </span>
            <span className="font-semibold text-slate-200">
              {symptoms.slice(0, 3).join(", ") || protocol.label}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Destination: </span>
            <span className="font-semibold text-emerald-300">
              {selectedHospital?.hospital.shortName} (ETA {selectedHospital?.etaMinutes}m)
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleTransmitHandover()}
          disabled={isTransmitting || !selectedHospital}
          className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 px-6 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-rose-950/40 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          <Ambulance className="h-5 w-5" />
          <span>
            {isTransmitting
              ? "Transmitting Live Brief..."
              : activeHandover
                ? "Re-Transmit Updated Brief to ER"
                : `Transmit Pre-Arrival Brief to ${selectedHospital?.hospital.shortName ?? "ER"}`}
          </span>
          <Send className="h-4 w-4" />
        </button>

        {/* Live ER Handover Status Confirmation */}
        {activeHandover && (
          <div
            className={`rounded-xl border-2 p-4 transition-all ${
              activeHandover.status === "transmitted"
                ? "border-sky-500/60 bg-sky-950/40"
                : "border-emerald-500 bg-emerald-950/50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {activeHandover.status === "transmitted" ? (
                  <ArrowRight className="h-5 w-5 text-sky-400 animate-pulse" />
                ) : (
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                )}
                <div>
                  <div className="text-sm font-extrabold text-white">
                    {activeHandover.status === "transmitted"
                      ? `Transmitted Live to ${activeHandover.selectedHospitalName}`
                      : `Acknowledged by ${activeHandover.selectedHospitalName}${
                          activeHandover.erAssignedBay
                            ? ` — ${activeHandover.erAssignedBay} Prepped`
                            : ""
                        }`}
                  </div>
                  <div className="text-xs text-slate-300">
                    Brief ID: <code className="font-mono">{activeHandover.id}</code>
                    {activeHandover.erSpecialistTeamAlerted
                      ? ` • Team Alerted: ${activeHandover.erSpecialistTeamAlerted}`
                      : activeHandover.erAssignedBay
                        ? ` • Bay Assigned: ${activeHandover.erAssignedBay}`
                        : " • Waiting for ER bay assignment..."}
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
    </div>
  );
}
