# Conversational App Architecture & Optimization Logic

This document details the fully optimized architectural plan for managing isolated conversations, real-time sync, offline queuing, and media handling across 1-on-1 interactions in a Supabase + Next.js App Router environment.

## 1. Data Model Strategy (Strict Isolation)
The entire chat infrastructure is bound to a single source of truth: the `conversation_id`.
*   **Conversations Table**: A hub that links multiple users together.
*   **Conversation Participants Table**: Explicitly defines who holds permissions inside the room.
*   **Messages Table**: All media types (`text`, `image`, `audio`, `video_call_log`) must be inserted here, permanently bound to a `conversation_id`.

## 2. Component Navigation Lifecycle & State Reset
When switching between contacts (e.g., from Contact A to Contact B), the Next.js `App Router` does not fully destroy and remount the `/chat/[id]/page.tsx` layout; it simply passes a new `conversationId` prop to the existing React Tree to save performance.

### **The Optimised React Hook Rule:**
Any component listening to realtime changes **must** include the `conversationId` in its Effect dependency array: `[conversationId]`.
1.  **On Change (Dismount Phase):** Unsubscribe from the old `chat_room_[Old_ID]` Supabase channel. Clear out all local state `setMessages([])` instantly so UI doesn't leak into the next chat.
2.  **On Change (Mount Phase):** Fetch the first 20 records for `[New_ID]`, set the scrolling to the bottom, and subscribe to the new `chat_room_[New_ID]`.

## 3. Real-Time and Subscriptions
Realtime broadcasts in Supabase bypass standard fetch logic and must be filtered at the Channel level.
*   **Channel Definition**: `supabase.channel('chat_room_${conversationId}')`
*   **Postgres Filter**: `{ event: '*', schema: 'public', table: 'messages', filter: 'conversation_id=eq.${conversationId}' }`
*   **Result**: Even if 10,000 users are chatting simultaneously, this client ONLY receives WebSocket payloads for the room they are actively staring at.

## 4. Managing Media Types (Text, Images, Voice, Video calls)
To keep the UI unified, all actions MUST register as a "Message Row":
*   **Text**: `content: "Hello"`, `type: 'text'`
*   **Images**: Upload file to `chat-attachments` Storage Bucket. Insert row `type: 'image'`, `file_url: public_url`.
*   **Voice Notes**: Upload Blob to Storage. Insert row `type: 'audio'`, `file_url: public_url`.
*   **System Messages / Clears / Calls**: Insert row `type: 'call_started'`, `content: "Missed Call"`.

## 5. Deletions and "Clear Conversation"
Currently, deleting a message requires a `DELETE` Row Level Security (RLS) policy.
If a user presses "Clear", the client fires:
`supabase.from('messages').delete().eq('conversation_id', conversationId)`

**Handling "Clear" Optimization:**
To prevent the conversation from returning upon a hard refresh, the Supabase database must authorize the user to actually delete the rows. 

---

### Executed Bug Fixes:
1. **Cross-Contamination Fixed**: The React `useEffect` inside `Chat.tsx` now successfully tracks `conversationId`. It flushes the screen blank `setMessages([])` and detaches the old listeners before fetching the new contact's messages, fully isolating the chats.
2. **Clear Conversation Fixed**: Generated [03_fix_delete_policy.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/03_fix_delete_policy.sql) to permanently allow the database to erase rows when "Clear Chat" is clicked.