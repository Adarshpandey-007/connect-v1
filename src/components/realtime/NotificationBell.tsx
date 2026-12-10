'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  Bell,
  CheckCheck,
  MessageSquare,
  PhoneMissed,
  UserPlus,
  Users,
  X,
  BellOff,
} from 'lucide-react'
import { useGlobalRealtime, type AppNotification } from './GlobalRealtimeProvider'

export default function NotificationBell() {
  const {
    notifications,
    unreadCount,
    dndEnabled,
    setDndEnabled,
    markNotificationRead,
    markAllNotificationsRead,
  } = useGlobalRealtime()

  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<'all' | 'missed_call'>('all')
  const panelRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  const filtered =
    filter === 'missed_call'
      ? notifications.filter((n) => n.type === 'missed_call')
      : notifications

  const formatTime = (iso: string) => {
    const date = new Date(iso)
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
    if (diffSec < 60) return 'Just now'
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  }

  const handleItemClick = async (n: AppNotification) => {
    await markNotificationRead(n.id)
    setOpen(false)
    if (n.href) router.push(n.href)
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-label="Open notifications"
        title={dndEnabled ? 'Notifications (Do Not Disturb On)' : 'Notifications'}
        className="relative min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors"
      >
        {dndEnabled ? <BellOff size={18} className="text-amber-400" /> : <Bell size={18} />}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center border-2 border-[var(--bg-surface)]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute inset-x-3 top-16 sm:inset-x-auto sm:top-12 sm:right-0 sm:w-[360px] z-[80] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[75dvh]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-white">Notifications</h3>
              {unreadCount > 0 && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDndEnabled(!dndEnabled)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  dndEnabled
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {dndEnabled ? 'DND On' : 'DND'}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  title="Mark all read"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-[var(--bg-elevated)] transition-colors"
                >
                  <CheckCheck size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] sm:hidden"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-[var(--bg-elevated)] text-white border border-[var(--border-strong)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('missed_call')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                filter === 'missed_call'
                  ? 'bg-[var(--bg-elevated)] text-white border border-[var(--border-strong)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Missed Calls
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-[var(--border-subtle)]">
            {filtered.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <Bell size={26} className="mx-auto text-slate-600 mb-2" />
                <p className="text-xs sm:text-sm font-medium text-slate-300">
                  {filter === 'missed_call' ? 'No missed calls' : 'All caught up'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Incoming messages, requests, and missed calls appear here.
                </p>
              </div>
            ) : (
              filtered.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleItemClick(n)}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[var(--bg-elevated)]/60 transition-colors ${
                    !n.is_read ? 'bg-blue-500/5' : ''
                  }`}
                >
                  <div
                    className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border ${
                      n.type === 'missed_call'
                        ? 'bg-red-500/10 text-red-400 border-red-500/25'
                        : n.type === 'connection_request' || n.type === 'connection_accepted'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                          : n.type === 'group_invite'
                            ? 'bg-violet-500/10 text-violet-400 border-violet-500/25'
                            : 'bg-blue-500/10 text-blue-400 border-blue-500/25'
                    }`}
                  >
                    {n.type === 'missed_call' ? (
                      <PhoneMissed size={15} />
                    ) : n.type === 'connection_request' || n.type === 'connection_accepted' ? (
                      <UserPlus size={15} />
                    ) : n.type === 'group_invite' ? (
                      <Users size={15} />
                    ) : (
                      <MessageSquare size={15} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white truncate">{n.title}</p>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        {formatTime(n.created_at)}
                      </span>
                    </div>
                    {n.body && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5 break-words">
                        {n.body}
                      </p>
                    )}
                  </div>
                  {!n.is_read && (
                    <span className="h-2 w-2 rounded-full bg-blue-500 shrink-0 mt-2" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
