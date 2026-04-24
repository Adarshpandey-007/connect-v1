# Patch 2 - Real-time Chat Resilience

This document outlines the implementation plan for improving resilience and maintaining state synchrony during unreliable network conditions in both the Chat and Video Call components.

## Phase 1: Connection Status UI & State Management

**Goal**: Provide clear visibility into the current WebSocket/Supabase Realtime connection state for the user.

- [x] **Task 1.1: Define Connection State Types**
  - Extract and define a shared type/enum for connection statuses: `'connecting' | 'connected' | 'reconnecting' | 'disconnected'`.
- [x] **Task 1.2: Integrate State into Components**
  - Add reactive variables/state hooks for connection status in both `src/components/chat/Chat.tsx` and `src/components/video/VideoCall.tsx`.
- [x] **Task 1.3: Update UI Indicators**
  - Update the chat header UI to display current connection status text.
  - Add color-coded indicators (e.g., Green for connected, Yellow for reconnecting, Red for disconnected).

## Phase 2: 2-Second Auto-Reconnection Logic

**Goal**: Automatically attempt to restore dropped connections without user intervention, configurable by the user.

- [x] **Task 2.1: Refactor Subscription Logic**
  - In `Chat.tsx`, refactor the existing Supabase channel subscription initialization into a reusable, standalone `connectChannel` function.
- [x] **Task 2.2: Implement Event Listeners**
  - Attach listeners to the channel `.subscribe((status))` event.
  - Specifically handle `CLOSED`, `TIMED_OUT`, and `CHANNEL_ERROR` statuses.
- [x] **Task 2.3: Implement the Reconnection Loop & Toggle**
  - On disconnect events, update local state to `reconnecting`.
  - Add an `autoReconnect` state (defaulting to `false`) and a UI toggle in `Chat.tsx` and `VideoCall.tsx`.
  - If `autoReconnect` is true, trigger a `setTimeout` loop that invokes `connectChannel` every 2000 milliseconds until a `SUBSCRIBED` status is achieved.
  - Added a manual parameter/button via UI to trigger reconnect immediately if `autoReconnect` is off.
- [x] **Task 2.4: Resource Cleanup**
  - Implement cleanup logic in the `useEffect` return block to clear the retry timeout when the component unmounts or upon successful reconnection.

## Phase 3: Redundancy Feature - Missed Message Recovery

**Goal**: Ensure no messages are lost if they were sent by others while the local client was disconnected.

- [x] **Task 3.1: Track Latest Message State**
  - Track the `created_at` timestamp (or UUID) of the latest successfully received message in local state or a ref.
- [x] **Task 3.2: Fetch Missing Messages on Reconnect**
  - Create an effect bridging the transition from `reconnecting` to `connected`.
  - Upon reconnection, trigger a targeted Supabase `select` query fetching all messages where `created_at` > `lastTrackedTimestamp` for the active channel.
- [x] **Task 3.3: Merge State Safely**
  - Merge the recovered messages into the local UI state.
  - Implement deduplication logic (checking message IDs) to ensure overlapping messages aren't rendered twice.

## Phase 4: Redundancy Feature - Optimistic UI & Local Queueing

**Goal**: Allow users to continue "sending" messages while disconnected and automatically flush them to the server upon reconnection.

- [x] **Task 4.1: Extend Local Message Type**
  - Update the message interface/type to include an optional sync status: `syncStatus?: 'pending' | 'sent' | 'failed'`.
- [x] **Task 4.2: Update Message UI**
  - Map `syncStatus` to visual indicators in the message bubble (e.g., a faded color for `pending`, a red warning icon for `failed`).
- [x] **Task 4.3: Implement Offline Interceptor**
  - When the connection state is not `connected`, intercept new outgoing messages.
  - Append them immediately to local state as `pending` and push them to an internal `offlineQueue`.
- [x] **Task 4.4: Implement Queue Processor**
  - Create a processor function that listens for a successful reconnection event.
  - Iterate through the `offlineQueue`, flushing messages to Supabase.
  - Upon successful DB insert, update the local message `syncStatus` to `sent` and clear it from the queue.

## Phase 5: Video Call Connection Resilience

**Goal**: Apply corresponding connection safety nets to the WebRTC signaling flow.

- [x] **Task 5.1: Implement Video Channel Listeners**
  - Mirror the channel state listener logic from Phase 2 into `VideoCall.tsx`.
- [x] **Task 5.2: Conditional UI Interactivity**
  - Disable the "Start Call" button when the signaling server status is anything other than `connected`.
- [x] **Task 5.3: Disconnection Warnings**
  - Display a non-intrusive warning overlay or toast if the signaling connection drops during active WebRTC connection negotiation.

**Update: Phase Completion Summary (April 2026)**
- All goals successfully implemented.
- `autoReconnect` implemented as an explicit opt-in feature via checkboxes in both Chat and Video UI headers (defaulted to off). 
- Manual Reconnect buttons provide fallback when the auto feature is bypassed. User offline queues are gracefully handled.