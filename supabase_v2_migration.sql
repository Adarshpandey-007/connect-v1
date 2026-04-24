-- ==============================================================================
-- V2 MIGRATION SCRIPT FOR CONNECT
-- Run this in your Supabase SQL Editor to upgrade the schema to V2.
-- ==============================================================================

-- 1. UPDATE PROFILES TABLE
-- Add username and full_name for social discovery
ALTER TABLE profiles 
  ADD COLUMN username TEXT UNIQUE,
  ADD COLUMN full_name TEXT;

-- 2. CREATE CONVERSATIONS TABLE
-- Represents a private chat room
CREATE TABLE conversations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- 3. CREATE CONVERSATION PARTICIPANTS TABLE
-- Junction table mapping users to a conversation for isolation
CREATE TABLE conversation_participants (
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
  PRIMARY KEY (conversation_id, user_id)
);

-- 4. CREATE CONNECTIONS TABLE
-- Manages the social graph (pending/accepted connections)
CREATE TABLE connections (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  friend_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
  UNIQUE(user_id, friend_id)
);

-- 5. UPDATE MESSAGES TABLE
-- Add conversation isolation and read receipts (status)
ALTER TABLE messages 
  ADD COLUMN conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  ADD COLUMN status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read'));

-- ==============================================================================
-- 6. UPDATE ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

-- Clean up V1 global message policies
DROP POLICY IF EXISTS "Allow authenticated to read messages" ON messages;
DROP POLICY IF EXISTS "Allow authenticated to insert messages" ON messages;
DROP POLICY IF EXISTS "Allow authenticated to delete messages" ON messages;

-- Enable RLS on new tables
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE connections ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- CONVERSATION POLICIES
-- Users can only see conversations they are part of
-- ------------------------------------------------------------------------------
CREATE POLICY "Users can view their conversations" 
  ON conversations FOR SELECT TO authenticated 
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants 
      WHERE conversation_participants.conversation_id = conversations.id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- PARTICIPANT POLICIES
-- Users can see who else is in their conversations
-- ------------------------------------------------------------------------------
CREATE POLICY "Users can view participants of their conversations" 
  ON conversation_participants FOR SELECT TO authenticated 
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants cp
      WHERE cp.conversation_id = conversation_participants.conversation_id 
      AND cp.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert participants"
  ON conversation_participants FOR INSERT TO authenticated
  WITH CHECK (true); 

-- ------------------------------------------------------------------------------
-- MESSAGES POLICIES (V2)
-- Users can only read/write messages in conversations they joined
-- ------------------------------------------------------------------------------
CREATE POLICY "Users can view messages in their conversations" 
  ON messages FOR SELECT TO authenticated 
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants 
      WHERE conversation_participants.conversation_id = messages.conversation_id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert messages in their conversations" 
  ON messages FOR INSERT TO authenticated 
  WITH CHECK (
    auth.uid() = sender_id AND
    EXISTS (
      SELECT 1 FROM conversation_participants 
      WHERE conversation_participants.conversation_id = messages.conversation_id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

-- Allow recipients to update message status to 'read'
CREATE POLICY "Users can update message status"
  ON messages FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants 
      WHERE conversation_participants.conversation_id = messages.conversation_id 
      AND conversation_participants.user_id = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- CONNECTIONS POLICIES
-- ------------------------------------------------------------------------------
CREATE POLICY "Users can view their own connections"
  ON connections FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR auth.uid() = friend_id);

CREATE POLICY "Users can create connections"
  ON connections FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Friend can accept or block the connection request
CREATE POLICY "Users can update connections (accept/block)"
  ON connections FOR UPDATE TO authenticated
  USING (auth.uid() = friend_id);