import { NextResponse } from "next/server";
import { getAiModeAsync } from "@/lib/ai-parser";
import { listHandoversAsync } from "@/lib/handover-store";
import { HOSPITAL_REGISTRY } from "@/lib/hospitals";

export async function GET() {
  const aiMode = await getAiModeAsync();
  const handovers = await listHandoversAsync();

  return NextResponse.json({
    status: "ok",
    service: "GoldenHour Pre-Hospital Triage & ER Handover Co-Pilot",
    aiMode,
    hospitalCount: HOSPITAL_REGISTRY.length,
    activeHandovers: handovers.length,
    timestamp: new Date().toISOString(),
  });
}
