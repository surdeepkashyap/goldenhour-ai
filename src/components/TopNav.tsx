"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Columns2,
  Download,
  Hospital,
  PhoneCall,
  Radio,
  ShieldAlert,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { AIMode } from "@/lib/types";

type DispatchPresetKey = "india_112" | "india_108" | "intl_911";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface TopNavProps {
  aiMode: AIMode;
  sseConnected?: boolean;
  emergencyPreset?: DispatchPresetKey;
}

const DISPATCH_PRESETS = {
  india_112: {
    dialNumber: "112",
    label: "India 112",
    buttonLabel: "Open Dialler: Call 112 (India)",
    note: "Primary India: 112 • State Ambulance: 108 • Intl: 911",
  },
  india_108: {
    dialNumber: "108",
    label: "Ambulance 108",
    buttonLabel: "Open Dialler: Call 108 (Ambulance)",
    note: "State Ambulance: 108 • National Emergency: 112",
  },
  intl_911: {
    dialNumber: "911",
    label: "Intl 911",
    buttonLabel: "Open Dialler: Call 911",
    note: "International Config: 911 • India Unified: 112",
  },
};

export function TopNav({
  aiMode,
  sseConnected = false,
  emergencyPreset = "india_112",
}: TopNavProps) {
  const pathname = usePathname();
  const [selectedPreset, setSelectedPreset] =
    useState<DispatchPresetKey>(emergencyPreset);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const dispatch = DISPATCH_PRESETS[selectedPreset];

  const navItems = [
    { href: "/", label: "Bystander App", icon: Activity },
    { href: "/er-dashboard", label: "ER Console", icon: Hospital },
    { href: "/demo", label: "Split Demo Mode", icon: Columns2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#070b14]/95 backdrop-blur-md">
      {/* Persistent Non-Diagnostic & Emergency Escalation Strip */}
      <div className="bg-rose-950/90 border-b border-rose-800/70 px-3 py-1.5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-rose-100">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong className="font-semibold text-white">
                Non-Diagnostic Emergency Coordination Demo
              </strong>
              <span className="hidden md:inline text-rose-200">
                {" "}
                — Protocols pending clinician review. Do not enter real identifiable patient data.
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden lg:inline text-[11px] text-rose-200/85">
              {dispatch.note}
            </span>
            <select
              aria-label="Emergency Number Region"
              value={selectedPreset}
              onChange={(e) =>
                setSelectedPreset(e.target.value as DispatchPresetKey)
              }
              className="rounded-lg border border-rose-700/80 bg-rose-950 px-2 py-1 text-[11px] font-semibold text-rose-100"
            >
              <option value="india_112">Region: India 112</option>
              <option value="india_108">Region: State 108</option>
              <option value="intl_911">Region: Intl 911</option>
            </select>
            <a
              href={`tel:${dispatch.dialNumber}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 font-bold text-white shadow-sm shadow-rose-950 transition hover:bg-rose-500 active:scale-95"
              title="Opens your device dialler for user-confirmed calling"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>{dispatch.buttonLabel}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Primary Nav Row */}
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 shadow-lg shadow-amber-950/50">
              <Activity className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">
                  GoldenHour
                </span>
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 border border-amber-500/30">
                  Demo Prototype
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Information Continuity &amp; Pre-Arrival Handover
              </p>
            </div>
          </Link>
        </div>

        <nav className="flex items-center gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-amber-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {installPrompt && (
            <button
              type="button"
              onClick={() => void handleInstallPwa()}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/60 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-900/60"
            >
              <Download className="h-3 w-3" />
              <span>Install App</span>
            </button>
          )}
          <span className="hidden xl:inline-flex items-center rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-300">
            Simulated Hospitals
          </span>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border ${
              aiMode === "gemini"
                ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-300"
                : "bg-slate-900 border-slate-700 text-slate-300"
            }`}
            title={
              aiMode === "gemini"
                ? "Gemini API active for intake/label parsing; rules remain deterministic"
                : "Local deterministic parsing while loaded (no external AI key active)"
            }
          >
            {aiMode === "gemini" ? (
              <Sparkles className="h-3 w-3 text-emerald-400" />
            ) : (
              <WifiOff className="h-3 w-3 text-amber-400" />
            )}
            <span>
              {aiMode === "gemini" ? "Gemini Parser Active" : "Local Rule Engine"}
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border ${
              sseConnected
                ? "bg-sky-950/60 border-sky-700/50 text-sky-300"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            <Radio
              className={`h-3 w-3 ${
                sseConnected ? "text-sky-400" : "text-slate-500"
              }`}
            />
            <span className="hidden md:inline">
              {sseConnected ? "SSE Stream Connected" : "SSE Standby / Auth Needed"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
