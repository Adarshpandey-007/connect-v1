# Phase 2: Core Dashboard & Connections (Implementation Log)

This document tracks the step-by-step implementation of Phase 2 logic.

## 1. Structure Changes
- Replaced the global `<Chat />` component in `/src/app/page.tsx` with a new `<Dashboard />` component.
- The Dashboard serves as the central hub (like WhatsApp's main screen) rather than throwing the user straight into a global chat room.

## 2. Components Needed
1. **Dashboard (Client)**: `src/components/dashboard/DashboardUI.tsx`
   - Handles the state for `searchQuery`, `searchResults`, and `connections`.
   - Displays the user's current accepted connections.
2. **Search Bar**:
   - Queries the `profiles` table to find users by `username` or `email`.
   - Filters out the current user's profile.
3. **Connection Requests**:
   - "Connect" button inserts a row into the `connections` table with `status = 'pending'`.
   - When a user accepts, the status changes to `'accepted'` and a new `conversation_id` is spawned logically (or we create a row in `conversations` + `conversation_participants`).

## 3. Database Interaction Scripts (Supabase)
To make this work seamlessly from the frontend, we need the following operations:
- `searchUsers(query)`: Searches `profiles` table.
- `sendConnectionRequest(friendId)`: Inserts into `connections`.
- `fetchPendingRequests()`: Selects `connections` where friend_id is me and status is pending.
- `acceptConnection(connectionId)`: Updates `connections` status to accepted, AND creates a new `conversations` row, AND inserts both users into `conversation_participants`.
- `fetchConnections()`: Gets all accepted connections and their associated `conversation_id`.

## 4. Current Status
- [x] Document Phase 2 workflow.
- [x] Scaffold `DashboardUI.tsx`.
- [x] Update `src/app/page.tsx` to render Dashboard.
- [x] Write Supabase helper functions for connections.
- [x] Integrate Supabase Presence to track and display real-time online status (green dot / gray dot) dynamically via WebSocket channel tracking.