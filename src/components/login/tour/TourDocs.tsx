'use client'

import { useState } from 'react'
import { 
  Folder, FileText, ChevronRight, ChevronDown, Copy, Check, ArrowRight, Server, 
  Globe, Video, Database, Cpu, ShieldCheck, Wifi, WifiOff, Terminal, 
  HelpCircle, Activity, FileCode, Loader2, Key
} from 'lucide-react'

interface TourDocsProps {
  // We can pass shared stats or helper handlers if required
}

type DocType = 'project_plan' | 'video_sfu' | 'byos' | 'user_flow' | 'security' | 'pwa_interceptor' | 'faq' | 'crypto_sandbox'

export default function TourDocs() {
  const [selectedDoc, setSelectedDoc] = useState<DocType>('project_plan')
  const [expandedFolder, setExpandedFolder] = useState<boolean>(true)
  const [copied, setCopied] = useState<boolean>(false)
  const [sfuParticipants, setSfuParticipants] = useState<number>(5)
  const [byosStep, setByosStep] = useState<number>(1)
  
  // RLS states
  const [rlsRole, setRlsRole] = useState<'guest' | 'member'>('guest')
  const [rlsConsole, setRlsConsole] = useState<string[]>([])
  const [rlsRunning, setRlsRunning] = useState<boolean>(false)

  // PWA Cache Interceptor Simulator states
  const [isOnline, setIsOnline] = useState<boolean>(true)
  const [pwaLogs, setPwaLogs] = useState<string[]>([
    '⚙️ [SW] Service Worker installed & active (v4.15.0)',
    '⚙️ [SW] Pre-cached static shell assets: /login, globals.css, manifest.json',
    '🔌 [NETWORK] Initialized in ONLINE mode. Ready to intercept fetches...'
  ])
  const [isPwaSimulating, setIsPwaSimulating] = useState<boolean>(false)

  // Sleek FAQ Accordion active index state (supports multiple open or single toggled)
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0)

  // Cryptographic Sandbox States
  const [cryptoPassphrase, setCryptoPassphrase] = useState<string>('ConnectSecurePass99!')
  const [cryptoPlaintext, setCryptoPlaintext] = useState<string>('Meet at the secure server vault at 0900 hrs.')
  const [cryptoDerivedKey, setCryptoDerivedKey] = useState<string>('')
  const [cryptoCiphertext, setCryptoCiphertext] = useState<string>('')
  const [cryptoConsole, setCryptoConsole] = useState<string[]>([
    '🔑 [SYSTEM] Web Crypto E2EE Sandbox initialized.',
    '🔑 [SYSTEM] Awaiting PBKDF2 symmetric key derivation...'
  ])
  const [cryptoIsProcessing, setCryptoIsProcessing] = useState<boolean>(false)
  const [cryptoDbAudited, setCryptoDbAudited] = useState<boolean>(false)
  const [cryptoDecryptedText, setCryptoDecryptedText] = useState<string>('')

  // Crypto Simulator Helpers
  const simulateKeyDerivation = async () => {
    setCryptoIsProcessing(true)
    setCryptoConsole([])
    const logs = [
      '🔍 [1] Reading passphrase input from browser security text node...',
      '⚙️ [2] Injecting secure salt array node: 0x4fbc72d1a9e8837c',
      '⚙️ [3] Running PBKDF2 symmetric derivation (100,000 HMAC-SHA-256 rounds)...',
      '🔑 [4] Derived symmetric 256-bit AES master key successfully!'
    ]

    for (let i = 0; i < logs.length; i++) {
      setCryptoConsole((prev) => [...prev, logs[i]])
      await new Promise((resolve) => setTimeout(resolve, 300))
    }

    setCryptoDerivedKey('0x8a92fb3c7d6e4a819b0d2c4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a')
    setCryptoIsProcessing(false)
  }

  const simulateEncryption = async () => {
    if (!cryptoDerivedKey) {
      setCryptoConsole((prev) => [...prev, '🛑 [ERROR] Cannot encrypt. Symmetric master key must be derived first!'])
      return
    }
    setCryptoIsProcessing(true)
    const logs = [
      '🔒 [1] Initializing 96-bit AES-GCM Initialization Vector (IV)...',
      '🔒 [2] Encrypting plaintext payload blocks locally...',
      '🔒 [3] Computing 128-bit integrity check Message Authentication Tag (MAC)...',
      '✅ [4] AES-GCM-256 client-side encryption complete.'
    ]

    for (let i = 0; i < logs.length; i++) {
      setCryptoConsole((prev) => [...prev, logs[i]])
      await new Promise((resolve) => setTimeout(resolve, 300))
    }

    setCryptoCiphertext('v4.enc.AES-GCM-256.IV_4fbc72d1.MAC_1a2b3c4d.CT_8x92fb3c7d6e4a819b0d2c4e5f6a7b8c9d0e1f2a3b4c')
    setCryptoIsProcessing(false)
  }

  const simulateDecryption = async () => {
    if (!cryptoCiphertext) {
      setCryptoConsole((prev) => [...prev, '🛑 [ERROR] Cannot decrypt. Ciphertext payload is empty!'])
      return
    }
    setCryptoIsProcessing(true)
    const logs = [
      '🔓 [1] Reading base64 cipher payload block and IV tag...',
      '🔓 [2] Verifying symmetric 128-bit MAC auth tag integrity (Passed)...',
      '🔓 [3] Executing AES decryption with derived symmetric master key...',
      '🔓 [4] Payload decrypted successfully on client browser!'
    ]

    for (let i = 0; i < logs.length; i++) {
      setCryptoConsole((prev) => [...prev, logs[i]])
      await new Promise((resolve) => setTimeout(resolve, 300))
    }

    setCryptoDecryptedText(cryptoPlaintext)
    setCryptoIsProcessing(false)
  }

  const resetCryptoSandbox = () => {
    setCryptoDerivedKey('')
    setCryptoCiphertext('')
    setCryptoDecryptedText('')
    setCryptoDbAudited(false)
    setCryptoConsole([
      '🔑 [SYSTEM] Cryptographic sandbox reset.',
      '🔑 [SYSTEM] Awaiting PBKDF2 symmetric key derivation...'
    ])
  }

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // RLS Console Simulator Helper
  const simulateRlsQuery = async () => {
    setRlsRunning(true)
    setRlsConsole([])

    const logs = [
      '[1] Establishing connection to secure serverless PostgreSQL database node...',
      `[2] Parsing query: SELECT * FROM group_messages WHERE group_id = 'group-dm-42';`,
      `[3] Extracting credentials: Role = "${rlsRole === 'guest' ? 'ANONYMOUS_GUEST' : 'AUTHENTICATED_MEMBER'}"`,
      '[4] Evaluating Row-Level Security (RLS) policies for table "group_messages"...',
      `[5] Checking execution bounds of policy 'select_members_isolation'...`
    ]

    for (let i = 0; i < logs.length; i++) {
      setRlsConsole((prev) => [...prev, logs[i]])
      await new Promise((resolve) => setTimeout(resolve, 350))
    }

    if (rlsRole === 'guest') {
      setRlsConsole((prev) => [
        ...prev,
        '🛑 [ACCESS DENIED] 401 Unauthorized. Row-Level Security policy blocked row read permissions.',
        'ℹ️ Database Audit Engine recorded this query block from IP node.'
      ])
    } else {
      setRlsConsole((prev) => [
        ...prev,
        '🎉 [ACCESS GRANTED] 200 OK. Returned 15 message rows (cryptographically verified).',
        '⏱️ Query Latency: 4.8ms'
      ])
    }
    setRlsRunning(false)
  }

  // PWA Cache Simulation Action
  const triggerPwaFetch = async (assetType: 'css' | 'manifest' | 'chat' | 'auth') => {
    setIsPwaSimulating(true)
    let assetName = ''
    let isDynamic = false

    switch (assetType) {
      case 'css':
        assetName = 'globals.css'
        isDynamic = false
        break
      case 'manifest':
        assetName = 'manifest.json'
        isDynamic = false
        break
      case 'chat':
        assetName = '/api/chat/messages'
        isDynamic = true
        break
      case 'auth':
        assetName = '/api/auth/token'
        isDynamic = true
        break
    }

    setPwaLogs((prev) => [...prev, `🔍 [SW INTERCEPT] Intercepting fetch request to "${assetName}"`])
    await new Promise((resolve) => setTimeout(resolve, 400))

    if (isOnline) {
      setPwaLogs((prev) => [
        ...prev,
        `🌐 [NETWORK] Fetching "${assetName}" from remote Origin Server...`,
        `🟢 [NETWORK] 200 OK - Received asset in 42ms. Cache updated in background.`
      ])
    } else {
      if (!isDynamic) {
        setPwaLogs((prev) => [
          ...prev,
          `📦 [CACHE HIT] Cache Storage matched key: "${assetName}"`,
          `🟢 [SW INTERCEPT] Served cached asset from V4.15.0 cache storage instantaneously (1.2ms).`
        ])
      } else {
        setPwaLogs((prev) => [
          ...prev,
          `⚠️ [OFFLINE BYPASS] "${assetName}" is a dynamic endpoint. Bypass block activated.`,
          `🔴 [SW INTERCEPT] Served secure offline fallback indicator. Cache response code: 200 (Stale Fallback).`
        ])
      }
    }
    setIsPwaSimulating(false)
  }

  const clearPwaLogs = () => {
    setPwaLogs([
      '⚙️ [SW] Logs cleared.',
      `🔌 [NETWORK] Initialized in ${isOnline ? 'ONLINE' : 'OFFLINE'} mode.`
    ])
  }

  // FAQ List
  const faqs = [
    {
      q: "How does BYOS resolve browser CORS issues on Backblaze B2?",
      a: "Connect uses a serverless Next.js API route as a cryptographic secure token negotiator. Instead of exposing raw B2 application keys or writing complex CORS configuration rules on the bucket itself, the server generates dynamic AWS S3 Pre-signed URLs for authenticated users. The browser uploads the uncompressed raw binary direct to the pre-signed endpoint, avoiding CORS restrictions and keeping credentials 100% secure in memory.",
      icon: Database,
      color: "text-emerald-400 border-emerald-500/20 bg-emerald-500/5"
    },
    {
      q: "Why LiveKit instead of manual peer-to-peer WebRTC mesh?",
      a: "Manual WebRTC mesh is an O(N²) connection nightmare: every user must stream their media directly to every other participant. At 5 users, this is 20 connections; at 15 users, it is 210, crashing mobile CPUs. LiveKit acts as a Selective Forwarding Unit (SFU): each client publishes exactly 1 outbound stream to the SFU, which intelligently forwards streams. Plus, using WebRTC simulcast, it scales stream resolutions dynamically depending on each receiver's active network band.",
      icon: Video,
      color: "text-blue-400 border-blue-500/20 bg-blue-500/5"
    },
    {
      q: "How does database encryption at rest protect custom keys?",
      a: "All sensitive config details (like S3 secret keys, access tokens) are stored in PostgreSQL using bytea columns. We integrate PostgreSQL pg_sodium extension which handles authenticated encryption at rest (using XChaCha20-Poly1305 keys managed by a key-derivation utility). The decryption triggers solely within trusted Next.js serverless functions, and database admin operators only see random encrypted ciphers if they inspect the raw tables.",
      icon: ShieldCheck,
      color: "text-purple-400 border-purple-500/20 bg-purple-500/5"
    },
    {
      q: "Why Next.js Edge Runtime for rate limiting instead of Node.js servers?",
      a: "Next.js Edge Runtime compiles to lightweight V8 isolates running globally on Cloudflare/Vercel Edge. Utilizing an Upstash Redis sliding window algorithm, we inspect headers and session tokens before the request hits our serverless functions. This drops abusive calls (like rapid video socket pollings) in <2ms at the closest geographical node, preventing expensive database query execution or server exhaustion.",
      icon: Cpu,
      color: "text-amber-400 border-amber-500/20 bg-amber-500/5"
    },
    {
      q: "How does Web Crypto API generate zero-knowledge E2EE keys?",
      a: "In our Phase 14 specifications, we use the browser's native Web Crypto API. Upon entering a chat vault, the user inputs a passphrase. Connect derives a 256-bit AES-GCM key using PBKDF2 with a secure cryptographic salt. Direct messages are encrypted locally before they leave the client browser. The ciphertext goes to Supabase WebSockets/PostgreSQL, meaning no intermediary server or database admin ever holds the decryption key.",
      icon: Key,
      color: "text-rose-400 border-rose-500/20 bg-rose-500/5"
    }
  ]

  return (
    <div className="flex flex-col md:flex-row gap-4 animate-fade-in">
      
      {/* Virtual IDE File Tree Sidebar */}
      <div className="w-full md:w-64 lg:w-72 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] p-4 font-mono text-xs select-none shrink-0">
        <div className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider font-semibold mb-3 flex items-center justify-between">
          <span>Workspace Explorer</span>
          <span className="h-2 w-2 rounded-full bg-blue-500" />
        </div>
        
        <div className="space-y-1">
          {/* docs directory folder node */}
          <div 
            onClick={() => setExpandedFolder(!expandedFolder)}
            className="flex items-center space-x-1.5 py-1.5 px-1.5 rounded hover:bg-gray-800/40 text-gray-300 cursor-pointer transition-colors"
          >
            {expandedFolder ? <ChevronDown size={14} className="text-gray-500" /> : <ChevronRight size={14} className="text-gray-500" />}
            <Folder size={14} className="text-blue-400 fill-current/10" />
            <span className="font-semibold text-gray-200">docs/v4</span>
          </div>

          {/* Nested doc files */}
          {expandedFolder && (
            <div className="pl-4 space-y-1 border-l border-gray-800/60 ml-2.5 mt-1">
              
              {/* V4_PROJECT_PLAN.md */}
              <div 
                onClick={() => setSelectedDoc('project_plan')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'project_plan' 
                    ? 'bg-blue-500/10 text-blue-300 font-semibold border-l-2 border-blue-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <FileText size={12} className={selectedDoc === 'project_plan' ? 'text-blue-400' : 'text-gray-500'} />
                <span className="truncate">V4_PROJECT_PLAN.md</span>
              </div>

              {/* ARCHITECTURE_VIDEO_SFU.md */}
              <div 
                onClick={() => setSelectedDoc('video_sfu')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'video_sfu' 
                    ? 'bg-blue-500/10 text-blue-300 font-semibold border-l-2 border-blue-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <FileText size={12} className={selectedDoc === 'video_sfu' ? 'text-blue-400' : 'text-gray-500'} />
                <span className="truncate">ARCHITECTURE_SFU.md</span>
              </div>

              {/* ARCHITECTURE_BYOS.md */}
              <div 
                onClick={() => setSelectedDoc('byos')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'byos' 
                    ? 'bg-blue-500/10 text-blue-300 font-semibold border-l-2 border-blue-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <FileText size={12} className={selectedDoc === 'byos' ? 'text-blue-400' : 'text-gray-500'} />
                <span className="truncate">ARCHITECTURE_BYOS.md</span>
              </div>

              {/* PWA_INTERCEPTOR.md - NEW INTERACTIVE SANDBOX */}
              <div 
                onClick={() => setSelectedDoc('pwa_interceptor')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'pwa_interceptor' 
                    ? 'bg-amber-500/10 text-amber-300 font-semibold border-l-2 border-amber-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <Activity size={12} className={selectedDoc === 'pwa_interceptor' ? 'text-amber-400 shrink-0' : 'text-gray-500 shrink-0'} />
                <span className="truncate text-amber-300/90 font-medium">PWA_INTERCEPTOR.md</span>
              </div>

              {/* Sleek_FAQ.md - NEW SLEEK FAQ */}
              <div 
                onClick={() => setSelectedDoc('faq')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'faq' 
                    ? 'bg-purple-500/10 text-purple-300 font-semibold border-l-2 border-purple-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <HelpCircle size={12} className={selectedDoc === 'faq' ? 'text-sky-400 shrink-0' : 'text-gray-500 shrink-0'} />
                <span className="truncate text-sky-300/90 font-medium">Sleek_FAQ.md</span>
              </div>

              {/* CRYPTO_VAULT_SANDBOX.md - NEW INTERACTIVE SANDBOX */}
              <div 
                onClick={() => setSelectedDoc('crypto_sandbox')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'crypto_sandbox' 
                    ? 'bg-rose-500/10 text-rose-300 font-semibold border-l-2 border-rose-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <Key size={12} className={selectedDoc === 'crypto_sandbox' ? 'text-rose-400 shrink-0' : 'text-gray-500 shrink-0'} />
                <span className="truncate text-rose-300/90 font-medium">CRYPTO_VAULT_SANDBOX.md</span>
              </div>

              {/* UI_UX_USER_FLOW.md */}
              <div 
                onClick={() => setSelectedDoc('user_flow')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'user_flow' 
                    ? 'bg-blue-500/10 text-blue-300 font-semibold border-l-2 border-blue-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <FileText size={12} className={selectedDoc === 'user_flow' ? 'text-blue-400' : 'text-gray-500'} />
                <span className="truncate">UI_UX_USER_FLOW.md</span>
              </div>

              {/* SECURITY_COMPLIANCE.md */}
              <div 
                onClick={() => setSelectedDoc('security')}
                className={`flex items-center space-x-1.5 py-1.5 px-2 rounded cursor-pointer transition-all ${
                  selectedDoc === 'security' 
                    ? 'bg-blue-500/10 text-blue-300 font-semibold border-l-2 border-blue-500' 
                    : 'text-gray-400 hover:bg-gray-800/30 hover:text-gray-200'
                }`}
              >
                <FileText size={12} className={selectedDoc === 'security' ? 'text-blue-400' : 'text-gray-500'} />
                <span className="truncate">SECURITY_COMPLIANCE.md</span>
              </div>

            </div>
          )}
        </div>
      </div>

      {/* Main Reader Workspace Pane */}
      <div className="flex-1 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col overflow-hidden min-h-[400px] relative">
        
        {/* Simulated Editor Tab Row */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5 bg-[var(--bg-elevated)]/60 select-none">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Terminal size={14} className="text-blue-400 shrink-0" />
            <span className="text-[11px] font-mono text-slate-300 truncate">
              {selectedDoc === 'project_plan' && '~/connect/docs/v4/V4_PROJECT_PLAN.md'}
              {selectedDoc === 'video_sfu' && '~/connect/docs/v4/ARCHITECTURE_VIDEO_SFU.md'}
              {selectedDoc === 'byos' && '~/connect/docs/v4/ARCHITECTURE_BYOS.md'}
              {selectedDoc === 'pwa_interceptor' && '~/connect/docs/v4/PWA_SERVICE_WORKER_INTERCEPTOR.md'}
              {selectedDoc === 'faq' && '~/connect/docs/v4/TECH_Q_AND_A_SLEEK_FAQ.md'}
              {selectedDoc === 'crypto_sandbox' && '~/connect/docs/v4/CRYPTO_VAULT_SANDBOX.md'}
              {selectedDoc === 'user_flow' && '~/connect/docs/v4/UI_UX_USER_FLOW.md'}
              {selectedDoc === 'security' && '~/connect/docs/v4/SECURITY_COMPLIANCE.md'}
            </span>
          </div>
          <div className="flex gap-1.5 shrink-0">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/60" />
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-5">
          
          {/* DOC 1: V4_PROJECT_PLAN */}
          {selectedDoc === 'project_plan' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center">
                  <Globe size={18} className="text-blue-400 mr-2" /> Connect V4: Enterprise & Scalability (Project Plan)
                </h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  The official blueprint shifting Connect from a localized peer communication layout into an enterprise-grade platform offering infinite storage control and edge Selective Forwarding media routing.
                </p>
              </div>

              {/* Vision Check */}
              <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-xs">
                <span className="font-bold text-blue-300 block mb-1">Core Philosophy: "Bring Your Own Storage" & SFU Calling</span>
                <p className="text-gray-300 leading-relaxed">
                  Rather than paying exorbitant server egress fees or running down mesh browser threads, Connect V4 decouples server binary hosting (BYOS) and offloads media forwarding to edge nodes, giving absolute data power back to organizations.
                </p>
              </div>

              {/* Interactive Roadmap milestone tracker */}
              <div className="space-y-3">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">Interactive Execution Roadmap</span>
                
                <div className="space-y-3">
                  {/* Phase 12 */}
                  <div className="rounded-lg border border-gray-800 bg-[#161b22]/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Phase 12: BYOS Storage Implementation</span>
                      <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold">100% DONE</span>
                    </div>
                    <div className="h-1.5 w-full bg-gray-800 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-emerald-500 w-full" />
                    </div>
                    <p className="text-[10px] text-gray-400 mt-2 leading-relaxed">Database encryption-at-rest keys, custom S3/R2 proxy upload pipelines, secure stream previews, and storage cleaning diagnostics.</p>
                  </div>

                  {/* Phase 13 */}
                  <div className="rounded-lg border border-gray-800 bg-[#161b22]/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Phase 13: Video Infrastructure Overhaul</span>
                      <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold">100% DONE</span>
                    </div>
                    <div className="h-1.5 w-full bg-gray-800 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-emerald-500 w-full" />
                    </div>
                    <p className="text-[10px] text-gray-400 mt-2 leading-relaxed">Transitioned mesh grids into Selective Forwarding Units (LiveKit), resolved camera locks, optimized user gesture permissions, and purged workers caches.</p>
                  </div>

                  {/* Phase 14 */}
                  <div className="rounded-lg border border-gray-800 bg-[#161b22]/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Phase 14: Security Hardening</span>
                      <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold">100% DONE</span>
                    </div>
                    <div className="h-1.5 w-full bg-gray-800 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-emerald-500 w-full" />
                    </div>
                    <p className="text-[10px] text-gray-400 mt-2 leading-relaxed">Upstash sliding-window rate limiters, browser Web Crypto API E2EE chat client keys, and PostgreSQL vault access audit logging.</p>
                  </div>

                  {/* Phase 15 */}
                  <div className="rounded-lg border border-gray-800 bg-[#161b22]/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">Phase 15: Hybrid P2P & Caching</span>
                      <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-bold">100% DONE</span>
                    </div>
                    <div className="h-1.5 w-full bg-gray-800 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-emerald-500 w-full" />
                    </div>
                    <p className="text-[10px] text-gray-400 mt-2 leading-relaxed">WebRTC Data Channel direct transfers between online users, and IndexedDB local service caching for uncompressed raw photo assets.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DOC 2: ARCHITECTURE_VIDEO_SFU */}
          {selectedDoc === 'video_sfu' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center">
                  <Video size={18} className="text-blue-400 mr-2" /> Scalable Video Routing (SFU Architecture)
                </h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  Migrated from a high-CPU multi-peer P2P Mesh architecture into a Selective Forwarding Unit (SFU) like LiveKit, offloading routing streams to edge servers.
                </p>
              </div>

              {/* Interactive SFU Calculator & Grid Simulator */}
              <div className="rounded-xl border border-gray-800 bg-[#0d1117] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-3 sm:space-y-0">
                  <span className="text-xs font-bold text-gray-300 uppercase tracking-widest font-mono">Interactive Bandwidth Simulator</span>
                  
                  {/* Selector buttons */}
                  <div className="flex space-x-1.5 bg-[#161b22] p-1 rounded-lg border border-gray-800">
                    {[2, 5, 15, 30].map((num) => (
                      <button
                        key={num}
                        onClick={() => setSfuParticipants(num)}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded font-mono ${
                          sfuParticipants === num 
                            ? 'bg-blue-600 text-white shadow' 
                            : 'text-gray-400 hover:text-gray-200'
                        }`}
                      >
                        {num} Users
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interactive Data Table Comparison */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Mesh Box */}
                  <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4 space-y-2">
                    <span className="font-bold text-red-400 font-mono block">V3 P2P Mesh Network</span>
                    <div className="space-y-1 text-gray-300 font-mono text-[11px]">
                      <div>Outgoing Streams: <span className="text-white font-bold">{sfuParticipants - 1}</span></div>
                      <div>Incoming Streams: <span className="text-white font-bold">{sfuParticipants - 1}</span></div>
                      <div>Total Connections: <span className="text-red-400 font-bold">{sfuParticipants * (sfuParticipants - 1)}</span></div>
                    </div>
                    <div className="pt-2 text-[10px] text-red-300 font-mono">
                      ⚠️ {sfuParticipants >= 15 ? 'Critical Failure: Browser crashes under high CPU load.' : 'Severe load: Client devices throttle audio and freeze screens.'}
                    </div>
                  </div>

                  {/* SFU Box */}
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
                    <span className="font-bold text-emerald-400 font-mono block">V4 LiveKit SFU (Edge)</span>
                    <div className="space-y-1 text-gray-300 font-mono text-[11px]">
                      <div>Outgoing Streams: <span className="text-white font-bold">1</span></div>
                      <div>Incoming Streams: <span className="text-white font-bold">{sfuParticipants - 1}</span></div>
                      <div>Total Connections: <span className="text-emerald-400 font-bold">{sfuParticipants}</span></div>
                    </div>
                    <div className="pt-2 text-[10px] text-emerald-300 font-mono">
                      ✅ Simulcast optimization: reduces local client bandwidth requirements by 90%.
                    </div>
                  </div>
                </div>

                {/* Mock Grid Visualizer */}
                <div className="space-y-2">
                  <span className="text-[10px] text-gray-500 uppercase tracking-widest font-bold font-mono">Dynamic Layout Grid Preview ({sfuParticipants} Callers)</span>
                  
                  <div className="border border-gray-800 bg-black/40 rounded-lg p-4 min-h-[120px] flex items-center justify-center">
                    {sfuParticipants === 2 && (
                      <div className="w-full grid grid-cols-2 gap-2 h-20 select-none">
                        <div className="rounded bg-[#192130] flex items-center justify-center font-mono text-[10px] text-slate-300 border border-[#232c3d]">User A (Camera)</div>
                        <div className="rounded bg-[#121824] flex items-center justify-center font-mono text-[10px] text-slate-300 border border-[#232c3d]">User B (Camera)</div>
                      </div>
                    )}
                    {sfuParticipants === 5 && (
                      <div className="w-full grid grid-cols-3 gap-2 h-20 select-none">
                        <div className="rounded bg-[#192130] col-span-2 flex items-center justify-center font-mono text-[10px] text-slate-300 border border-[#232c3d]">Active Speaker (Full View)</div>
                        <div className="grid grid-rows-3 gap-1 h-full">
                          <div className="rounded bg-[#121824] flex items-center justify-center font-mono text-[9px] text-slate-400 border border-[#232c3d]">Peer 1</div>
                          <div className="rounded bg-[#121824] flex items-center justify-center font-mono text-[9px] text-slate-400 border border-[#232c3d]">Peer 2</div>
                          <div className="rounded bg-[#121824] flex items-center justify-center font-mono text-[9px] text-slate-400 border border-[#232c3d]">Peer 3</div>
                        </div>
                      </div>
                    )}
                    {sfuParticipants >= 15 && (
                      <div className="w-full flex flex-col space-y-2 select-none">
                        <div className="h-14 rounded bg-[#192130] flex items-center justify-center font-mono text-[10px] text-slate-300 border border-[#232c3d] px-2 text-center">Active Speaker Focus Screen (90% Width)</div>
                        <div className="h-7 flex gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                          {[1, 2, 3, 4, 5, 6].map((idx) => (
                            <div key={idx} className="w-12 rounded bg-[#121824] shrink-0 flex items-center justify-center font-mono text-[9px] text-slate-400 border border-[#232c3d]">Peer {idx}</div>
                          ))}
                          <div className="px-2 rounded bg-[#121824] shrink-0 flex items-center justify-center font-mono text-[9px] text-slate-400 border border-[#232c3d]">+{sfuParticipants - 7} more</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* DOC 3: ARCHITECTURE_BYOS */}
          {selectedDoc === 'byos' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                  <Database size={18} className="text-blue-400 shrink-0" /> Decoupled Storage Pipelines (BYOS Architecture)
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Connect V4 separates high-cost binary blob uploads from metadata. Users plug in Cloudflare R2 or AWS S3 keys so uncompressed media files stream directly to their private buckets.
                </p>
              </div>

              {/* Interactive Upload Step Visualizer */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">Server-Side Proxy Flow Simulator</span>
                  
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4].map((step) => (
                      <button
                        key={step}
                        onClick={() => setByosStep(step)}
                        className={`min-h-8 min-w-8 rounded-lg text-xs font-mono flex items-center justify-center transition-colors ${
                          byosStep === step 
                            ? 'bg-blue-600 text-white font-semibold' 
                            : 'bg-[var(--bg-elevated)] text-slate-400 hover:text-white'
                        }`}
                      >
                        {step}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interactive flow block drawing */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 border border-[var(--border-subtle)] bg-black/30 rounded-lg p-4 text-[11px] font-mono text-center">
                  
                  {/* Client block */}
                  <div className={`p-2.5 rounded-lg border transition-colors w-full sm:w-28 shrink-0 ${
                    byosStep === 1 
                      ? 'border-blue-500 bg-blue-500/15 text-white font-semibold' 
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-slate-400'
                  }`}>
                    Client Browser
                  </div>
                  
                  <ArrowRight size={14} className={`shrink-0 rotate-90 sm:rotate-0 ${byosStep === 2 ? 'text-blue-400' : 'text-slate-600'}`} />

                  {/* Next.js Server block */}
                  <div className={`p-2.5 rounded-lg border transition-colors w-full sm:w-36 shrink-0 flex items-center justify-center gap-1.5 ${
                    byosStep === 2 || byosStep === 3
                      ? 'border-blue-500 bg-blue-500/15 text-white font-semibold' 
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-slate-400'
                  }`}>
                    <Server size={12} className="shrink-0" /> Next.js API Proxy
                  </div>

                  <ArrowRight size={14} className={`shrink-0 rotate-90 sm:rotate-0 ${byosStep === 4 ? 'text-emerald-400' : 'text-slate-600'}`} />

                  {/* Bucket block */}
                  <div className={`p-2.5 rounded-lg border transition-colors w-full sm:w-28 shrink-0 ${
                    byosStep === 4
                      ? 'border-emerald-500 bg-emerald-500/15 text-white font-semibold' 
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-slate-400'
                  }`}>
                    Cloud S3 / R2
                  </div>

                </div>

                {/* Step Description card */}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-xs">
                  {byosStep === 1 && (
                    <div>
                      <span className="text-blue-400 font-semibold font-mono">Step 1: Compute Hash &amp; Initiate</span>
                      <p className="text-[var(--text-secondary)] mt-1">The React client calculates the file&apos;s SHA-256 hash locally. It posts metadata details to <code className="text-slate-200">/api/vault/upload-request</code> to confirm space quotas.</p>
                    </div>
                  )}
                  {byosStep === 2 && (
                    <div>
                      <span className="text-blue-400 font-semibold font-mono">Step 2: Authenticate &amp; Retrieve Credentials</span>
                      <p className="text-[var(--text-secondary)] mt-1">The server extracts session tokens, queries the encrypted database, and retrieves the user&apos;s active S3 bucket config (region, bucket, path).</p>
                    </div>
                  )}
                  {byosStep === 3 && (
                    <div>
                      <span className="text-blue-400 font-semibold font-mono">Step 3: Decrypt Secret Key in Server Memory</span>
                      <p className="text-[var(--text-secondary)] mt-1">Using server-side <code className="text-slate-200">AES-256</code> encryption, Next.js decrypts the S3 Secret Key in transient server memory. The key <strong className="text-white">never</strong> gets exposed or returned to the client browser.</p>
                    </div>
                  )}
                  {byosStep === 4 && (
                    <div>
                      <span className="text-emerald-400 font-semibold font-mono">Step 4: Stream Buffer &amp; Confirm Metadata</span>
                      <p className="text-[var(--text-secondary)] mt-1">Next.js streams the buffer chunk directly to the S3 bucket using S3 <code className="text-slate-200">PutObjectCommand</code>. On success, database links are inserted to finalize the cloud vault files.</p>
                    </div>
                  )}
                </div>

              </div>

              {/* SQL Code Block */}
              <div className="rounded-xl border border-gray-800 bg-[#0d1117] overflow-hidden">
                <div className="flex items-center justify-between border-b border-gray-800 px-4 py-2 bg-[#161b22]/60 select-none">
                  <span className="text-[10px] font-mono text-gray-400">storage_provider.sql</span>
                  <button
                    onClick={() => handleCopy(`CREATE TABLE storage_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  provider_type TEXT NOT NULL,
  bucket_name TEXT NOT NULL,
  region TEXT,
  endpoint_url TEXT,
  access_key_id TEXT NOT NULL,
  secret_key_encrypted BYTEA NOT NULL,
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);`)}
                    className="flex items-center space-x-1 text-[10px] font-bold text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                  >
                    {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copied ? 'Copied!' : 'Copy Schema'}</span>
                  </button>
                </div>
                <pre className="p-4 font-mono text-[10px] text-gray-400 overflow-x-auto leading-normal bg-black/35 select-all">
{`CREATE TABLE storage_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  provider_type TEXT NOT NULL, -- cloudflare_r2, aws_s3
  bucket_name TEXT NOT NULL,
  region TEXT,
  endpoint_url TEXT,
  access_key_id TEXT NOT NULL,
  secret_key_encrypted BYTEA NOT NULL, -- Encrypted at rest
  is_active BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);`}
                </pre>
              </div>
            </div>
          )}

          {/* DOC 4: PWA SERVICE WORKER CACHE INTERCEPTOR VISUALIZER */}
          {selectedDoc === 'pwa_interceptor' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-amber-300 tracking-tight flex items-center gap-2">
                  <Activity size={18} className="text-amber-400 shrink-0" /> PWA Service Worker Cache Interceptor Visualizer
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Test and understand how Connect&apos;s offline PWA engine intercepts fetch requests dynamically. Toggle network connectivity below and execute asset scans to see static caching versus dynamic API route fallback filters.
                </p>
              </div>

              {/* Console control panel */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">Gateway:</span>
                    
                    <button
                      onClick={() => {
                        setIsOnline(true);
                        setPwaLogs((prev) => [...prev, '🔌 [NETWORK] Gateway toggled to ONLINE mode. Network requests will fetch remote origin servers.']);
                      }}
                      className={`min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                        isOnline 
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' 
                          : 'bg-transparent text-slate-500 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <Wifi size={12} />
                      <span>ONLINE</span>
                    </button>

                    <button
                      onClick={() => {
                        setIsOnline(false);
                        setPwaLogs((prev) => [...prev, '🔌 [NETWORK] Gateway toggled to OFFLINE mode. Service worker will intercept and serve cache hits or custom offline bypass blocks.']);
                      }}
                      className={`min-h-8 flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                        !isOnline 
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30' 
                          : 'bg-transparent text-slate-500 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <WifiOff size={12} />
                      <span>OFFLINE</span>
                    </button>
                  </div>

                  <button
                    onClick={clearPwaLogs}
                    className="min-h-8 text-xs text-slate-400 hover:text-white font-mono underline transition-colors cursor-pointer"
                  >
                    Clear Log Stream
                  </button>
                </div>

                {/* Fetch action triggers */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    disabled={isPwaSimulating}
                    onClick={() => triggerPwaFetch('css')}
                    className="flex flex-col items-center justify-center p-3 rounded-lg border border-gray-800 bg-[#0d1117] hover:border-blue-500/40 text-center transition-all cursor-pointer"
                  >
                    <FileCode size={20} className="text-blue-400 mb-1.5" />
                    <span className="text-[10px] font-bold text-white">globals.css</span>
                    <span className="text-[8px] text-gray-500 font-mono mt-0.5">Static CSS File</span>
                  </button>

                  <button
                    disabled={isPwaSimulating}
                    onClick={() => triggerPwaFetch('manifest')}
                    className="flex flex-col items-center justify-center p-3 rounded-lg border border-gray-800 bg-[#0d1117] hover:border-purple-500/40 text-center transition-all cursor-pointer"
                  >
                    <Cpu size={20} className="text-purple-400 mb-1.5" />
                    <span className="text-[10px] font-bold text-white">manifest.json</span>
                    <span className="text-[8px] text-gray-500 font-mono mt-0.5">PWA Manifest</span>
                  </button>

                  <button
                    disabled={isPwaSimulating}
                    onClick={() => triggerPwaFetch('chat')}
                    className="flex flex-col items-center justify-center p-3 rounded-lg border border-gray-800 bg-[#0d1117] hover:border-emerald-500/40 text-center transition-all cursor-pointer"
                  >
                    <FileText size={20} className="text-emerald-400 mb-1.5" />
                    <span className="text-[10px] font-bold text-white">/api/chat/msg</span>
                    <span className="text-[8px] text-gray-500 font-mono mt-0.5">Dynamic Messages</span>
                  </button>

                  <button
                    disabled={isPwaSimulating}
                    onClick={() => triggerPwaFetch('auth')}
                    className="flex flex-col items-center justify-center p-3 rounded-lg border border-gray-800 bg-[#0d1117] hover:border-amber-500/40 text-center transition-all cursor-pointer"
                  >
                    <ShieldCheck size={20} className="text-amber-400 mb-1.5" />
                    <span className="text-[10px] font-bold text-white">/api/auth/token</span>
                    <span className="text-[8px] text-gray-500 font-mono mt-0.5">Dynamic Auth</span>
                  </button>
                </div>

                {/* Console Log Terminal */}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-black/50 overflow-hidden font-mono text-[11px] min-h-[180px] flex flex-col">
                  <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                    Service Worker Interceptor Log
                  </div>
                  <div className="p-3.5 space-y-1.5 max-h-[170px] overflow-y-auto custom-scrollbar">
                    {pwaLogs.map((log, idx) => (
                      <div 
                        key={idx} 
                        className={`leading-relaxed break-words ${
                          log.includes('served cached asset') || log.includes('Served from Cache') || log.includes('CACHE HIT') ? 'text-emerald-400 font-semibold' :
                          log.includes('Bypass block activated') || log.includes('served secure offline fallback') || log.includes('offline fallback') ? 'text-amber-400' :
                          log.includes('Fetch success') || log.includes('Origin Server') ? 'text-blue-400' :
                          log.includes('OFFLINE') ? 'text-rose-400 font-semibold' :
                          'text-slate-400'
                        }`}
                      >
                        {log}
                      </div>
                    ))}
                    {isPwaSimulating && (
                      <div className="text-blue-400 flex items-center gap-1.5 py-1">
                        <Loader2 size={12} className="animate-spin text-blue-500" />
                        <span>Worker pipeline scanning routes...</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DOC 5: INTERACTIVE TECH Q&A ACCORDION (SLEEK FAQ) */}
          {selectedDoc === 'faq' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-purple-300 tracking-tight flex items-center">
                  <HelpCircle size={18} className="text-purple-400 mr-2" /> Interactive Tech Q&A Accordion (Sleek FAQ)
                </h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  Deep technical inspection of the structural and security guidelines governing the Connect v4 engine. Click any card to expand details on decentralized infrastructure, security, and WebRTC protocols.
                </p>
              </div>

              {/* Accordion container */}
              <div className="space-y-3.5">
                {faqs.map((faq, idx) => {
                  const IconComp = faq.icon
                  const isOpen = openFaqIndex === idx

                  return (
                    <div 
                      key={idx}
                      className={`rounded-xl border transition-all duration-300 overflow-hidden ${
                        isOpen 
                          ? 'border-purple-500/40 bg-purple-500/[0.03] shadow-md' 
                          : 'border-gray-800 bg-[#0d1117]/60 hover:border-gray-700/80 hover:bg-[#161b22]/30'
                      }`}
                    >
                      {/* Accordion Header */}
                      <div 
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                        className="p-4 flex items-center justify-between cursor-pointer select-none transition-colors"
                      >
                        <div className="flex items-center space-x-3.5 mr-2">
                          <div className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 ${faq.color}`}>
                            <IconComp size={16} />
                          </div>
                          <span className={`text-xs sm:text-sm font-bold tracking-tight transition-colors ${
                            isOpen ? 'text-purple-300' : 'text-gray-200'
                          }`}>
                            {faq.q}
                          </span>
                        </div>
                        <div className="text-gray-500 hover:text-gray-300 shrink-0">
                          {isOpen ? (
                            <ChevronDown size={16} className="text-purple-400 rotate-180 transition-transform duration-300" />
                          ) : (
                            <ChevronRight size={16} className="transition-transform duration-300" />
                          )}
                        </div>
                      </div>

                      {/* Accordion Body with smooth expansion */}
                      {isOpen && (
                        <div className="px-4 pb-5 pt-1.5 border-t border-[var(--border-subtle)] animate-fade-in">
                          <p className="text-xs sm:text-[13px] text-gray-300 leading-relaxed font-normal">
                            {faq.a}
                          </p>
                          
                          {/* Rich metadata indicators */}
                          <div className="mt-3.5 pt-3.5 border-t border-gray-800/40 flex flex-wrap gap-2 text-[9px] font-mono text-gray-500 uppercase tracking-widest font-bold">
                            <span>Status: Verified</span>
                            <span>•</span>
                            <span>Target: V4 Core Engine</span>
                            <span>•</span>
                            <span>Spec: Phase 14 Ready</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* DOC 5.5: CRYPTO_VAULT_SANDBOX */}
          {selectedDoc === 'crypto_sandbox' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-rose-300 tracking-tight flex items-center">
                  <Key size={18} className="text-rose-400 mr-2" /> E2EE Zero-Knowledge Cryptographic Sandbox
                </h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  Connect Phase 14 specifications implement full End-to-End Encryption (E2EE) utilizing the browser's native Web Crypto API. Test PBKDF2 passphrase derivation, symmetric AES-GCM-256 key matching, and database storage audits.
                </p>
              </div>

              {/* Encryption controls card */}
              <div className="rounded-xl border border-gray-800 bg-[#161b22]/40 p-5 space-y-4">
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Left Controls */}
                  <div className="space-y-3.5">
                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest font-mono block mb-1">Passphrase (Secret Key Source):</label>
                      <input 
                        type="text"
                        value={cryptoPassphrase}
                        disabled={cryptoIsProcessing}
                        onChange={(e) => setCryptoPassphrase(e.target.value)}
                        className="w-full bg-[#0d1117] border border-gray-800 focus:border-blue-500 rounded px-3 py-2 text-xs font-mono text-white outline-none transition-colors"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest font-mono block mb-1">Plaintext Message payload:</label>
                      <textarea
                        rows={2}
                        value={cryptoPlaintext}
                        disabled={cryptoIsProcessing}
                        onChange={(e) => setCryptoPlaintext(e.target.value)}
                        className="w-full bg-[#0d1117] border border-gray-800 focus:border-blue-500 rounded px-3 py-2 text-xs font-mono text-white outline-none resize-none transition-colors"
                      />
                    </div>
                  </div>

                  {/* Right Cryptographic Nodes view */}
                  <div className="rounded-lg border border-gray-800 bg-[#0d1117]/60 p-4 space-y-2.5 text-xs font-mono">
                    <div className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Cryptographic Node Variables</div>
                    
                    <div className="space-y-2 text-[11px]">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Salt Value:</span>
                        <span className="text-sky-300 break-all">0x4fbc72d1a9e8837c</span>
                      </div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Algorithm:</span>
                        <span className="text-sky-300">AES-GCM-256 (PBKDF2)</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)] block mb-1">Symmetric derived key:</span>
                        <span className="text-emerald-400 text-[10px] break-all block p-2 bg-black/30 rounded border border-[var(--border-subtle)]">
                          {cryptoDerivedKey || 'NULL (Awaiting derivation...)'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)] block mb-1">Base64 Encrypted Ciphertext:</span>
                        <span className="text-rose-400 text-[10px] break-all block p-2 bg-black/30 rounded border border-[var(--border-subtle)]">
                          {cryptoCiphertext || 'NULL (Awaiting encryption...)'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Operations buttons bar */}
                <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--border-subtle)]">
                  <button
                    disabled={cryptoIsProcessing}
                    onClick={simulateKeyDerivation}
                    className="min-h-9 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/40 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    1. Derive AES Key
                  </button>

                  <button
                    disabled={cryptoIsProcessing || !cryptoDerivedKey}
                    onClick={simulateEncryption}
                    className="min-h-9 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900/40 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    2. Encrypt Payload
                  </button>

                  <button
                    disabled={cryptoIsProcessing || !cryptoCiphertext}
                    onClick={() => setCryptoDbAudited(!cryptoDbAudited)}
                    className={`min-h-9 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                      cryptoDbAudited 
                        ? 'bg-amber-600/15 text-amber-400 border-amber-500/30' 
                        : 'bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-slate-200 border-transparent'
                    }`}
                  >
                    {cryptoDbAudited ? '✓ Database Audited' : '3. Inspect Database'}
                  </button>

                  <button
                    disabled={cryptoIsProcessing || !cryptoCiphertext}
                    onClick={simulateDecryption}
                    className="min-h-9 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-sky-900/40 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    4. Decrypt Payload
                  </button>

                  <button
                    onClick={resetCryptoSandbox}
                    className="min-h-9 px-3 py-2 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer sm:ml-auto"
                  >
                    Reset Sandbox
                  </button>
                </div>

                {/* Database Row view drawer if active */}
                {cryptoDbAudited && (
                  <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.03] p-4 text-xs font-mono space-y-2.5 animate-fade-in">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-amber-400 font-semibold">
                      <span>PostgreSQL Decoupled Table Row (Intruder Audit)</span>
                      <span className="text-[10px] bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded uppercase">Encrypted at rest</span>
                    </div>
                    <div className="p-3 bg-black/45 rounded border border-[var(--border-subtle)] text-slate-300 leading-normal space-y-1.5 select-all">
                      <div><span className="text-blue-400">&quot;message_id&quot;:</span> &quot;msg-uuid-293810298&quot;</div>
                      <div><span className="text-blue-400">&quot;sender_id&quot;:</span> &quot;profile-uuid-881923&quot;</div>
                      <div><span className="text-blue-400">&quot;ciphertext_payload&quot;:</span> <span className="text-rose-400 font-semibold break-all">&quot;{cryptoCiphertext}&quot;</span></div>
                      <div><span className="text-blue-400">&quot;audit_status&quot;:</span> &quot;ZeroSecretsViolationCheck: Passed&quot;</div>
                    </div>
                    <div className="text-xs text-amber-300/90 leading-relaxed font-sans mt-1">
                      <strong className="text-amber-200">Security Auditor Report:</strong> As shown above, database administrators or intruders viewing the messages table only see random base64 ciphertext blocks. Because Connect holds zero passphrase logs on the server, it is <strong className="text-amber-200">mathematically impossible</strong> to decrypt the message without deriving the client passphrase PBKDF2 hash.
                    </div>
                  </div>
                )}

                {/* Simulated Cryptographic Console */}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-black/50 overflow-hidden font-mono text-[11px] min-h-[150px] flex flex-col">
                  <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                    Web Crypto API Process Stream
                  </div>
                  <div className="p-3.5 space-y-1.5 max-h-[140px] overflow-y-auto custom-scrollbar">
                    {cryptoConsole.map((log, idx) => (
                      <div 
                        key={idx} 
                        className={`leading-normal break-words ${
                          log.includes('AES-GCM-256 client-side') || log.includes('Derived symmetric') || log.includes('decrypted successfully') ? 'text-emerald-400 font-semibold' :
                          log.includes('🛑 [ERROR]') ? 'text-rose-400 font-semibold' :
                          log.includes('[SYSTEM]') ? 'text-slate-500' :
                          'text-slate-300'
                        }`}
                      >
                        {log}
                      </div>
                    ))}
                    {cryptoIsProcessing && (
                      <div className="text-blue-400 flex items-center gap-1.5 py-1">
                        <Loader2 size={12} className="animate-spin text-blue-500" />
                        <span>Applying browser Web Crypto APIs...</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Successful Decryption message card */}
                {cryptoDecryptedText && (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] p-4 text-xs space-y-2.5 animate-fade-in">
                    <div className="flex items-center text-emerald-400 font-semibold">
                      <ShieldCheck size={16} className="mr-2 shrink-0" /> Decrypted Client Plaintext
                    </div>
                    <div className="p-3 bg-black/35 rounded border border-[var(--border-subtle)] font-mono text-white text-xs select-all break-words">
                      &quot;{cryptoDecryptedText}&quot;
                    </div>
                    <div className="text-xs text-emerald-300/90 leading-normal">
                      <strong className="text-emerald-200">Verification Success:</strong> The decrypted text matches the original plaintext payload. PBKDF2 salt vectors and AES-GCM-256 authentication tag verified.
                    </div>
                  </div>
                )}

              </div>
            </div>
          )}

          {/* DOC 6: UI_UX_USER_FLOW */}
          {selectedDoc === 'user_flow' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center">
                  <Cpu size={18} className="text-blue-400 mr-2" /> Design Philosophy & Tokens
                </h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  Connect adheres strictly to the "Dark IDE" design philosophy: invoking engineering trust, hardware-accelerated fluid transitions, and progressive information disclosure.
                </p>
              </div>

              {/* Interactive Swatch Explorer */}
              <div className="space-y-3.5">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block font-mono">Interactive Design Tokens & Color Swatches (Click to Copy)</span>
                
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5">
                  <div 
                    onClick={() => handleCopy('#0d1117')}
                    className="rounded-lg border border-gray-800 bg-[#161b22] p-3 text-center cursor-pointer hover:border-gray-700 transition-all select-none"
                  >
                    <div className="h-8 rounded bg-[#0d1117] border border-gray-800 mb-2 shadow" />
                    <span className="text-xs font-bold text-white block">Deep Canvas</span>
                    <span className="text-[10px] font-mono text-gray-500">#0d1117</span>
                  </div>

                  <div 
                    onClick={() => handleCopy('#161b22')}
                    className="rounded-lg border border-gray-800 bg-[#161b22] p-3 text-center cursor-pointer hover:border-gray-700 transition-all select-none"
                  >
                    <div className="h-8 rounded bg-[#161b22] border border-gray-700 mb-2 shadow" />
                    <span className="text-xs font-bold text-white block">Surface Card</span>
                    <span className="text-[10px] font-mono text-gray-500">#161b22</span>
                  </div>

                  <div 
                    onClick={() => handleCopy('#34d399')}
                    className="rounded-lg border border-gray-800 bg-[#161b22] p-3 text-center cursor-pointer hover:border-gray-700 transition-all select-none"
                  >
                    <div className="h-8 rounded bg-emerald-500/20 border border-emerald-500/20 mb-2" />
                    <span className="text-xs font-bold text-white block">P2P Emerald</span>
                    <span className="text-[10px] font-mono text-emerald-400">#34d399</span>
                  </div>

                  <div 
                    onClick={() => handleCopy('#3b82f6')}
                    className="rounded-lg border border-gray-800 bg-[#161b22] p-3 text-center cursor-pointer hover:border-gray-700 transition-all select-none"
                  >
                    <div className="h-8 rounded bg-blue-600/20 border border-blue-500/20 mb-2 shadow" />
                    <span className="text-xs font-bold text-white block">Action Blue</span>
                    <span className="text-[10px] font-mono text-blue-400">#3b82f6</span>
                  </div>

                  <div 
                    onClick={() => handleCopy('#f59e0b')}
                    className="rounded-lg border border-gray-800 bg-[#161b22] p-3 text-center cursor-pointer hover:border-gray-700 transition-all select-none"
                  >
                    <div className="h-8 rounded bg-amber-500/20 border border-amber-500/20 mb-2 shadow" />
                    <span className="text-xs font-bold text-white block">Amber Warn</span>
                    <span className="text-[10px] font-mono text-amber-400">#f59e0b</span>
                  </div>

                  <div 
                    onClick={() => handleCopy('#f43f5e')}
                    className="rounded-lg border border-gray-800 bg-[#161b22] p-3 text-center cursor-pointer hover:border-gray-700 transition-all select-none"
                  >
                    <div className="h-8 rounded bg-rose-500/20 border border-rose-500/20 mb-2 shadow" />
                    <span className="text-xs font-bold text-white block">Rose Destructive</span>
                    <span className="text-[10px] font-mono text-rose-400">#f43f5e</span>
                  </div>
                </div>

                {copied && (
                  <div className="text-center text-xs font-mono text-emerald-400 font-semibold">
                    ✓ Hex color value copied to clipboard
                  </div>
                )}

                {/* Interactive Scales & Interactive Hover Blocks */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
                  <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider font-mono block">Design System Interactive Test Card</span>
                  <p className="text-xs text-[var(--text-secondary)]">Inspect Connect&apos;s Obsidian/Graphite button and surface states:</p>
                  
                  <div className="flex flex-wrap gap-3 pt-1.5">
                    <button className="min-h-9 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer">
                      Primary Action
                    </button>
                    <button className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-blue-500/40 hover:bg-[var(--bg-elevated)] px-4 py-2 text-xs font-mono text-slate-300 transition-colors cursor-pointer">
                      Surface Control
                    </button>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* DOC 7: SECURITY_COMPLIANCE */}
          {selectedDoc === 'security' && (
            <div className="space-y-5 animate-fade-in">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                  <ShieldCheck size={18} className="text-blue-400 shrink-0" /> Zero-Trust Security Specification
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  For Connect to serve enterprise pipelines, security is built directly into edge middleware and PostgreSQL database row filters.
                </p>
              </div>

              {/* Security Features */}
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs space-y-3">
                <span className="font-semibold text-emerald-400 font-mono block">Zero-Trust Infrastructure Metrics</span>
                <ul className="space-y-2 leading-relaxed text-slate-300">
                  <li><strong className="text-white">End-to-End Encryption (AES-GCM-256):</strong> Symmetric room session keys derived using browser Web Crypto APIs, storing only encrypted ciphers.</li>
                  <li><strong className="text-white">Upstash Rate Limiting:</strong> Global sliding-window limiters restricting excessive S3 downloads or LiveKit token creations inside Next.js route checks.</li>
                  <li><strong className="text-white">Audited Vault Access:</strong> Serves private signed URL previews only after confirming session membership, logging all vault operations server-side.</li>
                </ul>
              </div>

              {/* SQL Code Block */}
              <div className="rounded-xl border border-gray-800 bg-[#0d1117] overflow-hidden">
                <div className="flex items-center justify-between border-b border-gray-800 px-4 py-2 bg-[#161b22]/60 select-none">
                  <span className="text-[10px] font-mono text-gray-400">audit_logs.sql</span>
                  <button
                    onClick={() => handleCopy(`CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  user_id UUID REFERENCES profiles(id),
  target_id UUID,
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);`)}
                    className="flex items-center space-x-1 text-[10px] font-bold text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                  >
                    {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copied ? 'Copied!' : 'Copy Schema'}</span>
                  </button>
                </div>
                <pre className="p-4 font-mono text-[10px] text-gray-400 overflow-x-auto leading-normal bg-black/35 select-all">
{`CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL, -- FILE_DOWNLOAD, FILE_DELETE
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  target_id UUID, -- File or Vault ID
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);`}
                </pre>
              </div>

              {/* PostgreSQL RLS Policy Simulator Console */}
              <div className="rounded-xl border border-gray-800 bg-[#0d1117] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-2 sm:space-y-0">
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest font-mono block">Interactive Row-Level Security (RLS) Sandbox</span>
                    <p className="text-[11px] text-gray-500 font-mono">Test how Postgres handles data isolation policies by choosing a query role.</p>
                  </div>

                  {/* Selector */}
                  <div className="flex flex-wrap gap-1 bg-[var(--bg-surface)] p-1 rounded-lg border border-[var(--border-subtle)] shrink-0">
                    <button
                      onClick={() => setRlsRole('guest')}
                      className={`min-h-8 text-[10px] font-semibold px-2.5 py-1 rounded font-mono uppercase transition-colors cursor-pointer ${
                        rlsRole === 'guest' 
                          ? 'bg-rose-600 text-white' 
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Intruder / Guest
                    </button>
                    <button
                      onClick={() => setRlsRole('member')}
                      className={`min-h-8 text-[10px] font-semibold px-2.5 py-1 rounded font-mono uppercase transition-colors cursor-pointer ${
                        rlsRole === 'member' 
                          ? 'bg-emerald-600 text-white' 
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Channel Member
                    </button>
                  </div>
                </div>

                {/* Terminal Box */}
                <div className="rounded-lg border border-gray-800 bg-black/45 p-4 space-y-2.5 font-mono text-[10px] min-h-[165px] flex flex-col justify-between">
                  <div className="space-y-1.5 select-all">
                    {rlsConsole.map((log, idx) => (
                      <div 
                        key={idx} 
                        className={`leading-normal ${
                          log.includes('ACCESS DENIED') ? 'text-rose-400 font-bold' : 
                          log.includes('ACCESS GRANTED') ? 'text-emerald-400 font-bold' : 
                          'text-gray-400'
                        }`}
                      >
                        {log}
                      </div>
                    ))}
                    {rlsConsole.length === 0 && (
                      <div className="text-gray-600 select-none font-mono">// Console idle. Select a role above and execute policy audit.</div>
                    )}
                  </div>

                  <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-[var(--border-subtle)] select-none">
                    <span className="text-[10px] text-[var(--text-muted)]">PostgreSQL Console V15.4</span>
                    <button
                      onClick={simulateRlsQuery}
                      disabled={rlsRunning}
                      className="min-h-8 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900/40 text-[10px] font-semibold px-3 py-1.5 text-white transition-colors cursor-pointer"
                    >
                      {rlsRunning ? 'Auditing Policies...' : 'Execute RLS Audit'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>

      </div>

    </div>
  )
}
