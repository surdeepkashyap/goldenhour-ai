import { HOSPITAL_REGISTRY } from "./hospitals";
import { CAPABILITY_LABELS, CLINICAL_PROTOCOLS } from "./protocols";
import type {
  EmergencyCategory,
  EvaluatedHospital,
  HospitalCapability,
  HospitalFacility,
  RoutingResult,
} from "./types";

const EARTH_RADIUS_KM = 6371;

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function estimateTravelMinutes(distanceKm: number): number {
  // Realistic urban/suburban emergency transport speed (~28 km/h effective average) + 2 min dispatch/egress
  const mins = Math.round((distanceKm / 28) * 60 + 2);
  return Math.max(3, mins);
}

/**
 * Deterministic Capability-Aware Hospital Routing Engine.
 * Evaluates every facility against the required capabilities for the emergency category,
 * diversion status, and ICU capacity. Closer unequipped/diverted clinics are explicitly
 * marked BYPASSED with exact clinical reasons so families avoid fatal "nearest clinic" delays.
 */
export function routeHospitalsForEmergency(params: {
  category: EmergencyCategory;
  lat?: number;
  lng?: number;
  locationLabel?: string;
  hospitals?: HospitalFacility[];
}): RoutingResult {
  const {
    category,
    lat = 37.7745,
    lng = -122.4215,
    locationLabel = "Current Incident Location",
    hospitals = HOSPITAL_REGISTRY,
  } = params;

  const protocol = CLINICAL_PROTOCOLS[category];
  const required = protocol.requiredCapabilities;
  const preferred = protocol.preferredCapabilities;

  const evaluated: EvaluatedHospital[] = hospitals.map((hospital) => {
    const distanceKm = calculateHaversineKm(lat, lng, hospital.lat, hospital.lng);
    const etaMinutes = estimateTravelMinutes(distanceKm);

    const matchedCapabilities = [...required, ...preferred].filter((cap) =>
      hospital.capabilities.includes(cap)
    );
    const missingRequiredCapabilities = required.filter(
      (cap) => !hospital.capabilities.includes(cap)
    );

    const bypassReasons: string[] = [];

    if (hospital.diversionStatus === "DIVERTING_ALL") {
      bypassReasons.push("Currently on Full ER Diversion (0 ICU beds)");
    } else if (
      hospital.diversionStatus === "DIVERTING_TRAUMA" &&
      category === "trauma"
    ) {
      bypassReasons.push("Currently on Trauma Diversion");
    }

    if (missingRequiredCapabilities.length > 0) {
      const missingLabels = missingRequiredCapabilities
        .map((c: HospitalCapability) => CAPABILITY_LABELS[c])
        .join(" + ");
      bypassReasons.push(`Missing required ${missingLabels}`);
    }

    if (
      hospital.icuBedsAvailable === 0 &&
      (required.includes("ventilator_icu") || category === "stroke" || category === "trauma")
    ) {
      bypassReasons.push("No ICU beds currently available");
    }

    const isCapable = bypassReasons.length === 0;

    // Score: capable facilities scored by shortest ETA, preferred capability bonus, and ICU headroom
    const preferredCount = preferred.filter((cap) =>
      hospital.capabilities.includes(cap)
    ).length;
    const score = isCapable
      ? 1000 - etaMinutes * 10 + preferredCount * 15 + Math.min(hospital.icuBedsAvailable, 6) * 2
      : -100 - etaMinutes;

    return {
      hospital,
      distanceKm,
      etaMinutes,
      status: isCapable ? "CAPABLE_ALTERNATE" : "BYPASSED",
      bypassReasons,
      matchedCapabilities,
      missingRequiredCapabilities,
      score,
    };
  });

  // Sort capable facilities highest score first; bypassed facilities by closest ETA
  const capable = evaluated
    .filter((e) => e.status !== "BYPASSED")
    .sort((a, b) => b.score - a.score);

  const bypassed = evaluated
    .filter((e) => e.status === "BYPASSED")
    .sort((a, b) => a.etaMinutes - b.etaMinutes);

  if (capable.length > 0) {
    capable[0] = {
      ...capable[0],
      status: "RECOMMENDED",
    };
  }

  const recommended = capable[0] ?? null;
  const recommendedEta = recommended?.etaMinutes ?? 999;

  // Highlight closer bypassed clinics (within or faster than recommended ETA + 2 min)
  const bypassedCloser = bypassed.filter((b) => b.etaMinutes <= recommendedEta + 2);

  return {
    category,
    bystanderLocation: {
      lat,
      lng,
      label: locationLabel,
    },
    requiredCapabilities: required,
    recommended,
    bypassedCloser: bypassedCloser.length > 0 ? bypassedCloser : bypassed.slice(0, 2),
    allEvaluated: [...capable, ...bypassed],
  };
}
