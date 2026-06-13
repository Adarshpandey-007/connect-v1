# Changelog

All notable changes to the Connect project will be documented in this file. This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
