'use client'

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
} from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import {
  Phone,
  PhoneOff,
  Video,
  MessageSquare,
  UserPlus,
  Users,
  PhoneMissed,
  X,
  ArrowUpRight,
} from 'lucide-react'
import {
  playNotificationChime,
  playCallPulseFallback,
  triggerHapticPattern,
} from '@/lib/audio/chimes'

export interface AppNotification {
  id: string
  recipient_id: string
  actor_id: string | null
  type:
    | 'message'
    | 'missed_call'
    | 'connection_request'
    | 'connection_accepted'
    | 'group_invite'
    | 'system'
  title: string
  body: string | null
  href: string | null
  reference_id: string | null
  is_read: boolean
  created_at: string
}

export interface IncomingCallInvite {
  id: string
  room_name: string
  call_type: 'dm' | 'group'
  conversation_id: string | null
  group_id: string | null
  caller_id: string
  recipient_id: string
  call_mode: 'video' | 'audio'
  status: string
  created_at: string
  caller_name?: string
  caller_avatar?: string | null
  group_name?: string | null
}

interface GlobalRealtimeContextValue {
  currentUserId: string | null
  onlineUsers: Set<string>
  notifications: AppNotification[]
  unreadCount: number
  unreadByReference: Record<string, number>
  incomingCall: IncomingCallInvite | null
  dndEnabled: boolean
  soundEnabled: boolean
  desktopNotifsEnabled: boolean
  setDndEnabled: (val: boolean) => void
  setSoundEnabled: (val: boolean) => void
  requestDesktopPermission: () => Promise<boolean>
  markNotificationRead: (notificationId: string) => Promise<void>
  markReferenceRead: (referenceId: string) => Promise<void>
  markAllNotificationsRead: () => Promise<void>
  acceptIncomingCall: (modeOverride?: 'video' | 'audio') => Promise<void>
  declineIncomingCall: () => Promise<void>
}

const GlobalRealtimeContext = createContext<GlobalRealtimeContextValue>({
  currentUserId: null,
  onlineUsers: new Set(),
  notifications: [],
  unreadCount: 0,
  unreadByReference: {},
  incomingCall: null,
  dndEnabled: false,
  soundEnabled: true,
  desktopNotifsEnabled: false,
  setDndEnabled: () => {},
  setSoundEnabled: () => {},
  requestDesktopPermission: async () => false,
  markNotificationRead: async () => {},
  markReferenceRead: async () => {},
  markAllNotificationsRead: async () => {},
  acceptIncomingCall: async () => {},
  declineIncomingCall: async () => {},
})

export function useGlobalRealtime() {
  return useContext(GlobalRealtimeContext)
}

const RING_TIMEOUT_MS = 35000

