# GoldenHour — 60-to-90-Second Live Pitch Demo Script

> **Setup before going on stage:** Open `http://localhost:3000/demo` (or your running server URL). Keep the Emergency Number Region set cleanly (`India 112`), and explain upfront that **hospital facilities and ETAs are simulated demonstration fixtures** and **protocols are pending clinician review**.

---

## 0:00 – 0:15 | Frame the Problem & Safety Architecture
- Point to the red emergency escalation bar at the top:
  *"Notice three things right away: GoldenHour does NOT diagnose patients or auto-dial dispatch—it gives user-confirmed calling (`112` India primary, switchable to `108` ambulance or `911`), runs on **deterministic TypeScript clinical rules** (never LLM hallucinations), and separates **Simulated Hospitals** cleanly from live ER systems."*

## 0:15 – 0:35 | Scenario 1: Stroke + Apixaban Trap (Left Pane)
1. Click **`1. Acute Stroke + Apixaban Exposure`** in the Demo Scenarios bar.
2. Point to the timeline card:
   *"Critical safety detail: we separate **Symptom Discovery (`20 min ago`)** from **Last Known Well (`to_be_confirmed`)** with caller source tracking—because assuming discovery equals onset can mislead stroke clinicians."*
3. Scroll briefly to Section 2 (`Pending Clinician Review` + `SHA-256` integrity hash separated cleanly) and the **"Do NOT Do"** box (*withhold food/fluids/aspirin until swallowing and brain imaging assessment*).
4. Show Section 3 (Medications):
   *"ELIQUIS (Apixaban) doesn't say 'blocked from thrombolysis'—our software isn't a doctor. Instead it preserves provenance + last-dose window and pins an **urgent clinician review request**."*
5. Show Section 4 (Facility Matching + Area/GPS controls):
   *"Oakridge (3m) and Mercy (5m) are excluded for lacking Operational Brain CT; Bayview (8m) is excluded for rejecting transfers. St. Jude Stroke Center (7m simulated) is matched with verification timestamps."*

## 0:35 – 0:55 | Live Authenticated Handover, Bay Assignment & Arrival (Split Sync)
1. Click **`Unlock ER Console (Demo Scope)`** on the right pane (authenticating an HMAC-SHA256 ER session + SSE stream—without login, ER data stays blocked at `HTTP 401`).
2. Click **`Transmit STROKE_BRIEF Brief to St. Jude Stroke Center`** on the left pane.
   *"Instead of forcing stroke into a generic trauma card, GoldenHour emits a **`STROKE_BRIEF`**. It hits `St. Jude`'s queue instantaneously over SSE."*
3. On the right ER Console, click **`Acknowledge & Assign Bay`** (`Stroke CT Bay 2`):
   *"Watch the bystander phone on the left immediately confirm **`Stroke CT Bay 2 Prepped` at `v2`**—version-checked (`expectedVersion`), idempotent, and backed by an immutable audit trail."*
4. Optionally click **`Patient Arrived`** (`v3`) and toggle the **`Arrived`** queue filter pill—or switch to `/` -> **`Cardiac Arrest (CPR)`** to show the **`100–120 compressions/min`** Web Audio pacing aid and **`Copy Brief`** offline fallback!
