'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  Users, Eye, HardDrive, Activity, ArrowLeft,
  RefreshCw, Clock, Globe, Database, Radio,
  Server, UserPlus, TrendingUp, MessageSquare,
  Link2, Sun, Moon, ChevronRight
} from 'lucide-react'

interface StatsData {
  users: { total: number; new24h: number; new7d: number }
  platform: { totalGroups: number; totalConversations: number; totalConnections: number }
  storage: { totalFiles: number; totalBytes: number; totalProviders: number; quotaBytes: number }
  visitors: { totalPageViews: number; uniqueToday: number; recent: VisitorLog[] }
  recentSignups: RecentSignup[]
}

interface VisitorLog {
  id: string
  ip_address: string
  user_agent: string
  path: string
  user_id: string | null
  created_at: string
}

interface RecentSignup {
  id: string
  email: string
  display_name: string | null
  avatar_url: string | null
  created_at: string
}

interface HealthCheck {
  service: string
  status: 'operational' | 'degraded' | 'offline'
  latencyMs: number | null
  detail: string
}

interface HealthData {
  status: string
  checks: HealthCheck[]
  timestamp: string
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function parseBrowser(ua: string): string {
  if (!ua) return 'Unknown'
  if (ua.includes('Firefox')) return 'Firefox'
  if (ua.includes('Edg/')) return 'Edge'
  if (ua.includes('Chrome')) return 'Chrome'
  if (ua.includes('Safari')) return 'Safari'
  if (ua.includes('Opera') || ua.includes('OPR')) return 'Opera'
  return 'Other'
}

export default function AdminDashboard({ currentUser }: { currentUser: { id: string; email: string } }) {
  const [stats, setStats] = useState<StatsData | null>(null)
  const [health, setHealth] = useState<HealthData | null>(null)
  const [loading, setLoading] = useState(true)
  const [healthLoading, setHealthLoading] = useState(true)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const router = useRouter()

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/stats')
      if (res.ok) {
        const data = await res.json()
        setStats(data)
      }
    } catch (err) {
      console.error('[Admin] Stats fetch failed:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchHealth = useCallback(async () => {
    setHealthLoading(true)
    try {
      const res = await fetch('/api/admin/health')
      if (res.ok) {
        const data = await res.json()
        setHealth(data)
      }
    } catch (err) {
      console.error('[Admin] Health fetch failed:', err)
    } finally {
      setHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStats()
    fetchHealth()
  }, [fetchStats, fetchHealth])

  const handleRefresh = () => {
    setLoading(true)
    setHealthLoading(true)
    fetchStats()
    fetchHealth()
  }

  // Theme classes
  const isDark = theme === 'dark'
  const bg = isDark ? 'bg-[#0c0c0e]' : 'bg-[#f7f6f3]'
  const cardBg = isDark ? 'bg-[#18181b]' : 'bg-white'
  const cardBorder = isDark ? 'border-[#27272a]' : 'border-[#e8e5e0]'
  const textPrimary = isDark ? 'text-[#fafafa]' : 'text-[#1a1a1a]'
  const textSecondary = isDark ? 'text-[#a1a1aa]' : 'text-[#6b6b6b]'
  const textMuted = isDark ? 'text-[#52525b]' : 'text-[#a3a3a3]'
  const headerBg = isDark ? 'bg-[#0c0c0e]/80' : 'bg-[#f7f6f3]/80'
  const hoverBg = isDark ? 'hover:bg-[#27272a]' : 'hover:bg-[#f0eeeb]'
  const divider = isDark ? 'border-[#27272a]' : 'border-[#e8e5e0]'
  const badgeBg = isDark ? 'bg-[#27272a]' : 'bg-[#eeece8]'

  const storagePercent = stats
    ? Math.min((stats.storage.totalBytes / stats.storage.quotaBytes) * 100, 100)
    : 0

  return (
    <div className={`min-h-screen ${bg} transition-colors duration-300`} role="application" aria-label="Admin Dashboard">
      {/* Header */}
      <header className={`sticky top-0 z-40 ${headerBg} backdrop-blur-xl border-b ${divider} transition-colors duration-300`} role="banner">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push('/')}
              className={`p-1 rounded-lg ${textSecondary} hover:${textPrimary} transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400`}
              aria-label="Back to Connect dashboard"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
            <div>
              <h1 className={`text-lg font-semibold tracking-tight ${textPrimary}`}>
                Administration
              </h1>
              <p className={`text-xs ${textMuted} font-mono`} aria-label="Logged in as">
                {currentUser.email}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3" role="toolbar" aria-label="Dashboard controls">
            <button
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className={`p-2 rounded-lg ${cardBg} border ${cardBorder} ${textSecondary} hover:${textPrimary} transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400`}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={!isDark}
            >
              {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </button>
            <button
              onClick={handleRefresh}
              disabled={loading}
              className={`p-2 rounded-lg ${cardBg} border ${cardBorder} ${textSecondary} hover:${textPrimary} transition-all duration-200 ${loading ? 'animate-spin' : ''} focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400`}
              aria-label={loading ? 'Refreshing data' : 'Refresh dashboard data'}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8" aria-label="Dashboard content">
        {loading && !stats ? (
          <div className="flex items-center justify-center py-32" role="status" aria-live="polite">
            <div className={`flex flex-col items-center gap-4 ${textSecondary}`}>
              <RefreshCw size={24} className="animate-spin" aria-hidden="true" />
              <p className="text-sm font-medium">Loading dashboard...</p>
            </div>
          </div>
        ) : stats ? (
          <div className="space-y-8">
            {/* Metric Cards */}
            <section aria-label="Key metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Total Accounts"
                value={stats.users.total.toLocaleString()}
                sub={`+${stats.users.new7d} this week`}
                icon={<Users size={18} aria-hidden="true" />}
                accentClass={isDark ? 'text-amber-400' : 'text-amber-600'}
                accentBg={isDark ? 'bg-amber-400/10' : 'bg-amber-50'}
                cardBg={cardBg}
                cardBorder={cardBorder}
                textPrimary={textPrimary}
                textSecondary={textSecondary}
              />
              <MetricCard
                label="Visitors Today"
                value={stats.visitors.uniqueToday.toLocaleString()}
                sub={`${stats.visitors.totalPageViews.toLocaleString()} total views`}
                icon={<Eye size={18} aria-hidden="true" />}
                accentClass={isDark ? 'text-teal-400' : 'text-teal-600'}
                accentBg={isDark ? 'bg-teal-400/10' : 'bg-teal-50'}
                cardBg={cardBg}
                cardBorder={cardBorder}
                textPrimary={textPrimary}
                textSecondary={textSecondary}
              />
              <MetricCard
                label="Vault Storage"
                value={formatBytes(stats.storage.totalBytes)}
                sub={`${stats.storage.totalFiles} files stored`}
                icon={<HardDrive size={18} aria-hidden="true" />}
                accentClass={isDark ? 'text-rose-400' : 'text-rose-600'}
                accentBg={isDark ? 'bg-rose-400/10' : 'bg-rose-50'}
                cardBg={cardBg}
                cardBorder={cardBorder}
                textPrimary={textPrimary}
                textSecondary={textSecondary}
              />
              <MetricCard
                label="Connections"
                value={stats.platform.totalConnections.toLocaleString()}
                sub={`${stats.platform.totalGroups} groups active`}
                icon={<Link2 size={18} aria-hidden="true" />}
                accentClass={isDark ? 'text-violet-400' : 'text-violet-600'}
                accentBg={isDark ? 'bg-violet-400/10' : 'bg-violet-50'}
                cardBg={cardBg}
                cardBorder={cardBorder}
                textPrimary={textPrimary}
                textSecondary={textSecondary}
              />
            </section>

            {/* Two Column Layout */}
            <div className="grid lg:grid-cols-5 gap-6">
              {/* System Health - Left Column */}
              <section aria-label="System health" className={`lg:col-span-2 rounded-2xl border ${cardBorder} ${cardBg} overflow-hidden transition-colors duration-300`}>
                <div className={`px-5 py-4 border-b ${divider} flex items-center justify-between`}>
                  <div className="flex items-center gap-2.5">
                    <Activity size={16} className={isDark ? 'text-emerald-400' : 'text-emerald-600'} aria-hidden="true" />
                    <h2 className={`text-sm font-semibold ${textPrimary}`}>System Health</h2>
                  </div>
                  {health && (
                    <span role="status" aria-live="polite" className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                      health.status === 'operational'
                        ? isDark ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-700'
                        : isDark ? 'bg-amber-400/10 text-amber-400' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {health.status === 'operational' ? 'All Systems Go' : 'Degraded'}
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-1">
                  {healthLoading && !health ? (
                    <div className={`flex items-center justify-center py-8 ${textMuted}`}>
                      <RefreshCw size={16} className="animate-spin" />
                    </div>
                  ) : health?.checks.map((check, i) => (
                    <div
                      key={i}
                      className={`flex items-center justify-between px-3 py-3 rounded-xl ${hoverBg} transition-colors group`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full ${
                          check.status === 'operational' ? 'bg-emerald-400' :
                          check.status === 'degraded' ? 'bg-amber-400' : 'bg-red-400'
                        }`} role="img" aria-label={`Status: ${check.status}`} />
                        <div>
                          <p className={`text-sm font-medium ${textPrimary}`}>{check.service}</p>
                          <p className={`text-[11px] ${textMuted} font-mono`}>{check.detail}</p>
                        </div>
                      </div>
                      {check.latencyMs !== null && (
                        <span className={`text-[11px] font-mono tabular-nums ${textMuted}`}>
                          {check.latencyMs}ms
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Storage Gauge */}
                <div className={`mx-4 mb-4 p-4 rounded-xl border ${divider}`}>
                  <div className="flex items-center justify-between mb-3">
                    <span id="storage-label" className={`text-xs font-medium ${textSecondary}`}>Storage Capacity</span>
                    <span className={`text-[11px] font-mono ${textMuted}`}>
                      {formatBytes(stats.storage.totalBytes)} / {formatBytes(stats.storage.quotaBytes)}
                    </span>
                  </div>
                  <div className={`h-2 rounded-full ${isDark ? 'bg-[#27272a]' : 'bg-[#e8e5e0]'} overflow-hidden`} role="progressbar" aria-valuenow={Math.round(storagePercent)} aria-valuemin={0} aria-valuemax={100} aria-labelledby="storage-label">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ease-out ${
                        storagePercent > 90
                          ? 'bg-red-400'
                          : storagePercent > 70
                            ? 'bg-amber-400'
                            : isDark ? 'bg-teal-400' : 'bg-teal-500'
                      }`}
                      style={{ width: `${Math.max(storagePercent, 1)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <span className={`text-[10px] ${textMuted}`}>
                      {stats.storage.totalProviders} BYOS provider{stats.storage.totalProviders !== 1 ? 's' : ''} linked
                    </span>
                    <span className={`text-[10px] font-mono ${textMuted}`}>
                      {storagePercent.toFixed(1)}%
                    </span>
                  </div>
                </div>
              </section>

              {/* Recent Visitors - Right Column */}
              <section aria-label="Recent traffic" className={`lg:col-span-3 rounded-2xl border ${cardBorder} ${cardBg} overflow-hidden transition-colors duration-300`}>
                <div className={`px-5 py-4 border-b ${divider} flex items-center justify-between`}>
                  <div className="flex items-center gap-2.5">
                    <Globe size={16} className={isDark ? 'text-teal-400' : 'text-teal-600'} aria-hidden="true" />
                    <h2 className={`text-sm font-semibold ${textPrimary}`}>Recent Traffic</h2>
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${badgeBg} ${textMuted}`} aria-hidden="true">
                    Live
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full" aria-label="Visitor traffic log">
                    <thead>
                      <tr className={`border-b ${divider}`}>
                        <th scope="col" className={`text-left text-[10px] font-medium uppercase tracking-wider ${textMuted} px-5 py-3`}>Path</th>
                        <th scope="col" className={`text-left text-[10px] font-medium uppercase tracking-wider ${textMuted} px-5 py-3 hidden sm:table-cell`}>Browser</th>
                        <th scope="col" className={`text-left text-[10px] font-medium uppercase tracking-wider ${textMuted} px-5 py-3 hidden md:table-cell`}>IP</th>
                        <th scope="col" className={`text-right text-[10px] font-medium uppercase tracking-wider ${textMuted} px-5 py-3`}>When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.visitors.recent.length === 0 ? (
                        <tr>
                          <td colSpan={4} className={`px-5 py-12 text-center text-sm ${textMuted}`}>
                            No visitor data recorded yet
                          </td>
                        </tr>
                      ) : (
                        stats.visitors.recent.map((v) => (
                          <tr key={v.id} className={`border-b ${divider} last:border-0 ${hoverBg} transition-colors`}>
                            <td className={`px-5 py-3`}>
                              <span className={`text-sm font-mono ${textPrimary}`}>{v.path}</span>
                              {v.user_id && (
                                <span className={`ml-2 text-[9px] font-medium px-1.5 py-0.5 rounded ${
                                  isDark ? 'bg-violet-400/10 text-violet-400' : 'bg-violet-50 text-violet-600'
                                }`}>AUTH</span>
                              )}
                            </td>
                            <td className={`px-5 py-3 hidden sm:table-cell`}>
                              <span className={`text-xs ${textSecondary}`}>{parseBrowser(v.user_agent)}</span>
                            </td>
                            <td className={`px-5 py-3 hidden md:table-cell`}>
                              <span className={`text-xs font-mono ${textMuted}`}>{v.ip_address}</span>
                            </td>
                            <td className={`px-5 py-3 text-right`}>
                              <span className={`text-xs ${textMuted}`}>{timeAgo(v.created_at)}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Recent Sign-ups */}
            <div className={`rounded-2xl border ${cardBorder} ${cardBg} overflow-hidden transition-colors duration-300`}>
              <div className={`px-5 py-4 border-b ${divider} flex items-center justify-between`}>
                <div className="flex items-center gap-2.5">
                  <UserPlus size={16} className={isDark ? 'text-amber-400' : 'text-amber-600'} />
                  <h2 className={`text-sm font-semibold ${textPrimary}`}>Recent Sign-ups</h2>
                </div>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${badgeBg} ${textMuted}`}>
                  +{stats.users.new24h} today
                </span>
              </div>
              <div className="p-4">
                {stats.recentSignups.length === 0 ? (
                  <p className={`text-center text-sm py-8 ${textMuted}`}>No sign-ups recorded</p>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {stats.recentSignups.map((signup) => (
                      <div
                        key={signup.id}
                        className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${cardBorder} ${hoverBg} transition-colors`}
                      >
                        <div className={`h-9 w-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${
                          isDark ? 'bg-[#27272a] text-[#a1a1aa]' : 'bg-[#eeece8] text-[#6b6b6b]'
                        }`}>
                          {signup.avatar_url ? (
                            <img src={signup.avatar_url} alt="" className="h-full w-full rounded-full object-cover" />
                          ) : (
                            signup.email[0].toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={`text-sm font-medium truncate ${textPrimary}`}>
                            {signup.display_name || signup.email.split('@')[0]}
                          </p>
                          <p className={`text-[10px] font-mono ${textMuted}`}>
                            {timeAgo(signup.created_at)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Platform Summary Row */}
            <div className="grid grid-cols-3 gap-4">
              <div className={`rounded-2xl border ${cardBorder} ${cardBg} p-5 transition-colors duration-300`}>
                <div className="flex items-center gap-2.5 mb-3">
                  <MessageSquare size={14} className={textMuted} />
                  <span className={`text-xs font-medium ${textSecondary}`}>Chat Rooms</span>
                </div>
                <p className={`text-2xl font-semibold tabular-nums tracking-tight ${textPrimary}`}>
                  {stats.platform.totalConversations.toLocaleString()}
                </p>
              </div>
              <div className={`rounded-2xl border ${cardBorder} ${cardBg} p-5 transition-colors duration-300`}>
                <div className="flex items-center gap-2.5 mb-3">
                  <Users size={14} className={textMuted} />
                  <span className={`text-xs font-medium ${textSecondary}`}>Groups</span>
                </div>
                <p className={`text-2xl font-semibold tabular-nums tracking-tight ${textPrimary}`}>
                  {stats.platform.totalGroups.toLocaleString()}
                </p>
              </div>
              <div className={`rounded-2xl border ${cardBorder} ${cardBg} p-5 transition-colors duration-300`}>
                <div className="flex items-center gap-2.5 mb-3">
                  <TrendingUp size={14} className={textMuted} />
                  <span className={`text-xs font-medium ${textSecondary}`}>New This Week</span>
                </div>
                <p className={`text-2xl font-semibold tabular-nums tracking-tight ${textPrimary}`}>
                  +{stats.users.new7d.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className={`flex items-center justify-center py-32 ${textSecondary}`}>
            <p className="text-sm">Failed to load dashboard data. Please try refreshing.</p>
          </div>
        )}
      </main>
    </div>
  )
}

/* ─── Metric Card Sub-Component ─── */

function MetricCard({
  label, value, sub, icon, accentClass, accentBg, cardBg, cardBorder, textPrimary, textSecondary
}: {
  label: string
  value: string
  sub: string
  icon: React.ReactNode
  accentClass: string
  accentBg: string
  cardBg: string
  cardBorder: string
  textPrimary: string
  textSecondary: string
}) {
  return (
    <div className={`rounded-2xl border ${cardBorder} ${cardBg} p-5 transition-colors duration-300`}>
      <div className="flex items-center justify-between mb-4">
        <span className={`text-xs font-medium ${textSecondary}`}>{label}</span>
        <div className={`p-2 rounded-xl ${accentBg}`}>
          <span className={accentClass}>{icon}</span>
        </div>
      </div>
      <p className={`text-2xl font-semibold tabular-nums tracking-tight ${textPrimary}`}>
        {value}
      </p>
      <p className={`text-[11px] mt-1 ${textSecondary}`}>{sub}</p>
    </div>
  )
}
