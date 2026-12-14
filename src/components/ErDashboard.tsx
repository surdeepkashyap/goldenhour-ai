"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Hospital,
  Pill,
  Radio,
  ShieldCheck,
  Siren,
  Stethoscope,
  UserCheck,
} from "lucide-react";
import { CLINICAL_PROTOCOLS } from "@/lib/protocols";
import type { HandoverRecord } from "@/lib/types";

interface ErDashboardProps {
  initialHandovers: HandoverRecord[];
  initialTimestampMs: number;
  embedded?: boolean;
  onSseStatusChange?: (connected: boolean) => void;
}

const BAY_OPTIONS = [
  "Stroke CT Bay 2",
  "Trauma Resus Bay 1",
  "Cath Lab Resus Bay 1",
  "Resus Bay A (Airway)",
  "Tox / Resus Bay 3",
];

const SPECIALIST_TEAMS = [
  "Acute Stroke & Neuro-IR Team",
  "STEMI Cath Lab & Cardiology",
  "Level-1 Trauma & Blood Bank",
  "Toxicology & Antivenom ICU",
  "Emergency Airway & Anesthesia",
];

function playErAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const notes = [660, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.14, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + idx * 0.14 + 0.25
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.26);
    });
  } catch {
    // ignore autoplay restriction
  }
}

