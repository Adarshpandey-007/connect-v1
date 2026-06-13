'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Video, Mic, MicOff, VideoOff, PhoneOff, Phone, Loader2, Users } from 'lucide-react'
import toast from 'react-hot-toast'

interface VideoCallProps {
  currentUser: { id: string, email: string }
  partnerName: string
  conversationId: string
  isGroup?: boolean
  onCallStateChange?: (isInCall: boolean) => void
}

const getIceConfiguration = () => {
  try {
    if (process.env.NEXT_PUBLIC_ICE_SERVERS) {
      return { iceServers: JSON.parse(process.env.NEXT_PUBLIC_ICE_SERVERS) }
    }
  } catch (e) {
    console.warn("Failed to parse NEXT_PUBLIC_ICE_SERVERS", e)
  }
  return {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
}

type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error'

export default function VideoCall({ currentUser, partnerName, conversationId, isGroup = false, onCallStateChange }: VideoCallProps) {
  const [isInCall, setIsInCall] = useState(false)
  const [isReceivingCall, setIsReceivingCall] = useState(false)
  const [callStatus, setCallStatus] = useState<string>('Idle')
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting')
  const [isMicMuted, setIsMicMuted] = useState(false)
  const [isVideoOff, setIsVideoOff] = useState(false)
  const [autoReconnect, setAutoReconnect] = useState(false)
  const [reconnectTrigger, setReconnectTrigger] = useState(0)
  const [shouldAutoRestore, setShouldAutoRestore] = useState(false)
  const [isRestoringCall, setIsRestoringCall] = useState(false)
  
  const ringtoneRef = useRef<HTMLAudioElement | null>(null)
  const partnerNameRef = useRef(partnerName)
  
  useEffect(() => {
    partnerNameRef.current = partnerName
  }, [partnerName])

  // Mesh Networking State
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(new Map())
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map())
  
  const [supabase] = useState(() => createClient())
  const channelRef = useRef<any>(null)
  const [isChannelReady, setIsChannelReady] = useState(false)
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const autoReconnectRef = useRef(autoReconnect)

  // Active Speaker detection
  const [activeSpeaker, setActiveSpeaker] = useState<string | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const audioAnalyzersRef = useRef<Map<string, { analyzer: AnalyserNode, dataArray: Uint8Array }>>(new Map())

  useEffect(() => {
    autoReconnectRef.current = autoReconnect
  }, [autoReconnect])

  useEffect(() => {
    if (onCallStateChange) {
      onCallStateChange(isInCall)
    }
  }, [isInCall, onCallStateChange])

  // Session Storage Persistence
  useEffect(() => {
    const savedState = sessionStorage.getItem(`videoCallState_${conversationId}`)
    if (savedState) {
      try {
        const parsed = JSON.parse(savedState)
        if (parsed.isInCall) {
           setIsMicMuted(parsed.isMicMuted || false)
           setIsVideoOff(parsed.isVideoOff || false)
           setShouldAutoRestore(true)
        }
      } catch(e) {
        console.error("Error parsing saved call state", e)
      }
    }
  }, [conversationId])

  useEffect(() => {
    if (isInCall) {
       sessionStorage.setItem(`videoCallState_${conversationId}`, JSON.stringify({
          isInCall: true,
          isMicMuted,
          isVideoOff
       }))
    } else {
       sessionStorage.removeItem(`videoCallState_${conversationId}`)
    }
  }, [isInCall, isMicMuted, isVideoOff, conversationId])

  useEffect(() => {
    if (isChannelReady && shouldAutoRestore) {
       setShouldAutoRestore(false)
       setIsRestoringCall(true)
       startCall(true)
    }
  }, [isChannelReady, shouldAutoRestore])

  useEffect(() => {
    ringtoneRef.current = new Audio('/ringtone.mp3')
    ringtoneRef.current.loop = true
    return () => {
      ringtoneRef.current?.pause()
      ringtoneRef.current = null
    }
  }, [])

  const startRinging = () => {
    if (ringtoneRef.current) {
      ringtoneRef.current.currentTime = 0
      ringtoneRef.current.play().catch(e => console.log('Audio autoplay blocked', e))
    }
  }

  const stopRinging = () => {
    if (ringtoneRef.current) {
      ringtoneRef.current.pause()
      ringtoneRef.current.currentTime = 0
    }
  }

  // Helper to safely get/create a PeerConnection for a specific remote user
  const getOrCreatePeerConnection = (targetId: string, isInitiator: boolean) => {
    if (peerConnections.current.has(targetId)) {
      return peerConnections.current.get(targetId)!
    }

    if (peerConnections.current.size >= 6) {
      toast.error('Maximum video participants reached. Audio only mode activated for new peers.')
    }

    console.log(`Creating new RTCPeerConnection for ${targetId}`)
    const pc = new RTCPeerConnection(getIceConfiguration())
    peerConnections.current.set(targetId, pc)

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current!))
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: { type: 'ice-candidate', data: event.candidate, sender_id: currentUser.id, target_id: targetId }
        })
      }
    }

    pc.ontrack = (event) => {
      console.log(`Received remote track from ${targetId}:`, event.streams[0])
      setRemoteStreams(prev => {
        const newMap = new Map(prev)
        newMap.set(targetId, event.streams[0])
        return newMap
      })
      setupActiveSpeakerDetection(targetId, event.streams[0])
    }
    
    pc.oniceconnectionstatechange = () => {
      console.log(`ICE Connection State for ${targetId}:`, pc.iceConnectionState)
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        removePeer(targetId)
      }
    }

    return pc
  }

  const removePeer = (targetId: string) => {
    if (peerConnections.current.has(targetId)) {
      peerConnections.current.get(targetId)?.close()
      peerConnections.current.delete(targetId)
    }
    setRemoteStreams(prev => {
      const newMap = new Map(prev)
      newMap.delete(targetId)
      return newMap
    })
    
    if (audioAnalyzersRef.current.has(targetId)) {
       audioAnalyzersRef.current.delete(targetId)
    }
    
    // If we are in a 1-to-1 call and the other person leaves, end the call
    if (!isGroup && peerConnections.current.size === 0 && isInCall) {
      endCall(false)
      toast("Call ended.")
    }
  }

  const setupActiveSpeakerDetection = (targetId: string, stream: MediaStream) => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)()
      }
      const ctx = audioContextRef.current
      const analyzer = ctx.createAnalyser()
      analyzer.fftSize = 256
      const source = ctx.createMediaStreamSource(stream)
      source.connect(analyzer)
      
      const dataArray = new Uint8Array(analyzer.frequencyBinCount)
      audioAnalyzersRef.current.set(targetId, { analyzer, dataArray })
    } catch (e) {
      console.warn('Failed to setup audio analyzer:', e)
    }
  }

  useEffect(() => {
    if (!isInCall) return;
    
    const interval = setInterval(() => {
      let maxVol = 0;
      let speaker = null;
      
      audioAnalyzersRef.current.forEach(({ analyzer, dataArray }, targetId) => {
        analyzer.getByteFrequencyData(dataArray as any)
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length
        if (avg > 30 && avg > maxVol) {
          maxVol = avg;
          speaker = targetId;
        }
      })
      
      setActiveSpeaker(speaker)
    }, 500)
    
    return () => clearInterval(interval)
  }, [isInCall])

  // WebRTC Signal Handling
  useEffect(() => {
    let channel: any;

    const connectSignalingChannel = () => {
      setConnectionStatus(prev => prev === 'disconnected' ? 'reconnecting' : 'connecting')
      
      channel = supabase.channel(`video_signal_${conversationId}`, {
        config: { broadcast: { ack: false } }
      })
      channelRef.current = channel

      channel
        .on('broadcast', { event: 'webrtc-signal' }, async (payload: any) => {
          const { type, data, sender_id, target_id } = payload.payload
          if (sender_id === currentUser.id) return // ignore own signals
          
          // Targeted signal verification
          if (target_id && target_id !== currentUser.id) return // not for me

          if (type === 'call-request') {
            setIsReceivingCall(true)
            setCallStatus(isGroup ? `Incoming group call...` : `Incoming call from ${partnerNameRef.current}...`)
            startRinging()
            
            // If already in call, auto accept to join the mesh
            if (isInCall) {
               acceptCall()
            }
          }

          if (type === 'call-accept') {
            stopRinging()
            setCallStatus('Connecting...')
            setIsInCall(true)
            
            const pc = getOrCreatePeerConnection(sender_id, true)
            if (pc.signalingState !== 'stable') return
            
            try {
              const offer = await pc.createOffer()
              await pc.setLocalDescription(offer)
              channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: { type: 'offer', data: offer, sender_id: currentUser.id, target_id: sender_id }
              })
            } catch (e) {
              console.error('Error creating offer:', e)
            }
          }

          if (type === 'offer') {
            const pc = getOrCreatePeerConnection(sender_id, false)
            if (pc.signalingState !== 'stable' && pc.signalingState !== 'have-local-offer') return
            
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(data))
              const answer = await pc.createAnswer()
              if (pc.signalingState !== 'stable') {
                  await pc.setLocalDescription(answer)
                  channel.send({
                    type: 'broadcast',
                    event: 'webrtc-signal',
                    payload: { type: 'answer', data: answer, sender_id: currentUser.id, target_id: sender_id }
                  })
              }
              setIsInCall(true)
              setIsReceivingCall(false)
            } catch (e) {
              console.error('Error handling offer:', e)
            }
          }

          if (type === 'answer') {
            const pc = peerConnections.current.get(sender_id)
            if (pc && pc.signalingState === 'have-local-offer') {
              try {
                await pc.setRemoteDescription(new RTCSessionDescription(data))
              } catch (e) {
                console.error('Error handling answer:', e)
              }
            }
          }

          if (type === 'ice-candidate') {
            const pc = peerConnections.current.get(sender_id)
            if (pc && data) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(data))
              } catch (e) {
                console.error('Error handling ICE candidate:', e)
              }
            }
          }

          if (type === 'call-end') {
            stopRinging()
            if (!isGroup) {
               endCall(false)
               toast(`${partnerNameRef.current} ended the call.`)
            } else {
               removePeer(sender_id)
            }
          }

          if (type === 'call-reject') {
            stopRinging()
            if (!isGroup) {
               endCall(false)
               toast.error(`${partnerNameRef.current} declined the call.`)
            }
          }
        })
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            setConnectionStatus('connected')
            setIsChannelReady(true)
            if (retryTimeoutRef.current) {
              clearTimeout(retryTimeoutRef.current)
              retryTimeoutRef.current = null
            }
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnectionStatus('disconnected')
            setIsChannelReady(false)
            
            if (isInCall) {
               toast.error('Signaling connection lost. Call may drop.')
            }

            if (autoReconnectRef.current && !retryTimeoutRef.current) {
              retryTimeoutRef.current = setTimeout(() => {
                retryTimeoutRef.current = null
                supabase.removeChannel(channel)
                connectSignalingChannel()
              }, 2000)
            }
          }
        })
    }

    connectSignalingChannel()

    return () => {
      setIsChannelReady(false)
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current)
      if (channel) supabase.removeChannel(channel)
    }
  }, [currentUser.id, isInCall, reconnectTrigger, conversationId, isGroup])

  // Automatically attach streams to video elements
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream
    }
  }, [localStream, isInCall])

  async function startCall(autoRestore = false) {
    if (!isChannelReady) {
      toast.error('Waiting for secure video channel to connect...')
      return
    }

    try {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop())
      }

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      } catch (mediaErr) {
        console.warn("Video failed, trying audio only:", mediaErr)
        stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true })
        setIsVideoOff(true)
      }
      
      setLocalStream(stream)
      localStreamRef.current = stream
      setCallStatus(autoRestore ? `Restoring connection...` : (isGroup ? `Joining group call...` : `Calling ${partnerName}...`))
      setIsInCall(true) 
      
      await channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { type: 'call-request', sender_id: currentUser.id }
      })
    } catch (err: any) {
      console.error(err)
      setIsInCall(false)
      setCallStatus('Idle')
      toast.error('Hardware error: Could not access camera or microphone.')
    }
  }

  async function acceptCall() {
    stopRinging()
    try {
      if (!localStreamRef.current) {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        } catch (mediaErr) {
          console.warn("Video failed, trying audio only:", mediaErr)
          stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true })
          setIsVideoOff(true)
        }

        setLocalStream(stream)
        localStreamRef.current = stream
      }
      
      setIsReceivingCall(false)
      setIsInCall(true) 
      setCallStatus('Connecting...')
      
      channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { type: 'call-accept', sender_id: currentUser.id }
      })
    } catch (err: any) {
      console.error("Accept call hardware error:", err)
      setIsReceivingCall(false)
      if (!isGroup) rejectCall()
      toast.error('Hardware error: Could not access camera or microphone.')
    }
  }

  const rejectCall = () => {
    stopRinging()
    setIsReceivingCall(false)
    setCallStatus('Idle')
    channelRef.current?.send({
      type: 'broadcast',
      event: 'webrtc-signal',
      payload: { type: 'call-reject', sender_id: currentUser.id }
    })
  }

  function endCall(sendSignal = true) {
    stopRinging()
    if (sendSignal && channelRef.current) {
      channelRef.current.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { type: 'call-end', sender_id: currentUser.id }
      })
    }
    
    peerConnections.current.forEach(pc => pc.close())
    peerConnections.current.clear()
    
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop())
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop())
    }
    
    localStreamRef.current = null
    setLocalStream(null)
    setRemoteStreams(new Map())
    audioAnalyzersRef.current.clear()
    
    if (localVideoRef.current) localVideoRef.current.srcObject = null
    
    setIsInCall(false)
    setIsReceivingCall(false)
    setCallStatus('Idle')
  }

  const toggleMic = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled
      })
      setIsMicMuted(!isMicMuted)
    }
  }

  const toggleVideo = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = !track.enabled
      })
      setIsVideoOff(!isVideoOff)
    }
  }

  const handleToggleAutoReconnect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const isChecked = e.target.checked;
    setAutoReconnect(isChecked);
    if (isChecked && connectionStatus === 'disconnected') {
      setReconnectTrigger(p => p + 1);
    }
  }

  // Calculate Grid Layout
  const peerCount = remoteStreams.size
  let gridClass = "grid-cols-1"
  if (peerCount === 2) gridClass = "grid-cols-1 md:grid-cols-2"
  else if (peerCount >= 3 && peerCount <= 4) gridClass = "grid-cols-2"
  else if (peerCount >= 5) gridClass = "grid-cols-2 md:grid-cols-3"

  return (
    <div className={`w-full ${isInCall ? 'mb-0 h-full flex flex-col' : 'mb-0'} relative`}>
      {/* Active Call UI */}
      {isInCall && (
        <div className="relative bg-black md:rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center flex-1 h-full md:border border-gray-800 group p-2">
          
          {remoteStreams.size === 0 ? (
             <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0d1117]/80 backdrop-blur-md z-10 transition-all duration-500">
               {callStatus !== 'Connected' && <Loader2 size={40} className="text-blue-500 animate-spin mb-4" />}
               <p className="text-white font-medium animate-pulse">{callStatus}</p>
             </div>
          ) : (
            <div className={`w-full h-full grid gap-2 ${gridClass} auto-rows-fr transition-all duration-500`}>
              {Array.from(remoteStreams.entries()).map(([peerId, stream]) => {
                 const isSpeaker = activeSpeaker === peerId
                 return (
                   <div key={peerId} className={`relative rounded-xl overflow-hidden bg-gray-900 flex items-center justify-center transition-all duration-300 ${isSpeaker ? 'ring-2 ring-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.5)] z-10 scale-[1.02]' : 'ring-1 ring-gray-800'}`}>
                     <video 
                       autoPlay 
                       playsInline 
                       className="w-full h-full object-cover"
                       ref={(el) => { if (el) el.srcObject = stream }}
                     />
                     <div className="absolute bottom-3 left-3 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full flex items-center gap-2">
                       <span className="text-white text-xs font-medium truncate max-w-[100px]">{isGroup ? 'Peer' : partnerName}</span>
                       {stream.getAudioTracks()[0] && !stream.getAudioTracks()[0].enabled && (
                         <MicOff size={12} className="text-red-400" />
                       )}
                     </div>
                   </div>
                 )
              })}
            </div>
          )}

          {/* Picture-in-Picture Local Video Feed */}
          <div className="absolute top-4 right-4 w-1/3 md:w-1/4 max-w-[150px] md:max-w-[200px] min-w-[90px] aspect-video bg-black rounded-lg overflow-hidden border-2 border-gray-700 shadow-xl z-20 transition-all duration-300 hover:scale-105 group-hover:opacity-100">
            <video 
              ref={localVideoRef} 
              autoPlay 
              playsInline 
              muted // Always mute local video so you don't hear yourself
              className={`w-full h-full object-cover transition-opacity duration-300 ${isVideoOff ? 'opacity-0' : 'opacity-100'}`}
            />
            {isVideoOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-900 border-2 border-gray-700 transition-opacity duration-300">
                <VideoOff size={24} className="text-gray-500" />
              </div>
            )}
            <div className="absolute bottom-2 left-2 bg-black/50 backdrop-blur-sm px-2 py-0.5 rounded text-[10px] text-white">You</div>
          </div>

          {/* Call Controls Overlay Toolbar */}
          <div className="absolute bottom-4 sm:bottom-6 left-1/2 transform -translate-x-1/2 flex items-center justify-center gap-2 sm:gap-4 bg-gray-900/80 backdrop-blur-xl px-3 sm:px-6 py-2 sm:py-3 rounded-full border border-gray-700 z-30 w-11/12 sm:w-auto opacity-0 group-hover:opacity-100 transition-opacity duration-300 shadow-2xl">
            <button 
              onClick={toggleMic}
              className={`p-2 sm:p-3 rounded-full transition-all duration-300 hover:scale-110 ${isMicMuted ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30' : 'bg-gray-800 text-white hover:bg-gray-700'}`}
              title={isMicMuted ? "Unmute" : "Mute"}
            >
              {isMicMuted ? <MicOff size={16} className="sm:w-[20px] sm:h-[20px]" /> : <Mic size={16} className="sm:w-[20px] sm:h-[20px]" />}
            </button>
            <button 
              onClick={toggleVideo}
              className={`p-2 sm:p-3 rounded-full transition-all duration-300 hover:scale-110 ${isVideoOff ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30' : 'bg-gray-800 text-white hover:bg-gray-700'}`}
              title={isVideoOff ? "Turn on Camera" : "Turn off Camera"}
            >
              {isVideoOff ? <VideoOff size={16} className="sm:w-[20px] sm:h-[20px]" /> : <Video size={16} className="sm:w-[20px] sm:h-[20px]" />}
            </button>
            <div className="h-6 sm:h-8 w-px bg-gray-700 mx-1 sm:mx-2"></div>
            <button 
              onClick={() => endCall(true)}
              className="p-2 sm:p-3 bg-red-600 hover:bg-red-700 text-white rounded-full transition-all duration-300 hover:scale-110 shadow-lg shadow-red-900/50"
              title="End Call"
            >
              <PhoneOff size={16} className="sm:w-[20px] sm:h-[20px]" />
            </button>
          </div>
        </div>
      )}

      {/* Default Top Bar (When not in call) */}
      {!isInCall && (
        <div className={`bg-[#161b22] border rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-0 transition-colors ${isReceivingCall ? 'border-blue-500 bg-blue-900/10 animate-pulse' : 'border-gray-800'}`}>
          <div className="flex items-center gap-3 w-full sm:w-auto">
             <div className={`p-1.5 sm:p-2 rounded-full ${isReceivingCall ? 'bg-blue-600 text-white animate-bounce' : 'bg-gray-800 text-blue-400'}`}>
              {isGroup ? <Users size={18} className="sm:w-[20px] sm:h-[20px]" /> : <Video size={18} className="sm:w-[20px] sm:h-[20px]" />}
            </div>
            <div className="flex-1">
              <h3 className="text-white font-medium text-xs sm:text-sm flex items-center gap-2">
                {isReceivingCall ? (isGroup ? 'Incoming Group Call' : `Incoming call from ${partnerName}`) : (isGroup ? 'Group Video Call' : 'Secure Video Link')}
                <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${
                  connectionStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                  connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? 'bg-yellow-500 animate-pulse' :
                  'bg-red-500'
                }`}></span>
              </h3>
              <div className="text-[10px] sm:text-xs text-gray-500 flex flex-wrap items-center gap-1 sm:gap-2 mt-1">
                <span>End-to-end encrypted {isGroup ? 'Mesh' : 'P2P'}</span>
                <label className="flex items-center gap-1 cursor-pointer hover:text-gray-300 ml-0 sm:ml-2">
                  <div className="relative inline-flex items-center">
                    <input 
                      type="checkbox" 
                      checked={autoReconnect} 
                      onChange={handleToggleAutoReconnect} 
                      className="sr-only peer"
                    />
                    <div className="w-6 h-3 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-2 after:w-2 after:transition-all peer-checked:bg-blue-500"></div>
                  </div>
                  Auto-Reconnect
                </label>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end sm:justify-start mt-2 sm:mt-0">
            {isReceivingCall ? (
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
            ) : (
              <button 
                onClick={() => startCall()}
                disabled={!isChannelReady}
                className="w-full sm:w-auto justify-center bg-blue-600 hover:bg-blue-700 text-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 shadow-lg shadow-blue-900/20 disabled:opacity-50"
              >
                <Phone size={14} className="sm:w-[16px] sm:h-[16px]" />
                <span className="hidden sm:inline">{isChannelReady ? (isGroup ? 'Join Call' : `Call ${partnerName}`) : 'Connecting...'}</span>
                <span className="sm:hidden">{isChannelReady ? `Call` : 'Wait...'}</span>
              </button>
            )}
          </div>
        </div>
      )}

    </div>  
  )  
}
