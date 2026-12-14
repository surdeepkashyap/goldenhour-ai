"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Columns2,
  Hospital,
  PhoneCall,
  Radio,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { AIMode } from "@/lib/types";

interface TopNavProps {
  aiMode: AIMode;
  sseConnected?: boolean;
}

export function TopNav({ aiMode, sseConnected = true }: TopNavProps) {
  const pathname = usePathname();

  const navItems = [
    { href: "/", label: "Bystander App", icon: Activity },
    { href: "/er-dashboard", label: "ER Console", icon: Hospital },
    { href: "/demo", label: "Split Demo Mode", icon: Columns2 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#070b14]/95 backdrop-blur-md">
      {/* Persistent Safety & 112/911 Strip */}
      <div className="bg-rose-950/90 border-b border-rose-800/70 px-3 py-1.5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-rose-100">
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong className="font-semibold text-white">Pre-Hospital Stabilization &amp; Routing Co-Pilot</strong>
              <span className="hidden sm:inline text-rose-200">
                {" "}
                — Does not diagnose or replace emergency dispatch.
              </span>
            </span>
          </div>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 font-bold text-white shadow-sm shadow-rose-950 transition hover:bg-rose-500 active:scale-95"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            <span>Call Emergency (112 / 911)</span>
          </a>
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
                  Co-Pilot
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Capability-Aware Triage &amp; ER Handover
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
          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border ${
              aiMode === "gemini"
                ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-300"
                : "bg-slate-900 border-slate-700 text-slate-300"
            }`}
            title={
              aiMode === "gemini"
                ? "Gemini Multimodal AI active with deterministic safety guardrails"
                : "Running 100% deterministic local NLP & safety rules engine"
            }
          >
            {aiMode === "gemini" ? (
              <Sparkles className="h-3 w-3 text-emerald-400" />
            ) : (
              <WifiOff className="h-3 w-3 text-amber-400" />
            )}
            <span>{aiMode === "gemini" ? "Live Gemini AI" : "Offline Safety Engine"}</span>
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
                sseConnected ? "text-sky-400 animate-pulse" : "text-slate-500"
              }`}
            />
            <span className="hidden md:inline">
              {sseConnected ? "ER Live Sync" : "Reconnecting..."}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