export default function GlobalRealtimeProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const pathname = usePathname() || '/'
  const pathnameRef = useRef(pathname)

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set())
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [incomingCall, setIncomingCall] = useState<IncomingCallInvite | null>(null)

  // Preferences persisted in localStorage
  const [dndEnabled, setDndState] = useState(false)
  const [soundEnabled, setSoundState] = useState(true)
  const [desktopNotifsEnabled, setDesktopNotifsEnabled] = useState(false)

  const ringtoneRef = useRef<HTMLAudioElement | null>(null)
  const ringFallbackTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const incomingCallRef = useRef<IncomingCallInvite | null>(null)
  const prefsRef = useRef({ dnd: false, sound: true, desktop: false })

  useEffect(() => {
    incomingCallRef.current = incomingCall
  }, [incomingCall])

  useEffect(() => {
    prefsRef.current = {
      dnd: dndEnabled,
      sound: soundEnabled,
      desktop: desktopNotifsEnabled,
    }
  }, [dndEnabled, soundEnabled, desktopNotifsEnabled])

  // Load persisted notification settings
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const dnd = localStorage.getItem('connect_pref_dnd') === 'true'
      const sound = localStorage.getItem('connect_pref_sound') !== 'false'
      const desktopPref = localStorage.getItem('connect_pref_desktop') === 'true'
      const permGranted =
        typeof Notification !== 'undefined' && Notification.permission === 'granted'

      setDndState(dnd)
      setSoundState(sound)
      setDesktopNotifsEnabled(desktopPref && permGranted)
    } catch {
      // Ignore storage failures
    }
  }, [])

  const setDndEnabled = useCallback((val: boolean) => {
    setDndState(val)
    try {
      localStorage.setItem('connect_pref_dnd', String(val))
    } catch {}
  }, [])

  const setSoundEnabled = useCallback((val: boolean) => {
    setSoundState(val)
    try {
      localStorage.setItem('connect_pref_sound', String(val))
    } catch {}
  }, [])

  const requestDesktopPermission = useCallback(async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      toast.error('Desktop notifications are not supported in this browser')
      return false
    }
    try {
      const result =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()
      const granted = result === 'granted'
      setDesktopNotifsEnabled(granted)
      localStorage.setItem('connect_pref_desktop', String(granted))
      if (!granted) {
        toast.error('Browser notification permission was not granted')
      } else {
        toast.success('Desktop notifications enabled')
      }
      return granted
    } catch {
      return false
    }
  }, [])

  const stopRingtone = useCallback(() => {
    if (ringtoneRef.current) {
      ringtoneRef.current.pause()
      ringtoneRef.current.currentTime = 0
      ringtoneRef.current = null
    }
    if (ringFallbackTimerRef.current) {
      clearInterval(ringFallbackTimerRef.current)
      ringFallbackTimerRef.current = null
    }
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current)
      ringTimeoutRef.current = null
    }
  }, [])

  const startRingtone = useCallback(
    (inviteId: string) => {
      stopRingtone()

      if (!prefsRef.current.dnd && prefsRef.current.sound && typeof window !== 'undefined') {
        try {
          const audio = new Audio('/ringtone.mp3')
          audio.loop = true
          audio.play().catch(() => {
            playCallPulseFallback()
            ringFallbackTimerRef.current = setInterval(playCallPulseFallback, 2400)
          })
          ringtoneRef.current = audio
        } catch {
          playCallPulseFallback()
        }
        triggerHapticPattern([300, 150, 300, 150, 300])
      }

      // Auto-mark as missed after 35 seconds if nobody answers
      ringTimeoutRef.current = setTimeout(async () => {
        if (incomingCallRef.current?.id === inviteId) {
          stopRingtone()
          setIncomingCall(null)
          await supabase.rpc('respond_call_invite', {
            p_invite_id: inviteId,
            p_action: 'missed',
          })
        }
      }, RING_TIMEOUT_MS)
    },
    [stopRingtone, supabase]
  )

  const showOsNotification = useCallback(async (title: string, body: string, url: string) => {
    if (typeof window === 'undefined') return
    if (prefsRef.current.dnd || !prefsRef.current.desktop) return
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') return
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, {
            body,
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: url,
            data: { url },
          })
          return
        }
      }
      const n = new Notification(title, { body, icon: '/icon.svg', tag: url })
      n.onclick = () => {
        window.focus()
        router.push(url)
        n.close()
      }
    } catch {
      // Non-fatal
    }
  }, [router])

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
      )
      await supabase.rpc('mark_notifications_read', { p_notification_id: notificationId })
    },
    [supabase]
  )

  const markReferenceRead = useCallback(
    async (referenceId: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.reference_id === referenceId ? { ...n, is_read: true } : n))
      )
      await supabase.rpc('mark_notifications_read', { p_reference_id: referenceId })
    },
    [supabase]
  )

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    await supabase.rpc('mark_notifications_read', {})
  }, [supabase])

  // Auto-mark notifications for the active chat/group page read on route change
  useEffect(() => {
    if (!currentUserId) return
    const chatMatch = pathname.match(/^\/(chat|group)\/([a-f0-9-]{36})/)
    if (chatMatch) {
      const activeRefId = chatMatch[2]
      const hasUnread = notifications.some((n) => !n.is_read && n.reference_id === activeRefId)
      if (hasUnread) {
        markReferenceRead(activeRefId)
      }
    }
  }, [pathname, currentUserId, notifications, markReferenceRead])

  // Sync document.title with unread counter
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  )

  const unreadByReference = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const n of notifications) {
      if (!n.is_read && n.reference_id && n.type === 'message') {
        counts[n.reference_id] = (counts[n.reference_id] || 0) + 1
      }
    }
    return counts
  }, [notifications])

  useEffect(() => {
    if (typeof document === 'undefined') return
    if (!currentUserId) {
      document.title = 'Connect'
      return
    }
    document.title = unreadCount > 0 ? `(${unreadCount}) Connect` : 'Connect'
  }, [unreadCount, currentUserId])

  // Track auth state
  useEffect(() => {
    let mounted = true
    supabase.auth.getUser().then(({ data }) => {
      if (mounted) setCurrentUserId(data.user?.id || null)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      const uid = session?.user?.id || null
      setCurrentUserId(uid)
      if (!uid) {
        setNotifications([])
        setOnlineUsers(new Set())
        setIncomingCall(null)
        stopRingtone()
      }
    })
    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [supabase, stopRingtone])

  // Enrich & display an incoming call if the callee isn't already viewing that exact room
  const handleIncomingCallRecord = useCallback(
    async (raw: IncomingCallInvite) => {
      if (raw.status !== 'ringing') return

      const roomTargetPath =
        raw.call_type === 'group' ? `/group/${raw.group_id}` : `/chat/${raw.conversation_id}`

      // If user is already inside the exact room, VideoCallV4 renders the in-room call control bar
      if (pathnameRef.current === roomTargetPath) {
        return
      }

      const { data: callerProfile } = await supabase
        .from('profiles')
        .select('display_name, username, email, avatar_url')
        .eq('id', raw.caller_id)
        .maybeSingle()

      let groupName: string | null = null
      if (raw.call_type === 'group' && raw.group_id) {
        const { data: grp } = await supabase
          .from('groups')
          .select('name')
          .eq('id', raw.group_id)
          .maybeSingle()
        groupName = grp?.name || 'Group Call'
      }

      const callerName =
        callerProfile?.display_name ||
        callerProfile?.username ||
        callerProfile?.email?.split('@')[0] ||
        'Someone'

      const enriched: IncomingCallInvite = {
        ...raw,
        caller_name: callerName,
        caller_avatar: callerProfile?.avatar_url || null,
        group_name: groupName,
      }

      setIncomingCall(enriched)
      startRingtone(raw.id)
      showOsNotification(
        `Incoming ${raw.call_mode === 'audio' ? 'Audio' : 'Video'} Call`,
        raw.call_type === 'group'
          ? `${callerName} started a call in ${groupName || 'Group'}`
          : `${callerName} is calling you on Connect`,
        roomTargetPath
      )
    },
    [supabase, startRingtone, showOsNotification]
  )

  // Interactive custom notification popup toast
  const showInteractiveToast = useCallback(
    (notif: AppNotification) => {
      if (prefsRef.current.dnd) return

      // Suppress popup toast if already looking at that chat/group
      const activeMatch = pathnameRef.current.match(/^\/(chat|group)\/([a-f0-9-]{36})/)
      if (activeMatch && notif.reference_id === activeMatch[2]) {
        return
      }

      if (prefsRef.current.sound) {
        playNotificationChime()
      }

      toast.custom(
        (t) => (
          <div
            className={`max-w-sm w-full pointer-events-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-2xl p-3.5 flex items-start gap-3 transition-all ${
              t.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
            }`}
          >
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
                notif.type === 'missed_call'
                  ? 'bg-red-500/10 text-red-400 border-red-500/25'
                  : notif.type === 'connection_request' || notif.type === 'connection_accepted'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                    : notif.type === 'group_invite'
                      ? 'bg-violet-500/10 text-violet-400 border-violet-500/25'
                      : 'bg-blue-500/10 text-blue-400 border-blue-500/25'
              }`}
            >
              {notif.type === 'missed_call' ? (
                <PhoneMissed size={17} />
              ) : notif.type === 'connection_request' || notif.type === 'connection_accepted' ? (
                <UserPlus size={17} />
              ) : notif.type === 'group_invite' ? (
                <Users size={17} />
              ) : (
                <MessageSquare size={17} />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-semibold text-white truncate">{notif.title}</p>
              {notif.body && (
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5 break-words">
                  {notif.body}
                </p>
              )}
              {notif.href && (
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      toast.dismiss(t.id)
                      markNotificationRead(notif.id)
                      router.push(notif.href!)
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium transition-colors"
                  >
                    Open <ArrowUpRight size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => toast.dismiss(t.id)}
                    className="px-2 py-1 rounded-lg text-[11px] text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => toast.dismiss(t.id)}
              aria-label="Close notification"
              className="p-1 rounded-lg text-slate-500 hover:text-white hover:bg-[var(--bg-elevated)] shrink-0"
            >
              <X size={14} />
            </button>
          </div>
        ),
        { duration: 5000, position: 'top-right' }
      )
    },
    [markNotificationRead, router]
  )

  // Main Realtime subscriptions when signed in (presence, calls, notifications)
  useEffect(() => {
    if (!currentUserId) return

    // 1. Initial load: recent notifications & recent active ringing call invites
    supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', currentUserId)
      .order('created_at', { ascending: false })
      .limit(35)
      .then(({ data }) => {
        if (data) setNotifications(data as AppNotification[])
      })

    const thirtyFiveSecondsAgo = new Date(Date.now() - RING_TIMEOUT_MS).toISOString()
    supabase
      .from('call_invitations')
      .select('*')
      .eq('recipient_id', currentUserId)
      .eq('status', 'ringing')
      .gte('created_at', thirtyFiveSecondsAgo)
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data && data[0]) {
          handleIncomingCallRecord(data[0] as IncomingCallInvite)
        }
      })

    // 2. Unified Presence across ALL routes (/, chat, group, vault, settings, admin)
    const presenceChannel = supabase.channel('online-users')
    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState()
        const activeIds = new Set<string>()
        Object.values(state).forEach((presences: any) => {
          presences.forEach((p: any) => {
            if (p.user_id) activeIds.add(p.user_id)
          })
        })
        setOnlineUsers(activeIds)
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            user_id: currentUserId,
            online_at: new Date().toISOString(),
          })
        }
      })

    // 3. Call Invitations & Persistent Notifications Realtime channel
    const inboxChannel = supabase
      .channel(`user_global_inbox_${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'call_invitations',
          filter: `recipient_id=eq.${currentUserId}`,
        },
        (payload) => {
          handleIncomingCallRecord(payload.new as IncomingCallInvite)
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'call_invitations',
          filter: `recipient_id=eq.${currentUserId}`,
        },
        (payload) => {
          const updated = payload.new as IncomingCallInvite
          if (incomingCallRef.current?.id === updated.id && updated.status !== 'ringing') {
            stopRingtone()
            setIncomingCall(null)
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${currentUserId}`,
        },
        (payload) => {
          const notif = payload.new as AppNotification
          setNotifications((prev) => [notif, ...prev].slice(0, 50))
          showInteractiveToast(notif)
          if (notif.href) {
            showOsNotification(notif.title, notif.body || '', notif.href)
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${currentUserId}`,
        },
        (payload) => {
          const updated = payload.new as AppNotification
          setNotifications((prev) =>
            prev.map((n) => (n.id === updated.id ? updated : n))
          )
        }
      )
      .subscribe()

    return () => {
      stopRingtone()
      supabase.removeChannel(presenceChannel)
      supabase.removeChannel(inboxChannel)
    }
  }, [
    currentUserId,
    supabase,
    handleIncomingCallRecord,
    stopRingtone,
    showInteractiveToast,
    showOsNotification,
  ])

  const acceptIncomingCall = useCallback(
    async (modeOverride?: 'video' | 'audio') => {
      const inv = incomingCallRef.current
      if (!inv) return

      const mode = modeOverride || inv.call_mode
      stopRingtone()
      setIncomingCall(null)

      await supabase.rpc('respond_call_invite', {
        p_invite_id: inv.id,
        p_action: 'accepted',
      })

      const targetId = inv.call_type === 'group' ? inv.group_id : inv.conversation_id
      if (targetId) {
        const sigChannel = supabase.channel(`video_signal_${targetId}`)
        sigChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            sigChannel.send({
              type: 'broadcast',
              event: 'call-signal',
              payload: { type: 'call-accept', sender_id: currentUserId },
            })
            setTimeout(() => supabase.removeChannel(sigChannel), 500)
          }
        })
        const route =
          inv.call_type === 'group'
            ? `/group/${targetId}?acceptCall=${mode}`
            : `/chat/${targetId}?acceptCall=${mode}`
        router.push(route)
      }
    },
    [currentUserId, router, stopRingtone, supabase]
  )

  const declineIncomingCall = useCallback(async () => {
    const inv = incomingCallRef.current
    if (!inv) return

    stopRingtone()
    setIncomingCall(null)

    await supabase.rpc('respond_call_invite', {
      p_invite_id: inv.id,
      p_action: 'rejected',
    })

    const targetId = inv.call_type === 'group' ? inv.group_id : inv.conversation_id
    if (targetId) {
      const sigChannel = supabase.channel(`video_signal_${targetId}`)
      sigChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          sigChannel.send({
            type: 'broadcast',
            event: 'call-signal',
            payload: { type: 'call-reject', sender_id: currentUserId },
          })
          setTimeout(() => supabase.removeChannel(sigChannel), 500)
        }
      })
    }
  }, [currentUserId, stopRingtone, supabase])

  const contextValue = useMemo(
    () => ({
      currentUserId,
      onlineUsers,
      notifications,
      unreadCount,
      unreadByReference,
      incomingCall,
      dndEnabled,
      soundEnabled,
      desktopNotifsEnabled,
      setDndEnabled,
      setSoundEnabled,
      requestDesktopPermission,
      markNotificationRead,
      markReferenceRead,
      markAllNotificationsRead,
      acceptIncomingCall,
      declineIncomingCall,
    }),
    [
      currentUserId,
      onlineUsers,
      notifications,
      unreadCount,
      unreadByReference,
      incomingCall,
      dndEnabled,
      soundEnabled,
      desktopNotifsEnabled,
      setDndEnabled,
      setSoundEnabled,
      requestDesktopPermission,
      markNotificationRead,
      markReferenceRead,
      markAllNotificationsRead,
      acceptIncomingCall,
      declineIncomingCall,
    ]
  )

  return (
    <GlobalRealtimeContext.Provider value={contextValue}>
      {children}

      {/* Global Incoming Call Floating Overlay (renders across /, /vault, /settings, /admin, and other chats) */}
      {incomingCall && (
        <div
          role="alertdialog"
          aria-labelledby="incoming-call-caller"
          aria-describedby="incoming-call-desc"
          className="fixed top-4 inset-x-4 sm:inset-x-auto sm:top-auto sm:bottom-5 sm:right-5 z-[90] sm:w-[360px] rounded-2xl border border-blue-500/40 bg-[var(--bg-surface)]/95 backdrop-blur-xl shadow-2xl p-4 space-y-4 pb-safe"
        >
          <div className="flex items-center gap-3.5">
            <div className="relative h-12 w-12 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-white font-semibold text-lg overflow-hidden shrink-0">
              {incomingCall.caller_avatar ? (
                <img
                  src={incomingCall.caller_avatar}
                  alt={incomingCall.caller_name || 'Caller'}
                  className="h-full w-full object-cover"
                />
              ) : (
                (incomingCall.caller_name?.[0] || 'C').toUpperCase()
              )}
              <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-emerald-500 border-2 border-[var(--bg-surface)] animate-ping" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-400">
                {incomingCall.call_type === 'group'
                  ? `${incomingCall.group_name || 'Group'} Call`
                  : `Incoming ${incomingCall.call_mode === 'audio' ? 'Audio' : 'Video'} Call`}
              </p>
              <h3 id="incoming-call-caller" className="text-base font-bold text-white truncate">
                {incomingCall.caller_name || 'Someone'}
              </h3>
              <p id="incoming-call-desc" className="text-xs text-[var(--text-secondary)] truncate">
                Tap Accept to join in room
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={declineIncomingCall}
              className="min-h-11 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <PhoneOff size={15} /> Decline
            </button>
            <button
              type="button"
              onClick={() => acceptIncomingCall('audio')}
              className="min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Phone size={15} className="text-emerald-400" /> Audio
            </button>
            <button
              type="button"
              onClick={() => acceptIncomingCall('video')}
              className="min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Video size={15} /> Video
            </button>
          </div>
        </div>
      )}
    </GlobalRealtimeContext.Provider>
  )
}
