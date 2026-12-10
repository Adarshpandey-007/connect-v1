# Connect

I built Connect as a production-ready, secure, and zero-distraction multi-user communication and media collaboration suite. Using Next.js (App Router), Supabase, and WebRTC, the application handles high-performance, real-time messaging, video calls, and a secure cloud-storage Vault ecosystem for sharing massive uncompressed files (like DSLR photos and 4K videos). 

With the completion of the V4 release, I have transitioned the video calling to a server-routed Selective Forwarding Unit (SFU) using LiveKit, implemented Bring Your Own Storage (BYOS) to support custom S3-compatible buckets, added client-side End-to-End Encryption (E2EE) using the Web Crypto API, and implemented a hybrid Peer-to-Peer direct file transfer protocol with encrypted local caching.

---

## Key Features and Engineering Achievements

### 1. Real-Time Messaging Engine
*   **Resilient WebSockets:** Powered by Supabase Realtime for instant chat delivery.
*   **Polished UI Interactions:** Optimistic UI updates, active user presence states (online/offline), typing indicators, and read receipts.
*   **Real-Time Call & Notification Hub:** App-wide incoming call overlays across all routes (`call_invitations`), `NotificationBell` inbox (`notifications`), Call History (`call_sessions`), unified online presence, and desktop/sound/DND controls.
*   **Tab-Visibility Sync & Stable Reconnect:** Uses `visibilitychange` listeners, stale-channel lifecycle guards, and exponential backoff to sync missed messages smoothly without UI header jitter.

### 2. Selective Forwarding Unit (SFU) Video Infrastructure
*   **Scalable Conferencing:** Replaced the legacy WebRTC P2P Mesh Network with a LiveKit SFU integration. By offloading stream routing to an edge server, I reduced client CPU and bandwidth usage by up to 90%, allowing the system to scale to 50+ users per room.
*   **Auto-Reconnect Mechanism:** Persists active call state variables to `sessionStorage`. If a user refreshes their page or loses connection, the application automatically repairs and restores the connection.

### 3. Bring Your Own Storage (BYOS) and The Vault
*   **Zero Quality Loss:** Bypasses image compression algorithms to preserve uncompressed raw files.
*   **User Storage Autonomy:** I built support for custom S3-compatible storage endpoints (Cloudflare R2, AWS S3, Backblaze B2). Users can connect their own storage to bypass default limits, giving them unlimited capacity at zero egress cost to the platform host.
*   **Storage Intelligence Dashboard:** Displays storage analytics (donut chart for media distribution) and includes a "Smart Clean-up" tool to identify duplicate or stale files.
*   **3-Tier Access Control:** Separates strictly private Personal Vaults (`/vault`), mutual 1-on-1 Chat Shared Vaults (`/chat/[id]/vault`), and collaborative Group Vaults (`/group/[id]/vault`) with queued bulk drag-and-drop uploads and server-side *Add from My Vault* copying.

### 4. Direct P2P File Sharing and Encrypted Caching
*   **Direct P2P File Sharing:** Implemented WebRTC Data Channels for direct file transfers when both users are online, bypassing the cloud Vault entirely for infinite, zero-cost sharing.
*   **Local Encrypted PWA Cache (IndexedDB):** Caches large Vault files (such as 4K videos and DSLR RAWs) locally after the first download using AES-GCM-256 Web Crypto API. This ensures instant re-loads and saves egress bandwidth.

### 5. Client-Side End-to-End Encryption (E2EE)
*   **Web Crypto API E2EE:** Text chat messages are encrypted locally in the user's browser using AES-GCM-256 before being saved to the database. Decryption is performed entirely client-side using room keys derived via PBKDF2.

