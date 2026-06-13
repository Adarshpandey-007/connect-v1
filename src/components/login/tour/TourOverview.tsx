'use client'

import { Zap, Video, Database, Cpu, Globe, Key } from 'lucide-react'

export default function TourOverview() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
      
      {/* Motivation Box */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-5">
        <h3 className="text-base font-semibold text-blue-300 mb-1 flex items-center">
          <Zap size={18} className="mr-2 text-blue-400" /> The Motivation Behind Connect
        </h3>
        <p className="text-sm text-gray-300 leading-relaxed">
          Connect was engineered to solve a persistent dilemma in modern team collaboration: the trade-off between **privacy, media fidelity, and storage economics**. Popular messengers compress files aggressively, compromise user privacy, and run up exorbitant cloud billing. Connect delivers a secure, zero-distraction hub with uncompressed file vaulting and dynamic Selective Forwarding (SFU) calling, putting the user in absolute control.
        </p>
      </div>

      <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-6">Core Architectural Pillars</h4>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Card 1: SFU Calling */}
        <div className="group rounded-xl border border-gray-800 bg-[#0d1117]/85 p-5 hover:border-blue-500/40 hover:scale-[1.01] transition-all duration-200">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400">
            <Video size={20} />
          </div>
          <h5 className="text-sm font-bold text-white mb-1 group-hover:text-blue-300 transition-colors">SFU Media Engine</h5>
          <p className="text-xs text-gray-400 leading-relaxed">
            Transitioned from P2P Mesh to a high-capacity LiveKit Selective Forwarding Unit. Scalable room pipelines routing 50+ feeds smoothly, utilizing Simulcast edge technology to throttle quality based on recipient download bands.
          </p>
        </div>

        {/* Card 2: BYOS Storage */}
        <div className="group rounded-xl border border-gray-800 bg-[#0d1117]/85 p-5 hover:border-emerald-500/40 hover:scale-[1.01] transition-all duration-200">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
            <Database size={20} />
          </div>
          <h5 className="text-sm font-bold text-white mb-1 group-hover:text-emerald-300 transition-colors">Bring Your Own Storage (BYOS)</h5>
          <p className="text-xs text-gray-400 leading-relaxed">
            Integrates AWS S3, Cloudflare R2, or Backblaze B2 buckets for unlimited storage and $0 hosting egress. Client-direct proxy uploads bypass browser CORS issues with cryptographic fallback options.
          </p>
        </div>

        {/* Card 3: Storage Intelligence */}
        <div className="group rounded-xl border border-gray-800 bg-[#0d1117]/85 p-5 hover:border-purple-500/40 hover:scale-[1.01] transition-all duration-200">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-purple-500/10 text-purple-400">
            <Cpu size={20} />
          </div>
          <h5 className="text-sm font-bold text-white mb-1 group-hover:text-purple-300 transition-colors">Storage Intelligence & Clean-up</h5>
          <p className="text-xs text-gray-400 leading-relaxed">
            Fully featured storage analytical panel displaying visual SVG distribution graphs. Deep smart clean-up scans duplicate data hashes and large stale items to secure storage space immediately.
          </p>
        </div>

        {/* Card 4: Progressive Web App */}
        <div className="group rounded-xl border border-gray-800 bg-[#0d1117]/85 p-5 hover:border-amber-500/40 hover:scale-[1.01] transition-all duration-200">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400">
            <Globe size={20} />
          </div>
          <h5 className="text-sm font-bold text-white mb-1 group-hover:text-amber-300 transition-colors">Installable PWA</h5>
          <p className="text-xs text-gray-400 leading-relaxed">
            Installable directly on Android, iOS, and Desktop. Uses custom Service Workers supporting offline caching, instant load bounds, and automatic API gateway filters for maximum responsiveness.
          </p>
        </div>

      </div>

      {/* Future Engineering Roadmap */}
      <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-5 mt-6">
        <h3 className="text-base font-semibold text-purple-300 mb-2 flex items-center">
          <Key size={18} className="mr-2 text-purple-400" /> Connect V4 Completed Features & V5 Roadmap
        </h3>
        <p className="text-xs text-gray-300 leading-relaxed mb-4">
          We are actively building the next evolutionary steps of the Connect platform to push the boundaries of decentralized performance, client-side cryptographic security, and offline data autonomy.
        </p>
        
        <div className="space-y-3">
          {/* Phase 14 */}
          <div className="flex items-start space-x-2 text-xs">
            <span className="mt-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] shrink-0 font-bold border border-emerald-500/10">PHASE 14</span>
            <div>
              <span className="font-semibold text-white">Security Hardening & Zero-Knowledge E2EE (Completed)</span>
              <p className="text-gray-400 mt-0.5">Implemented End-to-End Encrypted (E2EE) chats using the browser Web Crypto API (AES-GCM-256 / PBKDF2 passphrases) so even database admins see only random ciphers. Added edge-runtime Redis rate limiters for abuse prevention.</p>
            </div>
          </div>

          {/* Phase 15 */}
          <div className="flex items-start space-x-2 text-xs">
            <span className="mt-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] shrink-0 font-bold border border-emerald-500/10">PHASE 15</span>
            <div>
              <span className="font-semibold text-white">Hybrid P2P Channels & Local IndexedDB Cache (Completed)</span>
              <p className="text-gray-400 mt-0.5">Integrated WebRTC Data Channels to share massive files directly between online peers at zero server cost, alongside a secure IndexedDB cache to serve raw assets instantly offline without cloud egress.</p>
            </div>
          </div>

          {/* Phase 16 */}
          <div className="flex items-start space-x-2 text-xs">
            <span className="mt-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] shrink-0 font-bold border border-emerald-500/10">PHASE 16</span>
            <div>
              <span className="font-semibold text-white">Federated Groups & Complete Data Autonomy</span>
              <p className="text-gray-400 mt-0.5">Enabling federated authentication keys and customizable storage hosts to allow communities to host completely isolated nodes while remaining connected to the global network.</p>
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}
