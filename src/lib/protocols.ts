import type { ClinicalProtocol, EmergencyCategory, HospitalCapability } from "./types";

export const CAPABILITY_LABELS: Record<HospitalCapability, string> = {
  ct_stroke_unit: "24/7 Stroke CT",
  thrombolysis: "IV Thrombolysis",
  cath_lab: "24/7 Cath Lab (PCI)",
  level1_trauma: "Level-1 Trauma",
  blood_bank: "Massive Blood Bank",
  nicu: "NICU",
  antivenom: "Polyvalent Antivenom",
  ventilator_icu: "Ventilator ICU",
};

export const CLINICAL_PROTOCOLS: Record<EmergencyCategory, ClinicalProtocol> = {
  stroke: {
    category: "stroke",
    label: "Suspected Stroke (FAST)",
    shortLabel: "Stroke / FAST",
    urgencyBadge: "TIME-CRITICAL NEURO",
    goldenWindowMinutes: 270,
    goldenWindowLabel: "4.5-Hr Thrombolysis Window",
    accentColor: "#f59e0b",
    summaryGuidance:
      "Capture exact Last Known Well time, keep airway clear, and route strictly to a 24/7 CT + Thrombolysis stroke center.",
    doNotDo: [
      "Do NOT give food, water, or any oral medication (high choking/aspiration risk).",
      "Do NOT give Aspirin — if this is a hemorrhagic (bleeding) stroke, aspirin can worsen brain bleeding.",
      "Do NOT let the patient walk or drive themselves to a clinic without a CT scanner.",
    ],
    redFlags: [
      "Sudden facial droop, one-sided arm/leg weakness, or slurred speech",
      "Sudden severe thunderclap headache, vision loss, or loss of balance",
      "Active anticoagulant use (e.g., Apixaban, Warfarin) requires immediate ER CT priority",
    ],
    interactiveTool: "fast_check",
    requiredCapabilities: ["ct_stroke_unit", "thrombolysis"],
    preferredCapabilities: ["ventilator_icu", "blood_bank"],
    recommendedSpecialistTeam: "Acute Stroke & Neuro-IR Team",
    defaultBayPrefix: "Stroke CT Bay 2",
    steps: [
      {
        id: "stroke-1",
        order: 1,
        title: "Lock 'Last Known Well' Time",
        instruction:
          "Confirm the exact minute symptoms started or when the person was last seen completely normal. Every minute determines CT thrombolysis eligibility.",
        voicePrompt:
          "Step 1. Lock the exact time symptoms started or when they were last seen normal.",
      },
      {
        id: "stroke-2",
        order: 2,
        title: "Run the F-A-S-T Observation Check",
        instruction:
          "Check Face (ask to smile for droop), Arms (raise both arms for 10 seconds), and Speech (repeat a simple sentence). Record findings below for the ER team.",
        voicePrompt:
          "Step 2. Check Face for drooping, Arms for weakness, and Speech for slurring.",
      },
      {
        id: "stroke-3",
        order: 3,
        title: "Position Safely & Keep NPO (Nothing By Mouth)",
        instruction:
          "Lay the person on their side with head slightly elevated (~30 degrees) if drowsy or nauseous. Loosen tight collar clothing.",
        voicePrompt:
          "Step 3. Lay them safely with head slightly raised. Do not give food, water, or aspirin.",
        criticalNote: "Zero food, water, or aspirin until brain CT confirms stroke type.",
      },
      {
        id: "stroke-4",
        order: 4,
        title: "Scan Medications for Blood Thinners",
        instruction:
          "Check pockets, pill strips, or medical ID for anticoagulants like Apixaban, Warfarin, or Clopidogrel. Transmit immediately to the receiving ER.",
        voicePrompt:
          "Step 4. Check for blood thinner medications such as Apixaban or Warfarin and log them.",
      },
    ],
  },
  cardiac: {
    category: "cardiac",
    label: "Cardiac / Chest Pain",
    shortLabel: "Cardiac Arrest / Pain",
    urgencyBadge: "TIME-CRITICAL CARDIAC",
    goldenWindowMinutes: 120,
    goldenWindowLabel: "120-Min Door-to-Balloon Window",
    accentColor: "#ef4444",
    summaryGuidance:
      "Minimize exertion immediately, monitor responsiveness and breathing, use CPR metronome if unresponsive, and route to a 24/7 Cath Lab.",
    doNotDo: [
      "Do NOT allow the patient to walk, climb stairs, or drive to the hospital.",
      "Do NOT leave a person with chest pain, sweating, or breathlessness unattended.",
      "Do NOT delay calling emergency dispatch (112 / 911) if they collapse or stop breathing normally.",
    ],
    redFlags: [
      "Crushing chest pressure radiating to jaw, left arm, or back",
      "Cold sweats, nausea, dizziness, or sudden collapse",
      "Unresponsive with absent or agonal gasping breaths -> start CPR immediately",
    ],
    interactiveTool: "cpr_metronome",
    requiredCapabilities: ["cath_lab"],
    preferredCapabilities: ["ventilator_icu", "blood_bank"],
    recommendedSpecialistTeam: "STEMI Cath Lab & Cardiology Team",
    defaultBayPrefix: "Cath Lab Resus Bay 1",
    steps: [
      {
        id: "cardiac-1",
        order: 1,
        title: "Check Responsiveness & Breathing Now",
        instruction:
          "Tap shoulders and shout. Look for normal breathing for no more than 10 seconds. If unresponsive and not breathing normally, begin hands-only CPR immediately.",
        voicePrompt:
          "Step 1. Check if they respond and are breathing normally. If not, start chest compressions immediately.",
      },
      {
        id: "cardiac-2",
        order: 2,
        title: "Rest Upright if Awake (Zero Exertion)",
        instruction:
          "If awake and breathing, seat them comfortably leaning slightly forward or semi-reclined. Loosen tight collars or belts.",
        voicePrompt:
          "Step 2. If awake, keep them seated and completely still. Loosen tight clothing.",
      },
      {
        id: "cardiac-3",
        order: 3,
        title: "Send Someone for an AED / Prepare CPR Rhythm",
        instruction:
          "If an AED is nearby, turn it on and follow voice prompts. Use the 110 BPM metronome below if chest compressions are needed (push hard and fast center of chest).",
        voicePrompt:
          "Step 3. Send someone for an AED if available, or follow the 110 beats per minute CPR metronome.",
        criticalNote: "Push 5-6 cm deep in center of chest, allow full recoil.",
      },
      {
        id: "cardiac-4",
        order: 4,
        title: "Log Medications & Route to 24/7 Cath Lab",
        instruction:
          "Record any prescribed nitroglycerin, blood thinners, or heart medications. Bypass clinics without PCI Cath Lab capability.",
        voicePrompt:
          "Step 4. Log current heart medications and transmit brief to a 24/7 Cath Lab hospital.",
      },
    ],
  },
  trauma: {
    category: "trauma",
    label: "Severe Bleeding / Trauma",
    shortLabel: "Bleeding / Trauma",
    urgencyBadge: "TRAUMA GOLDEN HOUR",
    goldenWindowMinutes: 60,
    goldenWindowLabel: "60-Min Trauma Golden Hour",
    accentColor: "#f97316",
    summaryGuidance:
      "Stop life-threatening hemorrhage with firm direct pressure, keep warm, protect neck/spine, and route directly to Level-1 Trauma with Blood Bank.",
    doNotDo: [
      "Do NOT remove impaled/embedded objects — stabilize around them with bulky gauze.",
      "Do NOT give food or water (patient may need emergency anesthesia/surgery).",
      "Do NOT twist or move the head/neck unnecessarily after high-speed impact.",
    ],
    redFlags: [
      "Pulsatile spurting blood or blood soaking rapidly through dressings",
      "Signs of shock: pale clammy skin, rapid shallow breathing, confusion",
      "High-velocity crash, fall from height, or suspected pelvic/chest injury",
    ],
    interactiveTool: "bleed_timer",
    requiredCapabilities: ["level1_trauma", "blood_bank"],
    preferredCapabilities: ["ventilator_icu", "ct_stroke_unit"],
    recommendedSpecialistTeam: "Level-1 Trauma & Massive Transfusion Team",
    defaultBayPrefix: "Trauma Resus Bay 1",
    steps: [
      {
        id: "trauma-1",
        order: 1,
        title: "Ensure Scene Safety & Expose the Wound",
        instruction:
          "Ensure traffic/hazards are clear. Tear or cut away clothing around heavy bleeding so you can press directly on the bleeding vessel.",
        voicePrompt:
          "Step 1. Make sure the scene is safe and uncover the bleeding site clearly.",
      },
      {
        id: "trauma-2",
        order: 2,
        title: "Apply Continuous Firm Direct Pressure",
        instruction:
          "Press firmly with both hands using clean cloth or gauze directly over the bleeding source. If gauze soaks through, add another layer on top without lifting.",
        voicePrompt:
          "Step 2. Apply continuous firm direct pressure with clean cloth. Do not lift the first cloth if it soaks through.",
        criticalNote: "For severe extremity hemorrhage not controlled by pressure, note tourniquet time.",
      },
      {
        id: "trauma-3",
        order: 3,
        title: "Prevent Heat Loss & Protect Spine",
        instruction:
          "Lay the injured person flat, cover with a jacket or blanket to prevent hypothermia (which worsens bleeding), and keep head/neck still.",
        voicePrompt:
          "Step 3. Keep the person flat, covered for warmth, and keep the neck still.",
      },
      {
        id: "trauma-4",
        order: 4,
        title: "Flag Blood Thinners & Route to Blood Bank",
        instruction:
          "Scan any blood thinners or allergy cards immediately so the Level-1 Trauma Blood Bank can prepare reversal agents and crossmatched blood.",
        voicePrompt:
          "Step 4. Log any blood thinners or allergies and transmit to the Level-1 Trauma center.",
      },
    ],
  },
  anaphylaxis: {
    category: "anaphylaxis",
    label: "Severe Allergy / Anaphylaxis",
    shortLabel: "Anaphylaxis",
    urgencyBadge: "AIRWAY / SHOCK ALERT",
    goldenWindowMinutes: 30,
    goldenWindowLabel: "30-Min Airway Critical Window",
    accentColor: "#ec4899",
    summaryGuidance:
      "Recognize multi-system allergic reaction early, assist with patient's own prescribed epinephrine auto-injector if available, keep supine, and route to Ventilator ICU.",
    doNotDo: [
      "Do NOT stand the person up or walk them around (sudden drop in blood pressure can cause collapse).",
      "Do NOT rely on antihistamines alone when breathing difficulty, throat tightness, or dizziness is present.",
      "Do NOT give oral liquids if throat swelling or hoarseness is starting.",
    ],
    redFlags: [
      "Hoarse voice, stridor, tongue/lip swelling, or difficulty swallowing",
      "Wheezing, shortness of breath, dizziness, or sudden pale collapse",
      "Hives/flushing combined with vomiting or severe abdominal cramps after exposure",
    ],
    requiredCapabilities: ["ventilator_icu"],
    preferredCapabilities: ["blood_bank"],
    recommendedSpecialistTeam: "Airway & Resuscitation Emergency Team",
    defaultBayPrefix: "Resus Bay A (Airway)",
    steps: [
      {
        id: "ana-1",
        order: 1,
        title: "Remove Trigger & Check Airway/Voice",
        instruction:
          "Stop exposure immediately (remove stinger/food source). Listen for hoarseness, coughing, or wheezing.",
        voicePrompt:
          "Step 1. Stop the allergy trigger and check if their voice or breathing sounds strained.",
      },
      {
        id: "ana-2",
        order: 2,
        title: "Locate Prescribed Epinephrine Auto-Injector",
        instruction:
          "If the patient carries a prescribed epinephrine auto-injector (EpiPen), assist them in administering it into the outer mid-thigh (can go through light clothing). Note exact time.",
        voicePrompt:
          "Step 2. Check if they carry a prescribed epinephrine injector for outer mid-thigh use and note the time.",
        criticalNote: "Note exact minute of any epinephrine dose for ER monitoring.",
      },
      {
        id: "ana-3",
        order: 3,
        title: "Lay Flat with Legs Elevated (Or Upright if Breathing Hard)",
        instruction:
          "Keep the person lying flat with legs raised if dizzy/lightheaded. If breathing is labored or vomiting occurs, keep on side or slightly upright—never standing.",
        voicePrompt:
          "Step 3. Keep them lying flat with legs raised, or slightly upright if breathing is hard. Never stand them up.",
      },
      {
        id: "ana-4",
        order: 4,
        title: "Log Suspected Allergen & Route to ICU",
        instruction:
          "Record the suspected food, insect sting, or medication trigger and transmit to an ER with airway/ventilator ICU capability.",
        voicePrompt:
          "Step 4. Log the suspected allergy trigger and transmit pre-arrival brief to the hospital.",
      },
    ],
  },
  snakebite: {
    category: "snakebite",
    label: "Venomous Snakebite / Poisoning",
    shortLabel: "Snakebite / Venom",
    urgencyBadge: "TOXICOLOGY / ANTIVENOM",
    goldenWindowMinutes: 120,
    goldenWindowLabel: "120-Min Antivenom Window",
    accentColor: "#10b981",
    summaryGuidance:
      "Immobilize bitten limb at or slightly below heart level, remove constricting jewelry, avoid harmful myths, and bypass clinics lacking antivenom stock.",
    doNotDo: [
      "Do NOT apply a tourniquet or tight band (causes severe tissue necrosis).",
      "Do NOT cut the wound, attempt to suck out venom, or apply ice/herbal pastes.",
      "Do NOT wash aggressively if venom swabbing may be needed, and do NOT let the patient walk or run.",
    ],
    redFlags: [
      "Rapidly spreading swelling, blistering, or severe pain at bite site",
      "Drooping eyelids (ptosis), double vision, slurred speech, or breathing weakness",
      "Persistent bleeding from gums, nose, or bite punctures (coagulopathy)",
    ],
    requiredCapabilities: ["antivenom", "ventilator_icu"],
    preferredCapabilities: ["blood_bank"],
    recommendedSpecialistTeam: "Toxicology & Critical Care Team",
    defaultBayPrefix: "Tox / Resus Bay 3",
    steps: [
      {
        id: "snake-1",
        order: 1,
        title: "Move Away Safely & Keep Victim Completely Calm",
        instruction:
          "Move clear of the snake (do NOT try to catch or kill it; only take a safe distant photo if already safe). Keep heart rate low by keeping the patient still.",
        voicePrompt:
          "Step 1. Move to safety and keep the bitten person calm and completely still.",
      },
      {
        id: "snake-2",
        order: 2,
        title: "Remove Rings, Watches & Tight Clothing",
        instruction:
          "Immediately remove rings, anklets, watches, or tight shoes from the bitten limb BEFORE swelling traps them.",
        voicePrompt:
          "Step 2. Immediately remove rings, watches, and tight shoes before swelling worsens.",
      },
      {
        id: "snake-3",
        order: 3,
        title: "Immobilize Limb & Mark Swelling Edge",
        instruction:
          "Splint or rest the limb still at or slightly below heart level. Draw a line with a pen at the current edge of swelling and write the time.",
        voicePrompt:
          "Step 3. Keep the limb still at or slightly below heart level and mark the edge of swelling with the time.",
        criticalNote: "NO tourniquet, NO cutting, NO sucking venom.",
      },
      {
        id: "snake-4",
        order: 4,
        title: "Bypass Unstocked Clinics -> Route to Antivenom",
        instruction:
          "Many rural clinics have zero antivenom stock or ventilators. Lock the verified antivenom facility and transmit bite time + symptoms.",
        voicePrompt:
          "Step 4. Route directly to a verified hospital with polyvalent antivenom and ventilator ICU.",
      },
    ],
  },
  choking: {
    category: "choking",
    label: "Choking / Unresponsive Breathing",
    shortLabel: "Choking / Airway",
    urgencyBadge: "IMMEDIATE HYPOXIA",
    goldenWindowMinutes: 6,
    goldenWindowLabel: "6-Min Brain Hypoxia Window",
    accentColor: "#38bdf8",
    summaryGuidance:
      "Distinguish effective cough vs silent airway obstruction, deliver clear back blows/abdominal thrusts if conscious, or launch CPR metronome if unresponsive.",
    doNotDo: [
      "Do NOT slap the back of someone who is still coughing forcefully (let them cough it out).",
      "Do NOT perform blind finger sweeps inside the mouth (pushes object deeper).",
      "Do NOT give water to wash down an airway obstruction.",
    ],
    redFlags: [
      "Silent cough, inability to speak/cry, clutching throat, bluish lips",
      "Loss of consciousness while choking -> transition immediately to chest compressions",
    ],
    interactiveTool: "cpr_metronome",
    requiredCapabilities: ["ventilator_icu"],
    preferredCapabilities: ["level1_trauma"],
    recommendedSpecialistTeam: "Emergency Airway & ENT/ICU Team",
    defaultBayPrefix: "Resus Bay 1 (Airway)",
    steps: [
      {
        id: "choke-1",
        order: 1,
        title: "Ask 'Are You Choking?' & Check Cough",
        instruction:
          "If they can speak or cough strongly, encourage coughing without hitting their back. If silent or unable to breathe, act immediately.",
        voicePrompt:
          "Step 1. Ask if they are choking. If they cannot cough or speak, begin airway clearing immediately.",
      },
      {
        id: "choke-2",
        order: 2,
        title: "Deliver 5 Firm Back Blows",
        instruction:
          "Stand slightly behind and to the side, support chest with one hand, lean them forward, and deliver up to 5 firm heel-of-hand blows between shoulder blades.",
        voicePrompt:
          "Step 2. Lean them forward and give 5 firm back blows between the shoulder blades.",
      },
      {
        id: "choke-3",
        order: 3,
        title: "Deliver 5 Abdominal Thrusts (If Still Blocked)",
        instruction:
          "Place fist just above navel, grasp with other hand, and pull sharply inward and upward up to 5 times. Alternate 5 back blows and 5 thrusts.",
        voicePrompt:
          "Step 3. Give 5 inward and upward abdominal thrusts just above the belly button. Alternate with back blows.",
      },
      {
        id: "choke-4",
        order: 4,
        title: "If Unresponsive: Lower to Floor & Start CPR",
        instruction:
          "Carefully lower to a firm surface, call emergency services on speaker, and start chest compressions using the 110 BPM metronome. Look in mouth only if object is visibly dislodged.",
        voicePrompt:
          "Step 4. If they become unresponsive, lower to the floor and start chest compressions at 110 beats per minute.",
        criticalNote: "Never do blind finger sweeps.",
      },
    ],
  },
};

