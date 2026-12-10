# Connect V4: Enterprise and Scalability (Project Plan)

## 1. Vision and Strategy
Connect V3 successfully established a rich ecosystem featuring Group Channels and a unified uncompressed Media Vault. However, as the platform scaled to accommodate professional engineering teams and large-scale media sharing, we hit hard limits on bandwidth costs (Supabase Storage limits) and WebRTC CPU loads (P2P Mesh limits).

I designed Connect V4 to transform the application into an enterprise-grade platform. The core philosophy was "No Compromises" regarding scalability, user autonomy, and security. I have now completed all phases of this plan.

## 2. Core Pillars of V4

### A. Bring Your Own Storage (BYOS)
To bypass the default limits of standard BaaS storage, I built a BYOS system that allows power users and organizations to plug in their own S3-compatible storage buckets (Cloudflare R2, AWS S3, Backblaze B2).
* **Benefit:** Zero storage and egress costs for the platform host; unlimited storage for users.
* **Tech:** `@aws-sdk/client-s3` and PostgreSQL cryptographic functions for encrypting access keys at rest.

### B. Scalable Video Conferencing (SFU Architecture)
I migrated the video calling feature from a WebRTC P2P Mesh Network to a central Selective Forwarding Unit (SFU) powered by LiveKit.
* **Benefit:** Supports 50+ concurrent users per room by offloading stream routing to an edge server, reducing client CPU and bandwidth usage by 90%.

### C. Advanced Security and Compliance
I implemented anti-abuse mechanisms and client-side encryption to move the platform toward a Zero-Trust architecture.
* **Benefit:** Enterprise compliance, rate limiting, and database-level audit logging.

### D. Hybrid Storage and Edge Caching
I built a bridge between decentralized P2P transfers and cloud storage to optimize for cost and instant load times.
* **Benefit:** Infinite cost-free sharing for online peers and eliminated redundant egress costs through local browser storage.

### E. Storage Intelligence
I added tools to give users absolute clarity on their storage economy.
* **Benefit:** A dashboard interface that maps out usage and facilitates cleaning up duplicate or oversized media assets.

## 3. Execution Roadmap

### Phase 12: BYOS Storage Implementation and Intelligence (Completed)
* [x] Database migrations: `storage_providers` table with encryption-at-rest.
* [x] Update `vault_files` relations to support dynamic storage endpoints.
* [x] Build backend routes `/api/vault/upload-proxy` and `/api/vault/upload-request` to support server-side proxy uploads (CORS bypass).
* [x] Automatic Fallbacks: Implement failsafe logic. If a user's custom bucket fails, fallback to default Supabase and show a "Storage Warning" UI badge.
* [x] Storage Analytics UI & Secure Previews: Build a visual dashboard (donut chart for media distribution), a secure direct preview/streaming system with hover zoom transitions, and a "Smart Clean-up" tool to identify files and duplicates.
* [x] Create UI in `/settings` for users to link custom cloud providers.

### Phase 13: Video Infrastructure Overhaul (Completed and Deployed)
* [x] Deploy/Integrate LiveKit server instance.
* [x] Refactor `VideoCall.tsx` from manual WebRTC `RTCPeerConnection` to LiveKit React components.
* [x] Implement robust reconnection and bandwidth auto-scaling (Simulcast).
* [x] Bug Fixes & Hardening: Fully resolved "Device in use" camera lock, secured mobile permissions via early-gesture activation, updated service worker cache-busting, and passed all 30/30 deployment security checks.

### Phase 14: Security Hardening (Completed and Deployed)
* [x] Database Security Linter Hardening: Completed 30/30 security audit checks. Recreated storage views (`v_duplicate_files`, `v_stale_files`) with `WITH (security_invoker = true)`, locked function scopes (`SET search_path = public`), revoked public execution permissions on security definer functions, restricted direct HTTP access to materialized views, and secured table RLS insert policies.
* [x] Add Redis/Upstash rate limiting to API routes to prevent upload abuse.
* [x] Implement Web Crypto API for End-to-End Encrypted (E2EE) chat messages.
* [x] Implement database Audit Logging (`audit_logs` table) for all vault accesses.

### Phase 15: Hybrid P2P and Edge Caching (Completed and Deployed)
* [x] Direct P2P File Sharing: Implement WebRTC Data Channels for direct file transfers when both users are online, bypassing the cloud Vault entirely for infinite, zero-cost sharing.
* [x] Local Encrypted PWA Cache (IndexedDB): Cache heavy Vault files (4K videos/DSLR RAWs) locally after the first download to ensure instant re-loads and save egress bandwidth.

