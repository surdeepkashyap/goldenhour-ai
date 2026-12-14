# GoldenHour — Pre-Hospital Emergency Triage, Capability-Aware Routing & ER Handover Co-Pilot

> **Safety Framing:** GoldenHour never diagnoses diseases or replaces emergency dispatch (`112 / 911 / 108`). It provides evidence-based zero-harm stabilization guidance, golden-hour timeline capture, capability-aware hospital routing, and real-time ATMIST pre-arrival ER handover.

---

## Why GoldenHour?

During medical emergencies (acute stroke, cardiac arrest, major trauma, anaphylaxis, venomous snakebite), families panic and rush to the **nearest** clinic—only to be turned away because that clinic lacks a 24/7 Stroke CT scanner, PCI Cath Lab, Massive Blood Bank, or Antivenom stock. Meanwhile, the receiving ER has zero advance context when the patient rolls through the doors.

GoldenHour solves both halves of the Golden Hour:
1. **Bystander / Field Responder Co-Pilot (`/`)**: One-thumb dark UI with voice/text panic-to-structure intake, deterministic zero-harm stabilization steps, F-A-S-T & 110 BPM CPR metronome tools, multimodal medication hazard scanning (catching anticoagulants like Apixaban/Warfarin before ER arrival), and capability-aware hospital routing.
2. **ER Triage Receiving Console (`/er-dashboard`)**: Live Server-Sent Events (SSE) command board displaying incoming ATMIST briefs, pinned anticoagulant/allergy red flags, bystander-verified actions, and one-click Bay Assignment & Specialist Team paging that syncs back to the bystander in real time.
3. **Split Hackathon Demo Mode (`/demo`)**: Side-by-side Bystander Mobile View + ER Receiving Console on one screen with 3 pre-built realistic test scenarios.

---

## Architecture

```mermaid
flowchart LR
  B["Bystander App (/)"] -->|"Voice / Text / Med Photo"| API["Next.js API Routes"]
  API -->|"Dual-Engine AI"| AI{"GEMINI_API_KEY set?"}
  AI -->|"Yes"| GEM["Gemini 2.5 Flash\n(Fact & Label Extraction Only)"]
  AI -->|"No / Offline"| NLP["Deterministic Local NLP &\nSample Vision Parser"]
  GEM --> DET["Deterministic Clinical\n& Hazard Rule Engines (TS)"]
  NLP --> DET
  DET --> ROUTE["Capability-Aware\nHospital Routing Engine"]
  DET --> STORE["JSON-Backed Handover Store\n+ EventEmitter"]
  STORE -->|"SSE /api/events (<500ms)"| ER["ER Receiving Console (/er-dashboard)"]
  ER -->|"Acknowledge / Assign Bay / Page Team"| STORE
  STORE -->|"Live Status Sync"| B
```

### Clinical Safety & Dual-Engine Design
- **Zero-Diagnosis Guardrail:** Neither the UI nor Gemini ever outputs a medical diagnosis. The LLM (when enabled) strictly extracts observed facts (`onsetMinutesAgo`, `symptoms`, `medicationsMentioned`) into JSON.
- **100% Deterministic Rule Engines:** All stabilization steps (`src/lib/protocols.ts`), `"Do NOT Do"` harm-prevention warnings, medication/anticoagulant hazard checks (`src/lib/medications.ts`), and hospital capability routing (`src/lib/routing.ts`) run exclusively on deterministic TypeScript logic.
- **Zero-Failure Demo Guarantee:** Works out-of-the-box with zero API keys (`Offline Safety Engine` pill) or upgrades seamlessly when `GEMINI_API_KEY` is added (`Live Gemini AI` pill). Interactive Leaflet routing maps automatically fall back to a crisp offline SVG Tactical Radar map if map tiles are unreachable.

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Optional environment configuration:**
   ```bash
   cp .env.example .env
   # Optionally add GEMINI_API_KEY=your_key_here
   ```
3. **Run development server:**
   ```bash
   npm run dev
   ```
   Open:
   - `http://localhost:3000/` — Bystander Field Co-Pilot
   - `http://localhost:3000/er-dashboard` — ER Triage Receiving Console
   - `http://localhost:3000/demo` — Split Demo Mode (recommended for presentations)

4. **Run automated tests & production build:**
   ```bash
   npm test
   npm run build
   ```

---

## Deploying to Cloudflare Workers (Recommended Hosting)

GoldenHour is configured for **Cloudflare Workers** via **vinext** (`vite.config.ts` + `cloudflare.config.ts`) with a **Cloudflare KV** namespace binding (`HANDOVERS_KV`) so Bystander and ER Console handovers persist across edge isolates, plus a cross-isolate sync fallback alongside SSE.

### Option A: Deploy to Your Cloudflare Account
```bash
# 1. Sign in to Cloudflare CLI
npx cf auth login

# 2. Build & deploy to Cloudflare Workers (auto-provisions HANDOVERS_KV)
npm run deploy:vinext
# or: npx cf deploy

# 3. (Optional) Add GEMINI_API_KEY secret to the deployed Worker
npx wrangler secret put GEMINI_API_KEY --name goldenhour-ai
```

### Option B: Instant 60-Minute Public Preview (No Login Required First)
```bash
npx cf deploy --temporary-account
```
This deploys immediately to a live public `*.workers.dev` URL and prints a claim link you can open to save it permanently to your Cloudflare account.
