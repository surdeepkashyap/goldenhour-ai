import type { DemoScenario } from "./types";

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "stroke-apixaban",
    title: "1. Acute Stroke + Anticoagulant Trap",
    subtitle: "72M slurred speech & arm weakness, taking Apixaban — bypasses nearest clinic without CT",
    badge: "NEURO / HIGH RISK",
    category: "stroke",
    incidentText:
      "My 72-year-old father suddenly cannot lift his left arm, his speech is slurred, and his left face looks droopy. It started 20 minutes ago. He takes Eliquis Apixaban every day.",
    onsetMinutesAgo: 20,
    location: {
      lat: 37.7755,
      lng: -122.4235,
      label: "Oakridge Residential District",
    },
    sampleMedCardId: "sample-apixaban",
    fastCheck: {
      faceDrooping: true,
      armWeakness: true,
      speechDifficulty: true,
    },
    preCompletedStepCount: 3,
  },
  {
    id: "highway-trauma",
    title: "2. Highway Trauma + Severe Bleeding",
    subtitle: "34M high-speed crash, thigh hemorrhage + Penicillin allergy — routes to Level-1 Blood Bank",
    badge: "TRAUMA GOLDEN HOUR",
    category: "trauma",
    incidentText:
      "High-speed motorcycle crash on the highway 12 minutes ago. 34-year-old male has deep thigh laceration with heavy spurting bleeding. Wallet card says severe Penicillin allergy and daily Plavix.",
    onsetMinutesAgo: 12,
    location: {
      lat: 37.774,
      lng: -122.419,
      label: "Civic Expressway Mile 14",
    },
    sampleMedCardId: "sample-penicillin-id",
    preCompletedStepCount: 2,
  },
  {
    id: "rural-snakebite",
    title: "3. Rural Snakebite Emergency",
    subtitle: "41F ankle bite on trail — blocks tourniquet/cut myths & bypasses unstocked rural post",
    badge: "ANTIVENOM ROUTING",
    category: "snakebite",
    incidentText:
      "My wife 41F was bitten by a venomous snake on her right ankle on the trail 25 minutes ago. Swelling is spreading fast. Should I tie a tourniquet or cut it? Nearest clinic is Pinehurst post.",
    onsetMinutesAgo: 25,
    location: {
      lat: 37.824,
      lng: -122.478,
      label: "Pinehurst Ridge Trailhead",
    },
    sampleMedCardId: "sample-warfarin-metformin",
    preCompletedStepCount: 3,
  },
];
