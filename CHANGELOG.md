# Changelog

All notable changes to the Connect project will be documented in this file. This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [4.16.0] - 2026-12-11

### Added
- **Admin Dashboard & Real-Time Health Diagnostics**: Added `/admin` dashboard UI (`AdminDashboard.tsx`), `/api/admin/stats`, `/api/admin/health` (with `NEXT_PUBLIC_LIVEKIT_URL` fallback), and rate-limited `/api/visitors/log` backed by migration `19_admin_dashboard_setup.sql` (`profiles.role`, `visitor_logs`, `public.is_platform_admin()`).
- **SEO & Search Indexing**: Added `src/app/robots.ts`, `src/app/sitemap.ts`, and `src/app/login/layout.tsx` with server-side metadata and `SoftwareApplication` JSON-LD schema markup.
- **Atomic DM Conversation RPC**: Added migration `20_fix_dm_conversation_creation.sql` defining `public.get_or_create_dm_conversation(uuid)` and `public.is_conversation_participant(uuid)` (`SECURITY DEFINER`, `SET search_path = public`) to safely provision 1-on-1 rooms without relaxing `conversation_participants` RLS.
- **3-Tier Vault Architecture & Bulk Queue**:
  - Added migration `21_vault_three_tier_architecture.sql` separating vaults cleanly into private `personal`, mutual 1-on-1 `dm` (`/chat/[id]/vault`), and `group` (`/group/[id]/vault`) workspaces via atomic `get_or_create_dm_vault` and `get_or_create_group_vault` RPCs.
  - Added `/chat/[id]/vault` route, Chat header & `ContactInfo` Shared Vault shortcuts, server-side `POST /api/vault/import-from-personal` endpoint, and `ImportFromPersonalModal` (`Add from My Vault`).
  - Upgraded `VaultUI.tsx` with full-area drag-and-drop bulk uploads (`3` concurrent worker queue, per-file progress bars, cancel/retry, and Obsidian confirmation modal replacing `window.confirm`).
- **Global Incoming Calls, Realtime Notification Hub & Call History**:
  - Added migration `22_realtime_calls_notifications_hardening.sql` introducing `call_invitations`, `notifications`, Postgres notification triggers, `groups.invite_code` + `accept_group_invite_link`, `connect_by_username`, and role/moderation hardening.
  - Added `GlobalRealtimeProvider.tsx`, `NotificationBell.tsx`, `chimes.ts`, and `ConfirmModal.tsx` providing app-wide presence (`online-users`), floating Incoming Call overlays across all routes, interactive Obsidian notification toasts, unread badges + `document.title` counters, `Call History` tab in `DashboardUI.tsx`, and DND/sound/desktop notification preferences in `SettingsUI.tsx`.
  - Added `/join/group/[id]` route and `JoinAcceptClient.tsx` enabling referral (`/join?ref=`) and group invite (`/join/group/[id]?code=`) flows for both logged-in and new accounts.

### Changed
- **Legacy Vault Sharing Retired**: Removed `ShareVaultModal.tsx`, `vault_permissions` queries, and replaced `/user/[id]/vault` with a safe redirect to `/` so users never expose their private Personal Vault directly.
- **Middleware Performance**: Excluded `/api/*` routes from session refresh in `src/middleware.ts` to eliminate redundant Supabase auth queries on API calls.
- **Chat Attachment Bubbles**: Updated file and P2P transfer bubbles in `src/components/chat/Chat.tsx` to a WhatsApp-style dark theme with image previews and file type labels, and enabled sending attachments without accompanying message text.
- **Modern Web Guidance & Obsidian/Graphite UI Overhaul**:
  - Unified all screens (including `AdminDashboard.tsx` and `ContactInfo.tsx`) onto CSS design tokens (`--bg-canvas: #0b0f17`, `--bg-surface: #121824`, `--bg-elevated: #192130`), restored `Geist Sans` on `body`, added `dvh` viewport sizing, `viewportFit: "cover"`, real `.pb-safe` safe-area padding, and `.custom-scrollbar` / `.scrollbar-none` rules with `@supports not` fallbacks (`src/app/globals.css`, `src/app/layout.tsx`, app pages).
  - Overhauled Chat & Video Call UX: moved idle call initiation into the chat header (`VideoCallSwitch` ref), removed the overlapping `CustomEndCallButton` on LiveKit's `ControlBar`, fixed mobile `38dvh` split-screen overflow (`VideoCallV4.tsx`, `livekit-theme.css`), fixed `Chat.tsx` bubble column alignment (`min-w-0 flex-1`), per-bubble timestamps, responsive `<audio>` & attachment cards, dynamic Emoji/GIF popover sizing, and `field-sizing: content` with `CSS.supports` guard.
  - Cleaned up `ContactInfo.tsx` (removed non-functional placeholder actions, surfaced Shared Vault summary & `Auto-Reconnect`), fixed `GroupInfo.tsx` mobile quick-action wrapping & touch-accessible member controls, and fixed `DashboardUI.tsx` / `VaultUI.tsx` / `ShareVaultModal.tsx` / `SmartCleanup.tsx` / `AdminDashboard.tsx` mobile layouts.
  - Added `autoComplete="new-password"`, `name`, `id`, and `htmlFor` association across `SettingsUI.tsx` and `login/page.tsx`, plus fixed `join/page.tsx` background containment and `PlatformTour` / `TourDocs` / `TourCreator` / `TourOverview` / `TourTech` mobile overflows, non-existent `*-850`/`animate-in` classes, and literal markdown.

