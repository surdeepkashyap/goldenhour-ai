import type { DemoScenario } from "./types";

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "stroke-apixaban",
    title: "1. Acute Stroke + Apixaban Exposure",
    subtitle:
      "72M, noticed 20m ago (LKW to be confirmed), Apixaban exposure — excludes clinic & Kaveri Community (no stroke CT)",
    badge: "NEURO / SIMULATED",
    category: "stroke",
    incidentText:
      "My 72-year-old father cannot lift his left arm and his speech is slurred. We noticed this 20 minutes ago. He takes Eliquis Apixaban.",
    discoveryMinutesAgo: 20,
    lastKnownWellMinutesAgo: null,
    lastKnownWellStatus: "to_be_confirmed",
    timelineSource: "family_reported",
    location: {
      lat: 12.9716,
      lng: 77.5946,
      label: "Central Bengaluru Demo Sector (Simulated)",
    },
    sampleMedCardId: "sample-apixaban",
    fastCheck: {
      faceDrooping: true,
      armWeakness: true,
      speechDifficulty: true,
    },
    preCompletedStepCount: 2,
  },
  {
    id: "highway-trauma",
    title: "2. Highway Trauma + Severe Bleeding",
    subtitle:
      "34M collision, thigh bleeding (12m ago), Clopidogrel + Penicillin allergy — routes to Trauma Surgery & Blood Bank",
    badge: "TRAUMA / SIMULATED",
    category: "trauma",
    incidentText:
      "Motorcycle crash on the ring road highway 12 minutes ago. 34-year-old male has deep thigh laceration with heavy bleeding. Medical alert card shows Penicillin allergy and Clopidogrel.",
    discoveryMinutesAgo: 12,
    lastKnownWellMinutesAgo: 12,
    lastKnownWellStatus: "confirmed",
    timelineSource: "bystander_witnessed",
    location: {
      lat: 12.968,
      lng: 77.601,
      label: "Ring Road Expressway KM 14 (Simulated)",
    },
    sampleMedCardId: "sample-penicillin-id",
    preCompletedStepCount: 2,
  },
  {
    id: "rural-snakebite",
    title: "3. Rural Snakebite Emergency",
    subtitle:
      "41F ankle bite on rural trail (25m ago) — WHO splint guidance, excludes unstocked PHC (9m) -> ~60m antivenom referral hub",
    badge: "ANTIVENOM / SIMULATED",
    category: "snakebite",
    incidentText:
      "My wife 41F was bitten by a snake on her right ankle on the Devanahalli rural trail 25 minutes ago. Swelling is spreading. Should I tie a tourniquet? Closest post is Devanahalli PHC.",
    discoveryMinutesAgo: 25,
    lastKnownWellMinutesAgo: 25,
    lastKnownWellStatus: "confirmed",
    timelineSource: "bystander_witnessed",
    location: {
      lat: 13.275,
      lng: 77.72,
      label: "Devanahalli Rural Trailhead (Simulated ~27 km from Hub)",
    },
    sampleMedCardId: "sample-warfarin-metformin",
    preCompletedStepCount: 2,
  },
];
