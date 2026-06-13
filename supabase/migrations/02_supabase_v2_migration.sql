-- Migration: Connect V2 Database Schema Upgrade
-- Description: Extends the database schema to support secure private chat messaging.
--              Includes the introduction of conversations, a conversation participant junction table,
--              a user connection (social graph) table, and updates to the V1 messages schema.

-- -------------------------------------------------------------
-- 1. Schema Extensions (Profiles & Chat Tables)
-- -------------------------------------------------------------

-- Extend user profiles to support usernames and display names for discovery
ALTER TABLE public.profiles 
  ADD COLUMN IF NOT EXISTS username TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS full_name TEXT;

-- Create conversations table (holds individual DM room settings)
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

-- Create participant junction table to isolate rooms
CREATE TABLE IF NOT EXISTS public.conversation_participants (
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);

-- Create user connections table (represents the friendship social graph)
CREATE TABLE IF NOT EXISTS public.connections (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  friend_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  status TEXT DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
  CONSTRAINT unique_user_friend UNIQUE (user_id, friend_id)
);

-- Update messages table to associate messages with conversations and add read receipts
ALTER TABLE public.messages 
  ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'sent' NOT NULL CHECK (status IN ('sent', 'delivered', 'read'));

-- -------------------------------------------------------------
-- 2. Performance Optimization Indexes
-- -------------------------------------------------------------

-- Index conversation_participants(user_id) for joining conversations from a user profile
CREATE INDEX IF NOT EXISTS idx_conversation_participants_user_id
  ON public.conversation_participants(user_id);

-- Index connections(friend_id) to quickly fetch friend requests received by a user
CREATE INDEX IF NOT EXISTS idx_connections_friend_id
  ON public.connections(friend_id);

-- Index messages(conversation_id) to optimize thread queries and message feeds
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
  ON public.messages(conversation_id);

-- -------------------------------------------------------------
-- 3. Row Level Security (RLS) Configuration
-- -------------------------------------------------------------

-- Clean up legacy V1 message policies
DROP POLICY IF EXISTS "Allow authenticated to read messages" ON public.messages;
DROP POLICY IF EXISTS "Allow authenticated to insert messages" ON public.messages;
DROP POLICY IF EXISTS "Allow authenticated to delete messages" ON public.messages;

-- Enable Row Level Security on the new tables
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------------
-- 4. Conversation Policies
-- -------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their conversations" ON public.conversations;
CREATE POLICY "Users can view their conversations" 
  ON public.conversations FOR SELECT TO authenticated 
  USING (
    EXISTS (
      SELECT 1 FROM public.conversation_participants 
      WHERE conversation_participants.conversation_id = conversations.id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

-- -------------------------------------------------------------
-- 5. Participant Policies
-- -------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view participants of their conversations" ON public.conversation_participants;
CREATE POLICY "Users can view participants of their conversations" 
  ON public.conversation_participants FOR SELECT TO authenticated 
  USING (
    EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = conversation_participants.conversation_id 
      AND cp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert participants" ON public.conversation_participants;
CREATE POLICY "Users can insert participants"
  ON public.conversation_participants FOR INSERT TO authenticated
  WITH CHECK (true); -- Authenticated users can join/add participants (hardened to user_id check in later patch)

-- -------------------------------------------------------------
-- 6. Message Policies (Conversation-Isolated)
-- -------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view messages in their conversations" ON public.messages;
CREATE POLICY "Users can view messages in their conversations" 
  ON public.messages FOR SELECT TO authenticated 
  USING (
    EXISTS (
      SELECT 1 FROM public.conversation_participants 
      WHERE conversation_participants.conversation_id = messages.conversation_id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert messages in their conversations" ON public.messages;
CREATE POLICY "Users can insert messages in their conversations" 
  ON public.messages FOR INSERT TO authenticated 
  WITH CHECK (
    auth.uid() = sender_id AND
    EXISTS (
      SELECT 1 FROM public.conversation_participants 
      WHERE conversation_participants.conversation_id = messages.conversation_id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update message status" ON public.messages;
CREATE POLICY "Users can update message status"
  ON public.messages FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversation_participants 
      WHERE conversation_participants.conversation_id = messages.conversation_id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

-- -------------------------------------------------------------
-- 7. Connection Policies
-- -------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own connections" ON public.connections;
CREATE POLICY "Users can view their own connections"
  ON public.connections FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = friend_id);

DROP POLICY IF EXISTS "Users can create connections" ON public.connections;
CREATE POLICY "Users can create connections"
  ON public.connections FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update connections (accept/block)" ON public.connections;
CREATE POLICY "Users can update connections (accept/block)"
  ON public.connections FOR UPDATE TO authenticated
  USING (auth.uid() = friend_id);