import { NextResponse } from "next/server";
import { getAiModeAsync } from "@/lib/ai-parser";
import {
  getStorageBackendModeAsync,
  listHandoversAsync,
} from "@/lib/handover-store";
import { HOSPITAL_REGISTRY } from "@/lib/hospitals";

export async function GET() {
  const aiMode = await getAiModeAsync();
  const storageBackend = await getStorageBackendModeAsync();
  const handovers = await listHandoversAsync();

  return NextResponse.json({
    status: "ok",
    service: "GoldenHour Pre-Hospital Emergency Coordination & Handover Co-Pilot",
    aiMode,
    storageBackend,
    simulatedHospitalData: true,
    hospitalCount: HOSPITAL_REGISTRY.length,
    activeHandovers: handovers.length,
    timestamp: new Date().toISOString(),
  });
}