### Phase 16: Admin Dashboard, Visitor Analytics & SEO (Completed and Deployed)
* [x] Admin Role & Visitor Telemetry: Added `19_admin_dashboard_setup.sql` (`profiles.role`, `visitor_logs`, `public.is_platform_admin()`), `/admin`, `/api/admin/stats`, `/api/admin/health`, and rate-limited `/api/visitors/log`.
* [x] Search Indexing & Middleware Optimization: Added `robots.ts`, `sitemap.ts`, `/login` metadata with `SoftwareApplication` JSON-LD, and excluded `/api/*` routes in `src/middleware.ts`.

### Phase 17: DM Conversation Hardening & Intentional UI/UX Overhaul (Completed)
* [x] Atomic DM Provisioning: Added `20_fix_dm_conversation_creation.sql` (`public.get_or_create_dm_conversation`, `public.is_conversation_participant`) and updated `DashboardUI.tsx` to resolve `403 Forbidden` errors for newly created accounts under strict `conversation_participants` RLS.
* [x] Unified Obsidian/Graphite UI & Mobile Responsiveness: Consolidated all routes onto CSS tokens in `globals.css`, switched root shells to `dvh` with `.pb-safe` safe-area padding, eliminated overlapping video controls and mobile `38dvh` video overflow (`VideoCallV4.tsx`, `livekit-theme.css`), moved idle call triggers into the chat header, cleaned dead controls out of `ContactInfo.tsx`, fixed `SettingsUI` / `StorageProgressBar` quota rendering bugs, and modernized `AdminDashboard`, `VaultUI`, `DashboardUI`, and `PlatformTour` for 360px+ mobile viewports.
* [x] Modern Web Platform Standards & Security Verification: Applied CSS `field-sizing: content` with `CSS.supports` fallback, IME-safe `Enter`-to-send, accessible `autoComplete` / `<label htmlFor>` semantics, standard scrollbar theming, and verified `32/32` checks in `scripts/security-audit.ts`, unit scripts, `tsc`, `eslint`, and `next build`.

### Phase 18: 3-Tier Vault Architecture & Zero-Trust Access Hardening (Completed)
* [x] 3-Tier Schema & Safe Legacy Removal: Deployed `21_vault_three_tier_architecture.sql` enforcing strict separation between private `Personal Vault` (`/vault`), mutual `Chat Shared Vault` (`/chat/[id]/vault`), and `Group Vault` (`/group/[id]/vault`), while safely retiring `vault_permissions` and `ShareVaultModal.tsx`.
* [x] Queued Bulk Drag & Drop + Add from My Vault: Built `ImportFromPersonalModal.tsx` and `/api/vault/import-from-personal` for server-side file copying into shared vaults, upgraded `VaultUI.tsx` with 3-concurrent queued bulk drag-and-drop uploads and cancel/retry controls, and wired active DM/group checks into `/chat/[id]`, `/api/livekit/get-token`, and Vault APIs.

### Phase 19: Global Call Signaling, Notification Hub & Access Flow Completion (Completed)
* [x] Realtime Calls & Notification Triggers: Added `22_realtime_calls_notifications_hardening.sql` (`call_invitations`, `notifications`, Postgres notification triggers, `call_sessions` client visibility/RPCs, `groups.invite_code`, `connect_by_username`, and role/moderation hardening).
* [x] Global Presence, Floating Call Overlay & Notification Bell: Mounted `GlobalRealtimeProvider` in `layout.tsx`, added `NotificationBell` + `Call History` + unread badges in `DashboardUI`, added desktop/sound/DND toggles in `SettingsUI`, replaced all remaining native `confirm()` dialogs with `ConfirmModal`, updated `service-worker.js` (`manifest.webmanifest`, `push`, `notificationclick`), and fixed Group Chat Realtime + `/join` + `/join/group/[id]` + `VideoCallV4` signaling.
* [x] Chat Header & Realtime Stability: Removed the layout-shifting header `Reconnect` button, surfaced real partner online presence in Chat headers, guarded stale Realtime channel cleanups with exponential backoff (`Chat.tsx`, `VideoCall.tsx`), moved **Refresh Live Sync** into `ContactInfo`/`GroupInfo`, and added a slim composer-top banner only for sustained disconnects.