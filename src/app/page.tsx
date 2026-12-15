import { Suspense } from "react";
import { connection } from "next/server";
import { TopNav } from "@/components/TopNav";
import { BystanderApp } from "@/components/BystanderApp";
import { getAiModeAsync, getServerTimestampMs } from "@/lib/ai-parser";

async function BystanderContent() {
  await connection();
  const aiMode = await getAiModeAsync();
  const initialTimestampMs = getServerTimestampMs();

  return (
    <div className="min-h-screen flex flex-col bg-[#070b14]">
      <TopNav aiMode={aiMode} />
      <main className="flex-1 pb-10">
        <BystanderApp
          initialAiMode={aiMode}
          initialTimestampMs={initialTimestampMs}
        />
      </main>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b14] text-slate-300 flex items-center justify-center text-sm">
          Loading GoldenHour Emergency Co-Pilot...
        </div>
      }
    >
      <BystanderContent />
    </Suspense>
  );
}
