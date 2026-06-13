# Phase 13 — Scalable Video Conferencing (SFU Architecture)

> **Document Version:** 1.0  
> **Status:** Completed [SUCCESS]  
> **Phase:** 13 of V4 Roadmap  
> **Owner:** RTC Specialist  
> **Last Updated:** 2026-06-02  

---

## 1. Feature Overview

### What This Feature Does

Connect V3 uses a **WebRTC Peer-to-Peer (P2P) Mesh** topology for video calls. In a Mesh, every participant establishes a direct `RTCPeerConnection` to every other participant. While this works for 1-on-1 calls, it creates an **O(n²) explosion** in connections, CPU, and bandwidth as participants increase:

| Participants | Outgoing Streams (per user) | Incoming Streams (per user) | Total Connections in Room |
|:---:|:---:|:---:|:---:|
| 2 | 1 | 1 | 2 |
| 4 | 3 | 3 | 12 |
| 6 | 5 | 5 | 30 |
| 10 | 9 | 9 | 90 |
| 20 | 19 | 19 | 380 |

At ~10 users, most consumer browsers crash from CPU/memory exhaustion. The current implementation in [`VideoCall.tsx`](file:///c:/Users/HP/Desktop/connect/src/components/video/VideoCall.tsx) already has a hard cap:

```typescript
// Line 139-141 of the current VideoCall.tsx
if (peerConnections.current.size >= 6) {
  toast.error('Maximum video participants reached. Audio only mode activated for new peers.')
}
```

**Phase 13 replaces this entire architecture** with a **Selective Forwarding Unit (SFU)** powered by [LiveKit](https://livekit.io). Each client sends exactly **one** media stream to the SFU server, which then intelligently forwards it to all other participants. This reduces per-client load from O(n) to O(1), enabling rooms with **50+ simultaneous video participants**.

### Why It Matters

- **Scalability:** Removes the 6-user hard cap; enables enterprise-scale video conferencing.
- **Bandwidth Savings:** Each client uploads one stream instead of N-1. On a 10-user call, that's **~90% reduction** in upstream bandwidth.
- **Simulcast:** The SFU can serve different quality tiers to different users based on their network, ensuring a smooth experience for all.
- **Reliability:** Centralized media routing eliminates the fragile mesh of direct P2P connections that break under asymmetric NATs.
- **Feature Unlock:** SFU architecture enables future features like server-side recording, live streaming (RTMP egress), and AI-powered transcription.

---

## 2. Complexity Assessment

| Dimension | Rating | Justification |
|---|---|---|
| **Overall** | 🔴 **Critical** | Full replacement of the video subsystem with external infrastructure dependency |
| Architecture | Critical | P2P → SFU is a fundamental topology change requiring new server infrastructure |
| Frontend | High | Complete rewrite of `VideoCall.tsx` (696 lines), new component hierarchy |
| Backend | High | New API route for token generation, new environment variables, server deployment |
| Infrastructure | Critical | Requires running/managing a LiveKit server (Docker or cloud) |
| Migration Risk | High | Must preserve 1-on-1 call UX during transition; signaling channel changes |
| Testing | High | Requires multi-device testing, network simulation, browser matrix |

> [!CAUTION]
> This is the highest-complexity feature in the V4 roadmap. A failed deployment or misconfiguration of the SFU server will cause **complete video call outage** for all users. A feature-flag–based rollout strategy is mandatory.

---

## 3. Tech Stack & Dependencies

### New Packages

| Package | Version | Purpose | Install Target |
|---|---|---|---|
| `@livekit/components-react` | `^2.x` | Pre-built React components (`<LiveKitRoom>`, `<VideoConference>`, etc.) | `dependencies` |
| `@livekit/components-styles` | `^1.x` | Default CSS for LiveKit components (customizable) | `dependencies` |
| `livekit-client` | `^2.x` | Low-level LiveKit client SDK (used under the hood by components) | `dependencies` |
| `livekit-server-sdk` | `^2.x` | **Server-side only.** Generates room access tokens (JWT) | `dependencies` |

### Installation Command

```bash
npm install @livekit/components-react @livekit/components-styles livekit-client livekit-server-sdk
```

### Existing Stack (Unchanged)

| Technology | Role in This Feature |
|---|---|
| **Next.js 16 (App Router)** | Hosts the `/api/livekit/get-token` route handler |
| **Supabase Auth** | Provides the authenticated `user.id` and `user.email` for token generation |
| **Supabase Realtime** | Retains role for call invitation signaling (ring/accept/reject), but **no longer carries WebRTC SDP/ICE signals** |
| **Tailwind CSS v4** | Styles the custom video UI wrapper around LiveKit components |
| **lucide-react** | Icons for call controls (Mic, Video, PhoneOff, etc.) |
| **react-hot-toast** | User notifications for call events |

### Environment Variables

```env
# .env.local — Required additions for Phase 13
LIVEKIT_API_KEY=your_api_key_here
LIVEKIT_API_SECRET=your_api_secret_here
NEXT_PUBLIC_LIVEKIT_URL=wss://your-livekit-instance.example.com
```

> [!IMPORTANT]
> `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are **server-only** secrets. They must **never** be prefixed with `NEXT_PUBLIC_` or exposed to the browser. Only `NEXT_PUBLIC_LIVEKIT_URL` is safe for the client.

### LiveKit Server Deployment Options

| Option | Cost | Complexity | Best For |
|---|---|---|---|
| **LiveKit Cloud** (managed) | Pay-per-minute (~$0.004/min/participant) | Very Low | MVP, small teams, rapid prototyping |
| **Self-Hosted (Docker)** | Server costs only (~$20-50/mo VPS) | Medium | Cost control, data sovereignty |
| **Self-Hosted (Kubernetes)** | Server + ops costs | High | Enterprise scale, HA requirements |

---

## 4. Architecture & Data Flow

### 4.1 Architecture Comparison: V3 Mesh vs V4 SFU

```mermaid
graph TB
    subgraph V3["V3: P2P Mesh (Current)"]
        direction TB
        A1["User A<br/>Browser"] <-->|"RTCPeerConnection"| B1["User B<br/>Browser"]
        A1 <-->|"RTCPeerConnection"| C1["User C<br/>Browser"]
        A1 <-->|"RTCPeerConnection"| D1["User D<br/>Browser"]
        B1 <-->|"RTCPeerConnection"| C1
        B1 <-->|"RTCPeerConnection"| D1
        C1 <-->|"RTCPeerConnection"| D1
        
        SIG1["Supabase Realtime<br/>Signaling Channel"]
        A1 -.->|"SDP/ICE"| SIG1
        B1 -.->|"SDP/ICE"| SIG1
        C1 -.->|"SDP/ICE"| SIG1
        D1 -.->|"SDP/ICE"| SIG1
    end

    style V3 fill:#1a0000,stroke:#dc2626,color:#fff
    style SIG1 fill:#1e3a5f,stroke:#3b82f6,color:#fff
```

```mermaid
graph TB
    subgraph V4["V4: SFU Architecture (Target)"]
        direction TB
        SFU["LiveKit SFU Server<br/>Selective Forwarding Unit"]
        
        A2["User A<br/>Browser"] -->|"1 upstream"| SFU
        SFU -->|"N-1 downstreams"| A2
        
        B2["User B<br/>Browser"] -->|"1 upstream"| SFU
        SFU -->|"N-1 downstreams"| B2
        
        C2["User C<br/>Browser"] -->|"1 upstream"| SFU
        SFU -->|"N-1 downstreams"| C2
        
        D2["User D<br/>Browser"] -->|"1 upstream"| SFU
        SFU -->|"N-1 downstreams"| D2

        API["Next.js API Route<br/>/api/livekit/get-token"]
        SUPA["Supabase Auth + Realtime"]
        
        A2 -.->|"Auth + Ring Signal"| SUPA
        SUPA -.->|"JWT userId"| API
        API -.->|"Room Token"| A2
    end

    style V4 fill:#001a00,stroke:#16a34a,color:#fff
    style SFU fill:#7c3aed,stroke:#a78bfa,color:#fff
    style API fill:#1e3a5f,stroke:#3b82f6,color:#fff
    style SUPA fill:#1e3a5f,stroke:#3b82f6,color:#fff
```

### 4.2 End-to-End Call Flow (V4)

```mermaid
sequenceDiagram
    actor A as User A (Caller)
    participant SB as Supabase Realtime
    actor B as User B (Callee)
    participant API as /api/livekit/get-token
    participant LK as LiveKit SFU Server

    Note over A,LK: Phase 1 — Call Invitation (via Supabase Realtime)
    A->>SB: broadcast("call-request", {roomName, callerId})
    SB->>B: Receive call-request event
    B->>B: Show incoming call UI + ringtone

    Note over A,LK: Phase 2 — Call Accepted
    B->>SB: broadcast("call-accept", {calleeId})
    SB->>A: Receive call-accept event

    Note over A,LK: Phase 3 — Token Acquisition (Parallel)
    par User A gets token
        A->>API: POST {roomName, identity: userA_id}
        API->>API: Verify Supabase auth session
        API->>API: Generate LiveKit JWT (AccessToken)
        API-->>A: {token: "eyJ..."}
    and User B gets token
        B->>API: POST {roomName, identity: userB_id}
        API->>API: Verify Supabase auth session
        API->>API: Generate LiveKit JWT (AccessToken)
        API-->>B: {token: "eyJ..."}
    end

    Note over A,LK: Phase 4 — Media Session (via LiveKit)
    A->>LK: Connect with token + publish tracks
    B->>LK: Connect with token + publish tracks
    LK->>B: Forward User A's video/audio tracks
    LK->>A: Forward User B's video/audio tracks
    
    Note over A,LK: Phase 5 — Call End
    A->>LK: Disconnect from room
    A->>SB: broadcast("call-end", {senderId})
    SB->>B: Receive call-end event
    B->>LK: Disconnect from room
```

### 4.3 Simulcast Layer Architecture

LiveKit's Simulcast feature encodes each video track at multiple quality layers simultaneously. The SFU server selects which layer to forward to each subscriber based on their available bandwidth and the size of the video element they're rendering.

```mermaid
graph LR
    subgraph Publisher["Publisher (User A)"]
        CAM["Camera Input<br/>1080p source"]
        CAM --> HQ["High Quality<br/>1080p @ 2.5 Mbps"]
        CAM --> MQ["Medium Quality<br/>540p @ 600 Kbps"]
        CAM --> LQ["Low Quality<br/>180p @ 150 Kbps"]
    end

    subgraph SFU["LiveKit SFU"]
        ROUTER["Selective<br/>Forwarder"]
        HQ --> ROUTER
        MQ --> ROUTER
        LQ --> ROUTER
    end

    subgraph Subscribers["Subscribers"]
        ROUTER -->|"HQ (1080p)"| S1["User B<br/>Fiber / Full-screen"]
        ROUTER -->|"MQ (540p)"| S2["User C<br/>WiFi / Grid view"]
        ROUTER -->|"LQ (180p)"| S3["User D<br/>4G / Thumbnail"]
    end

    style Publisher fill:#1e3a5f,stroke:#3b82f6,color:#fff
    style SFU fill:#7c3aed,stroke:#a78bfa,color:#fff
    style Subscribers fill:#065f46,stroke:#10b981,color:#fff
```

### 4.4 Room Name Convention

Room names must be deterministic and unique per conversation context:

```typescript
// For 1-on-1 chats — use the conversation UUID directly
const roomName = `connect-dm-${conversationId}`

// For group calls — use the group UUID
const roomName = `connect-group-${groupId}`
```

This ensures that multiple users joining the "same call" always connect to the same LiveKit room.

---

## 5. Implementation Checkpoints

### Checkpoint 1: LiveKit Server Provisioning

**Goal:** A running LiveKit server accessible from the internet with valid API credentials.

| # | Task | Details |
|---|---|---|
| 1.1 | Choose deployment strategy | LiveKit Cloud (fastest) or Docker self-hosted |
| 1.2 | Generate API key pair | `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` from dashboard or config |
| 1.3 | Configure `.env.local` | Add all three environment variables |
| 1.4 | Verify connectivity | `curl` or browser test to `NEXT_PUBLIC_LIVEKIT_URL` returns WebSocket upgrade |

**Docker Self-Hosted Quick Start:**

```yaml
# docker-compose.livekit.yml
version: "3.9"
services:
  livekit:
    image: livekit/livekit-server:latest
    command: --config /etc/livekit.yaml
    restart: unless-stopped
    ports:
      - "7880:7880"   # HTTP API
      - "7881:7881"   # WebRTC (TCP)
      - "7882:7882/udp" # WebRTC (UDP)
    volumes:
      - ./livekit.yaml:/etc/livekit.yaml

  # Optional: LiveKit Egress (for recording)
  # egress:
  #   image: livekit/egress:latest
  #   environment:
  #     - EGRESS_CONFIG_FILE=/etc/egress.yaml
```

```yaml
# livekit.yaml
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 60000
  use_external_ip: true
keys:
  # Replace with a cryptographically secure key pair
  APIdxxxxxxxxx: "your-secret-key-here"
logging:
  level: info
turn:
  enabled: true
  domain: your-turn-domain.com
  tls_port: 5349
  udp_port: 3478
```

**Acceptance Criteria:**
- [ ] LiveKit server is running and reachable at the configured URL
- [ ] API key pair is stored securely in `.env.local`
- [ ] Server responds to health check (`GET /` returns 200)
- [ ] WebSocket connection (`wss://`) can be established from a browser

---

### Checkpoint 2: Token Generation API Route

**Goal:** A secure Next.js API route that mints short-lived LiveKit room tokens for authenticated users.

**File:** `src/app/api/livekit/get-token/route.ts`

```typescript
import { AccessToken } from 'livekit-server-sdk';
import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate the user via Supabase
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized: Valid session required' },
        { status: 401 }
      );
    }

    // 2. Parse and validate request body
    const body = await request.json();
    const { roomName } = body;

    if (!roomName || typeof roomName !== 'string') {
      return NextResponse.json(
        { error: 'Bad Request: roomName is required' },
        { status: 400 }
      );
    }

    // 3. Validate room name format (prevent injection)
    const ROOM_NAME_REGEX = /^connect-(dm|group)-[a-f0-9-]{36}$/;
    if (!ROOM_NAME_REGEX.test(roomName)) {
      return NextResponse.json(
        { error: 'Bad Request: Invalid room name format' },
        { status: 400 }
      );
    }

    // 4. Verify environment variables
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!apiKey || !apiSecret) {
      console.error('LiveKit API credentials not configured');
      return NextResponse.json(
        { error: 'Internal Server Error: Video service not configured' },
        { status: 500 }
      );
    }

    // 5. Authorize: Verify user has access to this conversation/group
    // For DM rooms: check conversation membership
    if (roomName.startsWith('connect-dm-')) {
      const conversationId = roomName.replace('connect-dm-', '');
      const { data: membership, error: memberError } = await supabase
        .from('conversation_participants')
        .select('id')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .single();

      if (memberError || !membership) {
        return NextResponse.json(
          { error: 'Forbidden: Not a participant of this conversation' },
          { status: 403 }
        );
      }
    }

    // For Group rooms: check group membership
    if (roomName.startsWith('connect-group-')) {
      const groupId = roomName.replace('connect-group-', '');
      const { data: membership, error: memberError } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('group_id', groupId)
        .eq('user_id', user.id)
        .single();

      if (memberError || !membership) {
        return NextResponse.json(
          { error: 'Forbidden: Not a member of this group' },
          { status: 403 }
        );
      }
    }

    // 6. Generate the LiveKit access token
    const participantIdentity = user.id;
    const participantName = user.email?.split('@')[0] || 'Anonymous';

    const token = new AccessToken(apiKey, apiSecret, {
      identity: participantIdentity,
      name: participantName,
      // Token expires in 6 hours (covers long meetings)
      ttl: '6h',
    });

    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,  // For data messages (e.g., chat within call)
    });

    const jwt = await token.toJwt();

    return NextResponse.json({ token: jwt });
  } catch (error) {
    console.error('Token generation error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
```

> [!NOTE]
> The route uses the **server-side** Supabase client (`@/lib/supabase/server`) to verify the user's session from the request cookies. This ensures that only authentically logged-in Connect users can request a LiveKit token, and only for rooms they are a member of.

**Acceptance Criteria:**
- [ ] `POST /api/livekit/get-token` with valid session + roomName returns `{ token: "..." }`
- [ ] Unauthenticated requests return 401
- [ ] Invalid roomName format returns 400
- [ ] User not in the conversation/group returns 403
- [ ] Missing env vars return 500 with no secret leakage
- [ ] Token TTL is set appropriately (6 hours)

---

### Checkpoint 3: Frontend Component Migration

**Goal:** Replace the 696-line manual `RTCPeerConnection` component with a LiveKit-powered implementation that preserves all existing UX: call/accept/reject, mic/video toggle, and active speaker detection.

#### 3.1 New Component: `VideoCallV4.tsx`

**File:** `src/components/video/VideoCallV4.tsx`

```typescript
'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  LiveKitRoom,
  VideoConference,
  RoomAudioRenderer,
  ControlBar,
  useTracks,
  useParticipants,
  useRoomContext,
  TrackToggle,
} from '@livekit/components-react'
import '@livekit/components-styles'
import { Track, RoomEvent, ConnectionState } from 'livekit-client'
import {
  Video,
  Mic,
  MicOff,
  VideoOff,
  PhoneOff,
  Phone,
  Loader2,
  Users,
  MonitorUp,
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
  }, [conversationId, currentUser.id, isGroup, partnerName, supabase])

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
        <div className="relative bg-black md:rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center flex-1 h-full md:border border-gray-800">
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
      <div className="w-full h-full flex flex-col relative">
        <LiveKitRoom
          video={true}
          audio={true}
          token={token}
          serverUrl={livekitUrl}
          connect={true}
          onConnected={handleConnected}
          onDisconnected={handleDisconnected}
          onError={handleError}
          // Apply Connect's dark theme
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
```

#### 3.2 Feature Flag: Gradual Rollout

To safely migrate without breaking existing calls, use a feature flag:

**File:** `src/lib/features.ts`

```typescript
/**
 * Feature flags for gradual rollout of V4 features.
 * In production, these should be backed by a remote config service
 * (e.g., LaunchDarkly, Supabase Edge Config, or a simple DB flag).
 */
export const FeatureFlags = {
  /** Use LiveKit SFU instead of P2P Mesh for video calls */
  USE_SFU_VIDEO: process.env.NEXT_PUBLIC_USE_SFU_VIDEO === 'true',
} as const
```

**File:** `src/components/video/VideoCallSwitch.tsx`

```typescript
'use client'

import { FeatureFlags } from '@/lib/features'
import VideoCall from './VideoCall'        // V3 P2P Mesh (legacy)
import VideoCallV4 from './VideoCallV4'    // V4 LiveKit SFU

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
export default function VideoCallSwitch(props: VideoCallSwitchProps) {
  if (FeatureFlags.USE_SFU_VIDEO) {
    return <VideoCallV4 {...props} />
  }
  return <VideoCall {...props} />
}
```

**Acceptance Criteria:**
- [ ] `VideoCallV4.tsx` renders the idle call bar identically to the current UX
- [ ] Clicking "Call" fetches a token and connects to LiveKit room
- [ ] Accept/Reject/End signals flow correctly through Supabase Realtime
- [ ] `VideoCallSwitch` correctly routes between V3 and V4 based on feature flag
- [ ] Active speaker detection works (provided by LiveKit components natively)
- [ ] Mic/Video toggle works
- [ ] All LiveKit styles render correctly in the dark theme

---

### Checkpoint 4: LiveKit Theme Customization

**Goal:** Override LiveKit's default component styles to match Connect's `bg-[#0d1117]` / `bg-[#161b22]` dark theme.

**File:** `src/app/globals.css` (additions)

```css
/* ─── LiveKit Theme Overrides for Connect Dark Theme ─── */
[data-lk-theme="default"] {
  --lk-bg: #0d1117;
  --lk-bg2: #161b22;
  --lk-control-bg: #161b22;
  --lk-control-hover-bg: #21262d;
  --lk-fg: #e6edf3;
  --lk-border-color: #30363d;
  --lk-accent-bg: #2563eb;         /* blue-600 */
  --lk-accent-fg: #ffffff;
  --lk-danger-bg: #dc2626;         /* red-600 */
  --lk-danger-fg: #ffffff;
  --lk-connection-excellent: #22c55e;
  --lk-connection-good: #eab308;
  --lk-connection-poor: #ef4444;
  --lk-participant-tile-bg: #0d1117;
  --lk-border-radius: 0.75rem;
}
```

**Acceptance Criteria:**
- [ ] LiveKit components visually blend with Connect's dark theme
- [ ] No jarring white backgrounds or unstyled elements
- [ ] Control bar matches the existing call controls aesthetic

---

### Checkpoint 5: Screen Sharing Integration

**Goal:** Enable screen sharing within LiveKit rooms, using LiveKit's built-in screen share track management.

LiveKit's `<VideoConference>` component includes screen sharing support out of the box. The `<ControlBar>` component rendered within `<VideoConference>` provides a screen share toggle button automatically.

For custom control implementations:

```typescript
import { TrackToggle } from '@livekit/components-react'
import { Track } from 'livekit-client'
import { MonitorUp } from 'lucide-react'

function ScreenShareButton() {
  return (
    <TrackToggle
      source={Track.Source.ScreenShare}
      className="p-2 sm:p-3 rounded-full bg-gray-800 text-white hover:bg-gray-700 transition-all duration-300 hover:scale-110"
    >
      <MonitorUp size={16} className="sm:w-[20px] sm:h-[20px]" />
    </TrackToggle>
  )
}
```

**Acceptance Criteria:**
- [ ] Screen sharing can be started/stopped from the control bar
- [ ] Shared screen is displayed prominently in the grid (LiveKit handles this)
- [ ] Multiple participants can share screens simultaneously
- [ ] Screen share works on Chrome, Firefox, and Edge

---

### Checkpoint 6: Database Migration (Call Logs)

**Goal:** Add optional server-side call logging for analytics and audit trails.

**File:** `supabase_v4_phase13_migration.sql`

```sql
-- Phase 13: SFU Video Call Logging
-- Reversible migration for call history and analytics

-- 1. Create call_sessions table for tracking LiveKit rooms
CREATE TABLE IF NOT EXISTS call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_name TEXT NOT NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
  initiated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER GENERATED ALWAYS AS (
    EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at))::INTEGER
  ) STORED,
  max_participants INTEGER DEFAULT 0,
  call_type TEXT NOT NULL CHECK (call_type IN ('dm', 'group')) DEFAULT 'dm',
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'missed', 'rejected')) DEFAULT 'active'
);

-- 2. Create call_participants table for per-user session tracking
CREATE TABLE IF NOT EXISTS call_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES call_sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  left_at TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER GENERATED ALWAYS AS (
    EXTRACT(EPOCH FROM (COALESCE(left_at, NOW()) - joined_at))::INTEGER
  ) STORED
);

-- 3. Enable RLS
ALTER TABLE call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_participants ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
-- Users can view call sessions they participated in
CREATE POLICY "Users can view their call sessions"
ON call_sessions FOR SELECT
USING (
  initiated_by = auth.uid() OR
  EXISTS (
    SELECT 1 FROM call_participants
    WHERE call_participants.session_id = call_sessions.id
    AND call_participants.user_id = auth.uid()
  )
);

-- Users can view their own participation records
CREATE POLICY "Users can view their own call participation"
ON call_participants FOR SELECT
USING (user_id = auth.uid());

-- 5. Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_call_sessions_conversation
ON call_sessions(conversation_id);

CREATE INDEX IF NOT EXISTS idx_call_sessions_group
ON call_sessions(group_id);

CREATE INDEX IF NOT EXISTS idx_call_participants_user
ON call_participants(user_id);

CREATE INDEX IF NOT EXISTS idx_call_participants_session
ON call_participants(session_id);

-- ═══════════════════════════════════════════════════════════════
-- ROLLBACK SCRIPT (run to reverse this migration)
-- ═══════════════════════════════════════════════════════════════
-- DROP TABLE IF EXISTS call_participants CASCADE;
-- DROP TABLE IF EXISTS call_sessions CASCADE;
```

**Acceptance Criteria:**
- [ ] Migration runs without errors on the Supabase database
- [ ] RLS policies prevent users from viewing other users' call history
- [ ] Rollback script cleanly removes all Phase 13 objects
- [ ] `call_sessions.duration_seconds` auto-computes correctly

---

### Checkpoint 7: LiveKit Webhook Integration (Optional, Advanced)

**Goal:** Receive server-side callbacks from LiveKit for room lifecycle events (participant joined, left, room closed) to update `call_sessions` and `call_participants`.

**File:** `src/app/api/livekit/webhook/route.ts`

```typescript
import { WebhookReceiver } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const receiver = new WebhookReceiver(
  process.env.LIVEKIT_API_KEY!,
  process.env.LIVEKIT_API_SECRET!
);

// Use the service role client for server-side DB operations
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(request: NextRequest) {
  try {
    const body = await request.text();
    const authHeader = request.headers.get('authorization') || '';

    // Verify the webhook signature
    const event = await receiver.receive(body, authHeader);

    switch (event.event) {
      case 'room_started': {
        const roomName = event.room?.name;
        if (!roomName) break;

        const callType = roomName.startsWith('connect-group-') ? 'group' : 'dm';
        const refId = roomName.replace(/^connect-(dm|group)-/, '');

        await supabase.from('call_sessions').insert({
          room_name: roomName,
          conversation_id: callType === 'dm' ? refId : null,
          group_id: callType === 'group' ? refId : null,
          call_type: callType,
          status: 'active',
        });
        break;
      }

      case 'participant_joined': {
        const roomName = event.room?.name;
        const participantId = event.participant?.identity;
        if (!roomName || !participantId) break;

        const { data: session } = await supabase
          .from('call_sessions')
          .select('id, max_participants')
          .eq('room_name', roomName)
          .eq('status', 'active')
          .single();

        if (session) {
          await supabase.from('call_participants').insert({
            session_id: session.id,
            user_id: participantId,
          });

          // Update max_participants
          const { count } = await supabase
            .from('call_participants')
            .select('*', { count: 'exact', head: true })
            .eq('session_id', session.id)
            .is('left_at', null);

          if (count && count > (session.max_participants || 0)) {
            await supabase
              .from('call_sessions')
              .update({ max_participants: count })
              .eq('id', session.id);
          }
        }
        break;
      }

      case 'participant_left': {
        const roomName = event.room?.name;
        const participantId = event.participant?.identity;
        if (!roomName || !participantId) break;

        const { data: session } = await supabase
          .from('call_sessions')
          .select('id')
          .eq('room_name', roomName)
          .eq('status', 'active')
          .single();

        if (session) {
          await supabase
            .from('call_participants')
            .update({ left_at: new Date().toISOString() })
            .eq('session_id', session.id)
            .eq('user_id', participantId)
            .is('left_at', null);
        }
        break;
      }

      case 'room_finished': {
        const roomName = event.room?.name;
        if (!roomName) break;

        await supabase
          .from('call_sessions')
          .update({
            ended_at: new Date().toISOString(),
            status: 'completed',
          })
          .eq('room_name', roomName)
          .eq('status', 'active');
        break;
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json({ error: 'Invalid webhook' }, { status: 400 });
  }
}
```

> [!WARNING]
> The webhook route uses the **`SUPABASE_SERVICE_ROLE_KEY`** to bypass RLS, since the LiveKit server is acting on behalf of the system, not a specific user. This key must be handled with extreme care and **never** exposed to the client.

**Acceptance Criteria:**
- [ ] Webhook endpoint validates LiveKit's signature
- [ ] `room_started` creates a `call_sessions` row
- [ ] `participant_joined` / `participant_left` creates/updates `call_participants` rows
- [ ] `room_finished` marks the session as completed with an end time
- [ ] Invalid signatures return 400

---

### Checkpoint 8: End-to-End Integration Testing

**Goal:** Validate the complete flow across multiple browsers/devices.

See [Section 8: Testing Strategy](#8-testing-strategy) for full details.

**Acceptance Criteria:**
- [ ] 1-on-1 call works (Chrome ↔ Firefox)
- [ ] Group call with 5+ participants works
- [ ] Feature flag toggle switches between V3 and V4 without errors
- [ ] Call survives a brief network interruption (LiveKit auto-reconnect)
- [ ] All call controls (mic, video, screen share, end) function correctly
- [ ] Mobile Safari can join and participate in calls

---

## 6. Possible Problems & Solutions

| # | Problem | Likelihood | Impact | Mitigation Strategy |
|---|---|:---:|:---:|---|
| 1 | **LiveKit server downtime** — Cloud or self-hosted server becomes unreachable | Medium | 🔴 Critical | Implement health checks. Feature flag allows instant rollback to V3 P2P Mesh. Display clear "Video service unavailable" message. Consider multi-region deployment for LiveKit Cloud. |
| 2 | **Migration regression** — Breaking existing 1-on-1 call flows during transition | High | 🔴 Critical | Use `VideoCallSwitch` with feature flag. Run V3 and V4 in parallel. Never remove V3 code until V4 is validated for ≥2 weeks in production. |
| 3 | **Token generation auth bypass** — Attacker crafts requests to `/api/livekit/get-token` | Medium | 🔴 Critical | Always verify Supabase session server-side. Validate room name format with regex. Check conversation/group membership before issuing tokens. Rate-limit the endpoint. |
| 4 | **NAT traversal failures** — Some corporate/university networks block UDP entirely | Medium | 🟡 High | Configure TURN servers in LiveKit config. LiveKit supports built-in TURN. Use `turn.enabled: true` with TLS on port 443 to bypass firewalls. |
| 5 | **Simulcast quality degradation** — Video quality drops unexpectedly on poor networks | Medium | 🟡 High | LiveKit handles this automatically, but add a UI indicator showing connection quality (good/fair/poor). Provide manual quality override option in call settings. |
| 6 | **Self-hosted Docker complexity** — Server requires careful port forwarding, TLS, and domain config | High | 🟡 High | Provide a `docker-compose.yml` in the repo. Document required ports (7880-7882). Use Caddy or nginx for TLS termination. Consider LiveKit Cloud for MVP. |
| 7 | **Screen sharing differences** — LiveKit's screen share API differs from raw `getDisplayMedia()` | Low | 🟡 Medium | LiveKit's `<VideoConference>` component handles screen sharing out of the box. Test on all target browsers. Fall back to `TrackToggle` with `Track.Source.ScreenShare`. |
| 8 | **Mobile Safari WebRTC quirks** — Safari has unique constraints around autoplay, camera access, and VP8/VP9 codec support | High | 🟡 High | LiveKit's client SDK handles Safari-specific workarounds internally. Test on iOS 16+. Ensure `playsInline` attribute is set (LiveKit does this). Use H.264 as fallback codec. |
| 9 | **LiveKit Cloud costs at scale** — $0.004/participant-minute adds up with heavy usage | Medium | 🟡 Medium | Monitor usage via LiveKit dashboard. Set room-level participant limits. Implement auto-close for idle rooms (no participants for >5 min). Migrate to self-hosted if costs exceed $200/mo. |
| 10 | **Environment variable misconfiguration** — Deploying with wrong/missing `LIVEKIT_API_KEY` or `LIVEKIT_API_SECRET` | Medium | 🔴 Critical | Validate env vars at API route level with clear error messages. Add a `/api/health/livekit` endpoint that checks connectivity. Block deployment if vars are missing (CI check). |
| 11 | **Room name collisions** — Two conversations could theoretically generate the same room name | Very Low | 🟡 Medium | Room names use UUIDs (`connect-dm-{uuid}`), making collision probability negligible (~2⁻¹²² for UUIDv4). No action needed. |
| 12 | **Token theft/replay** — Stolen JWT used to join unauthorized rooms | Low | 🔴 Critical | Tokens have a 6-hour TTL. Room names are validated against user membership. LiveKit server rejects expired tokens. Consider shorter TTL (1 hour) for sensitive deployments. |
| 13 | **Webhook delivery failures** — LiveKit can't reach the webhook endpoint (firewall, DNS, downtime) | Medium | 🟢 Low | Call logging is non-critical. Configure LiveKit webhook retries (3 attempts with exponential backoff). Add monitoring/alerting for webhook failures. |
| 14 | **Audio echo / feedback loops** — Users without headphones create echo | Medium | 🟡 Medium | LiveKit's client SDK includes built-in acoustic echo cancellation (AEC), noise suppression (NS), and auto gain control (AGC). No extra configuration needed. |
| 15 | **Reconnection after network switch** — User switches from WiFi to cellular mid-call | Medium | 🟡 High | LiveKit client SDK has built-in reconnection logic with configurable retry attempts. Set `adaptiveStream: true` and `dynacast: true` on the `RoomOptions` for optimal behavior. |

---

## 7. Security Considerations

### 7.1 Authentication & Authorization

| Concern | Protection |
|---|---|
| **Unauthenticated token requests** | API route verifies Supabase session via server-side `getUser()` before issuing any token |
| **Unauthorized room access** | Token generation checks conversation/group membership in the database; a user not in the conversation cannot get a token for that room |
| **Room name injection** | Strict regex validation (`/^connect-(dm|group)-[a-f0-9-]{36}$/`) prevents arbitrary room names |
| **Token scope** | Each token is scoped to a specific room with explicit grants (`canPublish`, `canSubscribe`) |

### 7.2 Secret Management

| Secret | Storage | Exposure Risk |
|---|---|---|
| `LIVEKIT_API_KEY` | `.env.local` (server-only) | Never sent to browser. Not prefixed with `NEXT_PUBLIC_`. |
| `LIVEKIT_API_SECRET` | `.env.local` (server-only) | Same. Used only in API routes and webhook handler. |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` (server-only) | Used only by webhook route. Bypasses RLS — handle with extreme care. |
| `NEXT_PUBLIC_LIVEKIT_URL` | `.env.local` (public) | Safe to expose. This is the WebSocket URL clients connect to. |

### 7.3 Network Security

| Concern | Mitigation |
|---|---|
| **Man-in-the-middle attacks** | LiveKit uses DTLS-SRTP for all WebRTC media (encrypted in transit). Control plane uses WSS (TLS). |
| **DDoS on LiveKit server** | Use LiveKit Cloud (has built-in DDoS protection) or configure rate limiting on self-hosted instances. |
| **WebSocket upgrade hijacking** | Tokens are verified on every WebSocket connection. Invalid/expired tokens are rejected immediately. |

### 7.4 End-to-End Encryption (E2EE)

> [!NOTE]
> LiveKit supports optional **end-to-end encryption** via [LiveKit's E2EE module](https://docs.livekit.io/guides/e2ee/). In E2EE mode, the SFU server forwards encrypted frames without being able to decrypt them. This is an advanced feature that can be enabled in Phase 14 (Security Hardening) for maximum privacy.

```typescript
// Future: Enable E2EE in LiveKitRoom
<LiveKitRoom
  token={token}
  serverUrl={livekitUrl}
  options={{
    e2ee: {
      keyProvider: new ExternalE2EEKeyProvider(),
      worker: new Worker(new URL('livekit-client/e2ee-worker', import.meta.url)),
    },
  }}
/>
```

### 7.5 Rate Limiting

The `/api/livekit/get-token` endpoint should be rate-limited to prevent abuse:

```typescript
// Recommended: Apply Upstash Redis rate limiting (Phase 14)
// For now, apply a basic in-memory rate limit:
const tokenRequests = new Map<string, number[]>()
const RATE_LIMIT = 10 // max 10 token requests per minute per user

function isRateLimited(userId: string): boolean {
  const now = Date.now()
  const requests = tokenRequests.get(userId) || []
  const recent = requests.filter(t => now - t < 60_000)
  tokenRequests.set(userId, recent)
  
  if (recent.length >= RATE_LIMIT) return true
  recent.push(now)
  return false
}
```

---

## 8. Testing Strategy

### 8.1 Unit Tests

| Test | Description | Tool |
|---|---|---|
| Token generation logic | Mock Supabase auth, verify JWT output contains correct room + identity | Jest / Vitest |
| Room name validation | Test regex against valid/invalid room names | Jest / Vitest |
| Feature flag switching | Verify `VideoCallSwitch` renders correct component | React Testing Library |
| Rate limiter | Verify requests are blocked after threshold | Jest |

### 8.2 Integration Tests

| Test | Description | Method |
|---|---|---|
| `/api/livekit/get-token` happy path | Authenticated user gets valid token | `fetch()` in test with real Supabase session |
| `/api/livekit/get-token` unauthorized | No session → 401 | Direct HTTP request without cookies |
| `/api/livekit/get-token` forbidden | User not in conversation → 403 | Authenticated but wrong conversation ID |
| Webhook signature validation | Valid vs invalid signatures | POST to `/api/livekit/webhook` with crafted headers |

### 8.3 End-to-End Tests

| Scenario | Steps | Expected Result | Browser Matrix |
|---|---|---|---|
| **1-on-1 call** | User A calls User B. B accepts. Both see each other's video. A ends call. | Both cameras stream; call ends cleanly | Chrome ↔ Firefox |
| **Group call (5 users)** | User A starts call. 4 others join. Grid shows all 5. | All 5 participants visible; audio works | Chrome × 5 |
| **Call rejection** | User A calls User B. B declines. | A sees "declined" toast; both return to idle | Chrome ↔ Chrome |
| **Mid-call network drop** | User A disconnects WiFi for 5 seconds, then reconnects | LiveKit auto-reconnects; brief freeze then recovery | Chrome |
| **Screen share** | User A shares screen during active call | Screen appears as primary tile for all participants | Chrome, Edge |
| **Mobile join** | User on iOS Safari joins a group call | Camera/mic works; grid layout adapts to mobile | Mobile Safari |
| **Feature flag rollback** | Set `NEXT_PUBLIC_USE_SFU_VIDEO=false` | V3 P2P Mesh component renders; V4 is not loaded | Chrome |
| **Simulcast quality** | Throttle network to 500kbps using DevTools | Video auto-downgrades to low quality; no crash | Chrome |

### 8.4 Performance Benchmarks

| Metric | P2P Mesh (V3) | SFU (V4 Target) | Measurement Method |
|---|---|---|---|
| Max participants (video) | 6 (hard cap) | 50+ | Manual test with increasing participants |
| CPU usage (10 users) | >95% (crash) | <30% | Chrome Task Manager |
| Upstream bandwidth (10 users) | ~9× bitrate | ~1× bitrate | WebRTC internals (`chrome://webrtc-internals`) |
| Connection setup time | 3-8 sec (per peer) | 1-2 sec (to SFU) | Stopwatch from "Call" to first frame |
| Reconnection time | Manual (broken) | <3 sec (auto) | Network toggle test |

### 8.5 Load Testing

For validating the SFU server under heavy load:

```bash
# Use LiveKit's built-in load testing tool
docker run --rm \
  livekit/livekit-cli \
  load-test \
  --url wss://your-livekit-server.com \
  --api-key YOUR_API_KEY \
  --api-secret YOUR_API_SECRET \
  --room load-test-room \
  --publishers 20 \
  --subscribers 80 \
  --duration 120s
```

**Target:** The server should handle 20 publishers + 80 subscribers (100 total connections) for 2 minutes without packet loss >1% or CPU >80%.

---

## Appendix A: File Change Summary

| File | Action | Description |
|---|---|---|
| `src/components/video/VideoCallV4.tsx` | **Create** | New LiveKit-powered video call component |
| `src/components/video/VideoCallSwitch.tsx` | **Create** | Feature flag router between V3 and V4 |
| `src/components/video/VideoCall.tsx` | **Preserve** | Keep as V3 fallback; do not delete until V4 is proven |
| `src/app/api/livekit/get-token/route.ts` | **Create** | Token generation API route |
| `src/app/api/livekit/webhook/route.ts` | **Create** | Webhook handler for call logging |
| `src/lib/features.ts` | **Create** | Feature flag definitions |
| `src/app/globals.css` | **Modify** | Add LiveKit theme CSS variable overrides |
| `.env.local` | **Modify** | Add `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `NEXT_PUBLIC_LIVEKIT_URL` |
| `supabase_v4_phase13_migration.sql` | **Create** | Call sessions and participants tables |
| `package.json` | **Modify** | Add LiveKit dependencies |
| `docker-compose.livekit.yml` | **Create** | Self-hosted LiveKit server config |
| `livekit.yaml` | **Create** | LiveKit server configuration |

## Appendix B: Migration Checklist

> [!IMPORTANT]
> Follow this exact order to ensure zero downtime during migration.

- [ ] **Step 1:** Deploy LiveKit server (Cloud or Docker) and verify health
- [ ] **Step 2:** Add env vars to `.env.local` and Vercel/hosting dashboard
- [ ] **Step 3:** Install LiveKit npm packages
- [ ] **Step 4:** Run `supabase_v4_phase13_migration.sql` against the database
- [ ] **Step 5:** Deploy `VideoCallV4.tsx`, `VideoCallSwitch.tsx`, and API routes **with feature flag OFF** (`NEXT_PUBLIC_USE_SFU_VIDEO=false`)
- [ ] **Step 6:** Internal testing with feature flag ON in staging
- [ ] **Step 7:** Enable feature flag for 10% of users (canary rollout)
- [ ] **Step 8:** Monitor error rates, call quality metrics, and user feedback for 48 hours
- [ ] **Step 9:** Ramp to 50%, then 100% over 1 week
- [ ] **Step 10:** After 2 weeks at 100% with no regressions, mark V3 `VideoCall.tsx` as deprecated
- [ ] **Step 11:** Remove V3 code and `VideoCallSwitch.tsx` in a future cleanup PR

## Appendix C: Cost Estimation

### LiveKit Cloud Pricing (as of 2026)

| Tier | Rate | Example (10-user call, 1 hour) |
|---|---|---|
| **Published minutes** | ~$0.006/min | 10 users × 60 min × $0.006 = **$3.60** |
| **Subscribed minutes** | ~$0.002/min | 10 users × 9 subscriptions × 60 min × $0.002 = **$10.80** |
| **Total** | — | **~$14.40/hour** for a 10-person call |

### Self-Hosted Cost Estimate

| Resource | Spec | Monthly Cost |
|---|---|---|
| VPS (Hetzner/DigitalOcean) | 4 vCPU, 8GB RAM, 200Mbps | ~$24–48/mo |
| Bandwidth (1TB included) | Most VPS include sufficient | $0 |
| TLS Certificate | Let's Encrypt | $0 |
| Domain | Subdomain of existing | $0 |
| **Total** | — | **~$24–48/mo flat** regardless of usage |

> [!TIP]
> For teams with regular video usage (>5 hours/week of group calls), self-hosted LiveKit pays for itself within the first month compared to LiveKit Cloud.
