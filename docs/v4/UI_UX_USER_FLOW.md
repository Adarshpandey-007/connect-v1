# Connect V4: UI / UX & User Flow Architecture

> **Focus:** Premium Engineering Aesthetic, Zero-Distraction, Fluid Animations  
> **Last Updated:** 2026-05-22

---

## 1. Design Philosophy

Connect V4 targets professional engineering teams, enterprises, and power users. The UI must invoke trust, speed, and precision. We adhere to the following core principles:

1. **The "Dark IDE" Aesthetic:** Stick strictly to deep blacks and sleek grays (e.g., `bg-[#0d1117]`, `bg-[#161b22]`) with high-contrast electric accents (Cyan, Emerald, Violet) for data visualization.
2. **Zero-Jank Animations:** Use hardware-accelerated CSS transitions (`transform`, `opacity`) instead of heavy JS physics libraries for UI state changes (unless using Framer Motion for complex grid reordering).
3. **Progressive Disclosure:** Hide complex engineering features (like AWS S3 key inputs or SHA-256 hash collision details) behind "Advanced" toggles. Keep the default UI dead simple.
4. **Instant Feedback:** Heavy backend tasks (uploading 5GB files, batch deleting DB rows) must immediately yield optimistic UI updates or clear, non-blocking progress bars.

---

## 2. Global User Flows

### 2.1 The "Vault Analytics & Smart Clean-up" Flow

**Goal:** Give users absolute clarity on storage consumption and a frictionless path to free up space.

1. **Entry:** User navigates to their Personal or Group Vault.
2. **Tab Switch:** User clicks a segmented control toggle from "Grid View" to "Analytics".
3. **The Reveal (Animation):**
   * An SVG Donut Chart animates its stroke-dasharray from `0` to actual percentages.
   * Hovering over chart segments (e.g., "Videos", "Documents") scales the slice up by `1.05` and reveals byte size in the center.
4. **Action (Smart Clean-up):** 
   * Below the chart, UI cards pulse softly: "⚠️ 3.2 GB in Duplicate Files Found" or "🕰️ 12 Stale Files (>90 Days)".
   * User clicks "Clean Up Duplicates".
5. **Confirmation Modal:** Unfolds from the center with a blurred background. Lists the files to be purged.
6. **Execution:** User confirms. The modal closes. A toast notification appears showing a loading spinner, then switches to a green checkmark: *"3.2 GB Reclaimed."* The Donut chart smoothly animates backward to reflect the new state.

### 2.2 The "Bring Your Own Storage" (BYOS) Onboarding Flow

**Goal:** Make an intimidating task (configuring AWS/Cloudflare keys and CORS) feel safe and guided.

1. **Entry:** User navigates to `/settings` -> "Storage & Quotas" tab.
2. **Current State:** A beautiful progress bar shows their Supabase Default quota (e.g., `8 GB / 10 GB Used`).
3. **Action:** User clicks a glowing button: "+ Connect Custom Provider".
4. **The Wizard:**
   * **Step 1:** Select Provider (Interactive logos for AWS S3, Cloudflare R2, Backblaze).
   * **Step 2:** Input Credentials. Input fields for "Secret Key" are masked (`type="password"`) by default for shoulder-surfing protection.
   * **Step 3 (Crucial):** "Test Connection". The UI spins, the backend attempts to write and delete a 1KB dummy text file to verify CORS and key validity.
5. **Success:** UI explodes with subtle confetti. The custom provider is marked as the "Default Upload Target," and the global storage limit changes to an Infinity symbol (∞).

### 2.3 Scalable Group Video (SFU) Flow

**Goal:** Prevent UI clutter when a mesh call transforms into a 50-person broadcast.

1. **Entry:** User joins a Group Channel and clicks "Start Video Call".
2. **Dynamic Grid:** 
   * **1-4 Users:** Large, equal-sized grid boxes (focus on faces).
   * **5-12 Users:** Auto-resizes to smaller masonry rectangles.
   * **15+ Users:** Transitions automatically to "Active Speaker Mode". The person talking occupies 80% of the screen. Others are arranged in a horizontal scrolling ribbon at the bottom.
3. **Controls:** Floating, glassmorphism toolbar (Mic, Cam, Screen Share, Chat Drawer) that fades out after 3 seconds of mouse inactivity.

### 2.4 Hybrid P2P / Fallback Badging

**Goal:** Keep users informed of how data is moving without interrupting them.

* **P2P Direct Transfer:** When dragging a file into Chat for a recipient who is currently online, a subtle violet lightning bolt icon (`<Zap size={14} />`) appears next to the progress bar with a tooltip: *"Direct Peer-to-Peer Transfer (Zero Cost)"*.
* **Storage Fallback:** If their Cloudflare keys rotate/fail, and a 1GB file falls back to Supabase, the Vault UI displays an amber warning badge on the file card: *"⚠️ Uploaded via Fallback"*.

---

## 3. Design Tokens (Tailwind)

### Typography
* **Font Family:** `Inter`, `system-ui`, `sans-serif`
* **Headings:** Bold, tight tracking (`tracking-tight`)
* **Data Numbers:** Monospace (`font-mono`) for exact byte sizes and progress percentages to prevent UI jitter when numbers tick up.

### Color Palette (V4 Enterprise Dark)
* **Background Canvas:** `bg-[#0d1117]` (Deep GitHub Dark)
* **Card Surface:** `bg-[#161b22]` (Elevated Surface)
* **Borders/Dividers:** `border-gray-800`
* **Primary Accents:** 
  * Success/P2P: Emerald `text-emerald-400`
  * Default Storage: Blue `text-blue-500`
  * Action/Warning: Amber `text-amber-500`
  * Destructive: Rose `text-rose-500`

### Interactive Elements
* **Buttons:** `hover:scale-105 active:scale-95 transition-transform duration-200`
* **Modals:** Entry animation: `animate-in fade-in zoom-in-95 duration-200`
* **Glassmorphism:** `bg-black/60 backdrop-blur-md` for floating menus and tooltips.