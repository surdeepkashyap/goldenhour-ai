# GoldenHour — Pre-Hospital Emergency Coordination & ER Handover Platform

> **IMPORTANT SAFETY & DEMO NOTICE:** GoldenHour is a **non-diagnostic** pre-hospital emergency coordination and demonstration prototype. All guidance is **pending formal clinician review before any clinical deployment**, and all hospital names, capabilities, ICU counts, and travel ETAs in this repository are **simulated demonstration fixtures**. Do not enter real identifiable patient information into demonstration deployments. In a real emergency in India, call **112** immediately (or **108** / local emergency services).

---

## Core Capabilities

1. **Separated Clinical Timeline (`Last Known Well` vs. Symptom Discovery):**
   - Independently captures Symptom Discovery time, **Last Known Well (LKW)** (`confirmed`, `to_be_confirmed`, or `unknown`), and information source (`bystander_witnessed`, `family_reported`, `unknown_to_be_confirmed`) with server-side validation rejecting malformed or future timestamps (`HTTP 400`).
2. **8 Evidence-Informed Harm-Minimizing Pathways (Pending Clinician Review):**
   - Explicitly separates **Suspected Stroke (`FAST`)**, **Cardiac Arrest (`CPR`)**, **Cardiac Chest Pain (Awake)**, **Severe Bleeding / Trauma**, **Anaphylaxis**, **Snakebite**, **Choking (Conscious)**, and **Unresponsive but Breathing (Recovery Position)**.
   - Adult CPR pacing aid (`CprMetronome.tsx`) targets **100–120 compressions/min** (110 default, Web Audio API) and states it is a pacing aid only, not a substitute for dispatcher instructions (`112`) or formal training.
   - Stroke pathway withholds oral food, fluids, and aspirin until swallowing safety and brain imaging are assessed by trained clinicians.
   - Snakebite pathway restricts movement/splints limb per WHO guidance and warns against arterial tourniquets, cutting, or sucking—distinct from life-threatening extremity trauma bleeding escalation.
   - Each protocol carries a **SHA-256 integrity fingerprint** strictly for tamper/version verification—kept explicitly separate from formal **Clinician Approval Governance** (`approvalStatus: "pending_clinician_review"`).
3. **Medication Exposure Reconciliation & Safe Scanning:**
   - Captures sample cards, quick-add chips, custom entries, and last-dose timing windows (`<4h`, `4–12h`, `12–24h`, `>24h`, `unknown`).
   - Preserves conflicting last-dose entries side-by-side instead of silently overwriting prior history.
   - Medication exposure banners report risk context and request clinician review without automatically declaring contraindications or ordering massive transfusion.
   - `/api/scan-medication` enforces a 5 MB decoded image cap (`HTTP 413`) and image MIME type allow-list (`HTTP 400`); actual pill-photo OCR runs only when `GEMINI_API_KEY` is set.
4. **Simulated Capability-Aware Facility Matching (`src/lib/routing.ts`):**
   - Evaluates 7 simulated facilities against operational capability status (`verified_operational`, `simulated_nominal`, `unavailable`, `unverified`), verification age (`DEFAULT_STALE_THRESHOLD_MINUTES = 60`), acceptance/diversion status, multi-factor tie-breaking, and no-suitable-hospital **112** escalation fallback.
   - Supports simulated corridor presets, browser Geolocation API coordinates, and external Google Maps directions handoff.
5. **Authenticated, Versioned, Condition-Specific Pre-Arrival Handovers:**
   - Emits condition-specific views from a single canonical internal record: **`STROKE_BRIEF`** (Stroke), **`ATMIST`** (Trauma), and **`SBAR`** (Medical / Cardiac / Anaphylaxis / Snakebite / Airway).
   - **Optimistic Concurrency & Idempotency:** Every mutation checks `expectedVersion` (`HTTP 409 Conflict` on mismatch), deduplicates retries via `idempotencyKey`, and appends to an immutable `auditLog`.
   - **Scoped Authorization & Access Revocation:** `GET /api/handover`, `GET/PATCH /api/handover/[id]`, `POST /reroute`, `POST /cancel`, and `GET /api/events` (SSE) require signed **HMAC-SHA256** tokens (`src/lib/auth.ts`). Bystander tokens are scoped to a single case ID and blocked from ER bay/arrival updates (`403`); ER sessions are scoped to a hospital role; rerouting or cancellation immediately revokes prior hospital access (`403`); expired handovers (>24h demo retention) return `410 Gone`.
   - **One-Tap Offline Copy Fallback:** Bystanders can copy formatted brief text to the clipboard even without connectivity.

---

## System Architecture

