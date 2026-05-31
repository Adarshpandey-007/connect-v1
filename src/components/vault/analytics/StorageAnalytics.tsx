'use client'

import { useState, useEffect } from 'react'
import { HardDrive, Loader2, Sparkles, PieChart, Info, ShieldAlert } from 'lucide-react'
import DonutChart from './DonutChart'
import StorageProgressBar from './StorageProgressBar'
import SmartCleanup from './SmartCleanup'

interface StorageAnalyticsProps {
  currentUser: { id: string; email: string }
  vaultId: string
}

export default function StorageAnalytics({ currentUser, vaultId }: StorageAnalyticsProps) {
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<any>(null)
  
  useEffect(() => {
    fetchStats()
  }, [vaultId])

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/vault/storage-stats')
      if (res.ok) {
        const data = await res.json()
        setStats(data)
      }
    } catch (err) {
      console.error('Error fetching storage stats:', err)
    } finally {
      setLoading(false)
    }
  }

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  const CATEGORY_COLORS: Record<string, string> = {
    Photos:    'bg-blue-500',
    Videos:    'bg-purple-500',
    Documents: 'bg-emerald-500',
    Other:     'bg-gray-500',
  }

  const getDonutSegments = () => {
    if (!stats || !stats.breakdown) return []
    const colors: Record<string, string> = {
      Photos:    '#3B82F6',
      Videos:    '#8B5CF6',
      Documents: '#10B981',
      Other:     '#6B7280',
    }
    return stats.breakdown.map((item: any) => ({
      category: item.category,
      bytes: item.bytes,
      color: colors[item.category] || '#6B7280'
    }))
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-4">
        <Loader2 className="animate-spin text-blue-500" size={32} />
        <p className="text-xs text-gray-400">Loading Storage intelligence...</p>
      </div>
    )
  }

  const isBYOSActive = stats?.providers?.some((p: any) => p.is_active)
  const activeProvider = stats?.providers?.find((p: any) => p.is_active)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-20">
      
      {/* Chart and Quota breakdown - 5 columns */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl flex flex-col items-center justify-center space-y-6">
          <h3 className="text-sm font-semibold text-white tracking-tight self-start flex items-center gap-1.5">
            <PieChart size={16} className="text-blue-500" />
            Storage Breakdown
          </h3>
          
          <DonutChart 
            segments={getDonutSegments()} 
            totalBytes={stats?.totalBytes || 0} 
            size={220}
            strokeWidth={20}
          />

          <div className="w-full pt-4 border-t border-gray-800/60">
            <StorageProgressBar 
              usedBytes={stats?.totalBytes || 0} 
              quotaBytes={isBYOSActive ? Infinity : (stats?.defaultQuotaBytes || 10 * 1024 * 1024 * 1024)} 
            />
          </div>
        </div>

        {/* Quota Provider Info card */}
        <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-5 shadow-xl space-y-3.5">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Active Storage Target</h3>
          <div className="bg-[#0d1117] border border-gray-800 p-4 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`h-9 w-9 rounded-lg flex items-center justify-center font-bold text-xs uppercase ${
                isBYOSActive 
                  ? 'bg-emerald-950/20 text-emerald-400 border border-emerald-500/20' 
                  : 'bg-blue-950/20 text-blue-400 border border-blue-500/20'
              }`}>
                {isBYOSActive ? 'BYOS' : 'SBAAS'}
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">
                  {isBYOSActive ? 'Bring Your Own Storage' : 'Default Supabase Storage'}
                </h4>
                <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                  {isBYOSActive ? activeProvider.bucket_name : 'connect-default-vault'}
                </p>
              </div>
            </div>
            {isBYOSActive ? (
              <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 border border-emerald-500/20 rounded flex items-center gap-1">
                <Sparkles size={10} /> Unlimited
              </span>
            ) : (
              <span className="text-[10px] text-blue-400 font-semibold bg-blue-500/10 px-2 py-0.5 border border-blue-500/20 rounded">
                10 GB Quota
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Category breakdown details list & Smart Cleanup - 7 columns */}
      <div className="lg:col-span-7 space-y-6">
        
        {/* Category List */}
        <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl space-y-4">
          <h3 className="text-sm font-semibold text-white tracking-tight flex items-center gap-1.5">
            <Info size={16} className="text-blue-500" />
            File Distribution
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {stats?.breakdown?.map((item: any) => (
              <div key={item.category} className="flex items-center justify-between p-4 bg-[#0d1117] border border-gray-800/60 rounded-xl hover:border-gray-700 transition">
                <div className="flex items-center gap-3">
                  <div className={`h-2.5 w-2.5 rounded-full ${CATEGORY_COLORS[item.category] || 'bg-gray-500'}`} />
                  <div>
                    <h4 className="text-xs font-semibold text-white">{item.category}</h4>
                    <p className="text-[10px] text-gray-500 mt-0.5">{item.count} files</p>
                  </div>
                </div>
                <span className="text-xs font-mono font-semibold text-gray-300">
                  {formatBytes(item.bytes)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Smart Clean-up toolkit */}
        <SmartCleanup 
          currentUser={currentUser} 
          vaultId={vaultId} 
          onCleanupComplete={fetchStats} 
        />

      </div>

    </div>
  )
}