export function classifyEmergencyOffline(text: string): {
  category: EmergencyCategory;
  confidence: number;
  matchedSignals: string[];
} {
  const normalized = text.toLowerCase();

  const rules: Array<{
    category: EmergencyCategory;
    keywords: Array<{ term: string; weight: number }>;
  }> = [
    {
      category: "snakebite",
      keywords: [
        { term: "snake", weight: 5 },
        { term: "snakebite", weight: 6 },
        { term: "viper", weight: 5 },
        { term: "cobra", weight: 5 },
        { term: "krait", weight: 5 },
        { term: "venom", weight: 4 },
        { term: "fang", weight: 4 },
        { term: "antivenom", weight: 5 },
        { term: "bitten on", weight: 2 },
        { term: "poison", weight: 2 },
      ],
    },
    {
      category: "anaphylaxis",
      keywords: [
        { term: "anaphylaxis", weight: 6 },
        { term: "allergic", weight: 4 },
        { term: "allergy", weight: 3 },
        { term: "epipen", weight: 5 },
        { term: "epinephrine", weight: 5 },
        { term: "hives", weight: 4 },
        { term: "tongue swelling", weight: 5 },
        { term: "lips swelling", weight: 5 },
        { term: "throat closing", weight: 5 },
        { term: "peanut", weight: 3 },
        { term: "bee sting", weight: 4 },
        { term: "wasp", weight: 4 },
      ],
    },
    {
      category: "choking",
      keywords: [
        { term: "choking", weight: 6 },
        { term: "choked", weight: 6 },
        { term: "heimlich", weight: 5 },
        { term: "stuck in throat", weight: 5 },
        { term: "cannot cough", weight: 4 },
        { term: "can't breathe", weight: 2 },
        { term: "food stuck", weight: 5 },
        { term: "airway blocked", weight: 5 },
      ],
    },
    {
      category: "stroke",
      keywords: [
        { term: "stroke", weight: 6 },
        { term: "slurred", weight: 5 },
        { term: "slurring", weight: 5 },
        { term: "face droop", weight: 5 },
        { term: "facial droop", weight: 5 },
        { term: "arm weak", weight: 5 },
        { term: "can't lift", weight: 5 },
        { term: "cannot lift", weight: 5 },
        { term: "left arm", weight: 3 },
        { term: "right arm", weight: 3 },
        { term: "one side", weight: 4 },
        { term: "numbness", weight: 3 },
        { term: "fast check", weight: 5 },
        { term: "garbled speech", weight: 5 },
      ],
    },
    {
      category: "trauma",
      keywords: [
        { term: "bleeding", weight: 4 },
        { term: "hemorrhage", weight: 5 },
        { term: "blood", weight: 3 },
        { term: "crash", weight: 4 },
        { term: "accident", weight: 4 },
        { term: "highway", weight: 3 },
        { term: "collision", weight: 4 },
        { term: "laceration", weight: 5 },
        { term: "fracture", weight: 4 },
        { term: "broken bone", weight: 4 },
        { term: "gash", weight: 4 },
        { term: "stab", weight: 5 },
        { term: "fell from", weight: 3 },
        { term: "spurting", weight: 5 },
      ],
    },
    {
      category: "cardiac",
      keywords: [
        { term: "chest pain", weight: 6 },
        { term: "heart attack", weight: 6 },
        { term: "cardiac", weight: 6 },
        { term: "crushing chest", weight: 6 },
        { term: "palpitations", weight: 4 },
        { term: "cpr", weight: 5 },
        { term: "no pulse", weight: 6 },
        { term: "not breathing", weight: 4 },
        { term: "collapsed", weight: 4 },
        { term: "unresponsive", weight: 3 },
        { term: "shortness of breath", weight: 2 },
        { term: "cold sweat", weight: 3 },
      ],
    },
  ];

  let bestCategory: EmergencyCategory = "cardiac";
  let bestScore = 0;
  let bestMatches: string[] = [];

  for (const rule of rules) {
    let score = 0;
    const matches: string[] = [];
    for (const kw of rule.keywords) {
      if (normalized.includes(kw.term)) {
        score += kw.weight;
        matches.push(kw.term);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
      bestMatches = matches;
    }
  }

  // Fallback default if nothing matched strongly
  if (bestScore === 0) {
    return {
      category: "stroke",
      confidence: 0.35,
      matchedSignals: ["general urgent review"],
    };
  }

  const confidence = Math.min(0.98, 0.55 + bestScore * 0.05);
  return {
    category: bestCategory,
    confidence: Number(confidence.toFixed(2)),
    matchedSignals: bestMatches,
  };
}
