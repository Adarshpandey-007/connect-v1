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
Instead of building an SFU from scratch (highly complex), I integrated a modern abstraction layer.

### Chosen Provider: LiveKit
- Open source, heavily backed, very strong React ecosystem (`@livekit/components-react`).
- Supports **Simulcast**: Automatically scales down video quality for users with bad internet without affecting users with fast internet.
- Deployment: Self-hosted (Docker) or Cloud Managed.

## 4. Implementation Details
1. **Removed Old Logic:** I stripped the manual `RTCPeerConnection` and Signaling Channel logic from `VideoCall.tsx`.
2. **Backend Token Generation:** I created `/api/livekit/get-token` in Next.js to securely issue room tokens.
3. **React Integration:** I wrapped the Video UI in LiveKit's `<LiveKitRoom>` context.

```tsx
// Example V4 Hardened Architecture
import { LiveKitRoom, VideoConference } from '@livekit/components-react';

export default function GroupCall({ roomName, userToken, mediaGrants }) {
  // video and audio are dynamically passed based on early browser checks
  return (
    <LiveKitRoom
      video={mediaGrants.video}
      audio={mediaGrants.audio}
      token={userToken}
      serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
      connect={true}
    >
      <VideoConference />
    </LiveKitRoom>
  );
}
```

## 5. Production Hardening & Critical Lessons

During manual verification, three major device-level integration hurdles were resolved:

### A. Mobile Gesture & Media Permission Prompt Activation
* **The Problem:** On mobile web browsers (e.g., Chrome Android, Safari iOS), any media device request (`navigator.mediaDevices.getUserMedia`) **must** be triggered as the very first operation in a direct user-initiated event (click/tap handler). If any async operations (like calling `setState`, triggering a database call, or sending signaling messages) happen prior to the request, the browser's user gesture context is lost, and the permission prompt is silently blocked.
* **The Solution:** We restructure signaling entry points (`initiateCall()` and `acceptCall()`) to invoke a synchronous `getUserMedia` probe as the absolute first action in the click listener, before resolving any other async state or server calls.

### B. Graceful "Device in Use" Handling
* **The Problem:** In multi-browser/multi-session environments, if two clients on the same OS attempt to connect to a call using the same physical camera, the second client crashes with a `NotReadableError`.
* **The Solution:** We run an isolated pre-check probe using `navigator.mediaDevices.getUserMedia()`. If the camera is locked by another window, we catch the error, toast the user, gracefully fall back to `video={false}` (audio-only), and connect seamlessly without a crash.

### C. Build Optimization & Type Exclusions
* **The Problem:** Vercel/Next.js builds run type checks on all source files referenced in `tsconfig.json`. Extra diagnostic scripts (e.g., using `dotenv`) will trigger build errors if those modules are designated as `devDependencies` and omitted in the production bundle.
* **The Solution:** Configure typescript exclusions in `tsconfig.json` (`"exclude": ["node_modules", "scripts"]`) to ensure administrative tools do not disrupt automated deployment pipelines.