import type { DemoScenario } from "./types";

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "stroke-apixaban",
    title: "1. Acute Stroke + Apixaban Exposure",
    subtitle:
      "72M, noticed 20m ago (LKW to be confirmed), Apixaban exposure — bypasses clinic & Mercy (no stroke CT)",
    badge: "NEURO / SIMULATED",
    category: "stroke",
    incidentText:
      "My 72-year-old father cannot lift his left arm and his speech is slurred. We noticed this 20 minutes ago. He takes Eliquis Apixaban.",
    discoveryMinutesAgo: 20,
    lastKnownWellMinutesAgo: null,
    lastKnownWellStatus: "to_be_confirmed",
    timelineSource: "family_reported",
    location: {
      lat: 37.7755,
      lng: -122.4235,
      label: "Oakridge Residential District (Demo)",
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
      "Motorcycle crash on the highway 12 minutes ago. 34-year-old male has deep thigh laceration with heavy bleeding. Medical alert card shows Penicillin allergy and Clopidogrel.",
    discoveryMinutesAgo: 12,
    lastKnownWellMinutesAgo: 12,
    lastKnownWellStatus: "confirmed",
    timelineSource: "bystander_witnessed",
    location: {
      lat: 37.774,
      lng: -122.419,
      label: "Expressway Mile 14 (Demo)",
    },
    sampleMedCardId: "sample-penicillin-id",
    preCompletedStepCount: 2,
  },
  {
    id: "rural-snakebite",
    title: "3. Rural Snakebite Emergency",
    subtitle:
      "41F ankle bite on trail (25m ago) — WHO splint/no-tourniquet guidance & verified antivenom capacity routing",
    badge: "ANTIVENOM / SIMULATED",
    category: "snakebite",
    incidentText:
      "My wife 41F was bitten by a snake on her right ankle on the trail 25 minutes ago. Swelling is spreading. Should I tie a tourniquet? Closest clinic is Pinehurst post.",
    discoveryMinutesAgo: 25,
    lastKnownWellMinutesAgo: 25,
    lastKnownWellStatus: "confirmed",
    timelineSource: "bystander_witnessed",
    location: {
      lat: 37.824,
      lng: -122.478,
      label: "Pinehurst Ridge Trailhead (Demo)",
    },
    sampleMedCardId: "sample-warfarin-metformin",
    preCompletedStepCount: 2,
  },
];
