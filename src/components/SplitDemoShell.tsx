"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, KeyRound, Play, Sparkles } from "lucide-react";
import { BystanderApp } from "./BystanderApp";
import { ErDashboard, type ErSessionInfo } from "./ErDashboard";
import { TopNav } from "./TopNav";
import { DEMO_SCENARIOS } from "@/lib/scenarios";
import type { AIMode, DemoScenario, HandoverRecord } from "@/lib/types";

interface SplitDemoShellProps {
  aiMode: AIMode;
  initialHandovers: HandoverRecord[];
  initialTimestampMs: number;
  initialSession: ErSessionInfo;
}

export function SplitDemoShell({
  aiMode,
  initialHandovers,
  initialTimestampMs,
  initialSession,
}: SplitDemoShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [sessionRefreshNonce, setSessionRefreshNonce] = useState(0);
  const [demoUnlocked, setDemoUnlocked] = useState(initialSession.authenticated);
  const [selectedScenario, setSelectedScenario] = useState<{
    scenario: DemoScenario;
    nonce: number;
    timestampMs: number;
  } | null>(null);

  const launchScenario = (scenario: DemoScenario) => {
    setSelectedScenario((prev) => ({
      scenario,
      nonce: (prev?.nonce ?? 0) + 1,
      timestampMs: Date.now(),
    }));
  };

  const handleUnlockDemoEr = async () => {
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        passcode: "goldenhour-cmd-demo",
        hospitalId: "all",
        role: "admin_demo",
      }),
    });
    if (res.ok) {
      setDemoUnlocked(true);
      setSessionRefreshNonce((n) => n + 1);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#070b14]">
      <TopNav aiMode={aiMode} sseConnected={sseConnected} />

      {/* Collapsible Demo Scenarios Bar */}
      <div className="border-b border-slate-800 bg-slate-900/95">
        <div className="mx-auto max-w-[1600px] px-4 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <Sparkles className="h-4 w-4" />
              <span>
                Split Demonstration Mode — Simulated Scenarios &amp; Authenticated ER View
              </span>
            </div>
            <div className="flex items-center gap-2">
              {!demoUnlocked && (
                <button
                  type="button"
                  onClick={() => void handleUnlockDemoEr()}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Authenticate Demo ER Pane</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
              >
                <span>{drawerOpen ? "Hide Scenarios" : "Demo Scenarios"}</span>
                {drawerOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {drawerOpen && (
            <div className="mt-2.5 grid grid-cols-1 md:grid-cols-3 gap-2.5 pb-1">
              {DEMO_SCENARIOS.map((sc) => {
                const isSelected = selectedScenario?.scenario.id === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => launchScenario(sc)}
                    className={`group rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? "border-amber-400 bg-amber-500/15"
                        : "border-slate-700/80 bg-slate-950/90 hover:border-amber-400/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                        {sc.badge}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 group-hover:translate-x-0.5 transition">
                        <Play className="h-3 w-3" />
                        Load Case
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-extrabold text-white">
                      {sc.title}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400 leading-snug">
                      {sc.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Live Split Screen */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 min-w-0 rounded-3xl border-2 border-slate-700/80 bg-[#090e1a] p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Field / Bystander Interface
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                Demo Mode (No Real PII)
              </span>
            </div>
            <div className="max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
              <BystanderApp
                key={
                  selectedScenario
                    ? `${selectedScenario.scenario.id}-${selectedScenario.nonce}`
                    : "default-demo"
                }
                initialAiMode={aiMode}
                initialTimestampMs={
                  selectedScenario?.timestampMs ?? initialTimestampMs
                }
                embedded
                initialScenario={selectedScenario?.scenario ?? null}
              />
            </div>
          </div>

          <div className="lg:col-span-7 min-w-0 rounded-3xl border-2 border-sky-900/60 bg-[#090e1a] p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                ER Receiving Console (Authenticated SSE)
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                Versioned Updates
              </span>
            </div>
            <div className="max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
              <ErDashboard
                initialHandovers={initialHandovers}
                initialTimestampMs={initialTimestampMs}
                initialSession={initialSession}
                embedded
                onSseStatusChange={setSseConnected}
                sessionRefreshNonce={sessionRefreshNonce}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
