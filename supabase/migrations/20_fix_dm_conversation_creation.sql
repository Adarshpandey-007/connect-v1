-- Migration: Fix DM Conversation Creation Under Hardened RLS (Phase 17)
-- Description: Resolves 403 Forbidden errors when inserting friend rows into conversation_participants
--              after migration 16 tightened INSERT RLS to WITH CHECK (auth.uid() = user_id).
--              Introduces a SECURITY DEFINER RPC function public.get_or_create_dm_conversation(uuid)
--              that validates an accepted connection before atomically creating/returning the DM room.
-- Reversible: YES (see rollback at bottom)

-- -------------------------------------------------------------
-- 1. Security Definer Helper for Conversation Participation
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_conversation_participant(check_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants
    WHERE conversation_id = check_conversation_id
      AND user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_conversation_participant(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(UUID) TO authenticated, service_role;

-- Replace self-referencing SELECT policy on conversation_participants to avoid recursion
DROP POLICY IF EXISTS "Users can view participants of their conversations" ON public.conversation_participants;
CREATE POLICY "Users can view participants of their conversations"
  ON public.conversation_participants FOR SELECT TO authenticated
  USING (public.is_conversation_participant(conversation_id));

-- -------------------------------------------------------------
-- 2. Atomic DM Conversation Get-or-Create RPC
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_or_create_dm_conversation(target_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_user UUID := auth.uid();
  v_conversation_id UUID;
  v_lock_key TEXT;
BEGIN
  IF v_current_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF target_user_id IS NULL OR target_user_id = v_current_user THEN
    RAISE EXCEPTION 'Invalid target user' USING ERRCODE = '22023';
  END IF;

  -- Enforce that both users share an accepted connection before allowing DM creation
  IF NOT EXISTS (
    SELECT 1
    FROM public.connections
    WHERE status = 'accepted'
      AND (
        (user_id = v_current_user AND friend_id = target_user_id)
        OR
        (user_id = target_user_id AND friend_id = v_current_user)
      )
  ) THEN
    RAISE EXCEPTION 'Cannot create conversation without an accepted connection' USING ERRCODE = '42501';
  END IF;

  -- Serialize concurrent creation attempts for the same user pair within the transaction
  v_lock_key := LEAST(v_current_user::text, target_user_id::text) || ':' || GREATEST(v_current_user::text, target_user_id::text);
  PERFORM pg_advisory_xact_lock(hashtext(v_lock_key));

  -- Return an existing 1-on-1 conversation if one already exists
  SELECT cp1.conversation_id
  INTO v_conversation_id
  FROM public.conversation_participants cp1
  INNER JOIN public.conversation_participants cp2
    ON cp1.conversation_id = cp2.conversation_id
  WHERE cp1.user_id = v_current_user
    AND cp2.user_id = target_user_id
    AND NOT EXISTS (
      SELECT 1
      FROM public.conversation_participants cp3
      WHERE cp3.conversation_id = cp1.conversation_id
        AND cp3.user_id NOT IN (v_current_user, target_user_id)
    )
  ORDER BY cp1.joined_at ASC
  LIMIT 1;

  IF v_conversation_id IS NOT NULL THEN
    RETURN v_conversation_id;
  END IF;

  -- Create the conversation and enroll both accepted users
  INSERT INTO public.conversations DEFAULT VALUES
  RETURNING id INTO v_conversation_id;

  INSERT INTO public.conversation_participants (conversation_id, user_id)
  VALUES
    (v_conversation_id, v_current_user),
    (v_conversation_id, target_user_id)
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN v_conversation_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_or_create_dm_conversation(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_dm_conversation(UUID) TO authenticated, service_role;

-- =============================================================
-- ROLLBACK
-- =============================================================
-- REVOKE EXECUTE ON FUNCTION public.get_or_create_dm_conversation(UUID) FROM authenticated, service_role;
-- DROP FUNCTION IF EXISTS public.get_or_create_dm_conversation(UUID);
-- DROP POLICY IF EXISTS "Users can view participants of their conversations" ON public.conversation_participants;
-- CREATE POLICY "Users can view participants of their conversations"
--   ON public.conversation_participants FOR SELECT TO authenticated
--   USING (
--     EXISTS (
--       SELECT 1 FROM public.conversation_participants cp
--       WHERE cp.conversation_id = conversation_participants.conversation_id
--         AND cp.user_id = auth.uid()
--     )
--   );
-- REVOKE EXECUTE ON FUNCTION public.is_conversation_participant(UUID) FROM authenticated, service_role;
-- DROP FUNCTION IF EXISTS public.is_conversation_participant(UUID);
