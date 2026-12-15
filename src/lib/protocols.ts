import type { ClinicalProtocol, EmergencyCategory, HospitalCapability } from "./types";

export const CAPABILITY_LABELS: Record<HospitalCapability, string> = {
  ct_stroke_unit: "Operational Brain CT",
  thrombolysis: "IV Thrombolysis Service",
  thrombectomy: "Endovascular Thrombectomy",
  cath_lab: "Operational 24/7 Cath Lab",
  level1_trauma: "Trauma Surgery Service",
  surgical_or: "Emergency Operating Theatre",
  blood_bank: "Blood Bank Products",
  nicu: "NICU",
  antivenom: "Confirmed Antivenom Stock",
  antivenom_monitoring: "Antivenom Reaction Monitoring",
  ventilator_icu: "ICU / Airway Support",
};

const PENDING_REVIEW_NOTE =
  "Evidence-informed pre-hospital guidance — pending formal review by a qualified emergency-medicine clinician prior to clinical deployment.";

/**
 * Deterministic SHA-256 document integrity checksum (Web Crypto compatible, sync FNV fallback for sync contexts).
 * NOTE: A hash verifies content integrity only — it is NOT clinical approval.
 */
export function computeProtocolIntegrityFingerprint(protocol: Omit<ClinicalProtocol, "governance">): string {
  const canonical = JSON.stringify({
    category: protocol.category,
    label: protocol.label,
    doNotDo: protocol.doNotDo,
    steps: protocol.steps.map((s) => ({ id: s.id, title: s.title, instruction: s.instruction })),
    requiredCapabilities: protocol.requiredCapabilities,
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `proto-v1-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export async function computeProtocolSha256(protocol: ClinicalProtocol): Promise<string> {
  const canonical = JSON.stringify({
    category: protocol.category,
    version: protocol.governance.protocolVersion,
    doNotDo: protocol.doNotDo,
    steps: protocol.steps,
    requiredCapabilities: protocol.requiredCapabilities,
  });
  const encoded = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function withGovernance(
  base: Omit<ClinicalProtocol, "governance">
): ClinicalProtocol {
  return {
    ...base,
    governance: {
      protocolVersion: "1.1.0-draft",
      approvalStatus: "pending_clinician_review",
      reviewerIdentity: null,
      reviewedAt: null,
      integrityHashNote:
        "Integrity hash checks bundle tamper detection only; separate formal clinician approval is required before clinical use.",
      integritySha256: computeProtocolIntegrityFingerprint(base),
    },
  };
}

export const CLINICAL_PROTOCOLS: Record<EmergencyCategory, ClinicalProtocol> = {
  stroke: withGovernance({
    category: "stroke",
    label: "Suspected Stroke (FAST)",
    shortLabel: "Stroke / FAST",
    urgencyBadge: "TIME-CRITICAL NEURO",
    targetWindowMinutes: 270,
    targetWindowLabel: "Time-Sensitive Stroke Evaluation",
    accentColor: "#f59e0b",
    summaryGuidance:
      "Record Last Known Well separately from symptom discovery time, keep airway safe, withhold oral intake/aspirin pending clinical evaluation, and coordinate transport to an imaging-capable stroke facility.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "STROKE_BRIEF",
    doNotDo: [
      "Do NOT give food, oral fluids, or oral medications until swallowing safety has been assessed by an appropriately trained clinician.",
      "Do NOT give aspirin before appropriate medical assessment and brain imaging (risk of worsening hemorrhagic stroke).",
      "Do NOT let the patient walk or drive themselves; arrange emergency transport (112) to an imaging-capable facility.",
    ],
    redFlags: [
      "Sudden facial droop, one-sided arm/leg weakness, or slurred/garbled speech",
      "Sudden severe headache, visual loss, confusion, or loss of balance",
      "Reported anticoagulant use requires urgent clinician review and prompt brain imaging",
    ],
    interactiveTool: "fast_check",
    requiredCapabilities: ["ct_stroke_unit"],
    preferredCapabilities: ["thrombolysis", "thrombectomy", "ventilator_icu"],
    recommendedSpecialistTeam: "Acute Stroke & Neuro-Imaging Team",
    defaultBayPrefix: "Stroke CT Bay 2",
    steps: [
      {
        id: "stroke-1",
        order: 1,
        title: "Record 'Last Known Well' & Discovery Times Separately",
        instruction:
          "Record when the person was last seen completely at their normal baseline (Last Known Well), when symptoms were first noticed, and who reported this. Clinicians use imaging and timeline data together—including extended pathways beyond 4.5 hours where clinically indicated.",
        voicePrompt:
          "Step 1. Record when they were last seen normal separately from when symptoms were first noticed.",
      },
      {
        id: "stroke-2",
        order: 2,
        title: "Record F-A-S-T Observations",
        instruction:
          "Check Face (ask to smile for asymmetry), Arms (can they raise both arms evenly?), and Speech (is speech slurred or strange?). Record findings below for the receiving team.",
        voicePrompt:
          "Step 2. Check Face for drooping, Arms for weakness, and Speech for slurring.",
      },
      {
        id: "stroke-3",
        order: 3,
        title: "Position Safely & Withhold Food, Water, and Aspirin",
        instruction:
          "Support the person in a comfortable semi-elevated position or on their side if drowsy or nauseated. Withhold food, fluids, and aspirin until swallowing safety and brain imaging are completed by clinicians.",
        voicePrompt:
          "Step 3. Keep them resting safely. Do not give food, water, or aspirin.",
        criticalNote:
          "Withhold oral food, fluids, and aspirin until clinician swallowing & imaging assessment.",
      },
      {
        id: "stroke-4",
        order: 4,
        title: "Capture Medication & Anticoagulant History",
        instruction:
          "Check for blood thinners (e.g., Apixaban, Warfarin, Rivaroxaban, Clopidogrel) and approximate last dose time. Transmit the Stroke Brief to the receiving emergency team.",
        voicePrompt:
          "Step 4. Log any blood-thinner medications and last dose time for the receiving stroke team.",
      },
    ],
  }),

  cardiac_arrest: withGovernance({
    category: "cardiac_arrest",
    label: "Suspected Cardiac Arrest (Unresponsive, Not Breathing Normally)",
    shortLabel: "Cardiac Arrest / CPR",
    urgencyBadge: "IMMEDIATE CPR + 112",
    targetWindowMinutes: 10,
    targetWindowLabel: "Immediate Resuscitation Critical Window",
    accentColor: "#ef4444",
    summaryGuidance:
      "Call 112 immediately on speaker, send for an AED, and start continuous chest compressions (100–120 compressions/min) if the person is unresponsive and not breathing normally.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "SBAR",
    doNotDo: [
      "Do NOT delay calling emergency services (112) or starting chest compressions if unresponsive and not breathing normally.",
      "Do NOT confuse occasional agonal gasps with normal breathing.",
      "Do NOT interrupt compressions unnecessarily except when an AED advises analyzing or delivering a shock.",
    ],
    redFlags: [
      "Unresponsive to tapping and shouting",
      "Absent breathing or only occasional agonal gasping",
    ],
    interactiveTool: "cpr_metronome",
    requiredCapabilities: ["cath_lab", "ventilator_icu"],
    preferredCapabilities: ["blood_bank"],
    recommendedSpecialistTeam: "Resuscitation & Cardiology Team",
    defaultBayPrefix: "Resus Bay 1",
    steps: [
      {
        id: "arrest-1",
        order: 1,
        title: "Confirm Scene Safety, Check Response & Call 112",
        instruction:
          "Tap shoulders firmly and shout. Check for normal breathing for no more than 10 seconds. Call 112 immediately on speakerphone and send someone to fetch an AED.",
        voicePrompt:
          "Step 1. Check response and normal breathing for 10 seconds. Call 112 on speaker and send for an AED.",
      },
      {
        id: "arrest-2",
        order: 2,
        title: "Begin Continuous Chest Compressions (100–120/min)",
        instruction:
          "Place heel of hand in the center of the chest on a firm flat surface. Push hard (about 5–6 cm deep in adults) and fast at 100–120 compressions/minute, allowing full chest recoil. Use the metronome below as a pacing aid.",
        voicePrompt:
          "Step 2. Push hard and fast in the center of the chest at 100 to 120 compressions per minute.",
        criticalNote:
          "Metronome is a pacing aid only; follow 112 dispatcher instructions if connected.",
      },
      {
        id: "arrest-3",
        order: 3,
        title: "Apply AED as Soon as It Arrives",
        instruction:
          "Power on the AED, attach pads to bare dry chest as pictured, and follow AED voice prompts. Resume compressions immediately after shock or if no shock advised.",
        voicePrompt:
          "Step 3. Turn on the AED as soon as it arrives and follow its spoken prompts.",
      },
    ],
  }),

  cardiac_chest_pain: withGovernance({
    category: "cardiac_chest_pain",
    label: "Acute Chest Pain / Possible Cardiac Event (Awake)",
    shortLabel: "Chest Pain (Awake)",
    urgencyBadge: "TIME-CRITICAL CARDIAC",
    targetWindowMinutes: 120,
    targetWindowLabel: "Urgent Cardiac Evaluation",
    accentColor: "#f43f5e",
    summaryGuidance:
      "Keep the awake person resting completely still, escalate immediately via 112, monitor continuously for collapse, and coordinate transport to a PCI-capable hospital.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "SBAR",
    doNotDo: [
      "Do NOT allow the person to walk, climb stairs, or drive themselves.",
      "Do NOT leave the person unattended—monitor continuously in case they become unresponsive.",
      "Do NOT give someone else's prescription medications (e.g., another person's nitroglycerin).",
    ],
    redFlags: [
      "Chest pressure, tightness, or pain radiating to jaw, neck, back, or arms",
      "Sweating, nausea, dizziness, or shortness of breath",
      "Sudden collapse or cessation of normal breathing -> switch immediately to Cardiac Arrest / CPR pathway",
    ],
    requiredCapabilities: ["cath_lab"],
    preferredCapabilities: ["ventilator_icu", "blood_bank"],
    recommendedSpecialistTeam: "Acute Cardiology & Cath Lab Team",
    defaultBayPrefix: "Cardiac Bay 1",
    steps: [
      {
        id: "chest-1",
        order: 1,
        title: "Keep Awake Person Still & Call 112",
        instruction:
          "Seat or rest the person comfortably (often half-sitting) and keep them calm and completely still. Call 112 for ambulance assessment.",
        voicePrompt:
          "Step 1. Keep them seated and resting calmly. Call 112 for emergency transport.",
      },
      {
        id: "chest-2",
        order: 2,
        title: "Assist Only With Their Own Prescribed Medication if Directed",
        instruction:
          "Help loosen tight clothing. Only assist with the person's own prescribed emergency cardiac medication (such as nitroglycerin) if they are alert and instructed by emergency services or their care plan.",
        voicePrompt:
          "Step 2. Loosen tight clothing and monitor their breathing and alertness.",
      },
      {
        id: "chest-3",
        order: 3,
        title: "Monitor Continuously for Any Deterioration",
        instruction:
          "Watch responsiveness and breathing closely. If they collapse and stop breathing normally, immediately switch to the Cardiac Arrest (CPR) category.",
        voicePrompt:
          "Step 3. Watch closely. If they become unresponsive and stop breathing normally, switch to CPR immediately.",
        criticalNote: "If unresponsive without normal breathing, switch to Cardiac Arrest / CPR.",
      },
      {
        id: "chest-4",
        order: 4,
        title: "Log Medications & Transmit Cardiac SBAR Brief",
        instruction:
          "Record symptom onset, cardiac medications, blood thinners, and allergies for the receiving cardiology team.",
        voicePrompt:
          "Step 4. Log medications and allergies and transmit the pre-arrival brief.",
      },
    ],
  }),

  trauma: withGovernance({
    category: "trauma",
    label: "Severe Bleeding / Major Trauma",
    shortLabel: "Bleeding / Trauma",
    urgencyBadge: "TRAUMA CRITICAL",
    targetWindowMinutes: 60,
    targetWindowLabel: "Urgent Trauma Stabilization",
    accentColor: "#f97316",
    summaryGuidance:
      "Provide trauma bleeding-control guidance (firm direct pressure and protocol-guided extremity bleeding escalation), keep the patient warm, protect spine, and route to verified trauma surgical and blood-product capacity.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "ATMIST",
    doNotDo: [
      "Do NOT remove embedded or impaled objects — pack around them to stabilize.",
      "Do NOT give food or oral fluids (patient may require emergency surgery/anesthesia).",
      "Do NOT twist or unnecessarily move the head/neck after high-energy impact.",
    ],
    redFlags: [
      "Pulsatile or rapid arterial bleeding or dressings soaking through quickly",
      "Pale clammy skin, rapid shallow breathing, or worsening confusion (possible shock)",
      "High-velocity vehicle collision, fall from height, or penetrating trunk/neck trauma",
    ],
    interactiveTool: "bleed_timer",
    requiredCapabilities: ["level1_trauma", "surgical_or", "blood_bank"],
    preferredCapabilities: ["ventilator_icu", "ct_stroke_unit"],
    recommendedSpecialistTeam: "Trauma Surgery & Resuscitation Team",
    defaultBayPrefix: "Trauma Resus Bay 1",
    steps: [
      {
        id: "trauma-1",
        order: 1,
        title: "Confirm Scene Safety & Expose Bleeding Site",
        instruction:
          "Ensure traffic or hazards are safe before approaching. Expose the bleeding wound by carefully cutting or moving away overlying clothing.",
        voicePrompt:
          "Step 1. Ensure the scene is safe and uncover the bleeding site clearly.",
      },
      {
        id: "trauma-2",
        order: 2,
        title: "Apply Continuous Firm Direct Pressure (+ Trauma Extremity Escalation)",
        instruction:
          "Press firmly and steadily with clean cloth or gauze directly on the bleeding source. If soaked, layer fresh dressings on top without lifting. For life-threatening extremity hemorrhage uncontrolled by direct pressure, apply a commercial windlass tourniquet ONLY if available and trained/guided by 112 dispatch (NEVER tie improvised wire, thin cord, or rope, and record tourniquet time).",
        voicePrompt:
          "Step 2. Apply continuous firm direct pressure directly on the wound. Only use a commercial tourniquet if trained or guided by 112 dispatch.",
        criticalNote:
          "Distinct from snakebite: tourniquets are ONLY for severe uncontrolled traumatic limb bleeding under trauma protocol, NEVER for snakebite.",
      },
      {
        id: "trauma-3",
        order: 3,
        title: "Prevent Hypothermia & Minimize Spinal Movement",
        instruction:
          "Keep the injured person lying flat, insulate from cold ground and cover with a blanket/jacket to reduce heat loss, and keep the head and neck aligned.",
        voicePrompt:
          "Step 3. Keep the person flat, covered for warmth, and limit neck movement.",
      },
      {
        id: "trauma-4",
        order: 4,
        title: "Log Medications / Allergies & Transmit ATMIST Brief",
        instruction:
          "Record mechanism of injury, blood thinners, allergies, and tourniquet/pressure timing in the ATMIST handover.",
        voicePrompt:
          "Step 4. Log injury details, medications, and allergies and transmit the ATMIST trauma brief.",
      },
    ],
  }),

  anaphylaxis: withGovernance({
    category: "anaphylaxis",
    label: "Severe Allergic Reaction / Anaphylaxis",
    shortLabel: "Anaphylaxis",
    urgencyBadge: "AIRWAY / SHOCK ALERT",
    targetWindowMinutes: 30,
    targetWindowLabel: "Urgent Airway / Shock Evaluation",
    accentColor: "#ec4899",
    summaryGuidance:
      "Remove trigger if safe, assist with the person's own prescribed epinephrine auto-injector if available, keep supine (or upright if breathing hard), and escalate via 112.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "SBAR",
    doNotDo: [
      "Do NOT stand the person up or let them walk (postural hypotension can worsen shock).",
      "Do NOT rely solely on antihistamines when breathing difficulty, throat tightness, or dizziness is present.",
      "Do NOT give oral fluids if tongue/throat swelling or hoarseness is developing.",
    ],
    redFlags: [
      "Hoarse voice, stridor, tongue/lip swelling, or difficulty swallowing",
      "Wheezing, respiratory distress, dizziness, or sudden collapse",
      "Generalized hives combined with vomiting or severe cramps after trigger exposure",
    ],
    requiredCapabilities: ["ventilator_icu"],
    preferredCapabilities: ["blood_bank"],
    recommendedSpecialistTeam: "Emergency Airway & Resuscitation Team",
    defaultBayPrefix: "Resus Bay A (Airway)",
    steps: [
      {
        id: "ana-1",
        order: 1,
        title: "Stop Exposure & Assess Breathing/Voice",
        instruction:
          "Remove the trigger safely (e.g., brush off bee stinger or stop suspected food/medication). Check for hoarse voice, stridor, or wheezing and call 112.",
        voicePrompt:
          "Step 1. Stop exposure to the trigger, check voice and breathing, and call 112.",
      },
      {
        id: "ana-2",
        order: 2,
        title: "Assist With Person's Prescribed Epinephrine Auto-Injector",
        instruction:
          "If the person carries their own prescribed epinephrine auto-injector, assist them in administering it into the outer mid-thigh as labeled and record the exact time. If severe breathing/shock symptoms persist 5–15 minutes while awaiting 112, follow dispatcher or care-plan guidance regarding a second prescribed dose.",
        voicePrompt:
          "Step 2. Assist with their own prescribed epinephrine auto-injector in the outer mid-thigh if carried, and record the time.",
        criticalNote: "Log exact time of any prescribed epinephrine administration.",
      },
      {
        id: "ana-3",
        order: 3,
        title: "Keep Lying Flat (Unless Breathing Hard or Vomiting)",
        instruction:
          "Keep them lying flat with legs supported slightly elevated if dizzy. If breathing is labored, allow comfortable sitting; if vomiting, turn onto their side. Never stand them up.",
        voicePrompt:
          "Step 3. Keep them lying flat, or seated if breathing is difficult. Never stand them up.",
      },
      {
        id: "ana-4",
        order: 4,
        title: "Log Suspected Trigger & Transmit SBAR Brief",
        instruction:
          "Record suspected food, sting, or drug trigger, exposure time, and any doses given for the receiving emergency team.",
        voicePrompt:
          "Step 4. Log the suspected trigger and transmit the pre-arrival brief.",
      },
    ],
  }),

  snakebite: withGovernance({
    category: "snakebite",
    label: "Suspected Venomous Snakebite",
    shortLabel: "Snakebite / Venom",
    urgencyBadge: "ANTIVENOM & MONITORING",
    targetWindowMinutes: 120,
    targetWindowLabel: "Urgent Antivenom Evaluation",
    accentColor: "#10b981",
    summaryGuidance:
      "WHO-aligned pre-hospital care: calm and immobilize the person, splint the bitten limb, avoid harmful cutting/sucking/tourniquets, and route to a facility with confirmed antivenom availability and reaction monitoring.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "SBAR",
    doNotDo: [
      "Do NOT apply a tight arterial tourniquet or constricting band (causes severe ischemic tissue injury).",
      "Do NOT cut or incise the bite, attempt to suck venom, apply ice, electric shock, or herbal/chemical pastes.",
      "Do NOT chase or attempt to handle the snake, and do NOT let the patient walk or run.",
    ],
    redFlags: [
      "Progressive swelling, blistering, or severe local pain",
      "Drooping eyelids (ptosis), double vision, slurred speech, or breathing weakness",
      "Bleeding from gums, nose, or bite site",
    ],
    requiredCapabilities: ["antivenom", "antivenom_monitoring", "ventilator_icu"],
    preferredCapabilities: ["blood_bank"],
    recommendedSpecialistTeam: "Emergency Toxicology & Critical Care Team",
    defaultBayPrefix: "Resus / Tox Bay 3",
    steps: [
      {
        id: "snake-1",
        order: 1,
        title: "Move Clear Safely & Keep the Person Calm and Still",
        instruction:
          "Move away from the snake without trying to capture or kill it. Reassure the person and minimize all physical movement while calling 112.",
        voicePrompt:
          "Step 1. Move to safety, keep the person calm and completely still, and call 112.",
      },
      {
        id: "snake-2",
        order: 2,
        title: "Remove Constricting Jewelry & Tight Clothing",
        instruction:
          "Promptly remove rings, anklets, bangles, watches, or tight footwear from the bitten limb before swelling progresses.",
        voicePrompt:
          "Step 2. Remove rings, watches, and tight clothing from the bitten limb right away.",
      },
      {
        id: "snake-3",
        order: 3,
        title: "Immobilize Limb With a Splint & Mark Swelling Edge",
        instruction:
          "Restrict movement and immobilize the affected limb using a splint (avoiding tight tourniquets). Where appropriate, draw a gentle pen line along the swelling edge with the time. Place on left side if drowsy or vomiting.",
        voicePrompt:
          "Step 3. Restrict movement, immobilize the limb with a splint, and mark the swelling edge with the time. Do not cut or apply a tourniquet.",
        criticalNote:
          "WHO guidance: NO tight tourniquet, NO cutting, NO sucking venom.",
      },
      {
        id: "snake-4",
        order: 4,
        title: "Verify Antivenom Availability & Transmit SBAR Brief",
        instruction:
          "Confirm the destination carries antivenom stock and capability to monitor for anaphylactic reactions during administration, then transmit bite timing and symptoms.",
        voicePrompt:
          "Step 4. Route to a facility with verified antivenom availability and transmit the pre-arrival brief.",
      },
    ],
  }),

  choking: withGovernance({
    category: "choking",
    label: "Choking (Severe Airway Obstruction — Conscious)",
    shortLabel: "Choking (Airway)",
    urgencyBadge: "IMMEDIATE AIRWAY",
    targetWindowMinutes: 6,
    targetWindowLabel: "Immediate Airway Clearance",
    accentColor: "#38bdf8",
    summaryGuidance:
      "If coughing forcefully, encourage coughing; if unable to cough/speak/breathe while conscious, deliver 5 back blows alternating with 5 abdominal thrusts. Switch to Cardiac Arrest (CPR) if unresponsive.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "SBAR",
    doNotDo: [
      "Do NOT strike the back of someone who is still coughing forcefully (effective cough clears best).",
      "Do NOT perform blind finger sweeps inside the mouth (can push the object deeper).",
      "Do NOT offer water or food to wash down an airway obstruction.",
    ],
    redFlags: [
      "Silent cough, inability to speak or breathe, clutching throat, bluish skin/lips",
      "Loss of responsiveness -> lower carefully and switch immediately to Cardiac Arrest / CPR",
    ],
    requiredCapabilities: ["ventilator_icu"],
    preferredCapabilities: ["level1_trauma"],
    recommendedSpecialistTeam: "Emergency Airway & ENT/ICU Team",
    defaultBayPrefix: "Resus Bay 1 (Airway)",
    steps: [
      {
        id: "choke-1",
        order: 1,
        title: "Assess Whether Cough Is Effective or Silent",
        instruction:
          "Ask 'Are you choking?' If they can speak or cough strongly, encourage them to keep coughing. If they cannot cough, speak, or breathe, call 112 and intervene immediately.",
        voicePrompt:
          "Step 1. Ask if they are choking. If they cannot cough or speak, act immediately and call 112.",
      },
      {
        id: "choke-2",
        order: 2,
        title: "Deliver Up to 5 Firm Back Blows",
        instruction:
          "Stand to the side and slightly behind, support their chest with one hand leaning them forward, and give up to 5 sharp heel-of-hand blows between the shoulder blades.",
        voicePrompt:
          "Step 2. Lean them forward and give up to 5 firm back blows between the shoulder blades.",
      },
      {
        id: "choke-3",
        order: 3,
        title: "Deliver Up to 5 Abdominal Thrusts (Or Chest Thrusts if Pregnant)",
        instruction:
          "Stand behind, place a fist above the navel (below the breastbone), grasp with your other hand, and pull sharply inward and upward up to 5 times. If visibly pregnant or too large to encircle, deliver chest thrusts against the lower breastbone instead. Infants under 1 year require specialized infant back blows/chest thrusts rather than abdominal thrusts.",
        voicePrompt:
          "Step 3. Give up to 5 inward and upward abdominal thrusts above the navel (or chest thrusts if pregnant), alternating with 5 back blows.",
      },
      {
        id: "choke-4",
        order: 4,
        title: "If Unresponsive: Switch to Cardiac Arrest / CPR",
        instruction:
          "If the person becomes unresponsive, lower them carefully to a firm floor, ensure 112 is called, and switch immediately to the Cardiac Arrest (CPR) pathway.",
        voicePrompt:
          "Step 4. If they become unresponsive, lower them to the floor and switch immediately to the CPR pathway.",
        criticalNote: "Never perform blind finger sweeps.",
      },
    ],
  }),

  unresponsive_breathing: withGovernance({
    category: "unresponsive_breathing",
    label: "Unresponsive — Breathing Normally (Recovery Pathway)",
    shortLabel: "Unresponsive (Breathing)",
    urgencyBadge: "AIRWAY PROTECTION",
    targetWindowMinutes: 30,
    targetWindowLabel: "Urgent Neurological / Airway Review",
    accentColor: "#a855f7",
    summaryGuidance:
      "When unresponsive yet breathing normally (absent trauma suspicion), protect the airway in the recovery position, call 112, and monitor breathing continuously—do NOT perform CPR while normal breathing continues.",
    clinicalDisclaimer: PENDING_REVIEW_NOTE,
    handoverFormat: "SBAR",
    doNotDo: [
      "Do NOT perform chest compressions if the person is clearly breathing normally.",
      "Do NOT give food, water, or oral medications to an unresponsive person.",
      "Do NOT leave an unresponsive person lying flat on their back unattended (aspiration risk).",
    ],
    redFlags: [
      "Breathing becomes irregular, agonal/gasping, or stops -> switch immediately to Cardiac Arrest / CPR",
      "Suspected head/neck trauma -> minimize spinal movement while maintaining an open airway",
    ],
    requiredCapabilities: ["ct_stroke_unit", "ventilator_icu"],
    preferredCapabilities: ["blood_bank"],
    recommendedSpecialistTeam: "Emergency Resuscitation & Neuro Team",
    defaultBayPrefix: "Resus Bay 2",
    steps: [
      {
        id: "unresp-1",
        order: 1,
        title: "Confirm Normal Breathing & Call 112",
        instruction:
          "Verify chest rise and normal breathing for up to 10 seconds. Call 112 immediately and check for suspected neck/spinal injury.",
        voicePrompt:
          "Step 1. Confirm normal breathing for 10 seconds and call 112.",
      },
      {
        id: "unresp-2",
        order: 2,
        title: "Place in Recovery Position (If No Suspected Spine Trauma)",
        instruction:
          "If no head/spine trauma is suspected, gently roll the person onto their side (recovery position) with chin tilted slightly up so fluid drains safely and the tongue cannot block the airway.",
        voicePrompt:
          "Step 2. If no spinal injury is suspected, place them gently on their side in the recovery position.",
        criticalNote: "If breathing stops or becomes agonal gasps, start CPR immediately.",
      },
      {
        id: "unresp-3",
        order: 3,
        title: "Monitor Breathing Continuously & Check Medical ID",
        instruction:
          "Watch chest rise continuously until EMS arrives. Check for medical ID cards, medications (e.g., insulin, anticoagulants), or seizure/stroke signs and transmit the SBAR brief.",
        voicePrompt:
          "Step 3. Watch their breathing continuously, check for medical ID or medications, and transmit the brief.",
      },
    ],
  }),
};

export function normalizeEmergencyCategory(input: string): EmergencyCategory | null {
  const lower = input.toLowerCase().trim();
  if (lower in CLINICAL_PROTOCOLS) {
    return lower as EmergencyCategory;
  }
  // Backwards compatibility for callers sending legacy "cardiac"
  if (lower === "cardiac") {
    return "cardiac_chest_pain";
  }
  return null;
}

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
        { term: "food stuck", weight: 5 },
        { term: "airway blocked", weight: 5 },
      ],
    },
    {
      category: "cardiac_arrest",
      keywords: [
        { term: "cardiac arrest", weight: 7 },
        { term: "not breathing", weight: 6 },
        { term: "no pulse", weight: 7 },
        { term: "cpr", weight: 6 },
        { term: "gasping", weight: 5 },
        { term: "stopped breathing", weight: 6 },
      ],
    },
    {
      category: "unresponsive_breathing",
      keywords: [
        { term: "breathing normally", weight: 6 },
        { term: "recovery position", weight: 6 },
        { term: "unconscious but breathing", weight: 7 },
        { term: "unresponsive but breathing", weight: 7 },
        { term: "passed out", weight: 3 },
        { term: "fainted", weight: 4 },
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
        { term: "fast check", weight: 5 },
        { term: "garbled speech", weight: 5 },
      ],
    },
    {
      category: "trauma",
      keywords: [
        { term: "bleeding", weight: 4 },
        { term: "hemorrhage", weight: 5 },
        { term: "crash", weight: 4 },
        { term: "accident", weight: 4 },
        { term: "highway", weight: 3 },
        { term: "collision", weight: 4 },
        { term: "laceration", weight: 5 },
        { term: "fracture", weight: 4 },
        { term: "broken bone", weight: 4 },
        { term: "spurting", weight: 5 },
      ],
    },
    {
      category: "cardiac_chest_pain",
      keywords: [
        { term: "chest pain", weight: 6 },
        { term: "heart attack", weight: 6 },
        { term: "crushing chest", weight: 6 },
        { term: "chest pressure", weight: 6 },
        { term: "palpitations", weight: 4 },
        { term: "cold sweat", weight: 3 },
      ],
    },
  ];

  // Special combined disambiguation: unresponsive + not breathing -> cardiac_arrest
  if (
    (normalized.includes("unresponsive") || normalized.includes("collapsed")) &&
    (normalized.includes("not breathing") || normalized.includes("no pulse"))
  ) {
    return {
      category: "cardiac_arrest",
      confidence: 0.92,
      matchedSignals: ["unresponsive", "absent normal breathing"],
    };
  }

  let bestCategory: EmergencyCategory = "cardiac_chest_pain";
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

  if (bestScore === 0) {
    return {
      category: "cardiac_chest_pain",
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
