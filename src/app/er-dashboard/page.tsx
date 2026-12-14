import { Suspense } from "react";
import { connection } from "next/server";
import { TopNav } from "@/components/TopNav";
import { ErDashboard } from "@/components/ErDashboard";
import { getAiModeAsync, getServerTimestampMs } from "@/lib/ai-parser";
import { listHandoversAsync } from "@/lib/handover-store";

async function ErDashboardContent() {
  await connection();
  const aiMode = await getAiModeAsync();
  const initialHandovers = await listHandoversAsync();
  const initialTimestampMs = getServerTimestampMs();

  return (
    <div className="min-h-screen flex flex-col bg-[#070b14]">
      <TopNav aiMode={aiMode} />
      <main className="flex-1 pb-10">
        <ErDashboard
          initialHandovers={initialHandovers}
          initialTimestampMs={initialTimestampMs}
        />
      </main>
    </div>
  );
}

export default function ErDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b14] text-slate-300 flex items-center justify-center text-sm">
          Loading ER Triage Receiving Console...
        </div>
      }
    >
      <ErDashboardContent />
    </Suspense>
  );
}
