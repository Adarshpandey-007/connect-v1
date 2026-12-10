'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  Users, Eye, HardDrive, Activity, ArrowLeft,
  RefreshCw, Globe, UserPlus, TrendingUp,
  MessageSquare, Link2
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

  const storagePercent = stats
    ? Math.min((stats.storage.totalBytes / stats.storage.quotaBytes) * 100, 100)
    : 0

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] pb-safe" aria-label="Admin Dashboard">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              onClick={() => router.push('/')}
              className="min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shrink-0"
              aria-label="Back to Connect dashboard"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--text-primary)] truncate">
                Administration
              </h1>
              <p className="text-xs text-[var(--text-secondary)] font-mono truncate" aria-label="Logged in as">
                {currentUser.email}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0" role="toolbar" aria-label="Dashboard controls">
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="min-h-10 min-w-10 flex items-center justify-center gap-2 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-slate-300 hover:text-white hover:bg-[#232c3d] transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={loading ? 'Refreshing data' : 'Refresh dashboard data'}
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              <span className="hidden sm:inline text-xs font-medium">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8" aria-label="Dashboard content">
        {loading && !stats ? (
          <div className="flex items-center justify-center py-32" role="status" aria-live="polite">
            <div className="flex flex-col items-center gap-4 text-[var(--text-secondary)]">
              <RefreshCw size={24} className="animate-spin text-blue-400" aria-hidden="true" />
              <p className="text-sm font-medium">Loading dashboard...</p>
            </div>
          </div>
        ) : stats ? (
          <div className="space-y-6">
            {/* Metric Cards */}
            <section aria-label="Key metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Total Accounts"
                value={stats.users.total.toLocaleString()}
                sub={`+${stats.users.new7d} this week`}
                icon={<Users size={18} aria-hidden="true" />}
                accentClass="text-blue-400"
                accentBg="bg-blue-500/10 border border-blue-500/20"
              />
              <MetricCard
                label="Visitors Today"
                value={stats.visitors.uniqueToday.toLocaleString()}
                sub={`${stats.visitors.totalPageViews.toLocaleString()} total views`}
                icon={<Eye size={18} aria-hidden="true" />}
                accentClass="text-emerald-400"
                accentBg="bg-emerald-500/10 border border-emerald-500/20"
              />
              <MetricCard
                label="Vault Storage"
                value={formatBytes(stats.storage.totalBytes)}
                sub={`${stats.storage.totalFiles} files stored`}
                icon={<HardDrive size={18} aria-hidden="true" />}
                accentClass="text-amber-400"
                accentBg="bg-amber-500/10 border border-amber-500/20"
              />
              <MetricCard
                label="Connections"
                value={stats.platform.totalConnections.toLocaleString()}
                sub={`${stats.platform.totalGroups} groups active`}
                icon={<Link2 size={18} aria-hidden="true" />}
                accentClass="text-sky-400"
                accentBg="bg-sky-500/10 border border-sky-500/20"
              />
            </section>

            {/* Two Column Layout */}
            <div className="grid lg:grid-cols-5 gap-6">
              {/* System Health - Left Column */}
              <section aria-label="System health" className="lg:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Activity size={16} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">System Health</h2>
                  </div>
                  {health && (
                    <span
                      role="status"
                      aria-live="polite"
                      className={`shrink-0 text-[11px] font-mono px-2.5 py-0.5 rounded-full border ${
                        health.status === 'operational'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                      }`}
                    >
                      {health.status === 'operational' ? 'All Systems Go' : 'Degraded'}
                    </span>
                  )}
                </div>
                <div className="p-3 sm:p-4 space-y-1">
                  {healthLoading && !health ? (
                    <div className="flex items-center justify-center py-8 text-[var(--text-muted)]">
                      <RefreshCw size={16} className="animate-spin" />
                    </div>
                  ) : health?.checks.map((check, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--bg-elevated)]/60 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            check.status === 'operational' ? 'bg-emerald-400' :
                            check.status === 'degraded' ? 'bg-amber-400' : 'bg-red-400'
                          }`}
                          role="img"
                          aria-label={`Status: ${check.status}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">{check.service}</p>
                          <p className="text-xs text-[var(--text-secondary)] font-mono truncate">{check.detail}</p>
                        </div>
                      </div>
                      {check.latencyMs !== null && (
                        <span className="shrink-0 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                          {check.latencyMs}ms
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Storage Gauge */}
                <div className="mx-4 mb-4 p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span id="storage-label" className="text-xs font-medium text-[var(--text-secondary)]">Storage Capacity</span>
                    <span className="text-xs font-mono text-[var(--text-muted)] shrink-0">
                      {formatBytes(stats.storage.totalBytes)} / {formatBytes(stats.storage.quotaBytes)}
                    </span>
                  </div>
                  <div
                    className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden"
                    role="progressbar"
                    aria-valuenow={Math.round(storagePercent)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-labelledby="storage-label"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-700 ease-out ${
                        storagePercent > 90
                          ? 'bg-red-500'
                          : storagePercent > 70
                            ? 'bg-amber-500'
                            : 'bg-blue-500'
                      }`}
                      style={{ width: `${Math.max(storagePercent, 1)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {stats.storage.totalProviders} BYOS provider{stats.storage.totalProviders !== 1 ? 's' : ''} linked
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      {storagePercent.toFixed(1)}%
                    </span>
                  </div>
                </div>
              </section>

              {/* Recent Visitors - Right Column */}
              <section aria-label="Recent traffic" className="lg:col-span-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Globe size={16} className="text-blue-400 shrink-0" aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">Recent Traffic</h2>
                  </div>
                  <span className="shrink-0 text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    Live
                  </span>
                </div>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Visitor traffic log"
                  className="overflow-x-auto custom-scrollbar"
                >
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)]">
                        <th scope="col" className="text-left text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-4 sm:px-5 py-3">Path</th>
                        <th scope="col" className="text-left text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-4 sm:px-5 py-3 hidden sm:table-cell">Browser</th>
                        <th scope="col" className="text-left text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-4 sm:px-5 py-3 hidden md:table-cell">IP</th>
                        <th scope="col" className="text-right text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-4 sm:px-5 py-3">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.visitors.recent.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-5 py-12 text-center text-sm text-[var(--text-muted)]">
                            No visitor data recorded yet
                          </td>
                        </tr>
                      ) : (
                        stats.visitors.recent.map((v) => (
                          <tr key={v.id} className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-elevated)]/40 transition-colors">
                            <td className="px-4 sm:px-5 py-3 max-w-[180px] sm:max-w-[240px]">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-mono text-[var(--text-primary)] truncate" title={v.path}>{v.path}</span>
                                {v.user_id && (
                                  <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                    AUTH
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 sm:px-5 py-3 hidden sm:table-cell whitespace-nowrap">
                              <span className="text-xs text-[var(--text-secondary)]">{parseBrowser(v.user_agent)}</span>
                            </td>
                            <td className="px-4 sm:px-5 py-3 hidden md:table-cell whitespace-nowrap">
                              <span className="text-xs font-mono text-[var(--text-muted)]">{v.ip_address}</span>
                            </td>
                            <td className="px-4 sm:px-5 py-3 text-right whitespace-nowrap">
                              <span className="text-xs text-[var(--text-muted)]">{timeAgo(v.created_at)}</span>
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
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserPlus size={16} className="text-blue-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">Recent Sign-ups</h2>
                </div>
                <span className="shrink-0 text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  +{stats.users.new24h} today
                </span>
              </div>
              <div className="p-4">
                {stats.recentSignups.length === 0 ? (
                  <p className="text-center text-sm py-8 text-[var(--text-muted)]">No sign-ups recorded</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {stats.recentSignups.map((signup) => (
                      <div
                        key={signup.id}
                        className="flex items-center gap-3 px-4 py-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] min-w-0"
                      >
                        <div className="h-9 w-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 bg-[var(--bg-elevated)] text-slate-300 border border-[var(--border-strong)]">
                          {signup.avatar_url ? (
                            <img src={signup.avatar_url} alt={signup.display_name || signup.email} className="h-full w-full rounded-full object-cover" />
                          ) : (
                            signup.email[0].toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate text-[var(--text-primary)]">
                            {signup.display_name || signup.email.split('@')[0]}
                          </p>
                          <p className="text-[11px] font-mono text-[var(--text-muted)]">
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <MessageSquare size={15} className="text-[var(--text-muted)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Chat Rooms</span>
                </div>
                <p className="text-2xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
                  {stats.platform.totalConversations.toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <Users size={15} className="text-[var(--text-muted)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Groups</span>
                </div>
                <p className="text-2xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
                  {stats.platform.totalGroups.toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <TrendingUp size={15} className="text-[var(--text-muted)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--text-secondary)]">New This Week</span>
                </div>
                <p className="text-2xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
                  +{stats.users.new7d.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center py-32 text-[var(--text-secondary)]">
            <p className="text-sm">Failed to load dashboard data. Please try refreshing.</p>
          </div>
        )}
      </main>
    </div>
  )
}

/* ─── Metric Card Sub-Component ─── */

function MetricCard({
  label, value, sub, icon, accentClass, accentBg
}: {
  label: string
  value: string
  sub: string
  icon: React.ReactNode
  accentClass: string
  accentBg: string
}) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-medium text-[var(--text-secondary)] truncate">{label}</span>
        <div className={`p-2 rounded-xl shrink-0 ${accentBg}`}>
          <span className={accentClass}>{icon}</span>
        </div>
      </div>
      <p className="text-2xl font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
        {value}
      </p>
      <p className="text-xs mt-1 text-[var(--text-secondary)] truncate">{sub}</p>
    </div>
  )
}