export function ErDashboard({
  initialHandovers,
  initialTimestampMs,
  embedded = false,
  onSseStatusChange,
}: ErDashboardProps) {
  const [handovers, setHandovers] = useState<HandoverRecord[]>(initialHandovers);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialHandovers[0]?.id ?? null
  );
  const [chimeEnabled, setChimeEnabled] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [nowMs, setNowMs] = useState(initialTimestampMs);
  const [bayChoice, setBayChoice] = useState<string>("Stroke CT Bay 2");
  const [teamChoice, setTeamChoice] = useState<string>(
    "Acute Stroke & Neuro-IR Team"
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const chimeRef = useRef(chimeEnabled);

  useEffect(() => {
    chimeRef.current = chimeEnabled;
  }, [chimeEnabled]);

  // Live 1-second clock for ETA & onset countdowns
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Subscribe to SSE stream
  useEffect(() => {
    const es = new EventSource("/api/events");

    es.onopen = () => {
      setSseConnected(true);
      onSseStatusChange?.(true);
    };

    es.onerror = () => {
      setSseConnected(false);
      onSseStatusChange?.(false);
    };

    const onSnapshot = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { handovers?: HandoverRecord[] };
        if (Array.isArray(data.handovers)) {
          setHandovers(data.handovers);
          setSelectedId((prev) => prev ?? data.handovers?.[0]?.id ?? null);
        }
      } catch {
        // ignore
      }
    };

    const onCreated = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { handover?: HandoverRecord };
        if (!data.handover) return;
        const incoming = data.handover;
        setHandovers((prev) => [
          incoming,
          ...prev.filter((h) => h.id !== incoming.id),
        ]);
        setSelectedId(incoming.id);
        const proto = CLINICAL_PROTOCOLS[incoming.category];
        setBayChoice(proto.defaultBayPrefix);
        setTeamChoice(proto.recommendedSpecialistTeam);
        if (chimeRef.current) playErAlertChime();
      } catch {
        // ignore
      }
    };

    const onUpdated = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { handover?: HandoverRecord };
        if (!data.handover) return;
        const updated = data.handover;
        setHandovers((prev) =>
          prev.map((h) => (h.id === updated.id ? updated : h))
        );
      } catch {
        // ignore
      }
    };

    es.addEventListener("snapshot", onSnapshot);
    es.addEventListener("handover_created", onCreated);
    es.addEventListener("handover_updated", onUpdated);

    // Lightweight cross-isolate KV sync fallback for Cloudflare Workers edge deployment
    const pollTimer = setInterval(() => {
      void (async () => {
        try {
          const res = await fetch("/api/handover", { cache: "no-store" });
          if (!res.ok) return;
          const data = (await res.json()) as { handovers?: HandoverRecord[] };
          if (!Array.isArray(data.handovers)) return;
          const incomingList = data.handovers;
          setHandovers((prev) => {
            if (incomingList.length > 0 && !prev.some((p) => p.id === incomingList[0].id)) {
              const newest = incomingList[0];
              setSelectedId(newest.id);
              const proto = CLINICAL_PROTOCOLS[newest.category];
              setBayChoice(newest.erAssignedBay || proto.defaultBayPrefix);
              setTeamChoice(
                newest.erSpecialistTeamAlerted || proto.recommendedSpecialistTeam
              );
              if (chimeRef.current) playErAlertChime();
            }
            const prevSig = prev.map((h) => `${h.id}:${h.updatedAt}`).join("|");
            const nextSig = incomingList.map((h) => `${h.id}:${h.updatedAt}`).join("|");
            return prevSig === nextSig ? prev : incomingList;
          });
        } catch {
          // ignore transient poll error
        }
      })();
    }, 2000);

    return () => {
      clearInterval(pollTimer);
      es.removeEventListener("snapshot", onSnapshot);
      es.removeEventListener("handover_created", onCreated);
      es.removeEventListener("handover_updated", onUpdated);
      es.close();
    };
  }, [onSseStatusChange]);

  const activeHandover = useMemo(
    () => handovers.find((h) => h.id === selectedId) ?? handovers[0] ?? null,
    [handovers, selectedId]
  );

  const selectHandover = useCallback((item: HandoverRecord) => {
    setSelectedId(item.id);
    const proto = CLINICAL_PROTOCOLS[item.category];
    setBayChoice(item.erAssignedBay || proto.defaultBayPrefix);
    setTeamChoice(
      item.erSpecialistTeamAlerted || proto.recommendedSpecialistTeam
    );
  }, []);

  const handlePatchHandover = useCallback(
    async (
      id: string,
      patch: {
        status?: HandoverRecord["status"];
        erAssignedBay?: string;
        erSpecialistTeamAlerted?: string;
        erAckBy?: string;
      }
    ) => {
      setUpdatingId(id);
      try {
        const res = await fetch(`/api/handover/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = (await res.json()) as { handover: HandoverRecord };
          setHandovers((prev) =>
            prev.map((h) => (h.id === data.handover.id ? data.handover : h))
          );
        }
      } finally {
        setUpdatingId(null);
      }
    },
    []
  );

  return (
    <div
      className={
        embedded ? "space-y-4" : "mx-auto max-w-[1440px] px-4 py-5 space-y-5"
      }
    >
      {/* Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-400">
            <Hospital className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-white">
              ER Triage Receiving Console
            </h1>
            <p className="text-xs text-slate-400">
              Live pre-arrival ATMIST briefs, medication hazard flags, and bay prep
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
              sseConnected
                ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-300"
                : "border-amber-500/40 bg-amber-950/50 text-amber-300"
            }`}
          >
            <Radio className="h-3 w-3 animate-pulse" />
            {sseConnected ? "SSE Stream Active (<500ms)" : "Connecting..."}
          </span>

          <button
            type="button"
            onClick={() => setChimeEnabled((c) => !c)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            {chimeEnabled ? (
              <Bell className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <BellOff className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span>{chimeEnabled ? "Alert Chime ON" : "Muted"}</span>
          </button>
        </div>
      </div>

      {handovers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-10 text-center space-y-2">
          <Siren className="mx-auto h-9 w-9 text-slate-500" />
          <div className="text-sm font-bold text-slate-200">
            No Pre-Arrival Briefs Received Yet
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            When a bystander or paramedic transmits a GoldenHour brief from the Bystander App, it appears here instantaneously with critical hazard flags and countdown clocks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Incoming Queue */}
          <aside className="lg:col-span-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
              Incoming Pre-Arrival Queue ({handovers.length})
            </div>
            {handovers.map((item) => {
              const selected = activeHandover?.id === item.id;
              const criticalCount = item.hazards.filter(
                (h) => h.severity === "CRITICAL"
              ).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectHandover(item)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-sky-400 bg-sky-950/40 shadow-lg"
                      : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">
                      {item.categoryLabel}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        item.status === "transmitted"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      }`}
                    >
                      {item.status.replace("_", " ")}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-300">
                    {item.selectedHospitalName} •{" "}
                    <strong className="text-sky-300">
                      ETA {item.selectedHospitalEtaMinutes} min
                    </strong>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                      {item.patientSummary}
                    </span>
                    {criticalCount > 0 && (
                      <span className="rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white">
                        {criticalCount} CRITICAL FLAG
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Active ATMIST / SBAR Command Card */}
          {activeHandover && (
            <div className="lg:col-span-8 space-y-4">
              {/* Pinned Critical Red-Flag & Anticoagulant/Allergy Warnings */}
              {activeHandover.hazards.length > 0 && (
                <div className="space-y-2">
                  {activeHandover.hazards.map((hazard) => (
                    <div
                      key={hazard.id}
                      className={`rounded-xl border-2 p-3.5 shadow-lg ${
                        hazard.severity === "CRITICAL"
                          ? "border-rose-500 bg-rose-950/80 text-white"
                          : hazard.severity === "HIGH"
                            ? "border-amber-500 bg-amber-950/70 text-amber-50"
                            : "border-sky-500/60 bg-sky-950/50 text-sky-50"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
                        <div>
                          <div className="text-xs font-extrabold uppercase tracking-wide">
                            {hazard.title}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-100">
                            {hazard.detail}
                          </p>
                          <p className="mt-1 text-xs font-bold text-amber-300">
                            Required ER Order Prep: {hazard.erActionRequired}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Main ATMIST Handover Panel */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-4">
                {(() => {
                  const elapsedMins = Math.max(
                    0,
                    Math.round(
                      (nowMs - new Date(activeHandover.onsetTimestamp).getTime()) /
                        60000
                    )
                  );
                  const remainingMins = Math.max(
                    0,
                    activeHandover.goldenWindowMinutes - elapsedMins
                  );
                  const etaTargetMs =
                    new Date(activeHandover.createdAt).getTime() +
                    activeHandover.selectedHospitalEtaMinutes * 60000;
                  const etaRemainingSecs = Math.max(
                    0,
                    Math.round((etaTargetMs - nowMs) / 1000)
                  );
                  const etaMins = Math.floor(etaRemainingSecs / 60);
                  const etaSecs = etaRemainingSecs % 60;

                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                            {activeHandover.categoryLabel}
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            {activeHandover.id}
                          </span>
                        </div>
                        <h2 className="mt-1 text-lg font-extrabold text-white">
                          En Route to {activeHandover.selectedHospitalName}
                        </h2>
                        {activeHandover.bypassedHospitalSummary && (
                          <p className="text-xs text-amber-300 mt-0.5">
                            Routing Audit: {activeHandover.bypassedHospitalSummary}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="rounded-xl border border-sky-500/40 bg-sky-950/40 px-3 py-2 text-center">
                          <div className="text-[10px] font-bold uppercase text-sky-300">
                            Arrival ETA
                          </div>
                          <div className="font-mono text-xl font-extrabold text-white">
                            {String(etaMins).padStart(2, "0")}:
                            {String(etaSecs).padStart(2, "0")}
                          </div>
                        </div>
                        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-center">
                          <div className="text-[10px] font-bold uppercase text-amber-300">
                            Golden Window Left
                          </div>
                          <div className="font-mono text-xl font-extrabold text-white">
                            {remainingMins}m
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Structured ATMIST Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
                    <div className="font-bold uppercase tracking-wider text-sky-400 text-[11px]">
                      ATMIST Structured Handover
                    </div>
                    <div>
                      <strong className="text-slate-300">A — Age / Patient: </strong>
                      <span className="text-white">{activeHandover.atmist.ageSex}</span>
                    </div>
                    <div>
                      <strong className="text-slate-300">T — Time of Onset: </strong>
                      <span className="text-amber-300">
                        {activeHandover.atmist.timeOfOnset}
                      </span>
                    </div>
                    <div>
                      <strong className="text-slate-300">M — Mechanism: </strong>
                      <span className="text-white">
                        {activeHandover.atmist.mechanismOrCategory}
                      </span>
                    </div>
                    <div>
                      <strong className="text-slate-300">I — Findings: </strong>
                      <span className="text-slate-200">
                        {activeHandover.atmist.injuriesOrSymptoms.join(", ")}
                      </span>
                    </div>
                    <div>
                      <strong className="text-slate-300">S — Signs: </strong>
                      <span className="text-slate-200">
                        {activeHandover.atmist.signsSummary}
                      </span>
                    </div>
                  </div>

                  {/* Scanned Medications & Bystander Checklist */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2.5">
                    <div>
                      <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300 text-[11px]">
                        <Pill className="h-3.5 w-3.5" />
                        <span>Scanned Medications &amp; Allergies</span>
                      </div>
                      {activeHandover.medications.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          No medications scanned yet.
                        </p>
                      ) : (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {activeHandover.medications.map((m) => (
                            <span
                              key={m.id + m.name}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border ${
                                m.drugClass === "anticoagulant" ||
                                m.drugClass === "allergy"
                                  ? "border-rose-500/60 bg-rose-950/60 text-rose-200"
                                  : "border-slate-700 bg-slate-900 text-slate-200"
                              }`}
                            >
                              {m.name} {m.dosage ? `(${m.dosage})` : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400 text-[11px]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Bystander-Verified Actions</span>
                      </div>
                      {activeHandover.completedActions.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          Stabilization checklist pending.
                        </p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {activeHandover.completedActions.map((act) => (
                            <li
                              key={act.stepId}
                              className="flex items-center justify-between gap-2 text-slate-200"
                            >
                              <span>✓ {act.title}</span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {new Date(act.completedAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                {/* Raw Bystander Report */}
                {activeHandover.incidentTranscript && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
                    <span className="font-semibold text-slate-400">
                      Field Intake Transcript:{" "}
                    </span>
                    &ldquo;{activeHandover.incidentTranscript}&rdquo;
                  </div>
                )}

                {/* ER Staff Action Bar (Pushes back live to Bystander App) */}
                <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                      <Stethoscope className="h-4 w-4" />
                      <span>ER Preparation &amp; Live Status Sync</span>
                    </div>
                    {activeHandover.erUpdatedAt && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                        <Clock className="h-3 w-3" />
                        Synced to Bystander
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <label className="text-[11px] font-semibold text-slate-300">
                        Assign Receiving Bay
                      </label>
                      <div className="flex flex-col gap-2">
                        <select
                          value={bayChoice}
                          onChange={(e) => setBayChoice(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                        >
                          {BAY_OPTIONS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={updatingId === activeHandover.id}
                          onClick={() =>
                            void handlePatchHandover(activeHandover.id, {
                              status: "bay_assigned",
                              erAssignedBay: bayChoice,
                              erAckBy: "ER Charge Nurse",
                            })
                          }
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 active:scale-95 disabled:opacity-60"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>Acknowledge &amp; Assign Bay</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <label className="text-[11px] font-semibold text-slate-300">
                        Page Specialist Response Team
                      </label>
                      <div className="flex flex-col gap-2">
                        <select
                          value={teamChoice}
                          onChange={(e) => setTeamChoice(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                        >
                          {SPECIALIST_TEAMS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={updatingId === activeHandover.id}
                          onClick={() =>
                            void handlePatchHandover(activeHandover.id, {
                              status: "specialist_alerted",
                              erAssignedBay: activeHandover.erAssignedBay || bayChoice,
                              erSpecialistTeamAlerted: teamChoice,
                              erAckBy: "ER Triage Lead",
                            })
                          }
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-500 active:scale-95 disabled:opacity-60"
                        >
                          <AlertOctagon className="h-3.5 w-3.5" />
                          <span>Alert Specialist Team</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {activeHandover.status !== "transmitted" && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                      <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span>
                        Confirmed:{" "}
                        <strong>
                          {activeHandover.erAssignedBay || "Bay Assigned"}
                        </strong>
                        {activeHandover.erSpecialistTeamAlerted
                          ? ` • ${activeHandover.erSpecialistTeamAlerted} Paged`
                          : ""}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
