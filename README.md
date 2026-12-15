# GoldenHour — Pre-Hospital Emergency Context & Handover Prototype

> **MANDATORY SAFETY & DEMO NOTICE:** GoldenHour is a **non-diagnostic** pre-hospital emergency coordination and handover **prototype**. All 8 emergency pathways remain **`pending_clinician_review`** prior to any clinical use, and all hospitals, readiness flags, ICU counts, and travel ETAs are **simulated demonstration fixtures** (Indian Bengaluru–Devanahalli corridor). Do not enter real identifiable patient information. In a real emergency in India, call **112** immediately.

---

## Key Improvements & Safety Architecture

1. **Separated Clinical Timeline (`Last Known Well` vs. Symptom Discovery) + Clock-Skew Tolerance:**
   - Captures Symptom Discovery stopwatch independently from editable **Last Known Well (LKW)** (`confirmed`, `to_be_confirmed`, `unknown`) and source (`bystander_witnessed`, `family_reported`, `unknown_to_be_confirmed`).
   - Validates timestamps with `±5 min` client clock-skew tolerance so mobile drift does not block intake (`HTTP 400` above `>5m` future or malformed dates).
2. **8 Separated Harm-Minimizing Pathways (`pending_clinician_review`):**
   - Explicitly separates **Suspected Stroke (`FAST`)**, **Cardiac Arrest (`CPR`)**, **Cardiac Chest Pain (Awake)**, **Severe Bleeding / Trauma**, **Anaphylaxis**, **Snakebite**, **Choking (Conscious)**, and **Unresponsive Breathing (Recovery Position)**.
   - Includes `100–120 compressions/min` CPR Web Audio pacing aid (110 default, pacing disclaimer), commercial vs. improvised tourniquet distinction in Trauma, WHO splinting/no-tourniquet in Snakebite, supine posture + second-dose timing in Anaphylaxis, pregnant chest-thrust/infant notice in Choking, and spinal screening in Recovery Position.
   - Protocol SHA-256 checksums verify tamper integrity strictly separately from formal clinician sign-off (`reviewerIdentity: null`, `approvalStatus: "pending_clinician_review"`).
3. **India-Localized Simulated Routing & Realistic Rural Distance:**
   - Evaluates 7 Indianized simulated facilities across urban Bengaluru (`Nagarbhavi Clinic`, `Kaveri Community`, `Vikram Stroke Center`, `Metro Trauma Level-1`, `Lakeview Multispecialty [Diverting]`) and rural highway corridors (`Devanahalli Rural PHC` ~9m vs. `District Tox & ICU` ~60m / `27.15 km`).
   - Applies transparent configurable heuristics (`-18/min` rapid airway/resuscitation weight in `cardiac_arrest`), >60m staleness cautions, and `112` dispatch escalation if no facility matches.
4. **Hardened Auth, Cross-Isolate DO SSE, Public Flood Limits & Day-1 Adoption Wedge:**
   - **Per-Hospital Demo Credentials:** `POST /api/auth/session` verifies hospital-specific passcodes (`vikram-er-demo`, `metro-er-demo`, `district-er-demo`, `goldenhour-cmd-demo`) instead of allowing one shared passcode across facility scopes.
   - **Cookie-Based SSE & DO Fanout:** `HandoverCoordinatorDO` persists SQLite state AND hosts cross-isolate SSE streams (`GET /events`) on Cloudflare Workers; bystander `EventSource` authenticates via `HttpOnly` `gh_bystander_session` cookie (`/api/events?scope=bystander`) with zero secret tokens in URLs.
   - **Rate Limiting & Stand-Down Notices:** Sliding-window limiter throttles public submissions/intake floods (`HTTP 429`), while reroute/cancel immediately revokes PHI (`403`) while delivering a redacted non-PHI bay stand-down notice to the previous ER.
   - **Zero-Dashboard Triage Wedge:** Bystander **ER Door Sheet** (printable structured summary) + **Copy Brief** + **Export FHIR JSON** work immediately even at hospitals without integrated dashboards.

---

## Feature-Status Classification Table

