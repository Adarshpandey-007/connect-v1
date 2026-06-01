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

type CallPhase = 'idle' | 'ringing' | 'incoming' | 'connecting' | 'active'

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
            setCallPhase('connecting')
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
  const initiateCall = () => {
    setCallPhase('ringing')
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-request', sender_id: currentUser.id },
    })

    // Auto-transition to connecting after sending ring
    // (caller joins room immediately and waits for callee)
    setTimeout(() => {
      setCallPhase('connecting')
    }, 500)
  }

  const acceptCall = () => {
    stopRinging()
    setCallPhase('connecting')
    channelRef.current?.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: { type: 'call-accept', sender_id: currentUser.id },
    })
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
    toast.error(`Call error: ${error.message}`)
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
          video={true}
          audio={true}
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