### Fixed
- **New Account DM Chat Opening (`403 Forbidden`)**: Updated `DashboardUI.tsx` (`acceptRequest` and `openDirectChat`) to call `public.get_or_create_dm_conversation` instead of inserting another user's `user_id` directly from the client.
- **Storage Quota Progress Bar Bugs**: Fixed `0` width CSS interpolation bug in `SettingsUI.tsx` (`style={{ width }}`) and `"of NaN undefined"` formatting when BYOS `Infinity` quota is active in `StorageProgressBar.tsx`.
- **Vault Security, Access & Route Fixes**:
  - Fixed synchronous `params.id` crash in `src/app/group/[id]/vault/page.tsx` on Next.js 16 and non-admin Group Vault initialization failures.
  - Hardened `POST /api/vault/batch-delete` to delete `vault_files` under RLS *before* storage cleanup, `GET /api/vault/preview` with `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, and safe inline MIME enforcement, `POST /api/vault/upload-proxy` key prefix validation, `GET /api/vault/storage-stats` fallback (`uploaded_by`), and `/chat/[id]` + `/api/livekit/get-token` active connection & accepted group checks.
- **IME Composition Enter-to-Send**: Guarded `handleKeyDown` in `src/components/chat/Chat.tsx` with `e.nativeEvent.isComposing || e.keyCode === 229` to prevent premature message submission during IME input.
- **Service Worker IndexedDB Parsing**: Resolved a parsing error in `saveToIndexedDB` in `public/service-worker.js`.
- **Group Chat Realtime, Video Call Signaling & Access Flows**:
  - Fixed `Chat.tsx` Realtime filters (`${filterCol}=eq.${conversationId}`) so group chats receive live inserts/updates/deletes and load sender avatars (`avatar_url`, `username`).
  - Fixed `VideoCallV4.tsx` signaling channel teardown race (`callPhaseRef`), restored true `'ringing'` state with 35s missed-call timeout, and wired `?acceptCall=video|audio` auto-join from global overlays.
  - Updated `public/service-worker.js` to cache `/manifest.webmanifest` (replacing missing `/manifest.json`) and handle `push` and `notificationclick` events; replaced remaining `confirm()` / `window.confirm()` dialogs across `DashboardUI.tsx`, `Chat.tsx`, `SettingsUI.tsx`, and `SmartCleanup.tsx`.
  - Exempted `/join` in `src/lib/supabase/middleware.ts`, preserved `?next=` deep links across login, and removed `\$0` escape typo in `TourOverview.tsx`.
- **Chat Header `Reconnect` Removal & Realtime Stability**:
  - Removed the dynamic `Reconnect` pill and `Syncing` badge from `Chat.tsx` `<header>`, compacted header button sizes for mobile and split-screen active video calls, and switched the subtitle under DM contacts to actual partner presence (`onlineUsers` + `isPartnerOnline`).
  - Guarded `.subscribe()` lifecycle callbacks against stale closed channels (`isCancelled` / active-channel check) with exponential reconnect backoff (`2s` -> `20s`) and `navigator.onLine` checks in `Chat.tsx` and `VideoCall.tsx` to eliminate `Connected` ↔ `Offline` flapping, and relocated **Refresh Live Sync** into `ContactInfo.tsx` and `GroupInfo.tsx`.

---

## [4.15.0] - 2026-06-13

### Added
- **Database Refactoring & Consolidation**: Restructured database migration history. Centralized all legacy SQL patches from documentation folders into 18 clean, sequentially indexed files (`01_` through `18_`) inside the `supabase/migrations/` directory.
- **Query Performance & Indexing**: Created database performance indexes on key foreign key query paths (e.g., call logs, group messaging, and custom storage integrations) to secure database search times.
- **Changelog & Deployment Documentation**: Added formal version management files and mapped documentation link references across all specifications.

### Fixed
- **Row-Level Security Loop Resolution**: Re-architected `is_group_member` and vault permission checks using SECURITY DEFINER routines, completely eliminating policy recursion loops.
- **Database view security invoker flag**: Recreated duplicate and stale files views explicitly declaring `WITH (security_invoker = true)` to prevent policy bypasses.

---

## [4.13.0] - 2026-06-13

### Added
- **Web Crypto API Chat E2EE**: Integrated local AES-GCM-256 client-side message encryption using PBKDF2 derived keys. Chat messages are encrypted in-browser before reaching PostgreSQL.
- **Hybrid P2P File Messaging**: Implemented WebRTC Data Channels for direct, peer-to-peer file transfers, bypassing cloud bucket storage when both users are online.
- **Local Encrypted Cache**: Added secure client-side IndexedDB caching for large raw Vault file assets (such as 4K videos and raw images).
- **Service Worker Interceptors**: Integrated custom Progressive Web App (PWA) caching filters supporting instant loading and offline indicators.

---

## [4.12.0] - 2026-06-11

### Added
- **Selective Forwarding Unit (SFU) Calling**: Replaced the legacy WebRTC O(N²) connection mesh network with a LiveKit SFU integration, reducing device CPU load and bandwidth usage by 90%.
- **Automatic Call Reconnection**: Integrated session storage persistence to auto-reconnect calls on page refreshes or short network disconnects.

---

## [4.10.0] - 2026-06-08

### Added
- **Bring Your Own Storage (BYOS)**: Added support for connecting custom S3-compatible cloud storage endpoints (Cloudflare R2, AWS S3, Backblaze B2) encrypted-at-rest.
- **Storage Analytics Dashboard**: Built an interactive analytics screen with SVG chart data and a "Smart Clean-up" diagnostics utility to target duplicate file hashes.
