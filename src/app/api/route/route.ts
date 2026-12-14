import { NextResponse } from "next/server";
import { CLINICAL_PROTOCOLS } from "@/lib/protocols";
import { routeHospitalsForEmergency } from "@/lib/routing";
import { DEMO_SCENARIOS } from "@/lib/scenarios";
import type { EmergencyCategory } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const catParam = searchParams.get("category") as EmergencyCategory | null;
  const category: EmergencyCategory =
    catParam && catParam in CLINICAL_PROTOCOLS ? catParam : "stroke";

  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  const routing = routeHospitalsForEmergency({
    category,
    lat: Number.isFinite(lat) && lat !== 0 ? lat : undefined,
    lng: Number.isFinite(lng) && lng !== 0 ? lng : undefined,
  });

  return NextResponse.json(routing);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      category?: EmergencyCategory;
      lat?: number;
      lng?: number;
      locationLabel?: string;
      scenarioId?: string;
    };

    const scenario = body.scenarioId
      ? DEMO_SCENARIOS.find((s) => s.id === body.scenarioId)
      : undefined;

    const category: EmergencyCategory =
      body.category && body.category in CLINICAL_PROTOCOLS
        ? body.category
        : scenario?.category ?? "stroke";

    const lat = typeof body.lat === "number" ? body.lat : scenario?.location.lat;
    const lng = typeof body.lng === "number" ? body.lng : scenario?.location.lng;
    const locationLabel = body.locationLabel ?? scenario?.location.label;

    const routing = routeHospitalsForEmergency({
      category,
      lat,
      lng,
      locationLabel,
    });

    return NextResponse.json(routing);
  } catch {
    return NextResponse.json(
      { error: "Failed to calculate hospital routing." },
      { status: 500 }
    );
  }
}