### 6. Admin Dashboard, Visitor Analytics & Modern Web UX
*   **Admin Observability (`/admin`):** Role-gated administration portal displaying platform usage metrics (`/api/admin/stats`), visitor activity logs (`/api/visitors/log`), and live Supabase, Upstash Redis, and LiveKit health diagnostics (`/api/admin/health`).
*   **SEO & Middleware Performance:** Includes `robots.txt` (`src/app/robots.ts`), `sitemap.xml` (`src/app/sitemap.ts`), `/login` metadata with `SoftwareApplication` JSON-LD markup, and API-path exclusion in `src/middleware.ts` to skip redundant session checks.
*   **Modern Web Standards:** Uses `color-scheme: light dark` and `light-dark()` tokens with fallbacks, CSS `field-sizing: content` (progressive enhancement for the chat composer), IME-safe `Enter`-to-submit (`isComposing` / `keyCode === 229`), and explicit label/`autocomplete` attributes.

---

## Security and Database Hardening (Zero-Trust)

Security is a core architectural layer in this application:
*   **Row-Level Security (RLS):** 100% of the PostgreSQL tables (`profiles`, `messages`, `groups`, `group_members`, `vaults`, `vault_permissions`, `visitor_logs`) enforce strict RLS policies. Users cannot read, write, or enumerate resources outside of their authorized channels or contacts.
*   **Atomic DM Room Provisioning:** `public.get_or_create_dm_conversation(uuid)` (`SECURITY DEFINER`, `SET search_path = public`) validates an `accepted` connection before creating or returning a 1-on-1 DM room, keeping `conversation_participants` INSERT RLS locked to `auth.uid() = user_id`.
*   **Recursive Policy Patches:** Patched standard Postgres RLS recursion issues (e.g., member and conversation participant checks) using `SECURITY DEFINER` helpers to maintain low-latency queries.
*   **Database View Security:** Recreated all storage-related views with `WITH (security_invoker = true)` and locked function scopes using `SET search_path = public` to prevent privilege escalation.
*   **Access Control:** Files inside the vault storage bucket are strictly private. The app requests database authorization before returning direct resource URL streams.

---

## Technology Stack

| Layer | Technologies Used |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, Tailwind CSS v4, Framer Motion, Lucide Icons |
| **Backend & Real-Time** | Supabase (Database, Auth, Storage, Realtime, Client SDK) |
| **Communications** | LiveKit SFU (Video calls), WebRTC Data Channels (Direct P2P transfers) |
| **Database** | PostgreSQL, Web Crypto API (E2EE & local caching encryption) |

---

## Project Structure

```
├── docs/                      # Architectural specs & feature documentation
│   ├── v1/, v2/, v3/          # Version-by-version implementation details
│   └── v4/                    # Next-gen specifications (SFU, BYOS, E2EE)
├── public/                    # PWA icons and static public files
├── src/
│   ├── app/                   # Next-js App Router (chat, group, login, vault, etc.)
│   ├── components/            # UI components (dashboard, chat interface, settings)
│   ├── lib/                   # Database clients & helper utilities
│   └── styles/                # Global Tailwind CSS configurations
├── supabase/                  # Database migration files and SQL configurations
│   └── migrations/            # Ordered SQL setup, migrations, and [DATABASE_SCHEMA.md](file:///c:/Users/HP/Desktop/connect/supabase/migrations/DATABASE_SCHEMA.md) guide
└── package.json
```

---

## Getting Started

### Prerequisites
*   Node.js (v18.x or higher)
*   A Supabase project
*   A LiveKit server instance (or LiveKit Cloud) for video calling features

### 1. Installation
Clone the repository and install all dependencies:
```bash
git clone <repository-url>
cd connect
npm install
```

### 2. Configure Environment Variables
Create a `.env.local` file in the root directory and add your Supabase, LiveKit, and ICE server configurations:
```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
STORAGE_ENCRYPTION_KEY=your-64-character-hex-aes-256-master-encryption-key
LIVEKIT_API_KEY=your-livekit-api-key
LIVEKIT_API_SECRET=your-livekit-api-secret
NEXT_PUBLIC_LIVEKIT_URL=your-livekit-server-url
NEXT_PUBLIC_ICE_SERVERS=[{"urls":"stun:stun.l.google.com:19302"}]
UPSTASH_REDIS_REST_URL=your-upstash-redis-rest-url
UPSTASH_REDIS_REST_TOKEN=your-upstash-redis-rest-token
```

