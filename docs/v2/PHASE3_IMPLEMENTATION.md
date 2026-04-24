# Phase 3: The Isolated Chat Experience (Implementation Log)

This document tracks the step-by-step implementation of Phase 3 logic.

## 1. Structure Changes
- Moving from a global chat room to isolated rooms based on `conversation_id`.
- Creating a dynamic Next.js route: `src/app/chat/[id]/page.tsx`.

## 2. Components Needed
1. **Chat Route**: `src/app/chat/[id]/page.tsx`
   - Validates that the current user is actually a participant of `[id]`.
   - Fetches the initial message load.
2. **Refactored ChatUI**: `src/components/chat/Chat.tsx`
   - Accepts `conversationId` as a prop.
   - Filters all Supabase inserts and real-time subscriptions by `conversation_id`.
   - Incorporates Infinite Scrolling (Pagination).
   - Incorporates Typing Indicators ("User is typing...").
   - Integrates Read Receipts (status: 'sent' | 'delivered' | 'read').

## 3. Database Interaction Scripts (Supabase)
- `fetchMessages(conversationId, page)`: Gets messages sorted by time, paginated.
- `sendMessage(conversationId, content, type, fileUrl)`: Inserts into `messages` with `status = 'sent'`.
- `markAsRead(conversationId, senderId)`: Updates `messages` status to 'read' for messages not sent by the current user.

## 4. Current Status
- [x] Document Phase 3 workflow.
- [x] Scaffold `src/app/chat/[id]/page.tsx`.
- [x] Refactor `Chat.tsx` for `conversation_id` strictness.
- [x] Add Infinite Scroll pagination logic.
- [x] Add Typing Indicator / Read Receipt logic.