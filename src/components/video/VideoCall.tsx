'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Video, Mic, MicOff, VideoOff, PhoneOff, Phone, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'

interface VideoCallProps {
  currentUser: { id: string, email: string }
  partnerName: string
  onCallStateChange?: (isInCall: boolean) => void
}

const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
}

type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error'

export default function VideoCall({ currentUser, partnerName, onCallStateChange }: VideoCallProps) {
  const [isInCall, setIsInCall] = useState(false)
  const [isReceivingCall, setIsReceivingCall] = useState(false)
  const [callStatus, setCallStatus] = useState<string>('Idle')
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting')
  const [isMicMuted, setIsMicMuted] = useState(false)
  const [isVideoOff, setIsVideoOff] = useState(false)
  const [autoReconnect, setAutoReconnect] = useState(false)
  const [reconnectTrigger, setReconnectTrigger] = useState(0)
  const ringtoneRef = useRef<HTMLAudioElement | null>(null)
  
  const partnerNameRef = useRef(partnerName)
  useEffect(() => {
    partnerNameRef.current = partnerName
  }, [partnerName])

  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null) // FIX: ref to access in event closures
  const peerConnection = useRef<RTCPeerConnection | null>(null)
  const [supabase] = useState(() => createClient())
  const channelRef = useRef<any>(null)
  const [isChannelReady, setIsChannelReady] = useState(false)
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const autoReconnectRef = useRef(autoReconnect)

  useEffect(() => {
    autoReconnectRef.current = autoReconnect
  }, [autoReconnect])

  useEffect(() => {
    if (onCallStateChange) {
      onCallStateChange(isInCall)
    }
  }, [isInCall, onCallStateChange])

  // Setup Ringtone Audio Element
  useEffect(() => {
    ringtoneRef.current = new Audio('/ringtone.mp3') // Adjust extension based on what you add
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

  // WebRTC Signal Handling
  useEffect(() => {
    let channel: any;

    const connectSignalingChannel = () => {
      setConnectionStatus(prev => prev === 'disconnected' ? 'reconnecting' : 'connecting')
      
      // 1. Join Signaling Channel - enable broadcast receive & tracking
      channel = supabase.channel('video_signaling_room', {
        config: { broadcast: { ack: false } } // REST fallback error fixed by not requiring ACK if not strictly needed
      })
      channelRef.current = channel

      channel
        .on('broadcast', { event: 'webrtc-signal' }, async (payload: any) => {
          const { type, data, sender_id } = payload.payload
          if (sender_id === currentUser.id) return // ignore own signals

          if (type === 'call-request') {
            setIsReceivingCall(true)
            setCallStatus(`Incoming call from ${partnerNameRef.current}...`)
            startRinging()
          }

          if (type === 'call-accept') {
            stopRinging()
            if (peerConnection.current && peerConnection.current.signalingState !== 'stable') return // prevent duplicate offers
            setCallStatus('Connecting...')
            setIsInCall(true)
            createPeerConnection()
            // create offer
            try {
              const offer = await peerConnection.current!.createOffer()
              await peerConnection.current!.setLocalDescription(offer)
              channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: { type: 'offer', data: offer, sender_id: currentUser.id }
              })
            } catch (e) {
              console.error('Error creating offer:', e)
            }
          }

          if (type === 'offer') {
            createPeerConnection()
            // prevent duplicate offers from crossing wires
            if (peerConnection.current?.signalingState !== 'stable' && peerConnection.current?.signalingState !== 'have-local-offer') {
              console.log('Ignoring offer, PC state is not stable:', peerConnection.current?.signalingState)
              return
            }
            try {
              await peerConnection.current!.setRemoteDescription(new RTCSessionDescription(data))
              const answer = await peerConnection.current!.createAnswer()
              if (peerConnection.current!.signalingState !== 'stable') {
                  await peerConnection.current!.setLocalDescription(answer)
                  
                  channel.send({
                    type: 'broadcast',
                    event: 'webrtc-signal',
                    payload: { type: 'answer', data: answer, sender_id: currentUser.id }
                  })
              }
              setIsInCall(true)
              // Removed overwrite of call status to allow ontrack 'Connected' to persist
              setIsReceivingCall(false)
            } catch (e) {
              console.error('Error handling offer:', e)
            }
          }

          if (type === 'answer') {
            try {
              if (peerConnection.current?.signalingState === 'have-local-offer') {
                await peerConnection.current!.setRemoteDescription(new RTCSessionDescription(data))
              }
            } catch (e) {
              console.error('Error handling answer:', e)
            }
          }

          if (type === 'ice-candidate') {
            try {
              if (peerConnection.current && data) {
                await peerConnection.current.addIceCandidate(new RTCIceCandidate(data))
              }
            } catch (e) {
              console.error('Error handling ICE candidate:', e)
            }
          }

          if (type === 'call-end') {
            stopRinging()
            endCall(false) // end silently on our side since other side sent the signal
            toast(`${partnerNameRef.current} ended the call.`)
          }

          if (type === 'call-reject') {
            stopRinging()
            endCall(false)
            toast.error(`${partnerNameRef.current} declined the call.`)
          }
        })
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            console.log('Joined signaling channel successfully')
            setConnectionStatus('connected')
            setIsChannelReady(true)
            if (retryTimeoutRef.current) {
              clearTimeout(retryTimeoutRef.current)
              retryTimeoutRef.current = null
            }
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnectionStatus('disconnected')
            setIsChannelReady(false)
            
            // If connection drops during active negotiation/call, alert users.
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
  }, [currentUser.id, isInCall, reconnectTrigger]) // Removed partnerName to prevent channel recreation on name load

  // Automatically attach streams to video elements
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream
    }
  }, [localStream, isInCall]) // Re-run when layout switches to call view

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream
      setCallStatus('Connected')
    }
  }, [remoteStream, isInCall])

  const createPeerConnection = () => {
    if (peerConnection.current) return
    console.log("Creating new RTCPeerConnection")
    const pc = new RTCPeerConnection(configuration)
    peerConnection.current = pc

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current!))
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: { type: 'ice-candidate', data: event.candidate, sender_id: currentUser.id }
        })
      }
    }

    pc.ontrack = (event) => {
      console.log("Received remote track:", event.streams[0])
      setRemoteStream(event.streams[0])
    }
    
    pc.oniceconnectionstatechange = () => {
      console.log("ICE Connection State:", pc.iceConnectionState)
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        endCall(false)
        toast.error("Call disconnected automatically.")
      }
    }
  }

  const startCall = async () => {
    if (!isChannelReady) {
      toast.error('Waiting for secure video channel to connect...')
      return
    }

    try {
      // Stop any existing tracks before grabbing new ones
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop())
      }

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      setLocalStream(stream)
      localStreamRef.current = stream
      setCallStatus(`Calling ${partnerName}...`)
      setIsInCall(true) // Shows our own video instantly while ringing
      
      console.log('Sending broadcast call-request to channel:', channelRef.current)
      await channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { type: 'call-request', sender_id: currentUser.id }
      })
    } catch (err: any) {
      console.error(err)
      toast.error('Unable to access camera/mic: ' + err.message)
    }
  }

  const acceptCall = async () => {
    stopRinging()
    try {
      // Stop any existing tracks before grabbing new ones
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop())
      }

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      setLocalStream(stream)
      localStreamRef.current = stream
      setIsReceivingCall(false)
      setIsInCall(true) // Mount video elements BEFORE offer arrives
      setCallStatus('Connecting...')
      
      channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { type: 'call-accept', sender_id: currentUser.id }
      })
    } catch (err: any) {
      toast.error('Unable to access camera/mic: ' + err.message)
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

  const endCall = (sendSignal = true) => {
    stopRinging()
    if (sendSignal && channelRef.current) {
      channelRef.current.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: { type: 'call-end', sender_id: currentUser.id }
      })
    }
    
    peerConnection.current?.close()
    peerConnection.current = null
    
    // Stop all hardware tracks forcibly
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop())
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop())
    }
    
    localStreamRef.current = null
    setLocalStream(null)
    setRemoteStream(null)
    
    if (localVideoRef.current) localVideoRef.current.srcObject = null
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null
    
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

  return (
    <div className={`w-full ${isInCall ? 'mb-0 h-full flex flex-col' : 'mb-4'} relative`}>
      <div className="absolute top-4 left-4 z-30">
        <div className="px-3 py-1.5 md:px-4 md:py-2 bg-black/60 backdrop-blur-md rounded-full flex flex-col md:flex-row items-start md:items-center gap-1 md:gap-4 border border-white/10 shadow-lg">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${
              connectionStatus === 'connected' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]' : 
              connectionStatus === 'connecting' || connectionStatus === 'reconnecting' ? 'bg-yellow-500 animate-pulse' : 
              'bg-red-500'
            }`} />
            <span className="text-white/90 text-[10px] md:text-xs font-medium tracking-wide">
              {connectionStatus === 'connected' ? 'Signal Active' : 
               connectionStatus === 'reconnecting' ? 'Reconnecting...' : 
               connectionStatus === 'connecting' ? 'Connecting...' : 
               'Signal Lost'}
            </span>
          </div>

          <label className="flex items-center gap-2 text-[10px] md:text-xs text-gray-300 cursor-pointer mt-1 md:mt-0">
            <span className="hidden md:inline">Auto-Reconnect</span>
            <span className="md:hidden">Auto</span>
            <div className="relative inline-flex items-center">
              <input 
                type="checkbox" 
                checked={autoReconnect} 
                onChange={handleToggleAutoReconnect} 
                className="sr-only peer"
              />
              <div className="w-6 h-3 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-2 after:w-2 after:transition-all peer-checked:bg-blue-500"></div>
            </div>
          </label>
        </div>
      </div>

      {/* Active Call UI */}
      {isInCall && (
        <div className="relative bg-black md:rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center flex-1 h-full md:border border-gray-800 group">
          
          {/* Main Remote Video Feed */}
          <video 
            ref={remoteVideoRef} 
            autoPlay 
            playsInline 
            className="w-full h-full object-cover"
          />
          
          {/* Connecting State overlay if no stream yet */}
          {(!remoteStream || callStatus !== 'Connected') && (
             <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0d1117]/80 z-10">
               {callStatus !== 'Connected' && <Loader2 size={40} className="text-blue-500 animate-spin mb-4" />}
               <p className="text-white font-medium">{callStatus}</p>
             </div>
          )}

          {/* Picture-in-Picture Local Video Feed */}
          <div className="absolute top-4 right-4 w-1/3 md:w-1/4 max-w-[150px] md:max-w-[200px] min-w-[90px] aspect-video bg-black rounded-lg overflow-hidden border-2 border-gray-700 shadow-xl z-20">
            <video 
              ref={localVideoRef} 
              autoPlay 
              playsInline 
              muted // Always mute local video so you don't hear yourself
              className={`w-full h-full object-cover ${isVideoOff ? 'hidden' : ''}`}
            />
            {isVideoOff && (
              <div className="w-full h-full flex items-center justify-center bg-gray-900 border-2 border-gray-700">
                <VideoOff size={24} className="text-gray-500" />
              </div>
            )}
          </div>

          {/* Call Controls Overlay Toolbar */}
          <div className="absolute bottom-4 sm:bottom-6 left-1/2 transform -translate-x-1/2 flex items-center justify-center gap-2 sm:gap-4 bg-gray-900/80 backdrop-blur-md px-3 sm:px-6 py-2 sm:py-3 rounded-full border border-gray-700 z-30 w-11/12 sm:w-auto">
            <button 
              onClick={toggleMic}
              className={`p-2 sm:p-3 rounded-full transition-colors ${isMicMuted ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30' : 'bg-gray-800 text-white hover:bg-gray-700'}`}
              title={isMicMuted ? "Unmute" : "Mute"}
            >
              {isMicMuted ? <MicOff size={16} className="sm:w-[20px] sm:h-[20px]" /> : <Mic size={16} className="sm:w-[20px] sm:h-[20px]" />}
            </button>
            <button 
              onClick={toggleVideo}
              className={`p-2 sm:p-3 rounded-full transition-colors ${isVideoOff ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30' : 'bg-gray-800 text-white hover:bg-gray-700'}`}
              title={isVideoOff ? "Turn on Camera" : "Turn off Camera"}
            >
              {isVideoOff ? <VideoOff size={16} className="sm:w-[20px] sm:h-[20px]" /> : <Video size={16} className="sm:w-[20px] sm:h-[20px]" />}
            </button>
            <div className="h-6 sm:h-8 w-px bg-gray-700 mx-1 sm:mx-2"></div>
            <button 
              onClick={() => endCall(true)}
              className="p-2 sm:p-3 bg-red-600 hover:bg-red-700 text-white rounded-full transition-colors shadow-lg shadow-red-900/50"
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
              <Video size={18} className="sm:w-[20px] sm:h-[20px]" />
            </div>
            <div className="flex-1">
              <h3 className="text-white font-medium text-xs sm:text-sm flex items-center gap-2">
                {isReceivingCall ? `Incoming call from ${partnerName}` : 'Secure Video Link'}
                <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${
                  connectionStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                  connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? 'bg-yellow-500 animate-pulse' :
                  'bg-red-500'
                }`}></span>
              </h3>
              <p className="text-[10px] sm:text-xs text-gray-500 flex flex-wrap items-center gap-1 sm:gap-2 mt-1">
                <span>End-to-end encrypted P2P</span>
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
                {connectionStatus === 'disconnected' && !autoReconnect && (
                  <button 
                    onClick={() => setReconnectTrigger(p => p + 1)}
                    className="ml-1 text-[9px] sm:text-[10px] bg-blue-600 hover:bg-blue-500 text-white px-1.5 py-0.5 rounded transition-colors"
                  >
                    Reconnect
                  </button>
                )}
              </p>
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
                onClick={startCall}
                disabled={!isChannelReady}
                className="w-full sm:w-auto justify-center bg-blue-600 hover:bg-blue-700 text-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 shadow-lg shadow-blue-900/20 disabled:opacity-50"
              >
                <Phone size={14} className="sm:w-[16px] sm:h-[16px]" />
                <span className="hidden sm:inline">{isChannelReady ? `Call ${partnerName}` : 'Connecting...'}</span>
                <span className="sm:hidden">{isChannelReady ? `Call` : 'Wait...'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pre-Call State */}
      {!isInCall && (
        <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 md:p-8 bg-[#0d1117] md:border border-gray-800 md:rounded-2xl shadow-xl mt-4 sm:mt-8 flex-grow">
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-blue-500/10 rounded-full flex items-center justify-center mb-4 sm:mb-6 border border-blue-500/20">
            <Video size={28} className="text-blue-500 sm:w-[32px] sm:h-[32px]" />
          </div>
          <h2 className="text-lg sm:text-2xl font-bold text-white mb-2 text-center">Secure Video Call</h2>
          <p className="text-xs sm:text-sm text-gray-400 text-center max-w-[250px] sm:max-w-md mb-6 sm:mb-8 px-4">
            Start an encrypted peer-to-peer video connection with {partnerName}.
          </p>
          <button 
            onClick={startCall}
            disabled={!isChannelReady || (callStatus === 'Calling...')}
            className="flex items-center justify-center w-full sm:w-auto gap-2 sm:gap-3 bg-blue-600 hover:bg-blue-500 text-white px-6 sm:px-8 py-3 sm:py-4 rounded-full font-medium transition-all transform hover:scale-105 active:scale-95 shadow-lg shadow-blue-900/20 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 text-sm sm:text-base"
          >
            {(callStatus === 'Calling...') ? (
              <>
                <Loader2 size={18} className="animate-spin sm:w-[24px] sm:h-[24px]" />
                Calling {partnerName}...
              </>
            ) : (
              <>
                <Video size={18} className="sm:w-[24px] sm:h-[24px]" />
                Start Video Call
              </>
            )}
          </button>
        </div>
      )}
    </div>
  )
}
