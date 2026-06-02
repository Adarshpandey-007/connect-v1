'use client'

import { useState } from 'react'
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl h-[85vh] flex flex-col rounded-2xl border border-gray-800 bg-[#161b22]/95 backdrop-blur-xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Decorative background glows */}
        <div className="absolute -top-40 -left-40 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-40 -right-40 h-80 w-80 rounded-full bg-purple-500/10 blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-800 px-6 py-4 z-10 bg-[#161b22]/50 select-none">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400">
              <Globe className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white flex items-center">
                Connect <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">V4 Enterprise</span>
              </h2>
              <p className="text-xs text-gray-400">Zero-compromise communication & vault ecosystem</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="rounded-lg p-2 text-gray-400 hover:bg-gray-800 hover:text-white transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-gray-800 px-6 bg-[#161b22]/30 overflow-x-auto scrollbar-none z-10 select-none">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex items-center space-x-2 py-4 px-4 border-b-2 text-sm font-medium transition-all shrink-0 cursor-pointer ${
              activeTab === 'overview' 
                ? 'border-blue-500 text-blue-400' 
                : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-700'
            }`}
          >
            <Globe size={16} />
            <span>Platform Overview</span>
          </button>
          
          <button
            onClick={() => setActiveTab('tech')}
            className={`flex items-center space-x-2 py-4 px-4 border-b-2 text-sm font-medium transition-all shrink-0 cursor-pointer ${
              activeTab === 'tech' 
                ? 'border-blue-500 text-blue-400' 
                : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-700'
            }`}
          >
            <Cpu size={16} />
            <span>Architecture & Tech</span>
          </button>

          <button
            onClick={() => setActiveTab('creator')}
            className={`flex items-center space-x-2 py-4 px-4 border-b-2 text-sm font-medium transition-all shrink-0 cursor-pointer ${
              activeTab === 'creator' 
                ? 'border-blue-500 text-blue-400' 
                : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-700'
            }`}
          >
            <User size={16} />
            <span>About The Creator</span>
          </button>

          <button
            onClick={() => setActiveTab('docs')}
            className={`flex items-center space-x-2 py-4 px-4 border-b-2 text-sm font-medium transition-all shrink-0 cursor-pointer ${
              activeTab === 'docs' 
                ? 'border-blue-500 text-blue-400' 
                : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-700'
            }`}
          >
            <FileText size={16} />
            <span>📖 Tech Docs</span>
          </button>
        </div>

        {/* Scrollable Content Pane */}
        <div className="flex-1 overflow-y-auto p-6 z-10 bg-[#0d1117]/30">
          {activeTab === 'overview' && <TourOverview />}
          {activeTab === 'tech' && <TourTech />}
          {activeTab === 'creator' && <TourCreator />}
          {activeTab === 'docs' && <TourDocs />}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-800 px-6 py-4 bg-[#161b22]/50 flex justify-between items-center z-10 select-none">
          <span className="text-[10px] text-gray-500 font-mono">Build Version 4.13.0</span>
          <button 
            onClick={onClose}
            className="flex items-center space-x-2 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 border border-blue-500/20 px-4 py-2 text-xs font-semibold text-blue-400 transition-colors cursor-pointer"
          >
            <span>Close & Return to Login</span>
          </button>
        </div>

      </div>
    </div>
  )
}
