import { Suspense } from "react";
import { connection } from "next/server";
import { SplitDemoShell } from "@/components/SplitDemoShell";
import { getAiModeAsync, getServerTimestampMs } from "@/lib/ai-parser";
import { listHandoversAsync } from "@/lib/handover-store";

async function DemoContent() {
  await connection();
  const aiMode = await getAiModeAsync();
  const initialHandovers = await listHandoversAsync();
  const initialTimestampMs = getServerTimestampMs();

  return (
    <SplitDemoShell
      aiMode={aiMode}
      initialHandovers={initialHandovers}
      initialTimestampMs={initialTimestampMs}
    />
  );
}

export default function DemoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b14] text-slate-300 flex items-center justify-center text-sm">
          Loading GoldenHour Split Demo Mode...
        </div>
      }
    >
      <DemoContent />
    </Suspense>
  );
}
