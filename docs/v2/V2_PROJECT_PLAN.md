# Connect Version 2 - Multi-User Social Platform

## 1. Overview & Vision
Version 2 evolves "Connect" from a rigid, hardcoded 1-to-1 application into a scalable, secure, and modern multi-user platform. The core philosophy remains: **Minimalist, Distraction-Free, and Real-Time**. Users will be able to register, manage their profile, find friends via search or QR Code, and engage in isolated, real-time private 1-on-1 chat rooms complete with modern Quality of Life (QoL) features (Presence, Typing Indicators, and Read Receipts) while supporting a Progressive Web App (PWA) installation.

---

## 2. User Flow
1. **Onboarding & Landing**
   - User arrives at the root or `/login` route.
   - User creates an account with email and a secure password.
   - User is prompted to verify their email address (Email Confirmation).
2. **Dashboard (The Hub)**
   - After authentication, the user lands on the primary Dashboard (`/`).
   - Displays a clean list of **Recent Connections** displaying avatars, names, and online status (green dot feature).
3. **Discovery & Inviting**
   - User clicks a "Search" or "New Connection" button.
   - User can search for other registered users by exact `username` or `email`.
   - If found, they can send a request or instantly add them as a connection.
   - User can also access their unique **Profile QR Code** to share physically, or share a referral link via native device sharing (WhatsApp, SMS, etc.).
4. **Active Chatting**
   - User selects a connection from the Dashboard.
   - Navigates to `/chat/[conversation_id]` — an isolated private room.
   - Inside the room, they experience real-time messaging, typing indicators ("User is typing..."), read receipts (subtle status markers), and infinite-scrolled message history.
5. **Account Management**
   - User navigates to `/settings` to change their profile picture, update their username/password, and view their shareable QR code.

---

## 3. Technical Architecture

### 3.1 Frontend (Next.js App Router + Tailwind CSS)
- **UI/UX Strategy:** Keep layout ultra-clean. Utilize `react-hot-toast` for subtle alerts.
- **State Management:** React hooks (`useState`, `useOptimistic`) coupled with Supabase realtime subscriptions.
- **Routing:**
  - `/` (Protected) - Dashboard & Connections List
  - `/login` (Public) - Auth portal
  - `/chat/[id]` (Protected) - Dynamic route for private chat rooms.
  - `/settings` (Protected) - Profile editing.
- **PWA Support:** A defined `manifest.json` and basic service worker to enable "Add to Home Screen" on mobile devices, mimicking native app feel.

### 3.2 Backend (Supabase)
- **PostgreSQL Database:**
  - `profiles`: Stores `id`, `email`, `username`, `full_name`, `avatar_url`.
  - `connections`: Maps relationships (`user_id`, `friend_id`, `status`).
  - `conversations`: Global record of chat instances.
  - `conversation_participants`: Many-to-many join table mapping users to a single `conversation_id`.
  - `messages`: Message payloads linked to `conversation_id` with `status` (sent/delivered/read).
- **Row Level Security (RLS):** Strict policies ensuring users can only read/write messages in conversations where they have a record in `conversation_participants`.
- **Auth:** Email/Password enabled, Open Sign-ups allowed, Email Confirmations required.
- **Realtime / Presence:** Supabase WebSockets used for instantaneous text delivery, online/offline tracking, and typing indicators.
- **Storage:** Public buckets for `avatars` and `chat-attachments`.

---

## 4. Task Breakdown & Execution Plan

### Phase 1: Database Restructuring & Auth Polish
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

### Phase 2: Core Dashboard & Connections (The Hub)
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

### Phase 3: The Isolated Chat Experience
**Goal:** Deliver modern, real-time, one-on-one communication.
- [ ] **Task 3.1: Dynamic Routing Integration**
  - Sub-task: Move existing `Chat.tsx` logic into `app/chat/[id]/page.tsx`.
  - Sub-task: Feed the dynamic `id` param into all message fetching and sending functions.
- [ ] **Task 3.2: Message History Pagination (Infinite Scroll)**
  - Sub-task: Implement `IntersectionObserver` at the top of the message list.
  - Sub-task: Fetch older messages in blocks of 50.
  - Checkpoint: Chat loads instantly regardless of history size; scrolling up smoothly retrieves more.
- [ ] **Task 3.3: Typing Indicators & Read Receipts**
  - Sub-task: Broadcast a specific "typing" event via Supabase channels on keypress. Render styling when received.
  - Sub-task: Dispatch a background update to message `status` rows marking "read" when the chat is active and focused. Render subtle checkmarks.

### Phase 4: Account Settings & Progressive Web App
**Goal:** Provide native-like quality of life endpoints.
- [ ] **Task 4.1: Profile Settings Page**
  - Sub-task: Create `/settings` route.
  - Sub-task: Develop hooks for Supabase Storage to upload and update `avatar_url`.
  - Sub-task: Allow user to reset password safely using Supabase Auth endpoints.
- [ ] **Task 4.2: QR Code Connect Strategy**
  - Sub-task: Install `qrcode.react`. Render a unique code encoding a URL (`domain.com/invite?ref=[username]`) on the settings page.
  - Sub-task: Implement a generic Web Share API button for deep linking on mobile.
- [ ] **Task 4.3: PWA Implementation**
  - Sub-task: Create `public/manifest.json`.
  - Sub-task: Create diverse icon sizes and generic service worker script.
  - Sub-task: Link manifest inside `layout.tsx`.
  - Checkpoint: Browser prompts "Install App", and application launches without browser chrome (URL bar).