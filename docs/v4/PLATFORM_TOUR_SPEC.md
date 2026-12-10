# Connect V4 Showcase: Public Platform Tour Spec & Architectural Guidelines

The **"What is Connect? Showcase & Technical Tour"** is a zero-credentials public portal engineered directly into the Connect V4 login gateway. It serves as an elite developer portfolio and decentralized system blueprint, providing direct proof of architectural and security claims before a user or technical recruiter registers on the platform.

---

## 1. Unified Modular Architecture

The entire showcasing system is decoupled into isolated, lightweight modules under standard separation-of-concern practices:

```
src/components/login/
├── PlatformTour.tsx                # Orchestrator Shell (Modal container, tab selection, glows)
└── tour/
    ├── TourOverview.tsx            # Motivation, Core Pillars, Phase 14-16 Roadmaps
    ├── TourTech.tsx                # Spec logs JSON terminal, stats metrics, and WebRTC scanner
    ├── TourCreator.tsx             # Interactive CV, contact logs, and Skills experience inspector
    └── TourDocs.tsx                # IDE Explorer sidebar, file tree, S3/SFU simulators, PWA Cache, and E2EE vaults
```

### Key Architectural Benefits:
1. **Component-Scoped States:** Interactive sandboxes (WebRTC, PostgreSQL RLS, PWA Interceptor, E2EE vault) isolate states to their respective sub-components, avoiding parent overlay re-renders.
2. **Zero Layout Shifts:** CSS properties are rigorously sized to prevent dimension jumps when toggling tabs.
3. **Obsidian/Graphite Design Tokens:** Uses the unified CSS surface tokens (`--bg-canvas`, `--bg-surface`, `--border-subtle`) and typography consistent with the main messaging application.

---

## 2. Dynamic Showcase Elements & Interactive Sandboxes

### A. WebRTC Hardware Pre-Flight Diagnostics Scanner
* **Path:** `src/components/login/tour/TourTech.tsx`
* **API Invocations:** Calls actual browser devices APIs (`navigator.mediaDevices.enumerateDevices` and `getDisplayMedia`) to probe the visitor's environment.
* **Metrics Reported:** Counts microphone and webcam count, WebRTC compatibility, screen-sharing permissions, and PWA cache status.

### B. PostgreSQL Row-Level Security (RLS) Policy Simulator
* **Path:** `src/components/login/tour/TourDocs.tsx` (under `SECURITY_COMPLIANCE.md`)
* **Objective:** Real-time visual demonstration of backend data isolation.
* **Simulator:** Lets visitors query database messages under two roles:
  * **Intruder / Guest:** Prompts glowing red policy blocks: `🛑 [ACCESS DENIED] 401 Unauthorized.`
  * **Channel Member:** Returns secure data blocks in green: `🎉 [ACCESS GRANTED] 200 OK. Returned 15 message rows.`

### C. PWA Service Worker Cache Interceptor Visualizer
* **Path:** `src/components/login/tour/TourDocs.tsx` (under `⚡ PWA_INTERCEPTOR.md`)
* **Objective:** Direct demonstration of offline operational capabilities.
* **Simulator:**
  * Toggle simulated browser environment between **ONLINE** and **OFFLINE**.
  * Fetch static files (`globals.css`, `manifest.json`) or dynamic API checks (`/api/chat/msg`, `/api/auth/token`).
  * **Online:** Shows remote Origin server requests in blue.
  * **Offline (Static):** Displays instant green `[CACHE HIT]` served from Service Worker.
  * **Offline (Dynamic):** Displays dynamic gateway bypass triggers serving stale falling indicators in amber.

### D. Zero-Knowledge E2EE Cryptographic Sandbox
* **Path:** `src/components/login/tour/TourDocs.tsx` (under `🔑 CRYPTO_VAULT_SANDBOX.md`)
* **Objective:** Direct proof of the Phase 14 local key security specs.
* **Simulator:**
  1. **Key Derivation:** Input passcode and execute PBKDF2 (100,000 SHA-256 rounds) to compute 256-bit symmetric AES master keys.
  2. **Client-Side Encrypt:** Encrypt plaintext secret messages locally to output base64 AES-GCM-256 ciphers.
  3. **Database Audit:** Simulates raw database view columns, proving that administrators only see ciphertext blocks and zero-knowledge encryption guarantees.
  4. **Client-Side Decrypt:** Toggles the symmetric vector key to decrypt raw cipher block payloads back to original plaintext.

### E. Interactive Skills Experience Inspector
* **Path:** `src/components/login/tour/TourCreator.tsx`
* **Objective:** Highly interactive recruiter-focused tech portfolio.
* **Action:** Turning skills elements (**TypeScript**, **JavaScript**, **Next.js**, **React**, etc.) into clickable nodes.
* **Details panel:** Expands dynamic competence gauges, application context in Connect, and relevant project links.

---

## 3. Step-by-Step Local Audit Guide

Follow these manual validation steps to verify the entire platform tour:

### Step 1: Open the Tour Overlay
1. Boot Next.js dev server: `npm run dev`.
2. Open `http://localhost:3000/login` in your browser.
3. Click the glowing button **"What is Connect? Tour & Specs"** below the login forms.
4. Verify that the modal slides open smoothly.

### Step 2: Validate Tabs and WebRTC probe
1. Navigating through **Platform Overview**, **Architecture & Tech**, **About The Creator**, and **Tech Docs** tabs.
2. Go to the **Architecture & Tech** tab.
3. Click **"Run Diagnostics"**. Verify count of microphones/webcams and support meters.

### Step 3: Audit Interactive CV Skills
1. Go to the **About The Creator** tab.
2. Click **TypeScript** or **JavaScript** under skills tags.
3. Confirm that the experience panel expands with correct proficiency metrics and related project cards.

### Step 4: Audit Cryptographic Sandboxes
1. Navigate to the **Tech Docs** tab.
2. Select `🔑 CRYPTO_VAULT_SANDBOX.md` in the sidebar folder tree.
3. Input custom passcodes and secret messages.
4. Click **Derive AES Key** and **Encrypt Payload**. Confirm the variables board updates with Derived Keys and Ciphertexts.
5. Click **Inspect Database** to verify PostgreSQL rows are locked in ciphertext.
6. Click **Decrypt Payload** to successfully restore the original text payload.

### Step 5: Test PWA Cache Interceptors
1. Go to the **Tech Docs** tab.
2. Select `⚡ PWA_INTERCEPTOR.md` from the sidebar folder tree.
3. Toggle network switch to **OFFLINE** mode.
4. Click **globals.css**. Confirm it matched the cache and logs a green `[CACHE HIT]`.
5. Click **/api/chat/msg**. Confirm worker detects dynamic bypass and serves a stale fallback indicator.