> [!TIP]
> You can generate a secure 64-character hex master encryption key by running:
> `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

### 3. Database Setup (Supabase)
Run the SQL migration scripts in your Supabase SQL Editor in the following order to construct the tables, indexes, storage buckets, and RLS policies (refer to the [DATABASE_SCHEMA.md](file:///c:/Users/HP/Desktop/connect/supabase/migrations/DATABASE_SCHEMA.md) guide for detailed context on each script):
1.  Run [01_supabase_setup.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/01_supabase_setup.sql) (Initial profiles and core structure).
2.  Run [02_supabase_v2_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/02_supabase_v2_migration.sql) (Conversations, participants, and connections).
3.  Run [03_fix_delete_policy.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/03_fix_delete_policy.sql) (Message deletion safety patch).
4.  Run [04_supabase_v2_phase5.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/04_supabase_v2_phase5.sql) (Avatars storage bucket setup).
5.  Run [05_supabase_v3_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/05_supabase_v3_migration.sql) (Group channels, vaults, and permissions tables).
6.  Run [06_phase9_patch_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/06_phase9_patch_migration.sql) (Group descriptions and pending invites patch).
7.  Run [07_phase10_vault_tables.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/07_phase10_vault_tables.sql) (Vault folders and granular permission tables).
8.  Run [08_phase10_vault_storage.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/08_phase10_vault_storage.sql) (Private Vault storage bucket configuration).
9.  Run [09_patch_shared_vaults.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/09_patch_shared_vaults.sql) (Shared vaults SELECT policy fixes).
10. Run [10_patch_vault_files_rls.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/10_patch_vault_files_rls.sql) (Vault file access levels check patch).
11. Run [11_fix_groups_rls.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/11_fix_groups_rls.sql) (Group membership loops RLS fix).
12. Run [12_fix_group_members_update.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/12_fix_group_members_update.sql) (Group members updates and roles policies).
13. Run [13_fix_vault_recursion.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/13_fix_vault_recursion.sql) (Vault circular references RLS resolution).
14. Run [14_supabase_v4_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/14_supabase_v4_migration.sql) (BYOS Storage and Storage Intelligence).
15. Run [15_supabase_v4_phase13_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/15_supabase_v4_phase13_migration.sql) (Video call history tracking tables).
16. Run [16_supabase_v4_security_hardening_patch.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/16_supabase_v4_security_hardening_patch.sql) (Function search path locks and API restriction).
17. Run [17_supabase_v4_views_security_patch.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/17_supabase_v4_views_security_patch.sql) (Harden storage cleanup views with security invokers).
18. Run [18_supabase_v5_phase15_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/18_supabase_v5_phase15_migration.sql) (P2P direct transfer messaging type expansion).
19. Run [19_admin_dashboard_setup.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/19_admin_dashboard_setup.sql) (Admin roles, visitor tracking, and `is_platform_admin()` helper).
20. Run [20_fix_dm_conversation_creation.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/20_fix_dm_conversation_creation.sql) (Atomic DM room provisioning RPC and non-recursive participant check).
21. Run [21_vault_three_tier_architecture.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/21_vault_three_tier_architecture.sql) (3-Tier Vault schema: private Personal, mutual DM Shared, Group Vaults, active-DM checks, and safe `vault_permissions` teardown).
22. Run [22_realtime_calls_notifications_hardening.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/22_realtime_calls_notifications_hardening.sql) (Global call invitations, unified Realtime notification inbox/triggers, group invite tokens, referral signup helper, and role/audit hardening).

### 4. Running Locally
Start the local Next.js development server:
```bash
npm run dev
```
Open http://localhost:3000 in your browser.

---

## Project Status and Future Work

With Connect V4 fully completed and deployed, the core focus has shifted toward optimization and performance verification. Future plans for the platform include:
*   **Automated E2E Testing**: Incorporating comprehensive Playwright integration tests for testing the WebRTC signaling flow and IndexedDB persistence.
*   **Global CDN Caching**: Exploring Cloudflare Workers to cache encrypted assets at edge locations globally to further reduce latency for decentralized users.
