-- Migration: Connect V4 Video Communications Call History Infrastructure
-- Description: Sets up tables and policies for tracking SFU/LiveKit video session history
--              and user participation records, enabling performance indexing and call logs analytics.

-- -------------------------------------------------------------
-- 1. Table Creations
-- -------------------------------------------------------------

-- Call sessions metadata table (tracks LiveKit rooms)
CREATE TABLE IF NOT EXISTS public.call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_name TEXT NOT NULL,
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  initiated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  ended_at TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER GENERATED ALWAYS AS (
    CASE 
      WHEN ended_at IS NOT NULL THEN EXTRACT(EPOCH FROM (ended_at - started_at))::INTEGER
      ELSE NULL
    END
  ) STORED,
  max_participants INTEGER DEFAULT 0 NOT NULL,
  call_type TEXT NOT NULL CHECK (call_type IN ('dm', 'group')) DEFAULT 'dm',
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'missed', 'rejected')) DEFAULT 'active'
);

-- Participant details mapping per call session
CREATE TABLE IF NOT EXISTS public.call_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES public.call_sessions(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  left_at TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER GENERATED ALWAYS AS (
    CASE 
      WHEN left_at IS NOT NULL THEN EXTRACT(EPOCH FROM (left_at - joined_at))::INTEGER
      ELSE NULL
    END
  ) STORED
);

-- -------------------------------------------------------------
-- 2. Performance Optimization Indexes
-- -------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_call_sessions_conversation
  ON public.call_sessions(conversation_id) WHERE conversation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_call_sessions_group
  ON public.call_sessions(group_id) WHERE group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_call_sessions_initiated_by
  ON public.call_sessions(initiated_by) WHERE initiated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_call_participants_user
  ON public.call_participants(user_id) WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_call_participants_session
  ON public.call_participants(session_id);

-- -------------------------------------------------------------
-- 3. Row Level Security (RLS) Configuration
-- -------------------------------------------------------------
ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_participants ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------------
-- 4. RLS Policies
-- -------------------------------------------------------------

-- Select policy for sessions: Users see calls they initiated or participated in
DROP POLICY IF EXISTS "Users can view their call sessions" ON public.call_sessions;
CREATE POLICY "Users can view their call sessions"
  ON public.call_sessions FOR SELECT TO authenticated
  USING (
    initiated_by = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.call_participants
      WHERE call_participants.session_id = call_sessions.id
      AND call_participants.user_id = auth.uid()
    )
  );

-- Select policy for participants: Users can view their own connection records
DROP POLICY IF EXISTS "Users can view their own call participation" ON public.call_participants;
CREATE POLICY "Users can view their own call participation"
  ON public.call_participants FOR SELECT TO authenticated
  USING (user_id = auth.uid());
