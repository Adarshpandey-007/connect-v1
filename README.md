# Connect

A secure, real-time, zero-distraction 1-on-1 communication platform. "Connect" provides private real-time text chat, P2P video calling (via WebRTC), image sharing, and voice notes.

## Features
- **Authentication**: Strict private logins powered by Supabase Auth.
- **Real-Time Chat**: Live, zero-latency text messaging via Supabase Realtime Channels.
- **Video Calling**: Direct P2P video & audio via WebRTC, optimized for both desktop side-by-side layouts and mobile sticky views.
- **Media**: Instantly share images and drop voice notes.

## Documentation
All project plans, developer notes, and patches are organized in the `/docs` directory:
- [Project Plan](docs/PROJECT_PLAN.md)
- [V1-Patch1 Plan](docs/PATCH1_PLAN.md)
- [Developer Notes](docs/DEVELOPER_NOTES.md)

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
