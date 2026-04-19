# Project "Connect" - Developer Notes & Future Reference

This file documents the exact architectural setup, security rules, and database configurations we applied to construct this platform. This is crucial for future maintenance, debugging, or if we ever need to recreate the project from scratch.

## 1. App Architecture
- **Framework:** Next.js (App Router)
- **Styling:** Tailwind CSS + Lucide Icons
- **Backend:** Supabase (PostgreSQL, Auth, Storage, Realtime)
- **Deployment:** Vercel (Upcoming)

## 2. Supabase Configuration Log
To make this app 100% private and instant, we altered several default Supabase behaviors:

**A. Authentication Lock-Down:**
- Disabled "Allow new users to sign up".
- Disabled "Confirm email".
- All accounts (you and your partner) must be manually created via the dashboard.

**B. Storage Bucket Security (`chat-attachments`):**
- By default, Supabase blocks uploads.
- We added SQL policies to `storage.objects` to explicitly allow authenticated users to *Insert* (upload) and *Select* (read) files in the `chat-attachments` bucket.

**C. Realtime Broadcasting:**
- By default, Supabase does not broadcast new table rows to WebSockets to save on bandwidth.
- We explicitly enabled Realtime replication for the `messages` table via the Supabase Table Editor.

**D. The `profiles` Table Automation:**
- If an account doesn't exist in `profiles`, foreign-key constraints (the `sender_id` column linking to `profiles.id`) cause `409 Conflict` errors on message insert.
- We built an SQL Trigger so whenever a new user is added in Auth, they are automatically copied into the `profiles` table.

## 3. Optimistic UI Implementation
In `src/components/chat/Chat.tsx`, we encountered a scenario where the realtime listeners caused UI loops or "sticky" states between browser tabs. 
**Solution:**
- Your sent messages are injected instantly into your React state ("Optimistic Update") before verifying with the database.
- The Realtime listener explicitly ignores payloads where `sender_id === currentUser.id`.
- The Realtime listener assumes any incoming payload that *isn't* from you is from your partner, completely bypassing the need for a secondary profile fetch.

## 4. Next Steps for Future Work
- **Phase 5:** Build out the WebRTC component (`src/components/video/VideoCall.tsx`).
- **WebRTC Signaling:** Use Supabase Realtime "Broadcast" channels instead of Postgres changes to exchange SDP Offers, Answers, and ICE Candidates.
- **Mobile Polish:** Ensure the chat window height aligns correctly with mobile browser keyboards via CSS (`100dvh` adjustments).
