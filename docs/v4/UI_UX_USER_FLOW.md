# Connect V4: UI / UX & User Flow Architecture

> **Focus:** Premium Engineering Aesthetic, Zero-Distraction, Fluid Animations  
> **Last Updated:** 2026-12-10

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

### 2.5 The 3-Tier Vault Flow (Personal, Shared Chat & Group)

**Goal:** Keep private media strictly isolated while making shared collaboration effortless directly inside chats and groups.

1. **Personal Vault (`/vault`):** Strictly private (`type = 'personal'`) with owner BYOS support. Legacy whole-vault sharing is retired.
2. **Chat Shared Vault (`/chat/[id]/vault`):** Opened straight from the DM Chat header or `ContactInfo`. Both accepted participants share one mutual space (`type = 'dm'`) and can upload directly or delete their own contributions.
3. **Group Vault (`/group/[id]/vault`):** Accessible to all accepted group members (`type = 'group'`), lazily initialized by any member.
4. **Bulk Drag & Drop + Add from My Vault:** Users can drag and drop batches of files anywhere on the Vault grid (processed cleanly in a 3-concurrent queue with per-file progress, cancel, and retry) or click **Add from My Vault** inside shared DM/Group vaults to safely server-copy items from their Personal Vault without exposing personal storage keys.

### 2.6 Global Call Signaling, Notification Hub & Alerts

**Goal:** Deliver real-time call alerts, unread badges, and action popups anywhere inside the app—including the Home dashboard, Vault, and Settings.

1. **Global Floating Incoming Call Overlay:** Triggered via `call_invitations` + Realtime anywhere in Connect (`GlobalRealtimeProvider`), offering **Decline**, **Accept Audio**, or **Accept Video**, ringtone + Web Audio fallback + vibration, and a 35s missed-call timeout.
2. **Notification Bell & Call History:** Header `NotificationBell` drawer groups real-time message, connection request, group invite, and missed-call alerts with `DND` and `Mark all read`; `DashboardUI` surfaces per-card unread badges and a dedicated **Call History** feed.
3. **Custom Confirmation Modals:** Blocking browser `confirm()` prompts are eliminated across Dashboard, Chat, Vault, Settings, and Smart Cleanup in favor of Obsidian `ConfirmModal` dialogs.

---

## 3. Design Tokens (Tailwind)

### Typography
* **Font Family:** `Inter`, `system-ui`, `sans-serif`
* **Headings:** Bold, tight tracking (`tracking-tight`)
* **Data Numbers:** Monospace (`font-mono`) for exact byte sizes and progress percentages to prevent UI jitter when numbers tick up.

### Color Palette (V4 Obsidian & Graphite)
* **Background Canvas:** `var(--bg-canvas)` (`#0b0f17`)
* **Card Surface:** `var(--bg-surface)` (`#121824`)
* **Elevated / Interactive Surface:** `var(--bg-elevated)` (`#192130`)
* **Borders/Dividers:** `var(--border-subtle)` (`#232c3d`) and `var(--border-strong)` (`#323e54`)
* **Primary Accents:** 
  * Success/P2P: Emerald `text-emerald-400`
  * Primary Action: Blue `bg-blue-600` / `text-blue-400`
  * Action/Warning: Amber `text-amber-400`
  * Destructive: Rose/Red `text-red-400`

### Interactive Elements
* **Controls & Touch Targets:** Minimum `40–44px` hit areas (`min-h-10` / `min-h-11`, compacting smoothly to `36px` inside dense mobile/in-call headers), crisp border/background color transitions (avoiding scale jumps or decorative neon glows).
* **Stable Header & Sync Feedback:** Chat headers keep fixed action geometry (manual **Refresh Live Sync** lives inside `ContactInfo` / `GroupInfo`), display real partner presence, and surface a slim non-shifting status bar above the composer only during sustained disconnects.
* **Viewport & Safe Areas:** Root pages use `h-dvh` / `min-h-dvh` with `viewportFit: "cover"` and `.pb-safe` (`env(safe-area-inset-bottom)`).
* **Video Call & Chat Split:** Idle video call controls live inside the Chat header to eliminate persistent idle banners; active calls occupy a contained `38dvh` top split on mobile or side pane on desktop.

---

## 4. Modern Web Platform Standards
* **Viewport Color Scheme & Fonts:** Root layout metadata (`src/app/layout.tsx`) and `:root` (`src/app/globals.css`) enforce `colorScheme: "dark"` / `color-scheme: dark` alongside `Geist Sans` typography and standard `.custom-scrollbar` / `.scrollbar-none` rules with `@supports not` fallbacks.
* **Declarative Auto-Sizing Composer:** The chat `<textarea>` uses CSS `field-sizing: content` (`[field-sizing:content]`) with `max-h-[120px]` and gates the imperative `scrollHeight` fallback behind `CSS.supports?.('field-sizing', 'content')`.
* **IME-Safe Keyboard Submission:** Chat `Enter`-to-send checks `e.nativeEvent.isComposing || e.keyCode === 229` before submitting so CJK/IME character confirmation never triggers premature sends.
* **Accessible Form & Table Semantics:** Inputs use explicit `<label htmlFor=...>` associations (including `sr-only` labels for icon-adjacent inputs) and semantic `autoComplete` tokens (`new-password`, `current-password`), while Admin traffic tables provide keyboard-scrollable `tabIndex={0}` `role="region"` containers.