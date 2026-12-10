'use client'

import { useState, useEffect } from 'react'
import { X, Globe, Cpu, User, FileText } from 'lucide-react'
import TourOverview from './tour/TourOverview'
import TourTech from './tour/TourTech'
import TourCreator from './tour/TourCreator'
import TourDocs from './tour/TourDocs'

interface PlatformTourProps {
  onClose: () => void
}

type TabType = 'overview' | 'tech' | 'creator' | 'docs'

export default function PlatformTour({ onClose }: PlatformTourProps) {
  const [activeTab, setActiveTab] = useState<TabType>('overview')

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="platform-tour-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl h-[92dvh] sm:h-[86dvh] flex flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden animate-scale-up"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 sm:px-6 py-3.5 bg-[var(--bg-surface)] select-none shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Globe className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="platform-tour-title" className="text-base sm:text-lg font-bold tracking-tight text-white">
                  Connect
                </h2>
                <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  V4 Enterprise
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] truncate">Zero-distraction communication &amp; vault ecosystem</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close platform tour"
            className="min-h-10 min-w-10 shrink-0 flex items-center justify-center rounded-xl text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-white transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-[var(--border-subtle)] px-3 sm:px-6 bg-[var(--bg-canvas)]/40 overflow-x-auto scrollbar-none select-none shrink-0">
          <button
            onClick={() => setActiveTab('overview')}
            className={`min-h-11 flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${activeTab === 'overview'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
          >
            <Globe size={15} />
            <span>Platform Overview</span>
          </button>

          <button
            onClick={() => setActiveTab('tech')}
            className={`min-h-11 flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${activeTab === 'tech'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
          >
            <Cpu size={15} />
            <span>Architecture &amp; Tech</span>
          </button>

          <button
            onClick={() => setActiveTab('creator')}
            className={`min-h-11 flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${activeTab === 'creator'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
          >
            <User size={15} />
            <span>About The Creator</span>
          </button>

          <button
            onClick={() => setActiveTab('docs')}
            className={`min-h-11 flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${activeTab === 'docs'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
          >
            <FileText size={15} />
            <span>Tech Docs</span>
          </button>
        </div>

        {/* Scrollable Content Pane */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 bg-[var(--bg-canvas)]">
          {activeTab === 'overview' && <TourOverview />}
          {activeTab === 'tech' && <TourTech />}
          {activeTab === 'creator' && <TourCreator />}
          {activeTab === 'docs' && <TourDocs />}
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--border-subtle)] px-4 sm:px-6 py-3 bg-[var(--bg-surface)] flex justify-between items-center gap-3 select-none shrink-0 pb-safe">
          <span className="text-xs text-[var(--text-muted)] font-mono">Build v4.15.0</span>
          <button
            onClick={onClose}
            className="min-h-10 flex items-center rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/25 px-4 py-2 text-xs font-semibold text-blue-400 transition-colors cursor-pointer"
          >
            Close &amp; Return to Login
          </button>
        </div>
      </div>
    </div>
  )
}