```text
  [Bystander App / PWA UI (/)]                 [ER Triage Console (/er-dashboard)]
   - Cached static shell (sw.js)                - Authenticated Hospital/Role Sign-In
   - Local Rule Engine (while loaded)           - Queue Filters (All/Incoming/Prepped/Arrived/Closed)
   - Device GPS + External Maps link            - Bay Assignment, Team Alert, Arrival & Notes
               │                                             ▲
               │  1. HTTPS JSON Mutations (409/410/403)      │ 2. One-Way SSE Stream (/api/events)
               │     POST /api/handover                      │    + 3-Second Authenticated Poll Fallback
               ▼                                             │
  ┌────────────────────────────────────────────────────────────────────────────────────────┐
  │                       GoldenHour Server / Cloudflare Worker (src/worker.ts)             │
  │                                                                                        │
  │   Auth Layer (src/lib/auth.ts): HMAC-SHA256 cookie & case token verification           │
  │         │                                                                              │
  │         ├──► Primary on Cloudflare Workers: HandoverCoordinatorDO (Durable Object)     │
  │         │    Single-writer linearizable SQLite storage (blockConcurrencyWhile)         │
  │         │    Enforces expectedVersion, idempotency_keys, auditLog, 7d hard cleanup     │
  │         │                                                                              │
  │         └──► Node.js / Fallback Modes: Local JSON (.goldenhour-data/) or KV Demo Store │
  └────────────────────────────────────────────────────────────────────────────────────────┘
```

> **Synchronization & Consistency Model:** Client-to-server mutations use HTTPS `POST`/`PATCH`; server-to-browser push uses one-way Server-Sent Events (`/api/events`) paired with a 3-second polling fallback and client conflict-reconciliation UI (`HTTP 409`). Durable Objects SQLite (`HandoverCoordinatorDO` via `cloudflare.config.ts`) provides strongly consistent single-writer state on Cloudflare Workers; local development uses atomic file JSON; `HANDOVERS_KV` exists only as a secondary fallback and should not be used for authoritative concurrency under distributed traffic. Note: Deploying the upgraded Durable Object worker to Cloudflare requires `npm run build:vinext` and live Wrangler/CF deployment.

---

## Feature-Status Classification Table

| Capability | Status | Scope / Verification Notes |
| :--- | :--- | :--- |
| Separated Emergency Pathways (8 pathways) | `IMPLEMENTED AND TESTED` | Unit-tested decision rules; protocols marked `pending_clinician_review` |
| Adult CPR Pacing Aid (100–120 compressions/min) | `IMPLEMENTED AND TESTED` | Web Audio API pacing (default 110); disclaimer present; no hardware feedback |
| Last Known Well vs. Discovery Separation + API Validation | `IMPLEMENTED AND TESTED` | Tested valid/to-be-confirmed states and `400` rejection of invalid/future timestamps |
| Medication Exposure Alerts & Conflict Preservation | `IMPLEMENTED AND TESTED` | Tested Apixaban/Clopidogrel/Warfarin/Metformin/allergy rules & dose conflicts |
| Scan Upload Caps (5 MB `413` / MIME `400`) & Network Fallback | `IMPLEMENTED AND TESTED` | Tested oversized payload rejection, invalid MIME `400`, and simulated Gemini outage fallback |
| Signed HMAC Auth, Scope Enforcement & Reroute/Cancel Revocation | `IMPLEMENTED AND TESTED` | Verified `401` unauth, `403` cross-hospital & bystander->ER isolation, `410` expired links |
| Optimistic Concurrency (`409`), Idempotency & Audit Log | `IMPLEMENTED AND TESTED` | Verified stale version rejection, deduplicated retries, and immutable audit events |
| Regional Dispatch Switcher (`112`/`108`/`911`), Queue Filters, Arrived Status | `IMPLEMENTED AND TESTED` | Verified via Vitest (`arrived` transition) and live browser QA on `localhost:3117` |
| Static PWA Shell (`manifest.json`, `sw.js` excluding `/api/*`) | `IMPLEMENTED BUT NOT FULLY TESTED` | HTTP 200 verified; genuine flight-mode cold-restart caching & iOS Add-to-Home-Screen untested in mobile lab |
| Multilingual Web Speech STT & Read-Aloud Selector (7 langs) | `IMPLEMENTED BUT NOT FULLY TESTED` | Controls wired to `SpeechRecognition.lang` & `SpeechSynthesisUtterance.lang`; browser/connectivity dependent |
| Cloudflare Durable Object SQLite (`HandoverCoordinatorDO`) | `PARTIALLY IMPLEMENTED` | Implemented and bundled via `vite build` (`npm run build:vinext`); not executed against live Cloudflare runtime in this run |
| Multimodal Photo OCR (`GEMINI_API_KEY`) | `PARTIALLY IMPLEMENTED` | Implemented with conditional activation; tested offline fallback; real Gemini Vision benchmark accuracy untested |
| Hospital Directory, Operational Status, ETAs & Beds | `SIMULATED` | 7 fictional fixtures (`dataSource: "simulated_demo"`), deterministic geometry ETAs |
| Clinician Protocol Sign-Off, Live Hospital Dispatch Feeds, Capacitor App | `PLANNED` | Governance metadata present; clinical sign-off, HL7 FHIR / CAD feeds, and native Capacitor packaging not built |
| Production Hospital SSO/MFA, At-Rest Field Encryption, CDSCO Submission | `NOT IMPLEMENTED` | Explicitly disclosed as required prerequisites before real-world or clinical deployment |

