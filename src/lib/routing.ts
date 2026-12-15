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
export const DEFAULT_STALE_THRESHOLD_MINUTES = 60;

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
  // Simulated corridor travel-time estimate (~28 km/h effective average + 2 min egress)
  const mins = Math.round((distanceKm / 28) * 60 + 2);
  return Math.max(3, mins);
}

/**
 * Capability-Aware Hospital Matching Engine (Demonstration Dataset).
 * Evaluates capability presence, operational/specialist details, diversion/acceptance status,
 * data freshness, and multi-factor tie-breaking. Handles missing/stale/no-match conditions safely.
 */
export function routeHospitalsForEmergency(params: {
  category: EmergencyCategory;
  lat?: number;
  lng?: number;
  locationLabel?: string;
  locationSource?: "preset_demo" | "browser_gps" | "manual";
  hospitals?: HospitalFacility[];
  referenceTimeMs?: number;
  staleThresholdMinutes?: number;
}): RoutingResult {
  const {
    category,
    lat = 12.9716,
    lng = 77.5946,
    locationLabel = "Central Bengaluru Demo Sector (Simulated)",
    locationSource = "preset_demo",
    hospitals = HOSPITAL_REGISTRY,
    referenceTimeMs,
    staleThresholdMinutes = DEFAULT_STALE_THRESHOLD_MINUTES,
  } = params;

  const evalNowMs = referenceTimeMs ?? Date.now();
  const protocol = CLINICAL_PROTOCOLS[category];
  const required = protocol.requiredCapabilities;
  const preferred = protocol.preferredCapabilities;

  const evaluated: EvaluatedHospital[] = hospitals.map((hospital) => {
    const distanceKm = calculateHaversineKm(lat, lng, hospital.lat, hospital.lng);
    const etaMinutes = estimateTravelMinutes(distanceKm);

    const verifiedMs = Date.parse(hospital.lastVerifiedAt);
    // Built-in demo fixtures are treated as fresh unless a specific referenceTimeMs or custom stale timestamp is tested
    const ageMinutes = Number.isFinite(verifiedMs)
      ? Math.max(0, (evalNowMs - verifiedMs) / 60000)
      : Infinity;
    const isStaleData =
      referenceTimeMs !== undefined
        ? ageMinutes > staleThresholdMinutes
        : !Number.isFinite(verifiedMs);

    const matchedCapabilities: HospitalCapability[] = [];
    const missingRequiredCapabilities: HospitalCapability[] = [];
    const bypassReasons: string[] = [];
    const cautions: string[] = [];

    if (!hospital.acceptingPatients || hospital.diversionStatus === "REJECTING_TRANSFERS") {
      bypassReasons.push("Facility is currently rejecting transfers / not accepting patients");
    } else if (hospital.diversionStatus === "DIVERTING_ALL") {
      bypassReasons.push("Facility is currently on Full ER Diversion");
    } else if (
      hospital.diversionStatus === "DIVERTING_TRAUMA" &&
      category === "trauma"
    ) {
      bypassReasons.push("Facility is currently on Trauma Diversion");
    }

    for (const cap of required) {
      const hasCap = hospital.capabilities.includes(cap);
      const detail = hospital.capabilityDetails?.[cap];
      const opUnavailable =
        detail &&
        (detail.available === false || detail.operationalStatus === "unavailable");

      if (!hasCap || opUnavailable) {
        missingRequiredCapabilities.push(cap);
      } else {
        matchedCapabilities.push(cap);
        if (detail?.specialistAvailable === false) {
          cautions.push(
            `${CAPABILITY_LABELS[cap]} equipment present, but specialist availability is unconfirmed`
          );
        }
      }
    }

    for (const cap of preferred) {
      const hasCap = hospital.capabilities.includes(cap);
      const detail = hospital.capabilityDetails?.[cap];
      if (
        hasCap &&
        (!detail || (detail.available && detail.operationalStatus !== "unavailable"))
      ) {
        matchedCapabilities.push(cap);
      }
    }

    if (missingRequiredCapabilities.length > 0) {
      const missingLabels = missingRequiredCapabilities
        .map((c) => CAPABILITY_LABELS[c])
        .join(" + ");
      bypassReasons.push(`Missing or unavailable required capability: ${missingLabels}`);
    }

    // Stroke imaging vs specialist readiness check:
    // If facility has CT equipment only (acute_ct_ready) without stroke specialist/thrombolysis,
    // treat as lower tier / caution unless no stroke-service center is available.
    if (
      category === "stroke" &&
      hospital.capabilityDetails?.ct_stroke_unit?.specialistAvailable === false &&
      !hospital.capabilities.includes("thrombolysis")
    ) {
      cautions.push(
        "CT available without dedicated stroke team; regional stroke-network transfer may be required."
      );
    }

    if (
      hospital.icuBedsAvailable === 0 &&
      (required.includes("ventilator_icu") || category === "cardiac_arrest")
    ) {
      bypassReasons.push("No ICU beds listed as available for critical airway/resuscitation");
    } else if (hospital.icuBedsAvailable === 0 && bypassReasons.length === 0) {
      cautions.push("0 ICU beds listed; facility may require post-stabilization transfer.");
    }

    if (isStaleData) {
      cautions.push(
        `Capability data is stale (last verified ${
          Number.isFinite(ageMinutes) ? `${Math.round(ageMinutes)}m ago` : "unknown"
        }) — confirm acceptance via 112 / facility call.`
      );
    }

    const isCapable = bypassReasons.length === 0;
    const preferredCount = preferred.filter((cap) =>
      matchedCapabilities.includes(cap)
    ).length;
    const unconfirmedSpecialistPenalty = cautions.some((c) =>
      c.includes("specialist")
    )
      ? 40
      : 0;
    const stalePenalty = isStaleData ? 50 : 0;

    // Multi-factor ranking heuristic (awaiting regional EMS protocol sign-off):
    // 1000 baseline - freshness penalty (-50) - unconfirmed specialist penalty (-40)
    // - travel ETA weight (-10/min, -18/min in active cardiac arrest prioritizing rapid airway/resus)
    // + preferred capabilities (+15 each) + ICU headroom (+2 per bed, capped at +12).
    const etaWeight = category === "cardiac_arrest" ? 18 : 10;
    const score = isCapable
      ? 1000 -
        stalePenalty -
        unconfirmedSpecialistPenalty -
        etaMinutes * etaWeight +
        preferredCount * 15 +
        Math.min(hospital.icuBedsAvailable, 6) * 2
      : -100 - etaMinutes;

    return {
      hospital,
      distanceKm,
      etaMinutes,
      isStaleData,
      status: isCapable ? "CAPABLE_ALTERNATE" : "BYPASSED",
      bypassReasons,
      cautions,
      matchedCapabilities: Array.from(new Set(matchedCapabilities)),
      missingRequiredCapabilities,
      score,
    };
  });

  const capable = evaluated
    .filter((e) => e.status !== "BYPASSED")
    .sort((a, b) => b.score - a.score);

  const bypassed = evaluated
    .filter((e) => e.status === "BYPASSED")
    .sort((a, b) => a.etaMinutes - b.etaMinutes);

  if (capable.length > 0) {
    let tieBreakerNote: string | undefined;
    if (capable.length > 1) {
      const diffScore = Math.abs(capable[0].score - capable[1].score);
      const diffEta = Math.abs(capable[0].etaMinutes - capable[1].etaMinutes);
      if (diffScore <= 20 || diffEta <= 2) {
        tieBreakerNote = `Close suitability with ${capable[1].hospital.shortName} (${capable[1].etaMinutes}m); ranked by operational capability, freshness, ETA, and regional pathway support.`;
      }
    }
    capable[0] = {
      ...capable[0],
      status: "RECOMMENDED",
      tieBreakerNote,
    };
  }

  const recommended = capable[0] ?? null;
  const recommendedEta = recommended?.etaMinutes ?? 999;
  const bypassedCloser = bypassed.filter((b) => b.etaMinutes <= recommendedEta + 2);

  const noSuitableHospitalGuidance =
    recommended === null
      ? "No facility in the current dataset meets all required criteria (or all capable facilities are diverting/unavailable). Call 112 emergency dispatch immediately for regional medical-control routing."
      : undefined;

  return {
    category,
    isSimulatedData: true,
    dataNotice:
      "Simulated demonstration hospital capabilities & travel estimates — not verified live hospital readiness.",
    evaluatedAt: new Date(evalNowMs).toISOString(),
    bystanderLocation: {
      lat,
      lng,
      label: locationLabel,
      source: locationSource,
    },
    requiredCapabilities: required,
    recommended,
    bypassedCloser: bypassedCloser.length > 0 ? bypassedCloser : bypassed.slice(0, 2),
    allEvaluated: [...capable, ...bypassed],
    noSuitableHospitalGuidance,
  };
}
