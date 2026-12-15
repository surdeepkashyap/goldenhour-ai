# GoldenHour — 60-to-90-Second Live Pitch Demo Script

> **Setup:** Open `http://localhost:3000/demo`. State upfront: **all hospital names, ETAs, and capacities are simulated Indian corridor fixtures (`Bengaluru–Devanahalli`)** and **medical instructions carry `pending_clinician_review` governance**.

---

## 0:00 – 0:15 | Clinical Guardrails & Day-1 Practicality
- Point to the persistent **`India 112`** emergency strip (`Region: India 112` switcher to `108` Ambulance / `911`, user-confirmed device dialler) and **Non-Diagnostic Demo Notice**.
- Emphasize why this isn't an LLM wrapper: optional AI only extracts messy intake text; all safety precautions, exposure rules, and facility checks execute deterministically.

## 0:15 – 0:35 | Scenario 1: Stroke + Apixaban Exposure (Left Pane)
1. Click **`1. Acute Stroke + Apixaban Exposure`**.
2. Point to **Symptom Discovery (`20m ago`) vs. Last Known Well (`to_be_confirmed`)** + source tracking (`±5m` clock-skew tolerance on backend validation).
3. Show Section 3 (Eliquis/Apixaban): flags **anticoagulant exposure history** + prompts last-dose timing & urgent clinician review (never claims active bleeding or vetoes treatment).
4. Show Section 4: excludes **Nagarbhavi Urgent Clinic (3m)** & **Kaveri Community (5m)** for lacking Stroke CT, excludes **Lakeview (8m)** on diversion, and matches **Vikram Stroke Center (7m simulated)** — or jump to `/` -> `Devanahalli Rural Trailhead` + `Snakebite` to contrast **9m Rural PHC exclusion vs ~60m (`27.15 km`) District Tox & ICU referral**!

## 0:35 – 0:55 | Per-Hospital Auth, Cookie SSE & No-Dashboard Door Sheet
1. Click **`Authenticate Demo ER Pane`** (or open `/er-dashboard` and demonstrate how `vikram-er-demo` cannot access `Metro Trauma Level-1`).
2. Click **`ER Door Sheet`** on the left pane to show how any ER triage desk can read/print the structured `STROKE_BRIEF` summary even with zero hospital software integration!
3. Click **`Transmit STROKE_BRIEF Brief to Vikram Stroke Center`** -> right pane renders **`STROKE_BRIEF`** + **`Export FHIR JSON`**.
4. Click **`Acknowledge & Assign Bay`** (`Stroke CT Bay 2`) -> left pane immediately confirms **`Vikram Stroke Center — Stroke CT Bay 2 Prepped` at `v2`** via cookie-authenticated SSE (zero tokens in query strings!).