---

## Known Limitations (Clinical, Technical & Regulatory)

- **Pending Clinician Review:** Software logic tests verify code behavior only—they do **not** validate clinical efficacy or replace review/sign-off by licensed emergency-medicine clinicians.
- **Simulated Facilities:** No live connection exists to hospital HIS, ambulance CAD, CT scanner telemetry, blood banks, or antivenom cold-chain inventories.
- **Offline Boundaries:** Cached UI and local TypeScript protocols run offline once loaded, whereas live AI extraction, cloud browser speech recognition, external maps driving directions, and ER handover transmission require connectivity.
- **Security & Retention:** Demonstration deployments accept a configurable demo passcode (`goldenhour-er-demo`) without hospital SSO/MFA or application-layer PII field encryption; do not submit real patient data.
- **Indian Regulatory Compliance:** Under **CDSCO Guidance Document on Medical Device Software (MDSW, 2026)** and **Medical Devices Rules, 2017**, software assisting emergency triage, medication alerting, or routing requires formal risk classification and compliance evaluation prior to clinical launch.

---

## Setup & Verification Commands

```bash
npm install
cp .env.example .env.local
```

Run automated tests, typechecks, lint, and builds:

```bash
npm test              # Runs 17 Vitest unit & API integration tests
npx next typegen      # Generates Next.js typed route definitions
npx tsc --noEmit      # Strict TypeScript check
npm run lint          # ESLint verification
npm run build         # Next.js 16.5.1 production build
npm run build:vinext  # Cloudflare Workers + HandoverCoordinatorDO Vite bundle
```

Run locally:

```bash
npm run dev           # Starts development server at http://localhost:3000
```

---

## Verified References

1. **American Heart Association / American Stroke Association (AHA/ASA).** *2026 Guideline for the Early Management of Patients With Acute Ischemic Stroke* (*Stroke*, January 2026) — addresses 4.5h IV thrombolysis pathways (tenecteplase/alteplase), imaging-selected extended EVT/reperfusion pathways, prehospital stroke triage, and swallowing/anticoagulant considerations.
2. **American Heart Association (AHA).** *Adult High-Quality CPR Guidelines* — specifies adult chest compression rate of **100–120 compressions per minute**, 5–6 cm (2–2.4 inches) depth, full chest recoil, and minimizing interruptions.
3. **World Health Organization (WHO).** *Guidelines for the Management of Snakebites* — recommends reassuring and immobilizing the bitten limb with a splint, urgent hospital transfer for antivenom evaluation/anaphylaxis readiness, and warns strictly against tight arterial tourniquets, wound incision, or suction.
4. **Ministry of Home Affairs (MHA), Government of India.** *Emergency Response Support System (ERSS — 112)* — pan-India single unified emergency helpline integrating police, health/ambulance, and disaster dispatch (`112`, alongside state-supported `108` integrations).
5. **NHS England & Royal College of Emergency Medicine (RCEM).** *ATMIST / ATMISTER Trauma Pre-Alert & SBAR Clinical Handover Standards* — structured trauma vs. medical pre-alert communication frameworks.
6. **Central Drugs Standard Control Organization (CDSCO), India.** *Guidance Document on Medical Device Software (MDSW)* (2026) under *Medical Devices Rules, 2017* — Class A–D risk classification, SDLC/QMS, cybersecurity, SBOM, clinical validation, and licensing requirements.
7. **Cloudflare Developer Documentation.** *Workers KV vs. Durable Objects Consistency Models* — documents KV eventual consistency (up to ~60s edge propagation) vs. Durable Objects linearizable single-writer SQLite consistency.
8. **MDN Web Docs.** *Web Speech API (`SpeechRecognition`)* — documents fragmented browser support and default cloud-backed connectivity dependencies unless explicitly configured and supported for on-device `processLocally` packs.
