# Connect V4: Enterprise & Scalability (Project Plan)

## 1. Vision & Strategy
Connect V3 successfully established a rich ecosystem featuring Group Channels and a unified uncompressed Media Vault. However, as the platform scales to accommodate professional engineering teams and large-scale media sharing, we hit hard limits on bandwidth costs (Supabase Storage limits) and WebRTC CPU loads (P2P Mesh limits).

**Connect V4** transforms the application into an enterprise-grade platform. The core philosophy is "No Compromises" regarding scalability, user autonomy, and security.

## 2. Core Pillars of V4

### A. Bring Your Own Storage (BYOS)
To bypass the default 10GB/50GB limits of standard BaaS storage, V4 allows power users and organizations to plug in their own S3-compatible storage buckets (Cloudflare R2, AWS S3, Backblaze B2).
* **Benefit:** Zero server costs for host; unlimited storage for users.
* **Tech:** `@aws-sdk/client-s3`, PostgreSQL `pgsodium`/`pgcrypto` for API key encryption.

### B. Scalable Video Conferencing (SFU Architecture)
Transitioning from WebRTC P2P Mesh Network to a Selective Forwarding Unit (SFU) like LiveKit or MediaSoup.
* **Benefit:** Supports 50+ users per room by offloading stream routing to an edge server, reducing client CPU and bandwidth usage by 90%.

### C. Advanced Security & Compliance
Implementing robust anti-abuse mechanisms and moving towards zero-knowledge architectures wherever possible.
* **Benefit:** Enterprise compliance, malware protection, and rate limiting.

### D. Hybrid Storage & Edge Caching
An intelligent bridge between decentralized P2P transfers and cloud storage, optimizing for zero-cost and instant load times.
* **Benefit:** Infinite cost-free sharing for online peers and eliminated redundant egress costs through local browser storage.

### E. Storage Intelligence
Empowering users with absolute clarity on their storage economy.
* **Benefit:** A gorgeous interface that maps out usage and facilitates smart spring-cleaning of massive duplicate or oversized media assets.

## 3. Execution Roadmap

### Phase 12: BYOS Storage Implementation & Intelligence
- [x] Database migrations: `storage_providers` table with encryption-at-rest.
- [x] Update `vault_files` relations to support dynamic storage endpoints.
- [x] Build backend route `/api/vault/upload-proxy` and `/api/vault/upload-request` to support server-side proxy uploads (CORS bypass).
- [x] **Automatic Fallbacks:** Implement failsafe logic. If a user's custom bucket fails, fallback to default Supabase and show a "Storage Warning" UI badge.
- [x] **Storage Analytics UI & Secure Previews:** Build a visual dashboard (donut chart for media distribution), a secure direct preview/streaming system with hover zoom transitions, and a "Smart Clean-up" tool to identify files and duplicates.
- [x] Create UI in `/settings` for users to link custom cloud providers.

### Phase 13: Video Infrastructure Overhaul (COMPLETED & DEPLOYED)
- [x] Deploy/Integrate LiveKit (or MediaSoup) server instance.
- [x] Refactor `VideoCall.tsx` from manual WebRTC `RTCPeerConnection` to LiveKit React components.
- [x] Implement robust reconnection and bandwidth auto-scaling (Simulcast).
- [x] **Bug Fixes & Hardening:** Fully resolved "Device in use" camera lock, secured mobile permissions via early-gesture activation, updated service worker cache-busting, and passed all 30/30 deployment security checks.

### Phase 14: Security Hardening (COMPLETED & DEPLOYED)
- [x] **Database Security Linter Hardening:** Completed 30/30 security audit checks. Recreated storage views (`v_duplicate_files`, `v_stale_files`) with `WITH (security_invoker = true)`, locked function scopes (`SET search_path = public`), revoked public execution permissions on security definer functions, restricted direct HTTP access to materialized views, and secured table RLS insert policies.
- [x] Add Redis/Upstash rate limiting to API routes to prevent upload abuse.
- [x] Implement Web Crypto API for End-to-End Encrypted (E2EE) chat messages.
- [x] Implement database Audit Logging (`audit_logs` table) for all vault accesses.

### Phase 15: Hybrid P2P & Edge Caching
- [ ] **[NEW] Direct P2P File Sharing:** Implement WebRTC Data Channels for direct file transfers when both users are online, bypassing the cloud Vault entirely for infinite, zero-cost sharing.
- [ ] **[NEW] Local Encrypted PWA Cache (IndexedDB):** Cache heavy Vault files (4K videos/DSLR RAWs) locally after the first download to ensure instant re-loads and save egress bandwidth.