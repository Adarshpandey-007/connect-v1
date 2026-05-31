# Architecture: Scalable Video (SFU)

## 1. The P2P Mesh Problem (V3)
Currently, Connect uses a Peer-to-Peer (P2P) Mesh architecture for WebRTC. 
In a Mesh, every user sends their video stream directly to every other user.
- **2 Users:** 1 outgoing stream, 1 incoming stream.
- **5 Users:** 4 outgoing streams, 4 incoming streams (heavy CPU/Bandwidth).
- **10 Users:** 9 outgoing streams, 9 incoming streams (Browser crashes).

## 2. The SFU Solution (V4)
A Selective Forwarding Unit (SFU) acts as a central router. 
- Every user sends exactly **one** outgoing stream (to the SFU server).
- The SFU routes that stream to everyone else.
- **Benefit:** Exponential reduction in client bandwidth and CPU usage. Allows for 50+ users per room.

## 3. Technology Stack Choice
Instead of building an SFU from scratch (highly complex), we will integrate a modern abstraction layer.

### Recommended Provider: LiveKit
- Open source, heavily backed, very strong React ecosystem (`@livekit/components-react`).
- Supports **Simulcast**: Automatically scales down video quality for users with bad internet without affecting users with fast internet.
- Deployment: Self-hosted (Docker) or Cloud Managed.

## 4. Implementation Plan
1. **Remove Old Logic:** Rip out the manual `RTCPeerConnection` and Signaling Channel logic from `VideoCall.tsx`.
2. **Backend Token Generation:** Create `/api/livekit/get-token` in Next.js.
3. **React Integration:** Wrap the Video UI in LiveKit's `<LiveKitRoom>` context.

```tsx
// Example V4 Target Architecture
import { LiveKitRoom, VideoConference } from '@livekit/components-react';

export default function GroupCall({ roomName, userToken }) {
  return (
    <LiveKitRoom
      video={true}
      audio={true}
      token={userToken}
      serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
      connect={true}
    >
      <VideoConference />
    </LiveKitRoom>
  );
}
```