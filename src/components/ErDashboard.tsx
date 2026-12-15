"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  Hospital,
  Lock,
  LogOut,
  Pill,
  Radio,
  ShieldCheck,
  Siren,
  Stethoscope,
  UserCheck,
  XCircle,
} from "lucide-react";
import { HOSPITAL_REGISTRY } from "@/lib/hospitals";
import { LAST_DOSE_LABELS } from "@/lib/medications";
import { CLINICAL_PROTOCOLS } from "@/lib/protocols";
import type { HandoverRecord } from "@/lib/types";

export interface ErSessionInfo {
  authenticated: boolean;
  role?: string;
  hospitalId?: string | null;
}

interface ErDashboardProps {
  initialHandovers: HandoverRecord[];
  initialTimestampMs: number;
  initialSession: ErSessionInfo;
  embedded?: boolean;
  onSseStatusChange?: (connected: boolean) => void;
  sessionRefreshNonce?: number;
}

const BAY_OPTIONS = [
  "Stroke CT Bay 2",
  "Trauma Resus Bay 1",
  "Cath Lab Resus Bay 1",
  "Resus Bay A (Airway)",
  "Resus / Tox Bay 3",
];

const SPECIALIST_TEAMS = [
  "Acute Stroke & Neuro-Imaging Team",
  "Acute Cardiology & Cath Lab Team",
  "Trauma Surgery & Resuscitation Team",
  "Emergency Toxicology & Critical Care Team",
  "Emergency Airway & ENT/ICU Team",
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

const DEMO_PASSCODE_HINTS: Record<string, string> = {
  all: "goldenhour-cmd-demo",
  "hosp-vikram-neuro": "vikram-er-demo",
  "hosp-metro-trauma": "metro-er-demo",
  "hosp-district-tox": "district-er-demo",
  "hosp-kaveri-community": "kaveri-er-demo",
  "hosp-lakeview-diverted": "lakeview-er-demo",
};

export function ErDashboard({
  initialHandovers,
  initialTimestampMs,
  initialSession,
  embedded = false,
  onSseStatusChange,
  sessionRefreshNonce = 0,
}: ErDashboardProps) {
  const [session, setSession] = useState<ErSessionInfo>(initialSession);
  const [loginHospitalId, setLoginHospitalId] = useState("all");
  const [passcodeInput, setPasscodeInput] = useState("goldenhour-cmd-demo");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [handovers, setHandovers] = useState<HandoverRecord[]>(initialHandovers);
  const [standDownNotices, setStandDownNotices] = useState<
    Array<{ handoverId: string; reason: string; timestamp: string }>
  >([]);
  const [exportedFhir, setExportedFhir] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialHandovers[0]?.id ?? null
  );
  const [chimeEnabled, setChimeEnabled] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [nowMs, setNowMs] = useState(initialTimestampMs);
  const [bayChoice, setBayChoice] = useState<string>("Stroke CT Bay 2");
  const [teamChoice, setTeamChoice] = useState<string>(
    "Acute Stroke & Neuro-Imaging Team"
  );
  const [notesDraft, setNotesDraft] = useState<string>("");
  const [queueFilter, setQueueFilter] = useState<
    "all" | "active" | "prepped" | "arrived" | "closed"
  >("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const chimeRef = useRef(chimeEnabled);

  useEffect(() => {
    chimeRef.current = chimeEnabled;
  }, [chimeEnabled]);

  // Live 1-second clock for ETA & discovery countdowns
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Re-check session when parent demo shell signs in
  useEffect(() => {
    if (sessionRefreshNonce === 0) return;
    void (async () => {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      if (res.ok) {
        const s = (await res.json()) as ErSessionInfo;
        setSession(s);
      }
    })();
  }, [sessionRefreshNonce]);

  // Authenticated SSE + HTTPS polling fallback
  useEffect(() => {
    if (!session.authenticated) {
      return;
    }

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
        setNotesDraft(incoming.erNotes || "");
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
        setHandovers((prev) => {
          const exists = prev.some((h) => h.id === updated.id);
          if (!exists) return [updated, ...prev];
          return prev.map((h) =>
            h.id === updated.id && updated.version >= h.version ? updated : h
          );
        });
      } catch {
        // ignore
      }
    };

    const onRevoked = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as {
          handoverId?: string;
          reason?: string;
          timestamp?: string;
        };
        if (!data.handoverId) return;
        setHandovers((prev) => prev.filter((h) => h.id !== data.handoverId));
        setStandDownNotices((prev) => [
          {
            handoverId: data.handoverId!,
            reason:
              data.reason ||
              "Case cancelled or rerouted to another facility — release prepped bay (PHI redacted).",
            timestamp: data.timestamp || new Date().toISOString(),
          },
          ...prev.filter((n) => n.handoverId !== data.handoverId).slice(0, 4),
        ]);
      } catch {
        // ignore
      }
    };

    es.addEventListener("snapshot", onSnapshot);
    es.addEventListener("handover_created", onCreated);
    es.addEventListener("handover_updated", onUpdated);
    es.addEventListener("handover_rerouted", onUpdated);
    es.addEventListener("handover_cancelled", onUpdated);
    es.addEventListener("access_revoked", onRevoked);

    const pollTimer = setInterval(() => {
      void (async () => {
        try {
          const res = await fetch("/api/handover", { cache: "no-store" });
          if (res.status === 401) {
            setSession({ authenticated: false });
            setSseConnected(false);
            onSseStatusChange?.(false);
            return;
          }
          if (!res.ok) return;
          const data = (await res.json()) as { handovers?: HandoverRecord[] };
          if (!Array.isArray(data.handovers)) return;
          const incomingList = data.handovers;
          setHandovers((prev) => {
            if (
              incomingList.length > 0 &&
              !prev.some((p) => p.id === incomingList[0].id)
            ) {
              const newest = incomingList[0];
              setSelectedId(newest.id);
              const proto = CLINICAL_PROTOCOLS[newest.category];
              setBayChoice(newest.erAssignedBay || proto.defaultBayPrefix);
              setTeamChoice(
                newest.erSpecialistTeamAlerted || proto.recommendedSpecialistTeam
              );
              if (chimeRef.current) playErAlertChime();
            }
            const prevSig = prev.map((h) => `${h.id}:${h.version}`).join("|");
            const nextSig = incomingList
              .map((h) => `${h.id}:${h.version}`)
              .join("|");
            return prevSig === nextSig ? prev : incomingList;
          });
        } catch {
          // ignore transient poll error
        }
      })();
    }, 3000);

    return () => {
      clearInterval(pollTimer);
      es.removeEventListener("snapshot", onSnapshot);
      es.removeEventListener("handover_created", onCreated);
      es.removeEventListener("handover_updated", onUpdated);
      es.removeEventListener("handover_rerouted", onUpdated);
      es.removeEventListener("handover_cancelled", onUpdated);
      es.removeEventListener("access_revoked", onRevoked);
      es.close();
    };
  }, [session.authenticated, onSseStatusChange]);

  const filteredHandovers = useMemo(() => {
    return handovers.filter((h) => {
      if (queueFilter === "all") return true;
      if (queueFilter === "active") {
        return h.status === "transmitted" || h.status === "rerouted" || h.status === "received";
      }
      if (queueFilter === "prepped") {
        return (
          h.status === "acknowledged" ||
          h.status === "bay_assigned" ||
          h.status === "specialist_alerted"
        );
      }
      if (queueFilter === "arrived") return h.status === "arrived";
      if (queueFilter === "closed") return h.status === "cancelled";
      return true;
    });
  }, [handovers, queueFilter]);

  const activeHandover = useMemo(
    () =>
      filteredHandovers.find((h) => h.id === selectedId) ??
      filteredHandovers[0] ??
      null,
    [filteredHandovers, selectedId]
  );

  const selectHandover = useCallback((item: HandoverRecord) => {
    setSelectedId(item.id);
    const proto = CLINICAL_PROTOCOLS[item.category];
    setBayChoice(item.erAssignedBay || proto.defaultBayPrefix);
    setTeamChoice(
      item.erSpecialistTeamAlerted || proto.recommendedSpecialistTeam
    );
    setNotesDraft(item.erNotes || "");
    setActionError(null);
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setIsLoggingIn(true);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passcode: passcodeInput,
          hospitalId: loginHospitalId,
          role: loginHospitalId === "all" ? "admin_demo" : "er_staff",
        }),
      });
      const data = (await res.json()) as ErSessionInfo & { error?: string };
      if (!res.ok) {
        setAuthError(data.error || "Sign-in failed.");
        return;
      }
      setSession({
        authenticated: true,
        role: data.role,
        hospitalId: data.hospitalId,
      });

      const listRes = await fetch("/api/handover", { cache: "no-store" });
      if (listRes.ok) {
        const listData = (await listRes.json()) as {
          handovers: HandoverRecord[];
        };
        setHandovers(listData.handovers);
        if (listData.handovers[0]) {
          selectHandover(listData.handovers[0]);
        }
      }
    } catch {
      setAuthError("Could not reach authentication service.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/session", { method: "DELETE" });
    setSession({ authenticated: false });
    setSseConnected(false);
    onSseStatusChange?.(false);
    setHandovers([]);
    setSelectedId(null);
  };

  const handlePatchHandover = useCallback(
    async (
      record: HandoverRecord,
      patch: {
        status?: HandoverRecord["status"];
        erAssignedBay?: string;
        erSpecialistTeamAlerted?: string;
        erAckBy?: string;
        erNotes?: string;
      }
    ) => {
      setUpdatingId(record.id);
      setActionError(null);
      try {
        const res = await fetch(`/api/handover/${record.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...patch,
            expectedVersion: record.version,
            idempotencyKey: `er-${record.id}-v${record.version}-${patch.status || "notes"}-${Date.now()}`,
          }),
        });
        const data = (await res.json()) as {
          handover?: HandoverRecord;
          error?: string;
        };
        if (res.status === 409 && data.handover) {
          setHandovers((prev) =>
            prev.map((h) => (h.id === data.handover!.id ? data.handover! : h))
          );
          setActionError(
            data.error || "State changed concurrently; synced to latest server version."
          );
          return;
        }
        if (!res.ok) {
          setActionError(data.error || "Failed to update handover.");
          return;
        }
        if (data.handover) {
          setHandovers((prev) =>
            prev.map((h) => (h.id === data.handover!.id ? data.handover! : h))
          );
        }
      } finally {
        setUpdatingId(null);
      }
    },
    []
  );

  const handleCancelFromEr = async (record: HandoverRecord) => {
    setUpdatingId(record.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/handover/${record.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: record.version,
          reason: "Closed / cancelled by ER triage console",
        }),
      });
      const data = (await res.json()) as {
        handover?: HandoverRecord;
        error?: string;
      };
      if (res.ok && data.handover) {
        setHandovers((prev) => prev.filter((h) => h.id !== data.handover!.id));
      } else {
        setActionError(data.error || "Failed to close case.");
      }
    } finally {
      setUpdatingId(null);
    }
  };

  if (!session.authenticated) {
    return (
      <div
        className={
          embedded ? "space-y-4" : "mx-auto max-w-xl px-4 py-10 space-y-5"
        }
      >
        <div className="rounded-2xl border border-sky-500/40 bg-slate-900/90 p-5 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-white">
                ER Triage Console Authentication Required
              </h1>
              <p className="text-xs text-slate-400">
                Handover records &amp; SSE streams require hospital-scoped authorization.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSignIn(e)} className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-300">
                Facility Scope (Simulated Hospital Role)
              </label>
              <select
                value={loginHospitalId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setLoginHospitalId(nextId);
                  setPasscodeInput(DEMO_PASSCODE_HINTS[nextId] ?? "");
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="all">
                  Regional / Demo Command (All Simulated Hospitals)
                </option>
                {HOSPITAL_REGISTRY.filter((h) => h.capabilities.length > 0).map(
                  (h) => (
                    <option key={h.id} value={h.id}>
                      {h.shortName} ({h.id})
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-slate-300">
                Facility Credential / Demo Passcode
              </label>
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
              <p className="text-[11px] text-slate-400">
                Selected scope credential:{" "}
                <code className="font-mono text-amber-300">
                  {DEMO_PASSCODE_HINTS[loginHospitalId] || "configure-env-passcode"}
                </code>{" "}
                (per-facility credentials in demo; production requires hospital OIDC/SAML SSO).
              </p>
            </div>

            {authError && (
              <div className="rounded-lg border border-rose-500 bg-rose-950/60 px-3 py-2 text-rose-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
            >
              {isLoggingIn ? "Signing In..." : "Sign In & Subscribe to Live SSE"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const scopedHospitalLabel =
    !session.hospitalId || session.hospitalId === "all"
      ? "All Simulated Hospitals"
      : HOSPITAL_REGISTRY.find((h) => h.id === session.hospitalId)?.shortName ??
        session.hospitalId;

  const effectiveSseConnected = session.authenticated && sseConnected;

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
              Scope: <strong className="text-sky-300">{scopedHospitalLabel}</strong> • Condition-specific pre-arrival handovers
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
              effectiveSseConnected
                ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-300"
                : "border-amber-500/40 bg-amber-950/50 text-amber-300"
            }`}
          >
            <Radio className="h-3 w-3" />
            {effectiveSseConnected ? "SSE Push + 3s Poll Sync" : "Reconnecting SSE..."}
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
            <span>{chimeEnabled ? "Chime ON" : "Muted"}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-amber-500/60 bg-amber-950/50 px-4 py-2 text-xs text-amber-200">
          {actionError}
        </div>
      )}

      {standDownNotices.length > 0 && (
        <div className="rounded-xl border border-amber-500/70 bg-amber-950/60 px-4 py-2.5 text-xs text-amber-100 space-y-1">
          <div className="flex items-center justify-between gap-2 font-bold text-amber-300">
            <span>Stand-Down Notice (Case Rerouted / Cancelled — PHI Redacted)</span>
            <button
              type="button"
              onClick={() => setStandDownNotices([])}
              className="text-[10px] underline text-amber-200"
            >
              Dismiss
            </button>
          </div>
          {standDownNotices.map((n) => (
            <div key={n.handoverId}>
              <code className="font-mono">{n.handoverId}</code>: {n.reason}
            </div>
          ))}
        </div>
      )}

      {handovers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-10 text-center space-y-2">
          <Siren className="mx-auto h-9 w-9 text-slate-500" />
          <div className="text-sm font-bold text-slate-200">
            No Active Pre-Arrival Handovers in This Scope
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Incoming handovers matching your hospital scope appear here via authenticated SSE + 3-second polling fallback.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <aside className="lg:col-span-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Queue ({filteredHandovers.length}/{handovers.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["all", "All"],
                    ["active", "Incoming"],
                    ["prepped", "Prepped"],
                    ["arrived", "Arrived"],
                    ["closed", "Closed"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setQueueFilter(key)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold border transition ${
                      queueFilter === key
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-slate-700 bg-slate-950 text-slate-400 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {filteredHandovers.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                No cases match this queue filter.
              </div>
            ) : (
              filteredHandovers.map((item) => {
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
                          item.status === "cancelled"
                            ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                            : item.status === "arrived"
                              ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                              : item.status === "transmitted" ||
                                  item.status === "rerouted"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        }`}
                      >
                        {item.status.replace("_", " ")} (v{item.version})
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-300">
                      {item.selectedHospitalName} •{" "}
                      <strong className="text-sky-300">
                        ~{item.selectedHospitalEtaMinutes}m (Sim)
                      </strong>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                        {item.conditionHandover.templateType}
                      </span>
                      {criticalCount > 0 && (
                        <span className="rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white">
                          {criticalCount} EXPOSURE FLAG
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </aside>

          {activeHandover && (
            <div className="lg:col-span-8 space-y-4">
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
                            Requested Clinician Review: {hazard.erActionRequired}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeHandover.medicationConflictNote && (
                <div className="rounded-xl border border-amber-500 bg-amber-950/60 p-3 text-xs text-amber-100">
                  <strong>Conflicting Medication History Preserved:</strong>{" "}
                  {activeHandover.medicationConflictNote}
                </div>
              )}

              <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-4">
                {(() => {
                  const etaTargetMs =
                    new Date(activeHandover.createdAt).getTime() +
                    activeHandover.selectedHospitalEtaMinutes * 60000;
                  const etaRemainingSecs = Math.max(
                    0,
                    Math.round((etaTargetMs - nowMs) / 1000)
                  );
                  const etaMins = Math.floor(etaRemainingSecs / 60);
                  const etaSecs = etaRemainingSecs % 60;
                  const discoveryMins = Math.max(
                    0,
                    Math.round(
                      (nowMs -
                        new Date(
                          activeHandover.timeline.symptomDiscoveryTimestamp
                        ).getTime()) /
                        60000
                    )
                  );

                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                            {activeHandover.categoryLabel}
                          </span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                            {activeHandover.id} • v{activeHandover.version}
                          </span>
                        </div>
                        <h2 className="mt-1 text-lg font-extrabold text-white">
                          Destination: {activeHandover.selectedHospitalName} (Simulated)
                        </h2>
                        {activeHandover.bypassedHospitalSummary && (
                          <p className="text-xs text-amber-300 mt-0.5">
                            Exclusion Note: {activeHandover.bypassedHospitalSummary}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="rounded-xl border border-sky-500/40 bg-sky-950/40 px-3 py-2 text-center">
                          <div className="text-[10px] font-bold uppercase text-sky-300">
                            Sim Arrival
                          </div>
                          <div className="font-mono text-xl font-extrabold text-white">
                            {String(etaMins).padStart(2, "0")}:
                            {String(etaSecs).padStart(2, "0")}
                          </div>
                        </div>
                        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-center">
                          <div className="text-[10px] font-bold uppercase text-amber-300">
                            Discovered
                          </div>
                          <div className="font-mono text-xl font-extrabold text-white">
                            {discoveryMins}m
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Condition-Specific Handover Template */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
                    <div className="font-bold uppercase tracking-wider text-sky-400 text-[11px]">
                      {activeHandover.conditionHandover.templateLabel} (
                      {activeHandover.conditionHandover.templateType})
                    </div>
                    {activeHandover.conditionHandover.sections.map((sec) => (
                      <div key={sec.heading}>
                        <strong className="text-slate-300">{sec.heading}: </strong>
                        <span className="text-slate-100">{sec.value}</span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2.5">
                    <div>
                      <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300 text-[11px]">
                        <Pill className="h-3.5 w-3.5" />
                        <span>Reported Medications &amp; Provenance</span>
                      </div>
                      {activeHandover.medications.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          No medications reported.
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
                              {m.name}
                              {m.lastDoseWindow
                                ? ` [${LAST_DOSE_LABELS[m.lastDoseWindow]}]`
                                : ""}
                              {" • "}
                              <span className="opacity-75">
                                {m.confirmedByUser ? "confirmed" : m.source}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400 text-[11px]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Bystander-Logged Actions</span>
                      </div>
                      {activeHandover.completedActions.length === 0 ? (
                        <p className="mt-1 text-slate-400">
                          No checklist steps completed yet.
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

                {activeHandover.incidentTranscript && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
                    <span className="font-semibold text-slate-400">
                      Reported Bystander Transcript (Unverified Context):{" "}
                    </span>
                    &ldquo;{activeHandover.incidentTranscript}&rdquo;
                  </div>
                )}

                {/* ER Actions & Notes */}
                <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                      <Stethoscope className="h-4 w-4" />
                      <span>ER Preparation &amp; Versioned Updates</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={updatingId === activeHandover.id}
                        onClick={() =>
                          void handlePatchHandover(activeHandover, {
                            status: "acknowledged",
                            erAckBy: "ER Charge Nurse",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Acknowledge Receipt
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === activeHandover.id}
                        onClick={() =>
                          void handlePatchHandover(activeHandover, {
                            status: "arrived",
                            erAckBy: "ER Triage Desk",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Patient Arrived
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === activeHandover.id}
                        onClick={() => void handleCancelFromEr(activeHandover)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-950/40 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-900/50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Close / Cancel Case
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator === "undefined" || !navigator.clipboard) return;
                          const bundle = {
                            resourceType: "Bundle",
                            type: "message",
                            timestamp: activeHandover.updatedAt,
                            goldenHourVersion: activeHandover.version,
                            template: activeHandover.conditionHandover.templateType,
                            timeline: activeHandover.timeline,
                            medications: activeHandover.medications,
                            hazards: activeHandover.hazards,
                            actionsCompleted: activeHandover.completedActions,
                            erStatus: activeHandover.status,
                            erAssignedBay: activeHandover.erAssignedBay,
                          };
                          void navigator.clipboard.writeText(JSON.stringify(bundle, null, 2));
                          setExportedFhir(true);
                          setTimeout(() => setExportedFhir(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
                        title="Copy structured FHIR-style JSON bundle for EHR/HIS ingestion"
                      >
                        {exportedFhir ? "Copied JSON!" : "Export FHIR JSON"}
                      </button>
                    </div>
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
                            void handlePatchHandover(activeHandover, {
                              status: "bay_assigned",
                              erAssignedBay: bayChoice,
                              erAckBy: "ER Charge Nurse",
                            })
                          }
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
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
                            void handlePatchHandover(activeHandover, {
                              status: "specialist_alerted",
                              erAssignedBay: activeHandover.erAssignedBay || bayChoice,
                              erSpecialistTeamAlerted: teamChoice,
                              erAckBy: "ER Triage Lead",
                            })
                          }
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-500"
                        >
                          <AlertOctagon className="h-3.5 w-3.5" />
                          <span>Alert Specialist Team</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Staff Triage Notes */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="ER triage notes (e.g., Prepare coagulation panel, notify on-call radiologist)..."
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      disabled={updatingId === activeHandover.id}
                      onClick={() =>
                        void handlePatchHandover(activeHandover, {
                          erNotes: notesDraft,
                        })
                      }
                      className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      Save Notes
                    </button>
                  </div>

                  {activeHandover.status !== "transmitted" && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                      <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span>
                        Confirmed (v{activeHandover.version}):{" "}
                        <strong>
                          {activeHandover.erAssignedBay || "Acknowledged"}
                        </strong>
                        {activeHandover.erSpecialistTeamAlerted
                          ? ` • ${activeHandover.erSpecialistTeamAlerted} Paged`
                          : ""}
                      </span>
                    </div>
                  )}
                </div>

                {/* Immutable Audit History */}
                <details className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
                  <summary className="cursor-pointer font-bold text-slate-300 flex items-center gap-1.5">
                    <FileClock className="h-3.5 w-3.5 text-sky-400" />
                    <span>
                      Immutable Case Audit History ({activeHandover.auditLog.length} events)
                    </span>
                  </summary>
                  <ul className="mt-2 space-y-1.5 text-[11px] text-slate-300">
                    {activeHandover.auditLog.map((evt) => (
                      <li
                        key={evt.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-1"
                      >
                        <span>
                          <strong className="text-sky-300">v{evt.versionAfter}</strong>{" "}
                          [{evt.actorRole}] {evt.action}: {evt.details}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(evt.timestamp).toLocaleTimeString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
