# Connect Version 2 - Multi-User Social Platform

## 1. Overview & Vision
Version 2 evolves "Connect" from a rigid, hardcoded 1-to-1 application into a scalable, secure, and modern multi-user platform. The core philosophy remains: **Minimalist, Distraction-Free, and Real-Time**. Users will be able to register, manage their profile, discover friends via search, QR Code, or direct invitation, and engage in isolated, real-time private 1-on-1 chat rooms complete with modern Quality of Life (QoL) features (Presence, Typing Indicators, Read Receipts, Unread Badges, and Notification Sounds) while supporting a Progressive Web App (PWA) installation.

---

## 2. User Flow
1. **Onboarding & Landing**
   - User arrives at the root or `/login` route.
   - User creates an account with email, a unique username, and a secure password.
   - User is prompted to verify their email address (Email Confirmation).
   - After verification, user logs in and lands on the Dashboard.
2. **Dashboard (The Hub)**
   - After authentication, the user lands on the primary Dashboard (`/`).
   - Displays a clean list of **Recent Connections** displaying avatars, names, online status (green dot), **last message preview**, and **unread message count badges**.
   - On **mobile**: the dashboard renders as a full-screen vertical list (WhatsApp-style). No sidebar.
   - On **desktop**: a sidebar + main content layout.
3. **Discovery & Inviting**
   - User clicks a "Search" or "New Connection" button.
   - User can search for other registered users by `username` or `email`.
   - **If found**: User can send a connection request (Instagram-style pending/accepted model).
   - **If NOT found**: The app offers an **Invite** action — user can share a personalized invitation link (`domain.com/join?ref=[username]`) via:
     - **Email** (browser `mailto:` link pre-filled with invitation text)
     - **WhatsApp** (deep link: `https://wa.me/?text=...`)
     - **Native Share** (Web Share API fallback — covers SMS, Telegram, etc.)
   - User can also access their unique **Profile QR Code** from Settings to share physically.
4. **Active Chatting**
   - User selects a connection from the Dashboard.
   - Navigates to `/chat/[conversation_id]` — an isolated private room.
   - Inside the room, they experience real-time messaging, typing indicators ("User is typing..."), read receipts (subtle status markers), infinite-scrolled message history, images, GIFs, voice notes, and **per-conversation P2P video calling**.
5. **Account Management**
   - User navigates to `/settings` to:
     - Change their profile picture (avatar upload to Supabase Storage).
     - Update their username.
     - Reset their password safely via Supabase Auth.
     - View and share their unique QR Code + invite link.
6. **Connection Management**
   - Accept or **reject/block** incoming connection requests.
   - Remove existing connections (leaves conversation intact but hides from dashboard).

---

## 3. Technical Architecture

### 3.1 Frontend (Next.js App Router + Tailwind CSS)
- **UI/UX Strategy:** Keep layout ultra-clean, distraction-free, minimalist dark theme. Utilize `react-hot-toast` for subtle alerts. Notification sounds for incoming messages.
- **State Management:** React hooks (`useState`, `useOptimistic`) coupled with Supabase realtime subscriptions.
- **Routing:**
  - `/` (Protected) - Dashboard & Connections List
  - `/login` (Public) - Auth portal (Login + Register tabs)
  - `/join` (Public) - Invitation landing page (redirects to register with referrer context)
  - `/chat/[id]` (Protected) - Dynamic route for private chat rooms
  - `/settings` (Protected) - Profile editing & QR Code
- **PWA Support:** A defined `manifest.json` and basic service worker to enable "Add to Home Screen" on mobile devices, mimicking native app feel.
- **Responsive Strategy:**
  - Mobile-first design throughout.
  - Dashboard: full-screen list on mobile, sidebar+content on desktop.
  - Chat: full-screen with back-arrow navigation on mobile.

### 3.2 Backend (Supabase)
- **PostgreSQL Database:**
  - `profiles`: Stores `id`, `email`, `username`, `full_name`, `avatar_url`.
  - `connections`: Maps relationships (`user_id`, `friend_id`, `status: pending|accepted|blocked`).
  - `conversations`: Global record of chat instances.
  - `conversation_participants`: Many-to-many join table mapping users to a single `conversation_id`.
  - `messages`: Message payloads linked to `conversation_id` with `status` (sent/delivered/read).
