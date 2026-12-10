'use client'

import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  LiveKitRoom,
  VideoConference,
  RoomAudioRenderer,
} from '@livekit/components-react'
import '@livekit/components-styles'
import '@/styles/livekit-theme.css'
import {
  Video,
  VideoOff,
  PhoneOff,
  Loader2,
  Users,
  AlertTriangle,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import type { VideoCallHandle } from './VideoCallSwitch'

// ─── Types ───────────────────────────────────────────────────────────
interface VideoCallV4Props {
  currentUser: { id: string; email: string }
  partnerName: string
  conversationId: string
  isGroup?: boolean
  groupId?: string
  onCallStateChange?: (isInCall: boolean) => void
}

type CallPhase = 'idle' | 'ringing' | 'incoming' | 'requesting-permissions' | 'connecting' | 'active'

// ─── Custom Hook: Token Fetcher ──────────────────────────────────────
function useToken(roomName: string, shouldFetch: boolean) {
  const [token, setToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!shouldFetch || !roomName) return

    let cancelled = false
    setLoading(true)
    setError(null)

    fetch('/api/livekit/get-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomName }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json()
          throw new Error(data.error || `HTTP ${res.status}`)
        }
        return res.json()
      })
      .then((data) => {
        if (!cancelled) setToken(data.token)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message)
          toast.error(`Failed to join call: ${err.message}`)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [roomName, shouldFetch])

  return { token, error, loading, clearToken: () => setToken(null) }
}

// ─── Helper: Request media permissions explicitly ────────────────────
// This must be called from a user gesture (click handler) so that
// mobile browsers will show the permission prompt.
async function requestMediaPermissions(): Promise<{
  videoGranted: boolean
  audioGranted: boolean
  error: string | null
}> {
  let videoGranted = false
  let audioGranted = false
  let error: string | null = null

  // Step 1: Try requesting both camera + microphone together
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true,
    })
    videoGranted = true
    audioGranted = true
    // Immediately release the devices so LiveKit can acquire them cleanly
    stream.getTracks().forEach((track) => track.stop())
    return { videoGranted, audioGranted, error: null }
  } catch (err: any) {
    // If both together failed, try them separately
    console.warn('[VideoCallV4] Combined getUserMedia failed:', err.name, err.message)
  }

  // Step 2: Try audio only (most critical for a call)
  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true })
    audioGranted = true
    audioStream.getTracks().forEach((track) => track.stop())
  } catch (err: any) {
    console.error('[VideoCallV4] Audio permission denied:', err.name)
    error = 'Microphone access denied. Please allow microphone permission to make calls.'
  }

  // Step 3: Try video only (optional — camera might be in use or previously denied)
  try {
    const videoStream = await navigator.mediaDevices.getUserMedia({ video: true })
    videoGranted = true
    videoStream.getTracks().forEach((track) => track.stop())
  } catch (err: any) {
    const reason = err.name
    if (reason === 'NotAllowedError') {
      console.warn('[VideoCallV4] Camera permission denied or previously blocked')
      // On mobile, if the camera was previously denied, the browser won't
      // re-prompt — it just throws immediately. Show guidance.
      toast('Camera access denied. To enable: tap the 🔒 icon in the address bar → Site settings → Camera → Allow.', {
        icon: '📷',
        duration: 6000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f59e0b' },
      })
    } else if (reason === 'NotReadableError' || reason === 'AbortError') {
      console.warn('[VideoCallV4] Camera device is in use by another application')
      toast('Camera is in use by another app. Joining with audio only.', {
        icon: '📷',
        duration: 4000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f59e0b' },
      })
    } else if (reason === 'NotFoundError') {
      console.warn('[VideoCallV4] No camera device found')
    } else {
      console.warn('[VideoCallV4] Camera access failed:', reason, err.message)
    }
  }

  // If neither was granted, produce a blocking error
  if (!audioGranted && !videoGranted) {
    error = 'Camera and microphone access denied. Please grant permissions in your browser or device settings to make calls.'
  }

  return { videoGranted, audioGranted, error }
}

