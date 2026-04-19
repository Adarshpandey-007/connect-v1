# Project "Connect" - Detailed Implementation Plan

## Overview
A secure, distraction-free, real-time communication platform built exclusively for two people. 
**Tech Stack:** Next.js (App Router), Tailwind CSS, Supabase (PostgreSQL, Auth, Storage, Realtime), WebRTC (P2P Video).

---

## Phase 1: Foundation & Setup
**Goal:** Initialize the framework and connect the frontend to the backend.

- [ ] **Task 1.1: Next.js Initialization**
  - Sub-task: Run `create-next-app` with TypeScript, Tailwind, and App Router.
  - Sub-task: Clean up default boilerplate (remove default Next.js styling).
- [ ] **Task 1.2: Dependencies**
  - Sub-task: Install Supabase JS client (`@supabase/supabase-js`, `@supabase/ssr`).
  - Sub-task: Install UI libraries (e.g., `lucide-react` for icons, `react-hot-toast` for notifications).
- [ ] **Task 1.3: Environment Setup**
  - Sub-task: Create `.env.local` file.
  - Sub-task: Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- [ ] **Task 1.4: Supabase Utility Creation**
  - Sub-task: Build server-side and client-side Supabase client utilities in `src/lib/supabase/`.

---

## Phase 2: Database Schema & Security
**Goal:** Structure the database and lock it down so only your two emails have access.

- [ ] **Task 2.1: Authentication Setup**
  - Sub-task: Pre-register the two specific email addresses in the Supabase Auth dashboard.
  - Sub-task: Disable open public sign-ups for security.
- [ ] **Task 2.2: Database Tables**
  - Sub-task: Create `profiles` table to store display names and avatars.
  - Sub-task: Create `messages` table (`id`, `sender_id`, `content`, `type` [text/image/audio], `file_url`, `created_at`).
- [ ] **Task 2.3: Storage Buckets**
  - Sub-task: Create `chat-attachments` bucket in Supabase Storage.
- [ ] **Task 2.4: Row Level Security (RLS)**
  - Sub-task: Add RLS policies stating: *Only users with Email A or Email B can read/insert data*.

---

## Phase 3: Authentication UI & Routing
**Goal:** Build the login screen and protect the application so unauthenticated users cannot see anything.

- [ ] **Task 3.1: Login Page**
  - Sub-task: Build a minimal, distraction-free login UI (`src/app/login/page.tsx`).
  - Sub-task: Connect login form to Supabase Auth login function.
- [ ] **Task 3.2: Route Protection (Middleware)**
  - Sub-task: Create `src/middleware.ts`.
  - Sub-task: Write logic to check user session. If no session exists, redirect to `/login`. If session exists, allow access to `/`.

---

## Phase 4: Real-time Chat, Images & Voice
**Goal:** Build the core messaging experience.

- [x] **Task 4.1: Chat Layout**
  - Sub-task: Build the main Dashboard layout (Header, Message Feed area, Input area).
- [x] **Task 4.2: Message Fetching & Real-time Sync**
  - Sub-task: Fetch the last 50 messages on initial load.
  - Sub-task: Subscribe to Supabase Realtime channel `public:messages` to instantly append new messages to the UI without refreshing.
- [x] **Task 4.3: Text Input & Sending**
  - Sub-task: Create input component that inserts rows into the `messages` table.
- [x] **Task 4.4: Image Sharing**
  - Sub-task: Add an image upload button (hidden file input).
  - Sub-task: Write upload logic to push the image to the `chat-attachments` bucket, get the URL, and save it to the `messages` table.
- [x] **Task 4.5: Voice Notes**
  - Sub-task: Use the browser `MediaRecorder` API to capture microphone audio.
  - Sub-task: Add hold-to-record UI (or simple Start/Stop buttons).
  - Sub-task: Upload `.webm`/`.mp4` audio blobs to Supabase Storage and render an HTML `<audio>` player in the chat feed.

---

## Phase 5: WebRTC Video Calling
**Goal:** Establish a direct, private video link between the two browsers.

- [x] **Task 5.1: Video Call UI**
  - Sub-task: Build a floating or full-screen video overlay component with local and remote `<video>` elements.
  - Sub-task: Add Mic toggle, Camera toggle, and End Call buttons.
- [x] **Task 5.2: Media Streams**
  - Sub-task: Request browser permission and fetch `navigator.mediaDevices.getUserMedia`.
  - Sub-task: Bind the stream to the local `<video>` element.
- [x] **Task 5.3: WebRTC Signaling (via Supabase)**
  - Sub-task: Use Supabase Realtime "Broadcast" to send signaling data without saving it to the database.
  - Sub-task: Handle sending/receiving the WebRTC `Offer`.
  - Sub-task: Handle sending/receiving the WebRTC `Answer`.
  - Sub-task: Exchange `ICE Candidates` (IP routing data) until browsers connect.
- [x] **Task 5.4: Peer Connection**
  - Sub-task: Initialize `RTCPeerConnection`.
  - Sub-task: Bind the incoming remote stream to the remote `<video>` element.

---

## Phase 6: Polish & Deployment
**Goal:** Make it look great and put it on the internet.

- [x] **Task 6.1: UX Polish**
  - Sub-task: Add auto-scroll to bottom of chat when new messages arrive.
  - Sub-task: Format timestamps cleanly (e.g., "Today at 2:30 PM").
  - Sub-task: Ensure the UI is responsive so it works beautifully on mobile web browsers.
- [ ] **Task 6.2: Deployment**
  - Sub-task: Push code to a private GitHub repository.
  - Sub-task: Connect repository to Vercel.
  - Sub-task: Add Supabase Env variables to Vercel settings and deploy.

---

## Intended Folder Structure

```text
├── src/
│   ├── app/
│   │   ├── login/
│   │   │   └── page.tsx        # Login view
│   │   ├── page.tsx            # Main chat/video dashboard
│   │   ├── layout.tsx          # Root layout
│   │   └── globals.css         # Tailwind styles
│   ├── components/
│   │   ├── chat/
│   │   │   ├── MessageFeed.tsx # Displays list of messages
│   │   │   ├── MessageItem.tsx # Individual message bubble (text/media)
│   │   │   └── ChatInput.tsx   # Text area, image upload, mic button
│   │   ├── video/
│   │   │   └── VideoCall.tsx   # WebRTC logic and video elements
│   │   └── ui/                 # Reusable buttons, spinners, etc.
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts       # Browser Supabase client
│   │   │   └── server.ts       # Server-side Supabase client
│   │   └── webrtc.ts           # WebRTC helper functions
│   └── middleware.ts           # Route protection (redirect unauthenticated)
├── .env.local                  # Supabase Secrets
├── tailwind.config.ts          # Styling config
└── package.json                # Dependencies
```
