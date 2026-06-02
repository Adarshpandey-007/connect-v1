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
Transitioning from WebRTC P2P Mesh Network to a Selective Forwarding Unit (SFU) like LiveKit, offloading routing streams to edge servers.
* **Benefit:** Supports 50+ users per room by offloading stream routing to an edge server, reducing client CPU and bandwidth usage by 90%.

### C. Advanced Security & Compliance
Implementing robust anti-abuse mechanisms and moving towards zero-knowledge architectures wherever possible.
* **Benefit:** Enterprise compliance, database row-level security audits, and client-side encryption.

### D. Hybrid Storage & Edge Caching
An intelligent bridge between decentralized P2P transfers and cloud storage, optimizing for zero-cost and instant load times.
* **Benefit:** Infinite cost-free sharing for online peers and eliminated redundant egress costs through local browser storage and PWA cache gates.

### E. Storage Intelligence
Empowering users with absolute clarity on their storage economy.
* **Benefit:** A gorgeous interface that maps out usage and facilitates smart spring-cleaning of massive duplicate or oversized media assets.

---

## 3. Execution Roadmap

### Phase 12: BYOS Storage Implementation & Intelligence (COMPLETED & DEPLOYED)
- [x] Database migrations: `storage_providers` table with encryption-at-rest.
- [x] Update `vault_files` relations to support dynamic storage endpoints.
- [x] Build backend route `/api/vault/upload-proxy` and `/api/vault/upload-request` to support server-side proxy uploads (CORS bypass).
- [x] **Automatic Fallbacks:** Implement failsafe logic. If a user's custom bucket fails, fallback to default Supabase and show a "Storage Warning" badge.
- [x] **Storage Analytics UI & Secure Previews:** Build a visual dashboard (donut chart for media distribution), secure previews with hover zoom, and "Smart Clean-up" tools.
- [x] Create UI in `/settings` for users to link custom cloud providers.

### Phase 13: Video Infrastructure Overhaul (COMPLETED & DEPLOYED)
- [x] Deploy/Integrate LiveKit server instance.
- [x] Refactor Video call component from manual WebRTC `RTCPeerConnection` to LiveKit React components.
- [x] Implement robust reconnection and bandwidth auto-scaling (Simulcast).
- [x] **Bug Fixes & Hardening:** Resolved camera locks, secured mobile permissions via early-gesture activation, updated service worker cache-busting, and passed all 30/30 security checks.

### Phase 14: Security Hardening (COMPLETED & INTEGRATED)
- [x] Upstash sliding-window rate limiters checking token allocations.
- [x] **E2EE Sandbox:** Interactive Web Crypto API client-side PBKDF2 symmetric key derivation and AES-GCM-256 local message encryption simulator.
- [x] **PostgreSQL Audit Logging:** Stateful Postgres database console simulating Row-Level Security (RLS) locks for `guest` vs `member` queries.

### Phase 15: Hybrid P2P & Edge Caching (COMPLETED & INTEGRATED)
- [x] **PWA Cache Interceptor Simulator:** Dynamic Online/Offline toggles, matching static assets (`globals.css`, `manifest.json`) inside the cache, and bypassing dynamic endpoints with fallback streams.
- [x] **Technical FAQ Accordion:** Glassmorphic sleek FAQ cards detailing CORS bypass, SFU bandwidth parameters, and zero-knowledge encryption keys.

---

## 4. Public Showcase Tour Overlay & Interactive Sandboxes

To establish engineering trust with colleagues and recruiters prior to logging in, the Connect Showcase Tour Overlay has been modularized and enriched with interactive technical playgrounds:

### A. Modular Directory Architecture
Components are split cleanly to prevent parent component re-renders:
* `PlatformTour.tsx`: Coordinates active tab selections and modal shell wrappers.
* `TourOverview.tsx`: Platform motivation, pillars, and Phase roadmap lists.
* `TourTech.tsx`: Specs JSON console, stats cards, and WebRTC hardware diagnostic scanner.
* `TourCreator.tsx`: Personal resume, skill tag inspector, SIH mentorships, and signature projects.
* `TourDocs.tsx`: collapsible Explorer tree, flowchart visualizers, PWA caching, E2EE vault, and Sleek FAQs.

### B. Interactive Sandboxes
1. **WebRTC Live Diagnostics Scanner:** Probes actual media endpoints counting microphones/webcams and caching engines.
2. **PostgreSQL RLS Simulator Console:** Performs live audits of database rows, blocking unauthorized users and granting verified session access.
3. **PWA Cache Interceptor Visualizer:** Tests service worker routing gates, serving cached files offline and bypass codes instantly.
4. **E2EE Zero-Knowledge Cryptographic Vault:** Lets visitors derive 256-bit symmetric keys from passphrases, encrypt messages locally, audit Postgres ciphers, and decrypt payloads.
5. **Interactive Skills Inspector:** Stateful button elements inside the matrix that slide openproficiency bars and real-world implementation facts on demand.