// ─── Main Component ──────────────────────────────────────────────────
export default forwardRef<VideoCallHandle, VideoCallV4Props>(function VideoCallV4({
  currentUser,
  partnerName,
  conversationId,
  isGroup = false,
  groupId,
  onCallStateChange,
}, ref) {
  const [callPhase, setCallPhase] = useState<CallPhase>('idle')
  const callPhaseRef = useRef<CallPhase>('idle')
  const [supabase] = useState(() => createClient())
  const channelRef = useRef<any>(null)
  const ringtoneRef = useRef<HTMLAudioElement | null>(null)
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeInviteIdsRef = useRef<string[]>([])

  // Track which media devices were successfully granted
  const [mediaGrants, setMediaGrants] = useState({ video: true, audio: true })
  const [permissionError, setPermissionError] = useState<string | null>(null)

  // Derive room name deterministically
  const roomName = isGroup
    ? `connect-group-${groupId}`
    : `connect-dm-${conversationId}`

  // Only fetch token when user is connecting/active
  const shouldFetchToken = callPhase === 'connecting' || callPhase === 'active'
  const { token, error: tokenError, loading: tokenLoading, clearToken } =
    useToken(roomName, shouldFetchToken)

  const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL!

  // ─── Lifecycle: Notify parent of call state ────────────────────
  useEffect(() => {
    callPhaseRef.current = callPhase
    onCallStateChange?.(callPhase === 'connecting' || callPhase === 'active')
  }, [callPhase, onCallStateChange])

  // ─── Ringtone ──────────────────────────────────────────────────
  useEffect(() => {
    ringtoneRef.current = new Audio('/ringtone.mp3')
    ringtoneRef.current.loop = true
    return () => {
      ringtoneRef.current?.pause()
      ringtoneRef.current = null
    }
  }, [])

  const clearRingTimeout = useCallback(() => {
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current)
      ringTimeoutRef.current = null
    }
  }, [])

  const updateActiveInvites = useCallback(
    async (action: 'accepted' | 'rejected' | 'missed' | 'canceled' | 'ended') => {
      const ids = [...activeInviteIdsRef.current]
      if (ids.length === 0) return
      activeInviteIdsRef.current = []
      await Promise.all(
        ids.map((id) =>
          supabase.rpc('respond_call_invite', { p_invite_id: id, p_action: action })
        )
      )
    },
    [supabase]
  )

  const startRinging = useCallback(() => {
    ringtoneRef.current?.play().catch(() => {})
  }, [])

  const stopRinging = useCallback(() => {
    clearRingTimeout()
    if (ringtoneRef.current) {
      ringtoneRef.current.pause()
      ringtoneRef.current.currentTime = 0
    }
  }, [clearRingTimeout])

  // ─── Signaling Channel (Supabase Realtime) ────────────────────
  // Uses callPhaseRef so phase changes do NOT tear down/resubscribe the channel.
  useEffect(() => {
    const channel = supabase.channel(`video_signal_${conversationId}`, {
      config: { broadcast: { ack: false } },
    })
    channelRef.current = channel

    channel
      .on('broadcast', { event: 'call-signal' }, (payload: any) => {
        const { type, sender_id } = payload.payload
        if (sender_id === currentUser.id) return

        switch (type) {
          case 'call-request':
            if (callPhaseRef.current === 'idle') {
              callPhaseRef.current = 'incoming'
              setCallPhase('incoming')
              startRinging()
            } else if (!isGroup) {
              channelRef.current?.send({
                type: 'broadcast',
                event: 'call-signal',
                payload: { type: 'call-busy', sender_id: currentUser.id },
              })
            }
            break

          case 'call-accept':
            stopRinging()
            if (callPhaseRef.current === 'ringing' || callPhaseRef.current === 'idle') {
              callPhaseRef.current = 'connecting'
              setCallPhase('connecting')
            }
            break

          case 'call-reject':
            stopRinging()
            if (!isGroup) {
              activeInviteIdsRef.current = []
              callPhaseRef.current = 'idle'
              setCallPhase('idle')
              clearToken()
              toast.error(`${partnerName} declined the call.`)
            }
            break

          case 'call-busy':
            stopRinging()
            if (!isGroup) {
              activeInviteIdsRef.current = []
              callPhaseRef.current = 'idle'
              setCallPhase('idle')
              clearToken()
              toast(`${partnerName} is currently on another call.`)
            }
            break

          case 'call-end':
            stopRinging()
            if (!isGroup) {
              activeInviteIdsRef.current = []
              callPhaseRef.current = 'idle'
              setCallPhase('idle')
              clearToken()
              toast(`${partnerName} ended the call.`)
            }
            break
        }
      })
      .subscribe()

    return () => {
      clearRingTimeout()
      supabase.removeChannel(channel)
    }
  }, [conversationId, currentUser.id, isGroup, partnerName, supabase, startRinging, stopRinging, clearToken, clearRingTimeout])

  // ─── Call Actions ──────────────────────────────────────────────
  const initiateCall = useCallback(async () => {
    setPermissionError(null)
    const result = await requestMediaPermissions()

    if (result.error && !result.audioGranted) {
      setPermissionError(result.error)
      toast.error(result.error, {
        duration: 6000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
      return
    }

    setMediaGrants({
      video: result.videoGranted,
      audio: result.audioGranted,
    })

    if (!result.videoGranted && result.audioGranted) {
      toast('Joining call with audio only — camera unavailable.', {
        icon: '🎤',
        duration: 3000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #58a6ff' },
      })
    }

    // Create DB call invitation(s) so callee receives global overlay on /, /vault, /settings, etc.
    const { data: invites } = await supabase.rpc('create_call_invite', {
      p_call_type: isGroup ? 'group' : 'dm',
      p_target_id: conversationId,
      p_call_mode: result.videoGranted ? 'video' : 'audio',
    })
    if (Array.isArray(invites)) {
      activeInviteIdsRef.current = invites.map((i: any) => i.invite_id).filter(Boolean)
    }

    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-request', sender_id: currentUser.id },
    })

    if (isGroup) {
      callPhaseRef.current = 'connecting'
      setCallPhase('connecting')
    } else {
      callPhaseRef.current = 'ringing'
      setCallPhase('ringing')
      clearRingTimeout()
      ringTimeoutRef.current = setTimeout(async () => {
        if (callPhaseRef.current === 'ringing') {
          await updateActiveInvites('missed')
          callPhaseRef.current = 'idle'
          setCallPhase('idle')
          clearToken()
          channelRef.current?.send({
            type: 'broadcast',
            event: 'call-signal',
            payload: { type: 'call-end', sender_id: currentUser.id },
          })
          toast(`${partnerName} did not answer.`)
        }
      }, 35000)
    }
  }, [conversationId, currentUser.id, isGroup, partnerName, requestMediaPermissions, supabase, clearRingTimeout, updateActiveInvites, clearToken])

  useImperativeHandle(ref, () => ({
    startCall: () => {
      if (callPhaseRef.current === 'idle') {
        void initiateCall()
      }
    },
  }))

  const acceptCall = useCallback(async (audioOnlyOverride = false) => {
    stopRinging()
    setPermissionError(null)
    const result = await requestMediaPermissions()

    if (result.error && !result.audioGranted) {
      setPermissionError(result.error)
      toast.error(result.error, {
        duration: 6000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
      callPhaseRef.current = 'idle'
      setCallPhase('idle')
      return
    }

    setMediaGrants({
      video: audioOnlyOverride ? false : result.videoGranted,
      audio: result.audioGranted,
    })

    if ((!result.videoGranted || audioOnlyOverride) && result.audioGranted) {
      toast('Joining call with audio only.', {
        icon: '🎤',
        duration: 3000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #58a6ff' },
      })
    }

    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-accept', sender_id: currentUser.id },
    })

    callPhaseRef.current = 'connecting'
    setCallPhase('connecting')
  }, [currentUser.id, requestMediaPermissions, stopRinging])

  // Auto-accept when routed from the Global Incoming Call Overlay (?acceptCall=video|audio)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const acceptMode = params.get('acceptCall')
    if (acceptMode && callPhaseRef.current === 'idle') {
      params.delete('acceptCall')
      const cleanSearch = params.toString()
      window.history.replaceState(
        {},
        '',
        window.location.pathname + (cleanSearch ? `?${cleanSearch}` : '')
      )
      void acceptCall(acceptMode === 'audio')
    }
  }, [acceptCall])

  const rejectCall = async () => {
    stopRinging()
    callPhaseRef.current = 'idle'
    setCallPhase('idle')
    await updateActiveInvites('rejected')
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-reject', sender_id: currentUser.id },
    })
  }

  const endCall = async () => {
    const wasRinging = callPhaseRef.current === 'ringing'
    stopRinging()
    clearToken()
    callPhaseRef.current = 'idle'
    setCallPhase('idle')
    setPermissionError(null)
    await updateActiveInvites(wasRinging ? 'canceled' : 'ended')
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-end', sender_id: currentUser.id },
    })
  }

  // ─── LiveKit Event Handlers ────────────────────────────────────
  const handleConnected = () => {
    setCallPhase('active')
    toast.success('Connected to call')
  }

  const handleDisconnected = () => {
    if (callPhaseRef.current !== 'idle') {
      endCall()
    } else {
      clearToken()
    }
  }

  const handleError = (error: Error) => {
    console.error('LiveKit error:', error)

    const msg = error.message?.toLowerCase() || ''
    const isDeviceError = msg.includes('device') || msg.includes('notreadable') || msg.includes('aborterror')
    const isPermissionError = msg.includes('permission') || msg.includes('notallowed')

    // If we already know the camera is unavailable and we're in audio-only mode,
    // suppress device/permission errors — we already informed the user during
    // the permission request phase. No need to show a scary red error.
    if ((isDeviceError || isPermissionError) && !mediaGrants.video) {
      console.log('[VideoCallV4] Suppressed expected device error (already in audio-only mode)')
      return
    }

    if (isDeviceError) {
      toast.error('Camera or microphone is in use by another app. Try closing other apps that use your camera.', {
        duration: 5000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
    } else if (isPermissionError) {
      toast.error('Permission denied. Please allow camera and microphone access in your browser settings.', {
        duration: 5000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
    } else {
      toast.error(`Call error: ${error.message}`)
    }
  }

  // ─── Render: Idle (Zero-Distraction: trigger lives in Chat header) ───
  if (callPhase === 'idle' && !permissionError) {
    return null
  }

  // ─── Render: Permission Error / Incoming / Ringing Bar ────────────
  if (callPhase === 'idle' || callPhase === 'incoming' || callPhase === 'ringing') {
    return (
      <div className="w-full">
        {(callPhase === 'incoming' || callPhase === 'ringing') && (
          <div
            className={`border-b px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
              callPhase === 'incoming'
                ? 'bg-blue-950/40 border-blue-500/40'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                  callPhase === 'incoming'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[var(--bg-elevated)] text-blue-400 border border-[var(--border-subtle)]'
                }`}
              >
                {isGroup ? <Users size={18} /> : <Video size={18} />}
              </div>
              <div className="min-w-0">
                <p className="text-[var(--text-primary)] font-medium text-sm truncate">
                  {callPhase === 'incoming'
                    ? isGroup
                      ? 'Incoming group call'
                      : `Incoming call from ${partnerName}`
                    : `Calling ${partnerName}...`}
                </p>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {callPhase === 'incoming' ? 'Tap accept to join with audio & video' : 'Waiting for answer'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
              {callPhase === 'incoming' ? (
                <>
                  <button
                    onClick={rejectCall}
                    className="flex-1 sm:flex-none min-h-10 bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors"
                  >
                    Decline
                  </button>
                  <button
                    onClick={() => acceptCall(false)}
                    className="flex-1 sm:flex-none min-h-10 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors"
                  >
                    Accept
                  </button>
                </>
              ) : (
                <button
                  onClick={endCall}
                  className="min-h-10 bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2"
                >
                  <PhoneOff size={15} />
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* Permission error banner */}
        {permissionError && (
          <div className="bg-red-950/30 border-b border-red-800/50 px-3 sm:px-4 py-2.5 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle size={16} className="text-red-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-red-300 text-xs font-medium">{permissionError}</p>
                <p className="text-red-400/80 text-[11px] mt-0.5">
                  Check site permissions in your browser address bar to allow Camera &amp; Microphone.
                </p>
              </div>
            </div>
            <button
              onClick={() => setPermissionError(null)}
              aria-label="Dismiss permission error"
              className="text-red-400 hover:text-red-200 p-1 rounded-lg shrink-0"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    )
  }

  // ─── Render: Connecting (waiting for token) ────────────────────
  if (callPhase === 'connecting' && (!token || tokenLoading)) {
    return (
      <div className="w-full h-full flex flex-col relative min-h-0">
        <div className="relative bg-black overflow-hidden flex items-center justify-center flex-1 h-full p-4">
          <div className="flex flex-col items-center justify-center text-center">
            <Loader2 size={32} className="text-blue-500 animate-spin mb-3" />
            <p className="text-[var(--text-primary)] font-medium text-sm">
              {tokenLoading ? 'Securing call room...' : 'Connecting...'}
            </p>
            {!mediaGrants.video && mediaGrants.audio && (
              <p className="text-amber-400/90 text-xs mt-1.5 flex items-center gap-1">
                <VideoOff size={12} /> Audio-only mode (camera unavailable)
              </p>
            )}
            {tokenError && (
              <p className="text-red-400 text-xs mt-2">{tokenError}</p>
            )}
            <button
              onClick={endCall}
              className="mt-4 min-h-10 bg-red-600/90 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5"
            >
              <PhoneOff size={14} /> Cancel
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ─── Render: Active Call (LiveKit Room) ─────────────────────────
  if ((callPhase === 'connecting' || callPhase === 'active') && token) {
    return (
      <div className="w-full h-full flex flex-col relative min-h-0">
        <LiveKitRoom
          video={mediaGrants.video}
          audio={mediaGrants.audio}
          token={token}
          serverUrl={livekitUrl}
          connect={true}
          onConnected={handleConnected}
          onDisconnected={handleDisconnected}
          onError={handleError}
          data-lk-theme="default"
          style={{
            height: '100%',
            width: '100%',
            overflow: 'hidden',
          }}
        >
          {/* LiveKit VideoConference includes responsive grid + ControlBar with Leave */}
          <VideoConference />
          <RoomAudioRenderer />
        </LiveKitRoom>
      </div>
    )
  }

  return null
})
