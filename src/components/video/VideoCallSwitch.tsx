'use client'

import { forwardRef } from 'react'
import { FeatureFlags } from '@/lib/features'
import VideoCall from './VideoCall'        // V3 P2P Mesh (legacy)
import VideoCallV4 from './VideoCallV4'    // V4 LiveKit SFU

export interface VideoCallHandle {
  startCall: () => void
}

interface VideoCallSwitchProps {
  currentUser: { id: string; email: string }
  partnerName: string
  conversationId: string
  isGroup?: boolean
  groupId?: string
  onCallStateChange?: (isInCall: boolean) => void
}

/**
 * A/B switch between V3 P2P Mesh and V4 SFU video call implementations.
 * Controlled by the NEXT_PUBLIC_USE_SFU_VIDEO environment variable.
 */
const VideoCallSwitch = forwardRef<VideoCallHandle, VideoCallSwitchProps>(function VideoCallSwitch(
  props,
  ref
) {
  if (FeatureFlags.USE_SFU_VIDEO) {
    return <VideoCallV4 ref={ref} {...props} />
  }
  return <VideoCall ref={ref} {...props} />
})

export default VideoCallSwitch
