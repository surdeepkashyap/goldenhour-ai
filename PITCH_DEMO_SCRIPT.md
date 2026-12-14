# GoldenHour — 60-Second Live Hackathon Demo Script

> **Setup before stepping on stage:** Open `http://localhost:3000/demo` in full-screen dark mode. Keep the collapsible **Demo Scenarios** bar expanded.

---

### 0:00 – 0:10 | The Hook
> *"Every year, thousands of stroke and trauma patients lose their Golden Hour not to traffic—but because panicked families rush to the nearest clinic that lacks a CT scanner or blood bank, and arrive at the ER with zero advance warning. Meet **GoldenHour**."*

### 0:10 – 0:25 | Load Scenario 1: Acute Stroke + Anticoagulant Trap
- **Click:** `1. Acute Stroke + Anticoagulant Trap` in the **Demo Scenarios** bar.
- **Point to the left pane (Bystander Mobile View):**
  - Show the live **Last Known Well** stopwatch (`20 min elapsed — 250 min left in 4.5-Hr Thrombolysis Window`).
  - Point to the deterministic **Do NOT Do** crimson banner: *"Do NOT give Aspirin or water until CT rules out brain bleeding."*
  - Point to the scanned **Eliquis (Apixaban)** strip triggering the **CRITICAL Anticoagulant Alert** (*"Major bleeding / thrombolysis contraindication flag for ER Stroke Team"*).

### 0:25 – 0:40 | Capability-Aware Routing (The "Aha!" Moment)
- **Scroll slightly in the left pane to Section 4 (Hospital Routing):**
  - Point to the map and contrast card:
    - **Oakridge Urgent Clinic (3 min away) -> BYPASSED:** *"Missing required 24/7 Stroke CT + IV Thrombolysis."*
    - **St. Jude Comprehensive Stroke Center (9 min away) -> RECOMMENDED:** *"24/7 Stroke CT + IV Thrombolysis Ready, 4 ICU beds."*
  - *"GoldenHour saves the 30-minute turn-away trap by routing to capability, not just proximity."*

### 0:40 – 0:55 | Live Real-Time ER Handover & Bidirectional Sync
- **Click:** `Transmit Pre-Arrival Brief to St. Jude Stroke Center` at the bottom of the left pane.
- **Point to the right pane (ER Receiving Console):**
  - Within <500ms via SSE, the **ATMIST Brief** and pinned **CRITICAL Apixaban Alert** appear with an audio chime and live arrival ETA countdown.
- **Click in the right pane:** `Acknowledge & Assign Bay` (`Stroke CT Bay 2`) and `Alert Specialist Team` (`Acute Stroke & Neuro-IR Team`).
- **Point back to the left pane:** The bystander immediately sees: *"Acknowledged by St. Jude Stroke Center — Stroke CT Bay 2 Prepped • Team Alerted."*

### 0:55 – 1:00 | Close
> *"Zero medical diagnosis, 100% deterministic clinical guardrails, dual-engine AI with offline resilience, and sub-second ER coordination when every minute is brain or heart muscle. Thank you."*
