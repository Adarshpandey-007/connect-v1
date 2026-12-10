'use client'

import { Zap, Video, Database, Cpu, Globe, Key } from 'lucide-react'

export default function TourOverview() {
  return (
    <div className="space-y-6 animate-fade-in">
      
      {/* Motivation Box */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 sm:p-5">
        <h3 className="text-base font-semibold text-blue-300 mb-1.5 flex items-center gap-2">
          <Zap size={18} className="text-blue-400 shrink-0" />
          <span>The Motivation Behind Connect</span>
        </h3>
        <p className="text-sm text-slate-300 leading-relaxed">
          Connect was engineered to solve a persistent dilemma in modern team collaboration: the trade-off between{' '}
          <strong className="font-semibold text-white">privacy, media fidelity, and storage economics</strong>.
          Popular messengers compress files aggressively, compromise user privacy, and run up exorbitant cloud billing. Connect delivers a secure, zero-distraction hub with uncompressed file vaulting and dynamic Selective Forwarding (SFU) calling, putting the user in absolute control.
        </p>
      </div>

      <h4 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mt-6">Core Architectural Pillars</h4>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Card 1: SFU Calling */}
        <div className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 hover:border-blue-500/40 transition-colors">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400">
            <Video size={20} />
          </div>
          <h5 className="text-sm font-semibold text-white mb-1 group-hover:text-blue-300 transition-colors">SFU Media Engine</h5>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Transitioned from P2P Mesh to a high-capacity LiveKit Selective Forwarding Unit. Scalable room pipelines routing 50+ feeds smoothly, utilizing Simulcast edge technology to throttle quality based on recipient download bands.
          </p>
        </div>

        {/* Card 2: BYOS Storage */}
        <div className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 hover:border-emerald-500/40 transition-colors">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
            <Database size={20} />
          </div>
          <h5 className="text-sm font-semibold text-white mb-1 group-hover:text-emerald-300 transition-colors">Bring Your Own Storage (BYOS)</h5>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Integrates AWS S3, Cloudflare R2, or Backblaze B2 buckets for unlimited storage and \$0 hosting egress. Client-direct proxy uploads bypass browser CORS issues with cryptographic fallback options.
          </p>
        </div>

        {/* Card 3: Storage Intelligence */}
        <div className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 hover:border-sky-500/40 transition-colors">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/10 text-sky-400">
            <Cpu size={20} />
          </div>
          <h5 className="text-sm font-semibold text-white mb-1 group-hover:text-sky-300 transition-colors">Storage Intelligence &amp; Clean-up</h5>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Fully featured storage analytical panel displaying visual SVG distribution graphs. Deep smart clean-up scans duplicate data hashes and large stale items to secure storage space immediately.
          </p>
        </div>

        {/* Card 4: Progressive Web App */}
        <div className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 hover:border-amber-500/40 transition-colors">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400">
            <Globe size={20} />
          </div>
          <h5 className="text-sm font-semibold text-white mb-1 group-hover:text-amber-300 transition-colors">Installable PWA</h5>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Installable directly on Android, iOS, and Desktop. Uses custom Service Workers supporting offline caching, instant load bounds, and automatic API gateway filters for maximum responsiveness.
          </p>
        </div>

      </div>

      {/* Engineering Roadmap */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 mt-6">
        <h3 className="text-base font-semibold text-white mb-2 flex items-center gap-2">
          <Key size={18} className="text-blue-400 shrink-0" />
          <span>Connect V4 Completed Features &amp; Roadmap</span>
        </h3>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-4">
          Engineered for decentralized performance, client-side cryptographic security, and offline data autonomy.
        </p>
        
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start gap-2 text-xs">
            <span className="w-fit px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] shrink-0 font-semibold border border-emerald-500/20">PHASE 14</span>
            <div>
              <span className="font-semibold text-white">Security Hardening &amp; Zero-Knowledge E2EE (Completed)</span>
              <p className="text-[var(--text-secondary)] mt-0.5">Implemented End-to-End Encrypted (E2EE) chats using the browser Web Crypto API (AES-GCM-256 / PBKDF2 passphrases) and Redis rate limiters.</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start gap-2 text-xs">
            <span className="w-fit px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] shrink-0 font-semibold border border-emerald-500/20">PHASE 15</span>
            <div>
              <span className="font-semibold text-white">Hybrid P2P Channels &amp; Local IndexedDB Cache (Completed)</span>
              <p className="text-[var(--text-secondary)] mt-0.5">Integrated WebRTC Data Channels for direct peer file transfers alongside an encrypted IndexedDB cache for offline raw asset playback.</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start gap-2 text-xs">
            <span className="w-fit px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] shrink-0 font-semibold border border-emerald-500/20">PHASE 16-17</span>
            <div>
              <span className="font-semibold text-white">Admin Observability &amp; Atomic Room Hardening (Completed)</span>
              <p className="text-[var(--text-secondary)] mt-0.5">Added role-gated platform diagnostics, visitor telemetry, SEO metadata, and SECURITY DEFINER DM room provisioning.</p>
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}
