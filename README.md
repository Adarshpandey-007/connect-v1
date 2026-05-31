# Connect 🚀

Connect is a production-ready, secure, and zero-distraction multi-user communication and media collaboration suite. Built with **Next.js (App Router)**, **Supabase**, and **WebRTC**, it is designed to handle high-performance, real-time messaging, group mesh video calls, and a secure cloud-storage "Vault" ecosystem for sharing massive uncompressed files (like DSLR photos and 4K videos).

---

## 🌟 Key Features & Engineering Achievements

### 1. Real-Time Messaging Engine
*   **Resilient WebSockets:** Powered by Supabase Realtime for instant chat delivery.
*   **Aesthetic UI Interactions:** Optimistic UI updates, active user presence states (online/offline), typing indicators, and read receipts.
*   **Tab-Visibility Sync:** Uses `visibilitychange` listeners to automatically fetch missed messages and sync channels the moment a user pulls the app back from mobile background state.

### 2. Multi-User WebRTC Mesh Video & Calling
*   **P2P Mesh Network:** Custom WebRTC calling engine allowing 4-6 users to video chat concurrently without relying on expensive media server bandwidth.
*   **Auto-Reconnect Mechanism:** Persists active WebRTC call state variables to `sessionStorage`. If a user accidentally refreshes their page or loses connection, the app automatically repairs and restores the peer connections.

### 3. The "Vault" Storage System
*   **Zero Quality Loss:** Bypasses image compression algorithms to preserve uncompressed raw files.
*   **Granular Access Control:** Integrated role-based sharing permissions (Viewer, Contributor, Admin, Locked) for individual albums or files.
*   **Animated Masonry Grid:** Dynamically compiles shared media assets into a responsive, Framer Motion-animated masonry grid.

### 4. Progressive Web App (PWA)
*   **Installable Layout:** Configured with a dedicated PWA manifest for desktop and mobile devices.
*   **Offline Capability:** Supports local service worker caching for standard layout modules.

---

## 🔒 Security & Database Hardening (Zero-Trust)

Security is treated as a core architecture layer in Connect:
*   **Row-Level Security (RLS):** 100% of the PostgreSQL tables (`profiles`, `messages`, `groups`, `group_members`, `vaults`, `vault_permissions`) enforce strict RLS policies. Users cannot read, write, or enumerate resources outside of their authorized channels or contacts.
*   **Recursive Policy Patches:** Patched standard Postgres RLS recursion issues (e.g. member checking loops) to maintain query execution times below 10ms.
*   **Storage Access Control:** Files inside the `vault` storage bucket are strictly private. The app requests authorization through the database schema before returning direct resource URL streams.

---

## 🛠️ Technology Stack

| Layer | Technologies Used |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, Tailwind CSS v4, Framer Motion, Lucide Icons |
| **Backend & Real-Time** | Supabase (Database, Auth, Storage, Realtime, Client SDK) |
| **Communications** | WebRTC (RTCPeerConnection, HTML5 MediaStream API) |
| **Database** | PostgreSQL |

---

## 📂 Project Structure

```
├── docs/                      # Architectural specs & feature documentation
│   ├── v1/, v2/, v3/          # Version-by-version implementation details
│   └── v4/                    # Next-gen specifications (SFU, BYOS, E2EE)
├── public/                    # PWA icons and static public files
├── src/
│   ├── app/                   # Next.js App Router (chat, group, login, vault, etc.)
│   ├── components/            # UI components (dashboard, chat interface, settings)
│   ├── lib/                   # Database clients & helper utilities
│   └── styles/                # Global Tailwind CSS configurations
├── supabase_setup.sql         # Base database tables and configurations
├── supabase_v2_migration.sql  # Database migrations for V2 features
├── supabase_v3_migration.sql  # Database migrations for V3 (Groups & Vaults)
└── package.json
```

---

## 🚀 Getting Started

### Prerequisites
*   Node.js (v18.x or higher)
*   A Supabase project (Free or Paid tier)

### 1. Installation
Clone the repository and install all dependencies:
```bash
git clone <repository-url>
cd connect
npm install
```

### 2. Configure Environment Variables
Create a `.env.local` file in the root directory and add your Supabase credentials along with the storage master encryption key:
```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
STORAGE_ENCRYPTION_KEY=your-64-character-hex-aes-256-master-encryption-key
```
> [!TIP]
> You can generate a secure 64-character hex master encryption key by running:
> `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

### 3. Database Setup (Supabase)
Run the SQL migration scripts in your Supabase SQL Editor in the following order to construct the tables, indexes, storage buckets, and RLS policies:
1.  Run [supabase_setup.sql](file:///c:/Users/HP/Desktop/connect/supabase_setup.sql) (Initial profiles and structure).
2.  Run [supabase_v2_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase_v2_migration.sql) (PWA, invitations, and dynamic presence updates).
3.  Run [supabase_v3_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase_v3_migration.sql) (Group channels, vaults, and permissions tables).
4.  Run [supabase_v4_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase_v4_migration.sql) (BYOS Storage and Storage Intelligence).

### 4. Running Locally
Start the local Next.js development server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔮 What's Next (Connect V4 Roadmap)
We are currently actively developing **Connect V4** to support massive enterprise scaling:
*   **Selective Forwarding Unit (SFU) Integration:** Migrating WebRTC from P2P Mesh to a server-routed SFU (via LiveKit) to easily handle 50+ participants on a call.
*   **Bring Your Own Storage (BYOS):** Supporting Cloudflare R2 / AWS S3 presigned URLs for client-side uploads, giving users unlimited space at $0 hosting/egress cost.
*   **End-to-End Encryption (E2EE):** Encrypting chat messages locally on the client using the browser's native Web Crypto API.
