# Connect

A secure, real-time, zero-distraction 1-on-1 communication platform. "Connect" provides private real-time text chat, P2P video calling (via WebRTC), image sharing, and voice notes.

## Features
- **Authentication**: Strict private logins powered by Supabase Auth with dedicated Profile management.
- **Real-Time Chat**: Live, zero-latency text messaging via Supabase Realtime Channels, complete with optimistic UI, offline queues, and auto-reconnection.
- **Video Calling**: Direct P2P video & audio via WebRTC, optimized with a distraction-free, simplified top-bar layout.
- **Media**: Instantly share images via staging interface, GIPHY integrations, and drop voice notes.

## Documentation
All project plans, developer notes, and patches are organized in the `/docs` directory:
- [Project Plan](docs/PROJECT_PLAN.md)
- [Developer Notes](docs/DEVELOPER_NOTES.md)
- [V1-Patch1 Plan](docs/PATCH1_PLAN.md) (UX Polish & Small Features)
- [V1-Patch2 Plan](docs/PATCH2_PLAN.md) (Real-time Chat Resilience)
- [V1-Patch3 Plan](docs/PATCH3_PLAN.md) (Mobile UX & Profile Management)

## Tech Stack
- Next.js (App Router, Tailwind CSS)
- Supabase (PostgreSQL, Realtime, Storage, Auth)
- WebRTC

## Getting Started

1. Clone the repository.
2. Install dependencies: `npm install`
3. Configure environment variables in `.env.local` with your Supabase credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your-url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```

*Deployed via Vercel.*
