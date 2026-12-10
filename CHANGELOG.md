# Changelog

All notable changes to the Connect project will be documented in this file. This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- **Admin Dashboard & Real-Time Health Diagnostics**: Added `/admin` dashboard UI (`AdminDashboard.tsx`), `/api/admin/stats`, `/api/admin/health` (with `NEXT_PUBLIC_LIVEKIT_URL` fallback), and rate-limited `/api/visitors/log` backed by migration `19_admin_dashboard_setup.sql` (`profiles.role`, `visitor_logs`, `public.is_platform_admin()`).
- **SEO & Search Indexing**: Added `src/app/robots.ts`, `src/app/sitemap.ts`, and `src/app/login/layout.tsx` with server-side metadata and `SoftwareApplication` JSON-LD schema markup.
- **Atomic DM Conversation RPC**: Added migration `20_fix_dm_conversation_creation.sql` defining `public.get_or_create_dm_conversation(uuid)` and `public.is_conversation_participant(uuid)` (`SECURITY DEFINER`, `SET search_path = public`) to safely provision 1-on-1 rooms without relaxing `conversation_participants` RLS.

### Changed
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
- **IME Composition Enter-to-Send**: Guarded `handleKeyDown` in `src/components/chat/Chat.tsx` with `e.nativeEvent.isComposing || e.keyCode === 229` to prevent premature message submission during IME input.
- **Service Worker IndexedDB Parsing**: Resolved a parsing error in `saveToIndexedDB` in `public/service-worker.js`.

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
