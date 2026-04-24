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
- **Phase 4:** Completed Core Chat Experience.
- **Phase 5:** Built out the WebRTC component (`src/components/video/VideoCall.tsx`). WebRTC Signaling uses Supabase Realtime "Broadcast" channels instead of Postgres changes to exchange SDP Offers, Answers, and ICE Candidates.
- **Mobile Polish:** Ensured the chat window height aligns correctly with mobile browser keyboards via CSS (`100dvh` adjustments).

---

## 5. V1 Launch & DevOps
- **Deployment:** The application is live on Vercel at `connect-v1-theta.vercel.app`.
- **CI/CD:** Automatically deploys from the `main` branch of the GitHub repository.
- **Supabase Auth:** Updated Site URL and Redirect URIs in Supabase to allow authentication from the Vercel production domain alongside `localhost`.
- **WebRTC Stabilization:** Resolved React state de-sync by bridging WebRTC `MediaStream` tracks into React `useState` hooks before attaching them to `<video>` DOM nodes, fixing stuck loading spinners. Added aggressive hardware track termination (`track.stop()`) on call end to ensure the camera light turns off.

## 6. V1-Patch1 UX Polish & Bug Fixes
Following real-world testing of V1, the following critical UX paradigms and race conditions were addressed:

**A. Responsive Call Layout (Desktop Split-Screen & Mobile Sticky Video):**
- **Problem:** Chat disappeared entirely behind the active video feed on mobile, and desktop wasted screen real estate.
- **Solution:** Refactored `Chat.tsx` and `page.tsx` containers. 
  - On Desktop, the layout dynamically swaps from `flex-col` to `flex-row`, allocating 60% width to video and 40% to chat. 
  - On Mobile, the video is pinned to the top (`h-[35vh]`, `sticky position` fallback) while the chat scrolls beneath it independently.

**B. WebRTC `InvalidStateError` (Race Condition):**
- **Error:** `Failed to execute 'setLocalDescription' on 'RTCPeerConnection': Failed to set local answer sdp: Called in wrong state: stable`
- **Cause:** Supabase `broadcast` channels occasionally delivered duplicate websocket payloads (or dual glare states). The `RTCPeerConnection` attempted to create and set an `answer` twice, crashing when the state had already stabilized.
- **Solution:** Fortified `VideoCall.tsx` signaling handling with state guards:
  - Validated `peerConnection.signalingState !== 'stable'` before processing redundant `offer` logic.
  - Guarded `answer` handling to only execute if `signalingState === 'have-local-offer'`.
  - Added early returns in `call-accept` to prevent duplicate peer connection instantiation if the PC is already active.
  
## 7. V1-Patch2 & V1-Patch3 (Resilience & Mobile Polish)  
**A. Auto-Reconnect & Optimistic Offline Queues:**  
- **Issue:** Mobile network drops caused WebSocket disconnects resulting in lost messages.  
- **Solution:** Implemented 2-second interval reconnect loops, `pending` vs `sent` message states, and an offline queue processor that seamlessly pushes cached messages to Supabase upon reconnection.  
**B. UI Simplification & Distraction Reduction:**  
- Removed massive video pre-call blocks to reclaim vertical screen space. Designed custom Tailwind iOS-style toggles for auto-reconnection rather than ugly native checkboxes. Added interactive account logout dropdown directly in Chat header. 
