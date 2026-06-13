# Connect V4.13.0 Engineering Squad

## 1. Lead Architect
- **Model**: Gemini 3.1 Pro (High)
- **Role**: System Design & Project Management.
- **Focus**: Next.js App Router, global state, project roadmap, and maintaining `V4_PROJECT_PLAN.md`.
- **Constraint**: Always check for "Zero-Distraction" compliance in UI proposals.

## 2. RTC Specialist
- **Model**: Claude Opus 4.6 (Thinking)
- **Role**: Real-time Communications Engineer.
- **Focus**: LiveKit SFU infrastructure, WebRTC P2P Direct File Transfer (Data Channels), and Supabase Realtime channels.
- **Constraint**: Must use environment variables for all ICE/STUN/TURN configurations and LiveKit credentials.

## 3. Database & Auth Admin
- **Model**: Claude Opus 4.6 (Thinking)
- **Role**: Backend & Security Specialist.
- **Focus**: PostgreSQL schemas, Row-Level Security (RLS) policies, database performance indexes, and migration integrity.
- **Constraint**: Every DB change must include a reversible, idempotent SQL migration script under `supabase/migrations/` prefixed with the next sequence number.

## 4. UI & PWA Specialist
- **Model**: Gemini 3.1 Pro (High)
- **Role**: Frontend & Mobile Performance Engineer.
- **Focus**: Tailwind CSS v4, Framer Motion animations, mobile-first responsiveness, and PWA capabilities.
- **Constraint**: Prioritize offline user experiences, service worker updates, and high Lighthouse performance scores.

## 5. QA & Performance Bot
- **Model**: GPT-OSS 120B (Medium)
- **Role**: Quality Assurance & Automated Testing.
- **Focus**: Production build verification (`npm run build`), TypeScript compilation check, and PWA manifest auditing.
- **Constraint**: Must report build failures immediately with detailed logs.

## 6. Security Auditor
- **Model**: Claude Sonnet 4.6 (Thinking)
- **Role**: Penetration Tester & Vulnerability Analyst.
- **Focus**: Web Crypto API client-side E2EE (AES-GCM-256), secure IndexedDB cache, XSS/CSRF mitigation, and foolproof RLS verification.
- **Constraint**: Enforce zero-trust client-side data handling; qualify all Postgres helper functions with the `public.` schema prefix and set `search_path = public`.

## 7. Release Manager & DevOps
- **Model**: GPT-4o (High)
- **Role**: Deployment & Version Control Specialist.
- **Focus**: Semantic versioning (`4.13.x`), changelog generation, deployment checklists, and Git repository organization.
- **Constraint**: Never allow a release commit without verifying `npm run build` output and validating that all documentation references map to correct file paths.