| System Component / Feature | Status | Scope & Verification Notes |
| :--- | :--- | :--- |
| 8 Emergency Pathways & Clinical Guidance Text | `PARTIALLY IMPLEMENTED` | Decision routing rules & SHA-256 tamper checksums unit-tested (`17/17` Vitest); clinical content across all 8 pathways remains `pending_clinician_review` |
| Adult CPR Pacing Aid (`100–120 compressions/min`) | `IMPLEMENTED AND TESTED` | Web Audio timing (default 110) & disclaimer verified in UI; does not measure compression depth/recoil |
| LKW vs. Discovery Timeline (`±5m` clock-skew tolerance) | `IMPLEMENTED AND TESTED` | Verified allowed skew (`201`), invalid/future rejection (`400`), & condition templates (`STROKE_BRIEF`/`ATMIST`/`SBAR`) |
| Per-Hospital Auth, Cookie SSE, Stand-Down Notices, `409`/`410`, `429` Flood Guard, Scan `413`/`400` | `IMPLEMENTED AND TESTED` | Proven via 17 Vitest specs & headless browser QA on `localhost:3118` |
| Triage ER Door Sheet, Copy Brief & FHIR JSON Export | `IMPLEMENTED AND TESTED` | Verified live on `/` and `/demo` at `localhost:3118` (`0` console/page errors) |
| Static PWA Shell (`manifest.json`, `sw.js`) & 7-Language Voice/TTS Selector | `IMPLEMENTED BUT NOT FULLY TESTED` | Pre-caches `/`, `/demo`, `/er-dashboard`, & static assets; airplane-mode cold reboot & regional cloud STT untested on physical mobile devices |
| Cloudflare Durable Object SQLite + DO SSE (`HandoverCoordinatorDO`) & Conditional Gemini OCR | `PARTIALLY IMPLEMENTED` | Compiled & bundled via `npm run build:vinext`; untested on live Cloudflare edge deployment (`golden.hour-ai.workers.dev` currently hosts an earlier KV preview) & OCR benchmark dataset |
| Hospital Directory, Operational Readiness, Beds & ETAs | `SIMULATED` | 7 fictional fixtures (`dataSource: "simulated_demo"`), deterministic geometry |
| Clinician Sign-Off, Live HIS/CAD Feeds, Native Capacitor App | `PLANNED` | Requires emergency-physician advisory board, hospital integrations, and native plugin engineering |
| Hospital OIDC/SAML SSO, KMS Field Encryption, CDSCO Clearance | `NOT IMPLEMENTED` | Mandatory security/legal/regulatory prerequisites prior to handling real patients |

---

## Setup & Verification

```bash
npm install
cp .env.example .env.local
npm test && npx next typegen && npx tsc --noEmit && npm run lint && npm run build && npm run build:vinext
```

---

## Verified Traceable References

1. **AHA / ASA (Jan 2026).** *2026 Guideline for the Early Management of Patients With Acute Ischemic Stroke*, *Stroke*. [stroke.org](https://www.stroke.org/)
2. **AHA CPR & ECC Guidelines (2020 / Updated Adult BLS).** High-quality adult chest compressions at 100–120/min, 5–6 cm depth, full recoil. [cpr.heart.org](https://cpr.heart.org/)
3. **WHO Regional Office for South-East Asia (2016).** *Guidelines for the Management of Snakebites (2nd Edition)*, New Delhi. [WHO IRIS 10665/249547](https://apps.who.int/iris/handle/10665/249547)
4. **Ministry of Home Affairs, Govt. of India.** *Emergency Response Support System (ERSS — 112)*. [mha.gov.in](https://www.mha.gov.in/)
5. **NHS England & Royal College of Emergency Medicine (RCEM).** *ATMIST Trauma Pre-Alert & SBAR Handover Standards*. [rcemlearning.co.uk](https://www.rcemlearning.co.uk/) / [england.nhs.uk](https://www.england.nhs.uk/)
6. **Central Drugs Standard Control Organization (CDSCO), India (2026).** *Guidance Document on Medical Device Software (MDSW)* under *Medical Devices Rules, 2017*. [cdsco.gov.in](https://cdsco.gov.in/)
7. **Cloudflare Developer Docs.** *Workers KV (Eventual Consistency) vs. Durable Objects (Linearizable SQLite Consistency)*. [developers.cloudflare.com](https://developers.cloudflare.com/durable-objects/)
8. **MDN Web Docs.** *Web Speech API (`SpeechRecognition`, `processLocally`)*. [developer.mozilla.org](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