- **Row Level Security (RLS):** Strict policies ensuring users can only read/write messages in conversations where they have a record in `conversation_participants`.
- **Auth:** Email/Password enabled, Open Sign-ups allowed, Email Confirmations required.
- **Realtime / Presence:** Supabase WebSockets used for instantaneous text delivery, online/offline tracking, and typing indicators.
- **Storage:** Public buckets for `avatars` and `chat-attachments`.

---

## 4. Task Breakdown & Execution Plan

### Phase 1: Database Restructuring & Auth Polish ✅ DEPLOYED
**Goal:** Lay the multi-user foundation securely.
- [x] **Task 1.1: Migration Script Execution**
  - Sub-task: Refactor existing `profiles` table to add `username` and unique constraints.
  - Sub-task: Create `connections`, `conversations`, and `conversation_participants` tables.
  - Sub-task: Update `messages` table schema with `conversation_id` and `status` column.
  - Checkpoint: SQL script runs successfully without dropping existing important data natively (or migrates safely).
- [x] **Task 1.2: Row Level Security (RLS) Implementation**
  - Sub-task: Drop old 1-to-1 RLS policies.
  - Sub-task: Create granular policies tied to `conversation_participants` (Chat isolation logic).
  - Checkpoint: Unrelated authenticated users cannot fetch each other's messages via API calls.
- [x] **Task 1.3: Authentication & Onboarding Enhancements**
  - Sub-task: Update `app/login/page.tsx` UI to support both Login and Register tabs.
  - Sub-task: Enforce email verification (display "Check your inbox" screen).
  - Sub-task: Force fresh users to pick a username upon first login if not set.

### Phase 2: Core Dashboard & Connections (The Hub) ✅ DEPLOYED
**Goal:** Replace the global chat with a personalized connections roster.
- [x] **Task 2.1: The Connections UI**
  - Sub-task: Build a minimal sidebar (desktop) or main list (mobile) on `/`.
  - Sub-task: Fetch accepted connections recursively using the relationships table.
- [x] **Task 2.2: User Search & Adding**
  - Sub-task: Build a search bar to query the `profiles` table.
  - Sub-task: Write edge functions or queries to instantiate a row in `connections` and generate a shared `conversation_id`.
  - Checkpoint: User A can search User B, connect, and a new empty room is mapped for them.
- [x] **Task 2.3: Real-Time Presence (Online Status)**
  - Sub-task: Init Supabase Presence provider on Dashboard mount.
  - Sub-task: Attach a minimal green dot to avatars in the connection list when the user is tracked as "online".

### Phase 3: The Isolated Chat Experience ✅ DEPLOYED
**Goal:** Deliver modern, real-time, one-on-one communication.
- [x] **Task 3.1: Dynamic Routing Integration**
  - Sub-task: Move existing `Chat.tsx` logic into `app/chat/[id]/page.tsx`.
  - Sub-task: Feed the dynamic `id` param into all message fetching and sending functions.
- [x] **Task 3.2: Message History Pagination (Infinite Scroll)**
  - Sub-task: Implement scroll-based detection at the top of the message list.
  - Sub-task: Fetch older messages in blocks of 20.
  - Checkpoint: Chat loads instantly regardless of history size; scrolling up smoothly retrieves more.
- [x] **Task 3.3: Typing Indicators & Read Receipts**
  - Sub-task: Broadcast a specific "typing" event via Supabase channels on keypress. Render styling when received.
  - Sub-task: Dispatch a background update to message `status` rows marking "read" when the chat is active and focused. Render subtle checkmarks.

---

### Phase 4: Production Polish & Critical Bug Fixes ✅ DEPLOYED
**Goal:** Fix breaking multi-user bugs and bring the UI to production quality.

- [x] **Task 4.1: Video Calling Isolation (Critical Bug)**
  - Sub-task: Refactor `VideoCall.tsx` to use a per-conversation signaling channel (`video_signal_${conversationId}`) instead of the current global `video_signaling_room`.
  - Sub-task: Pass `conversationId` prop into `VideoCall` component.
  - Checkpoint: User A calling User B does NOT trigger a ring on User C's screen.

