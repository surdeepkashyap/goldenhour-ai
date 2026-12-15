"use client";

import { useState } from "react";
import { ErDashboard, type ErSessionInfo } from "./ErDashboard";
import { TopNav } from "./TopNav";
import type { AIMode, HandoverRecord } from "@/lib/types";

interface ErDashboardShellProps {
  aiMode: AIMode;
  initialHandovers: HandoverRecord[];
  initialTimestampMs: number;
  initialSession: ErSessionInfo;
}

export function ErDashboardShell({
  aiMode,
  initialHandovers,
  initialTimestampMs,
  initialSession,
}: ErDashboardShellProps) {
  const [sseConnected, setSseConnected] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#070b14]">
      <TopNav aiMode={aiMode} sseConnected={sseConnected} />
      <main className="flex-1 pb-10">
        <ErDashboard
          initialHandovers={initialHandovers}
          initialTimestampMs={initialTimestampMs}
          initialSession={initialSession}
          onSseStatusChange={setSseConnected}
        />
      </main>
    </div>
  );
}
