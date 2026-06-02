'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  LiveKitRoom,
  VideoConference,
  RoomAudioRenderer,
  useRoomContext,
} from '@livekit/components-react'
import '@livekit/components-styles'
import '@/styles/livekit-theme.css'
import {
  Video,
  Mic,
  MicOff,
  VideoOff,
  PhoneOff,
  Phone,
  Loader2,
  Users,
  AlertTriangle,
  Camera,
} from 'lucide-react'
import toast from 'react-hot-toast'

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
export default function VideoCallV4({
  currentUser,
  partnerName,
  conversationId,
  isGroup = false,
  groupId,
  onCallStateChange,
}: VideoCallV4Props) {
  const [callPhase, setCallPhase] = useState<CallPhase>('idle')
  const [supabase] = useState(() => createClient())
  const channelRef = useRef<any>(null)
  const ringtoneRef = useRef<HTMLAudioElement | null>(null)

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
    onCallStateChange?.(callPhase === 'active')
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

  const startRinging = useCallback(() => {
    ringtoneRef.current?.play().catch(() => {})
  }, [])

  const stopRinging = useCallback(() => {
    if (ringtoneRef.current) {
      ringtoneRef.current.pause()
      ringtoneRef.current.currentTime = 0
    }
  }, [])

  // ─── Permission Request & Transition to Connecting ─────────────
  // Called from user gesture handlers (initiateCall, acceptCall)
  // so the permission prompt fires correctly on mobile browsers.
  const requestPermissionsAndConnect = useCallback(async () => {
    setCallPhase('requesting-permissions')
    setPermissionError(null)

    const result = await requestMediaPermissions()

    if (result.error && !result.audioGranted) {
      // Fatal: no audio at all — can't make a call
      setPermissionError(result.error)
      toast.error(result.error, {
        duration: 6000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
      setCallPhase('idle')
      return false
    }

    // Store what was granted so LiveKitRoom is configured correctly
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

    setCallPhase('connecting')
    return true
  }, [])

  // ─── Signaling Channel (Supabase Realtime) ────────────────────
  // This channel is ONLY used for ring/accept/reject/end signals.
  // All media negotiation is handled by LiveKit internally.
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
            if (callPhase === 'idle') {
              setCallPhase('incoming')
              startRinging()
            }
            break

          case 'call-accept':
            stopRinging()
            // The caller already requested permissions during initiateCall,
            // so transition directly to connecting.
            if (callPhase !== 'connecting') {
              setCallPhase('connecting')
            }
            break

          case 'call-reject':
            stopRinging()
            if (!isGroup) {
              setCallPhase('idle')
              clearToken()
              toast.error(`${partnerName} declined the call.`)
            }
            break

          case 'call-end':
            stopRinging()
            if (!isGroup) {
              setCallPhase('idle')
              clearToken()
              toast(`${partnerName} ended the call.`)
            }
            break
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [conversationId, currentUser.id, isGroup, partnerName, supabase, callPhase, startRinging, stopRinging, clearToken])

  // ─── Call Actions ──────────────────────────────────────────────
  // CRITICAL: On mobile browsers, getUserMedia MUST be the very first
  // async operation after the user's tap/click. Any setState or network
  // call before it will "consume" the user gesture activation, causing
  // the browser to silently block the camera permission prompt.

  const initiateCall = async () => {
    // Step 1: Request camera+mic permissions IMMEDIATELY from the click.
    // This MUST happen before any setState or channel.send calls.
    setPermissionError(null)
    const result = await requestMediaPermissions()

    if (result.error && !result.audioGranted) {
      // Fatal: no audio at all — can't make a call
      setPermissionError(result.error)
      toast.error(result.error, {
        duration: 6000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
      return
    }

    // Step 2: Store grants so LiveKitRoom gets the right config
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

    // Step 3: NOW send the ring signal (permissions are already granted)
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-request', sender_id: currentUser.id },
    })

    // Step 4: Transition to connecting
    setCallPhase('connecting')
  }

  const acceptCall = async () => {
    stopRinging()

    // Step 1: Request permissions FIRST from the accept button tap
    setPermissionError(null)
    const result = await requestMediaPermissions()

    if (result.error && !result.audioGranted) {
      setPermissionError(result.error)
      toast.error(result.error, {
        duration: 6000,
        style: { background: '#161b22', color: '#f0f6fc', border: '1px solid #f85149' },
      })
      setCallPhase('idle')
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

    // Step 2: NOW notify the caller that we accepted
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-accept', sender_id: currentUser.id },
    })

    // Step 3: Transition to connecting
    setCallPhase('connecting')
  }

  const rejectCall = () => {
    stopRinging()
    setCallPhase('idle')
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-reject', sender_id: currentUser.id },
    })
  }

  const endCall = () => {
    stopRinging()
    clearToken()
    setCallPhase('idle')
    setPermissionError(null)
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
    setCallPhase('idle')
    clearToken()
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

  // ─── Render: Idle / Incoming Call Bar ──────────────────────────
  if (callPhase === 'idle' || callPhase === 'incoming' || callPhase === 'ringing') {
    return (
      <div className="w-full mb-0 relative">
        <div
          className={`bg-[#161b22] border rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-0 transition-colors ${
            callPhase === 'incoming'
              ? 'border-blue-500 bg-blue-900/10 animate-pulse'
              : 'border-gray-800'
          }`}
        >
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div
              className={`p-1.5 sm:p-2 rounded-full ${
                callPhase === 'incoming'
                  ? 'bg-blue-600 text-white animate-bounce'
                  : 'bg-gray-800 text-blue-400'
              }`}
            >
              {isGroup ? (
                <Users size={18} className="sm:w-[20px] sm:h-[20px]" />
              ) : (
                <Video size={18} className="sm:w-[20px] sm:h-[20px]" />
              )}
            </div>
            <div className="flex-1">
              <h3 className="text-white font-medium text-xs sm:text-sm flex items-center gap-2">
                {callPhase === 'incoming'
                  ? isGroup
                    ? 'Incoming Group Call'
                    : `Incoming call from ${partnerName}`
                  : callPhase === 'ringing'
                    ? `Calling ${partnerName}...`
                    : isGroup
                      ? 'Group Video Call'
                      : 'Secure Video Link'}
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-green-500 animate-pulse" />
              </h3>
              <div className="text-[10px] sm:text-xs text-gray-500 mt-1">
                SFU-powered • Supports 50+ participants
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {callPhase === 'incoming' ? (
              <div className="flex w-full gap-2">
                <button
                  onClick={rejectCall}
                  className="flex-1 sm:flex-none bg-red-600/20 hover:bg-red-600/40 text-red-500 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors"
                >
                  Decline
                </button>
                <button
                  onClick={acceptCall}
                  className="flex-1 sm:flex-none bg-green-600 hover:bg-green-700 text-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors shadow-lg shadow-green-900/20"
                >
                  Accept
                </button>
              </div>
            ) : callPhase === 'ringing' ? (
              <button
                onClick={endCall}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
              >
                <PhoneOff size={14} />
                Cancel
              </button>
            ) : (
              <button
                onClick={initiateCall}
                className="w-full sm:w-auto justify-center bg-blue-600 hover:bg-blue-700 text-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 shadow-lg shadow-blue-900/20"
              >
                <Phone size={14} className="sm:w-[16px] sm:h-[16px]" />
                <span className="hidden sm:inline">
                  {isGroup ? 'Join Call' : `Call ${partnerName}`}
                </span>
                <span className="sm:hidden">Call</span>
              </button>
            )}
          </div>
        </div>

        {/* Permission error banner */}
        {permissionError && (
          <div className="mt-2 bg-red-900/20 border border-red-800 rounded-lg p-3 flex items-start gap-2">
            <AlertTriangle size={16} className="text-red-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-red-400 text-xs font-medium">{permissionError}</p>
              <p className="text-red-400/70 text-[10px] mt-1">
                On mobile: Go to Settings → Apps → Connect → Permissions → enable Camera & Microphone.
              </p>
            </div>
          </div>
        )}
      </div>
    )
  }

  // ─── Render: Requesting Permissions ────────────────────────────
  if (callPhase === 'requesting-permissions') {
    return (
      <div className="w-full h-full flex flex-col relative">
        <div className="relative bg-black md:rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center flex-1 h-full md:border border-gray-800 min-h-[300px]">
          <div className="flex flex-col items-center justify-center text-center px-6">
            <div className="relative mb-4">
              <Camera size={40} className="text-blue-400" />
              <Loader2 size={20} className="text-blue-500 animate-spin absolute -bottom-1 -right-1" />
            </div>
            <p className="text-white font-medium animate-pulse">
              Requesting camera & microphone access...
            </p>
            <p className="text-gray-400 text-xs mt-2 max-w-xs">
              Please tap &quot;Allow&quot; when your browser asks for permission. This is required to make video calls.
            </p>
          </div>
        </div>
      </div>
    )
  }

  // ─── Render: Connecting (waiting for token) ────────────────────
  if (callPhase === 'connecting' && (!token || tokenLoading)) {
    return (
      <div className="w-full h-full flex flex-col relative">
        <div className="relative bg-black md:rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center flex-1 h-full md:border border-gray-800 min-h-[300px]">
          <div className="flex flex-col items-center justify-center">
            <Loader2 size={40} className="text-blue-500 animate-spin mb-4" />
            <p className="text-white font-medium animate-pulse">
              {tokenLoading ? 'Securing connection...' : 'Preparing call...'}
            </p>
            {!mediaGrants.video && mediaGrants.audio && (
              <p className="text-yellow-400/80 text-xs mt-2 flex items-center gap-1">
                <VideoOff size={12} /> Audio-only mode (camera unavailable)
              </p>
            )}
            {tokenError && (
              <p className="text-red-400 text-sm mt-2">{tokenError}</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ─── Render: Active Call (LiveKit Room) ─────────────────────────
  if ((callPhase === 'connecting' || callPhase === 'active') && token) {
    return (
      <div className="w-full h-full flex flex-col relative min-h-[500px]">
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
            borderRadius: '1rem',
            overflow: 'hidden',
          }}
        >
          {/* Full video conference UI with grid, controls, etc. */}
          <VideoConference />
          {/* Ensures remote audio is rendered even if video is hidden */}
          <RoomAudioRenderer />
          {/* Custom disconnect button overlay */}
          <CustomEndCallButton onEndCall={endCall} />
        </LiveKitRoom>
      </div>
    )
  }

  return null
}

// ─── Custom End Call Button ────────────────────────────────────────
function CustomEndCallButton({ onEndCall }: { onEndCall: () => void }) {
  const room = useRoomContext()

  const handleEnd = () => {
    room.disconnect()
    onEndCall()
  }

  return (
    <button
      onClick={handleEnd}
      className="absolute bottom-6 left-1/2 -translate-x-1/2 z-50 p-3 bg-red-600 hover:bg-red-700 text-white rounded-full transition-all duration-300 hover:scale-110 shadow-lg shadow-red-900/50"
      title="End Call"
    >
      <PhoneOff size={20} />
    </button>
  )
}
