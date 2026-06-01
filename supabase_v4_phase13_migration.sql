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
    CASE 
      WHEN ended_at IS NOT NULL THEN EXTRACT(EPOCH FROM (ended_at - started_at))::INTEGER
      ELSE NULL
    END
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
    CASE 
      WHEN left_at IS NOT NULL THEN EXTRACT(EPOCH FROM (left_at - joined_at))::INTEGER
      ELSE NULL
    END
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