- [x] **Task 4.2: Dashboard Mobile Responsiveness**
  - Sub-task: Replace the fixed `w-64` sidebar with a responsive layout: full-screen tab-based list on mobile, sidebar+content on desktop (`md:` breakpoint).
  - Sub-task: Add bottom navigation bar on mobile (Connections / Pending / Search tabs).
  - Sub-task: Ensure connection cards show last message preview + unread badge.
  - Checkpoint: Dashboard is fully usable on a 375px-wide phone screen.

- [x] **Task 4.3: Connection Management Improvements**
  - Sub-task: Add "Reject" and "Block" buttons on pending requests (not just Accept).
  - Sub-task: Add ability to remove/unfriend an existing connection.
  - Sub-task: Blocked users cannot re-send connection requests.
  - Checkpoint: Full social graph management works both ways.

- [ ] **Task 4.4: Dashboard QoL Features**
  - Sub-task: Show **last message preview** text on each connection card.
  - Sub-task: Show **unread message count badge** on each connection card.
  - Sub-task: Sort connections by most recent message (most active on top).
  - Sub-task: Add notification sound for incoming messages when tab is in background.
  - Checkpoint: Dashboard feels alive and real-time (like WhatsApp's chat list).

- [x] **Task 4.5: Layout & Metadata Fix**
  - Sub-task: Update `layout.tsx` metadata from "Create Next App" to proper "Connect" branding.
  - Sub-task: Add proper `<title>`, `<meta description>`, and favicon.
  - Checkpoint: Browser tab and SEO look professional.

---

### Phase 5: Account Settings & Profile Management ✅ DEPLOYED
**Goal:** Give users control over their identity and account.

- [x] **Task 5.1: Profile Settings Page (`/settings`)**
  - Sub-task: Create `/settings` route with protected access.
  - Sub-task: Build UI for editing display name, username, and viewing email.
  - Sub-task: Develop avatar upload using Supabase Storage `avatars` bucket. Display current avatar with change option.
  - Sub-task: Allow user to reset password safely using Supabase Auth `updateUser()` endpoint.
  - Checkpoint: User can fully manage their profile from one clean page.

- [x] **Task 5.2: Avatar Integration Across the App**
  - Sub-task: Display uploaded avatars on connection cards, chat headers, and settings page.
  - Sub-task: Fallback to initial-letter avatar when no image is uploaded.
  - Checkpoint: Avatars appear consistently everywhere.

---

### Phase 6: Discovery & Invitation System ✅ DEPLOYED
**Goal:** Maximum flexibility for finding and inviting people to the platform.

- [x] **Task 6.1: Invitation System (User Not Found Flow)**
  - Sub-task: When search returns no results, show a prominent "Invite to Connect" card.
  - Sub-task: Generate a personalized invite link: `domain.com/join?ref=[username]`.
  - Sub-task: Offer sharing methods:
    - **Email**: `mailto:?subject=...&body=...` with pre-filled invitation text.
    - **WhatsApp**: `https://wa.me/?text=Join+me+on+Connect...+[link]` deep link.
    - **Native Share**: Web Share API button (covers SMS, Telegram, any app on the device).
    - **Copy Link**: Simple clipboard copy button.
  - Checkpoint: User can invite someone who doesn't have an account via at least 3 different methods.

- [x] **Task 6.2: Invitation Landing Page (`/join`)**
  - Sub-task: Create a public `/join` route that reads `?ref=[username]` from the URL.
  - Sub-task: Display a clean landing page: "[Username] invited you to Connect" with a "Create Account" CTA.
  - Sub-task: Pre-fill or acknowledge the referrer so the invitee can auto-connect after registration.
  - Checkpoint: A friend clicking an invite link lands on a welcoming page and can register immediately.

- [x] **Task 6.3: QR Code Connect Strategy**
  - Sub-task: Install `qrcode.react`. Render a unique code encoding the invite URL on the settings page.
  - Sub-task: Implement a generic Web Share API button for deep linking on mobile.
  - Checkpoint: Users can share their QR code physically or digitally.

---

### Phase 7: Progressive Web App (PWA) ✅ DEPLOYED
**Goal:** Make Connect installable and feel native on mobile devices.

- [x] **Task 7.1: PWA Manifest & Icons**
  - Sub-task: Create `public/manifest.json` with app name, theme color, icons, display mode.
  - Sub-task: Create diverse icon sizes (192x192, 512x512, maskable).
  - Sub-task: Link manifest inside `layout.tsx`.

- [x] **Task 7.2: Service Worker**
  - Sub-task: Create a basic service worker for offline shell caching.
  - Sub-task: Register the service worker in the app entry point.
  - Checkpoint: Browser prompts "Install App", and application launches without browser chrome (URL bar).

---

## 5. Deployment Strategy
The project follows a **version-by-version deployment** approach:
- Each phase is deployed to Vercel upon completion.
- The `main` branch always reflects the latest stable release.
- After deployment, real-world testing is performed before moving to the next phase.

| Version | Content | Status |
|---------|---------|--------|
| V1.0 | Core Chat + WebRTC Video | ✅ Deployed |
| V1.1 | Patch 1 — UX Polish, GIFs, Emojis | ✅ Deployed |
| V1.3 | Patch 2 & 3 — Resilience, Mobile, Auto-Reconnect | ✅ Deployed |
| V2.1 | Phases 1–3 — Multi-User, Dashboard, Isolated Chat | ✅ Deployed |
| V2.2 | Phase 4 — Production Polish & Bug Fixes | ✅ Deployed |
| V2.3 | Phase 5 — Account Settings & Profile | ✅ Deployed |
| V2.4 | Phase 6 — Discovery & Invitation System | ✅ Deployed |
| V2.5 | Phase 7 — PWA | ✅ Deployed |

---

## 6. Future Development Considerations (Post-V2)
These are not planned yet but the architecture is designed to support them:
- **Group Chats**: The `conversation_participants` table already supports multiple users per conversation. Minimal schema changes needed.
- **Push Notifications**: Web Push API for real engagement even when the app is closed.
- **Message Search**: Full-text search across conversations.
- **Media Gallery**: Per-conversation gallery of shared images/GIFs/voice notes.
- **Message Reactions**: Emoji reactions on individual messages.
- **Account Deletion**: GDPR-compliant full data wipe.

---

## 7. Intended Folder Structure (V2 Final)

```text
├── src/
│   ├── app/
│   │   ├── login/
│   │   │   └── page.tsx           # Login + Register view
│   │   ├── join/
│   │   │   └── page.tsx           # Invitation landing page
│   │   ├── chat/
│   │   │   └── [id]/
│   │   │       └── page.tsx       # Isolated private chat room
│   │   ├── settings/
│   │   │   └── page.tsx           # Profile & account management
│   │   ├── page.tsx               # Dashboard (The Hub)
│   │   ├── layout.tsx             # Root layout with metadata
│   │   └── globals.css            # Tailwind styles
│   ├── components/
│   │   ├── chat/
│   │   │   ├── Chat.tsx           # Full chat experience
│   │   │   ├── MessageFeed.tsx    # Message list rendering
│   │   │   ├── ChatInput.tsx      # Text/media input bar
│   │   │   └── MediaPickers.tsx   # Emoji, GIF, Image staging
│   │   ├── dashboard/
│   │   │   └── DashboardUI.tsx    # Connections hub
│   │   ├── video/
│   │   │   └── VideoCall.tsx      # WebRTC video calling
│   │   └── settings/
│   │       └── SettingsUI.tsx     # Profile management
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts          # Browser Supabase client
│   │   │   ├── server.ts          # Server-side Supabase client
│   │   │   └── middleware.ts      # Session refresh middleware
│   │   └── webrtc/
│   │       └── signaling.ts       # WebRTC helpers (future extraction)
│   └── middleware.ts              # Route protection
├── public/
│   ├── manifest.json              # PWA manifest
│   └── sw.js                      # Service worker
├── .env.local                     # Supabase secrets
├── supabase_setup.sql             # V1 schema
├── supabase_v2_migration.sql      # V2 migration
└── package.json                   # Dependencies
```