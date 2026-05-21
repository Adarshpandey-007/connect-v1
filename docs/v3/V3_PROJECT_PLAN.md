# Connect V3: Groups & The Vault

## 1. Project Overview & Vision
Connect V2 successfully delivered a robust, 1-on-1 real-time communication platform with WebRTC video isolation, PWA support, and dynamic invitations.

**Connect V3** evolves the platform from a strict 1-on-1 messenger into a rich, group-oriented media sharing ecosystem. The core focus is on stability, multi-user environments, and the ability to share massive amounts of uncompressed media (DSLR, 4K video) simultaneously without bandwidth bottlenecks.

---

## 2. Core Objectives

### A. Stability & Resilience Polish
- **WebRTC Auto-Reconnect**: Survive browser page refreshes by persisting the active call state to `sessionStorage`.
- **Aggressive Realtime Sync**: Implement `visibilitychange` listeners to instantly fetch missed messages and resubscribe to Supabase channels when the app is pulled from the background.

### B. Group Chat & Mesh Video
- **Multi-User Rooms**: Expand the data model to support `groups` and `group_members`.
- **Group Mesh Video**: Upgrade the WebRTC engine to support a P2P Mesh Network, allowing 4-6 users to video chat simultaneously without an external server.
- **Group UI/UX**: Create a seamless transition between 1-on-1 chats and group environments, retaining the premium Dark Mode aesthetic.

### C. The "Vault" Ecosystem (Personal & Group)
- **Problem**: P2P WebRTC data channels cannot handle sending 5GB of raw DSLR photos simultaneously.
- **Solution**: A secure cloud-storage hybrid system with granular permissions.
- **Personal Vaults**: A dedicated Drive/Gallery for each user. Users can generate granular share links (Viewer, Contributor, Admin) for specific albums or files.
- **Group Vaults**: Automatically initialized with every group. Syncs directly into the Group Chat.
- **Vault Gallery UI**: The interface renders a beautiful, Framer Motion-animated masonry grid allowing members to view thumbnails and download uncompressed raw files.

---

## 3. Database Schema Updates (Phase 8)

We will introduce the following tables and storage buckets:

- `groups`
  - `id` (UUID, PK)
  - `name` (Text)
  - `avatar_url` (Text)
  - `created_by` (UUID, FK to profiles)
  - `created_at` (Timestamp)

- `group_members`
  - `group_id` (UUID, FK to groups)
  - `user_id` (UUID, FK to profiles)
  - `role` (Text - admin/member)
  - `joined_at` (Timestamp)

- `group_messages`
  - `id` (UUID, PK)
  - `group_id` (UUID, FK to groups)
  - `sender_id` (UUID, FK to profiles)
  - `content` (Text)
  - `media_urls` (JSONB - Array of vault URLs)
  - `created_at` (Timestamp)

- `vaults`
  - `id` (UUID, PK)
  - `owner_id` (UUID, FK to profiles)
  - `type` (Text - personal/group)
  - `group_id` (UUID, Nullable FK to groups)

- `vault_files`
  - `id` (UUID, PK)
  - `vault_id` (UUID, FK to vaults)
  - `file_url` (Text)
  - `size` (BigInt)
  - `type` (Text)
  - `uploaded_by` (UUID, FK to profiles)

- `vault_permissions`
  - `vault_id` (UUID, FK to vaults)
  - `user_id` (UUID, FK to profiles)
  - `access_level` (Text - viewer/contributor/admin)

- **Storage Bucket**: `vault`
  - **RLS Policy**: Highly restrictive. Read/Download allowed ONLY if the `user_id` exists in `vault_permissions` for the file's associated `vault_id`.

---

## 4. Execution Roadmap

### Phase 8: Core Stability & Auto-Reconnect ✅ COMPLETED
- Implement WebRTC `sessionStorage` persistence.
- Implement Chat `visibilitychange` heartbeat and fetch synchronization.


### Phase 9: Group Infrastructure & Mesh Video ✅ COMPLETED
- Execute Supabase V3 SQL migrations (`groups`, `vaults`, `permissions`).
- Build the "Create Group" dashboard modal.
- Upgrade `VideoCall.tsx` to support WebRTC Mesh Networking.

### Phase 10: The Vault Ecosystem ✅ COMPLETED
- Build the dedicated `/vault` Personal Gallery tab.
- Implement file uploading and Storage Provider options.
- Build the Gallery Card UI and "Download Original" functionality.
- Implement granular permission sharing logic.

### Phase 11: Info Panels, Security, & Badges ✅ COMPLETED
- Implement Contact Info panel for users profiling.
- Dynamic Vault Access Level badges (Viewer, Contributor, Admin, Locked).
- Patch Row Level Security (RLS) recursion issues and shared vault edge cases.

---

## 5. Architectural Constraints
- **Zero-Distraction UI**: Group features must not clutter the interface.
- **Zero-Quality-Loss**: The Vault must never compress original files uploaded by the user.
- **Strict Security**: The Vault bucket must enforce strict Row Level Security (RLS) to prevent unauthorized file access via URL guessing.
