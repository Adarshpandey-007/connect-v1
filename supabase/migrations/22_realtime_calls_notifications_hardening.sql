-- Migration: Global Call Signaling, Realtime Notifications & Security Hardening (Phase 19)
-- Description:
--   1. Introduces public.call_invitations and public.notifications with Realtime support
--      so incoming calls, missed calls, new messages, friend requests, and group invites
--      deliver live interactive alerts across every route (/, /vault, /settings, chats).
--   2. Adds Postgres notification triggers for messages, group_messages, connections,
--      group_members, and missed call_invitations.
--   3. Upgrades call_sessions RLS + atomic RPCs for client-side call session fallback.
--   4. Adds group invite link verification (groups.invite_code + accept_group_invite_link),
--      referral connection helper (connect_by_username), and username persistence in handle_new_user.
--   5. Enforces P0 security protections on profiles.role, gm_insert/gm_update,
--      group_messages UPDATE/DELETE, and audit_logs inserts.
-- Reversible: YES (see ROLLBACK at bottom)

-- -------------------------------------------------------------
-- 1. Call Invitations & Persistent Notifications Tables
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.call_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_name TEXT NOT NULL,
  call_type TEXT NOT NULL CHECK (call_type IN ('dm', 'group')),
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  caller_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  recipient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  call_mode TEXT NOT NULL CHECK (call_mode IN ('video', 'audio')) DEFAULT 'video',
  status TEXT NOT NULL CHECK (status IN ('ringing', 'accepted', 'rejected', 'missed', 'canceled', 'ended')) DEFAULT 'ringing',
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  responded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_call_invitations_recipient_status
  ON public.call_invitations (recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_invitations_caller
  ON public.call_invitations (caller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_invitations_room
  ON public.call_invitations (room_name, status);

ALTER TABLE public.call_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "call_invitations_select" ON public.call_invitations;
CREATE POLICY "call_invitations_select"
  ON public.call_invitations FOR SELECT TO authenticated
  USING (caller_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS "call_invitations_insert" ON public.call_invitations;
CREATE POLICY "call_invitations_insert"
  ON public.call_invitations FOR INSERT TO authenticated
  WITH CHECK (
    caller_id = auth.uid()
    AND (
      (call_type = 'dm' AND public.is_dm_member_active(conversation_id))
      OR (call_type = 'group' AND public.is_group_member(group_id))
    )
  );

DROP POLICY IF EXISTS "call_invitations_update" ON public.call_invitations;
CREATE POLICY "call_invitations_update"
  ON public.call_invitations FOR UPDATE TO authenticated
  USING (caller_id = auth.uid() OR recipient_id = auth.uid())
  WITH CHECK (caller_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS "call_invitations_delete" ON public.call_invitations;
CREATE POLICY "call_invitations_delete"
  ON public.call_invitations FOR DELETE TO authenticated
  USING (caller_id = auth.uid() OR recipient_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('message', 'missed_call', 'connection_request', 'connection_accepted', 'group_invite', 'system')),
  title TEXT NOT NULL,
  body TEXT,
  href TEXT,
  reference_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_ref
  ON public.notifications (recipient_id, reference_id);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT TO authenticated
  USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE TO authenticated
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own"
  ON public.notifications FOR DELETE TO authenticated
  USING (recipient_id = auth.uid());

-- -------------------------------------------------------------
-- 2. Call Sessions Visibility & Client Fallback Support
-- -------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their call sessions" ON public.call_sessions;
CREATE POLICY "Users can view their call sessions"
  ON public.call_sessions FOR SELECT TO authenticated
  USING (
    initiated_by = auth.uid()
    OR (conversation_id IS NOT NULL AND public.is_dm_member_active(conversation_id))
    OR (group_id IS NOT NULL AND public.is_group_member(group_id))
    OR EXISTS (
      SELECT 1 FROM public.call_participants cp
      WHERE cp.session_id = call_sessions.id
        AND cp.user_id = auth.uid()
    )
  );

-- Atomic RPC to create call invitation(s) + ensure a call_sessions record exists
CREATE OR REPLACE FUNCTION public.create_call_invite(
  p_call_type TEXT,
  p_target_id UUID,
  p_call_mode TEXT DEFAULT 'video'
)
RETURNS TABLE (invite_id UUID, room_name TEXT, recipient_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_room_name TEXT;
  v_mode TEXT := CASE WHEN p_call_mode = 'audio' THEN 'audio' ELSE 'video' END;
  v_rec RECORD;
  v_invite_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_call_type = 'dm' THEN
    IF NOT public.is_dm_member_active(p_target_id) THEN
      RAISE EXCEPTION 'Active accepted DM connection required' USING ERRCODE = '42501';
    END IF;
    v_room_name := 'connect-dm-' || p_target_id::text;

    -- Cancel any stale ringing invites in the same room from this caller
    UPDATE public.call_invitations
    SET status = 'canceled', responded_at = NOW()
    WHERE caller_id = v_caller_id
      AND conversation_id = p_target_id
      AND status = 'ringing';

    -- Ensure an active call_sessions record exists (webhook-independent fallback)
    IF NOT EXISTS (
      SELECT 1 FROM public.call_sessions cs
      WHERE cs.room_name = v_room_name AND cs.status = 'active'
    ) THEN
      INSERT INTO public.call_sessions (room_name, conversation_id, initiated_by, call_type, status)
      VALUES (v_room_name, p_target_id, v_caller_id, 'dm', 'active');
    END IF;

    FOR v_rec IN
      SELECT cp.user_id AS uid
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = p_target_id
        AND cp.user_id <> v_caller_id
    LOOP
      INSERT INTO public.call_invitations (
        room_name, call_type, conversation_id, caller_id, recipient_id, call_mode, status
      )
      VALUES (
        v_room_name, 'dm', p_target_id, v_caller_id, v_rec.uid, v_mode, 'ringing'
      )
      RETURNING id INTO v_invite_id;

      invite_id := v_invite_id;
      room_name := v_room_name;
      recipient_id := v_rec.uid;
      RETURN NEXT;
    END LOOP;

  ELSIF p_call_type = 'group' THEN
    IF NOT public.is_group_member(p_target_id) THEN
      RAISE EXCEPTION 'Accepted group membership required' USING ERRCODE = '42501';
    END IF;
    v_room_name := 'connect-group-' || p_target_id::text;

    UPDATE public.call_invitations
    SET status = 'canceled', responded_at = NOW()
    WHERE caller_id = v_caller_id
      AND group_id = p_target_id
      AND status = 'ringing';

    IF NOT EXISTS (
      SELECT 1 FROM public.call_sessions cs
      WHERE cs.room_name = v_room_name AND cs.status = 'active'
    ) THEN
      INSERT INTO public.call_sessions (room_name, group_id, initiated_by, call_type, status)
      VALUES (v_room_name, p_target_id, v_caller_id, 'group', 'active');
    END IF;

    FOR v_rec IN
      SELECT gm.user_id AS uid
      FROM public.group_members gm
      WHERE gm.group_id = p_target_id
        AND gm.status = 'accepted'
        AND gm.user_id <> v_caller_id
    LOOP
      INSERT INTO public.call_invitations (
        room_name, call_type, group_id, caller_id, recipient_id, call_mode, status
      )
      VALUES (
        v_room_name, 'group', p_target_id, v_caller_id, v_rec.uid, v_mode, 'ringing'
      )
      RETURNING id INTO v_invite_id;

      invite_id := v_invite_id;
      room_name := v_room_name;
      recipient_id := v_rec.uid;
      RETURN NEXT;
    END LOOP;
  ELSE
    RAISE EXCEPTION 'Invalid call_type' USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_call_invite(p_invite_id UUID, p_action TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.call_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('accepted', 'rejected', 'missed', 'canceled', 'ended') THEN
    RAISE EXCEPTION 'Invalid call action' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv
  FROM public.call_invitations
  WHERE id = p_invite_id
    AND (caller_id = v_uid OR recipient_id = v_uid);

  IF v_inv.id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.call_invitations
  SET status = p_action,
      responded_at = NOW()
  WHERE id = p_invite_id;

  -- Sync call_sessions state cleanly (especially for localhost / missed / rejected calls)
  IF p_action IN ('rejected', 'missed', 'canceled', 'ended') THEN
    -- Only close DM session or group session if no other invite is still accepted/ringing
    IF NOT EXISTS (
      SELECT 1 FROM public.call_invitations ci
      WHERE ci.room_name = v_inv.room_name
        AND ci.id <> v_inv.id
        AND ci.status IN ('ringing', 'accepted')
        AND ci.created_at > NOW() - INTERVAL '5 minutes'
    ) THEN
      UPDATE public.call_sessions
      SET ended_at = COALESCE(ended_at, NOW()),
          status = CASE
            WHEN p_action = 'rejected' THEN 'rejected'
            WHEN p_action = 'missed' THEN 'missed'
            ELSE 'completed'
          END
      WHERE room_name = v_inv.room_name
        AND status = 'active';
    END IF;
  END IF;
END;
$$;

-- Convenience helper to mark notifications read (single item or whole room thread)
CREATE OR REPLACE FUNCTION public.mark_notifications_read(
  p_reference_id TEXT DEFAULT NULL,
  p_notification_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  IF p_notification_id IS NOT NULL THEN
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE id = p_notification_id AND recipient_id = v_uid AND is_read = FALSE;
  ELSIF p_reference_id IS NOT NULL THEN
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE recipient_id = v_uid AND reference_id = p_reference_id AND is_read = FALSE;
  ELSE
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE recipient_id = v_uid AND is_read = FALSE;
  END IF;
END;
$$;

-- -------------------------------------------------------------
-- 3. Postgres Triggers for Unified Real-Time Notifications
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_actor_label(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(trim(display_name), ''),
    NULLIF(trim(username), ''),
    split_part(email, '@', 1),
    'Someone'
  )
  FROM public.profiles
  WHERE id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION public.trg_notify_dm_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name TEXT;
  v_preview TEXT;
  v_rec RECORD;
BEGIN
  IF NEW.conversation_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_actor_name := COALESCE(public.get_actor_label(NEW.sender_id), 'Someone');
  v_preview := CASE
    WHEN NEW.type = 'image' THEN 'Sent a photo'
    WHEN NEW.type = 'audio' THEN 'Sent a voice note'
    WHEN NEW.type = 'file' OR NEW.type = 'p2p-file' THEN 'Shared a file'
    WHEN NEW.content LIKE 'ENC_V1:%' THEN 'Sent an encrypted message'
    ELSE LEFT(COALESCE(NEW.content, 'New message'), 120)
  END;

  FOR v_rec IN
    SELECT user_id
    FROM public.conversation_participants
    WHERE conversation_id = NEW.conversation_id
      AND user_id <> NEW.sender_id
  LOOP
    INSERT INTO public.notifications (
      recipient_id, actor_id, type, title, body, href, reference_id
    )
    VALUES (
      v_rec.user_id,
      NEW.sender_id,
      'message',
      v_actor_name,
      v_preview,
      '/chat/' || NEW.conversation_id::text,
      NEW.conversation_id::text
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_dm_message_notify ON public.messages;
CREATE TRIGGER on_dm_message_notify
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_notify_dm_message();

CREATE OR REPLACE FUNCTION public.trg_notify_group_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name TEXT;
  v_group_name TEXT;
  v_preview TEXT;
  v_rec RECORD;
BEGIN
  v_actor_name := COALESCE(public.get_actor_label(NEW.sender_id), 'Someone');
  SELECT COALESCE(name, 'Group') INTO v_group_name FROM public.groups WHERE id = NEW.group_id;

  v_preview := CASE
    WHEN NEW.type = 'image' THEN v_actor_name || ' sent a photo'
    WHEN NEW.type = 'audio' THEN v_actor_name || ' sent a voice note'
    WHEN NEW.type = 'file' OR NEW.type = 'p2p-file' THEN v_actor_name || ' shared a file'
    WHEN NEW.content LIKE 'ENC_V1:%' THEN v_actor_name || ' sent an encrypted message'
    ELSE v_actor_name || ': ' || LEFT(COALESCE(NEW.content, 'New message'), 100)
  END;

  FOR v_rec IN
    SELECT user_id
    FROM public.group_members
    WHERE group_id = NEW.group_id
      AND status = 'accepted'
      AND user_id <> NEW.sender_id
  LOOP
    INSERT INTO public.notifications (
      recipient_id, actor_id, type, title, body, href, reference_id
    )
    VALUES (
      v_rec.user_id,
      NEW.sender_id,
      'message',
      v_group_name,
      v_preview,
      '/group/' || NEW.group_id::text,
      NEW.group_id::text
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_group_message_notify ON public.group_messages;
CREATE TRIGGER on_group_message_notify
  AFTER INSERT ON public.group_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_notify_group_message();

CREATE OR REPLACE FUNCTION public.trg_notify_connection_events()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name TEXT;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    v_actor_name := COALESCE(public.get_actor_label(NEW.user_id), 'Someone');
    INSERT INTO public.notifications (
      recipient_id, actor_id, type, title, body, href, reference_id
    )
    VALUES (
      NEW.friend_id,
      NEW.user_id,
      'connection_request',
      'New Connection Request',
      v_actor_name || ' wants to connect with you',
      '/?tab=requests',
      NEW.id::text
    );
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    v_actor_name := COALESCE(public.get_actor_label(NEW.friend_id), 'Someone');
    INSERT INTO public.notifications (
      recipient_id, actor_id, type, title, body, href, reference_id
    )
    VALUES (
      NEW.user_id,
      NEW.friend_id,
      'connection_accepted',
      'Connection Accepted',
      v_actor_name || ' accepted your request',
      '/',
      NEW.id::text
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_connection_notify ON public.connections;
CREATE TRIGGER on_connection_notify
  AFTER INSERT OR UPDATE ON public.connections
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_notify_connection_events();

CREATE OR REPLACE FUNCTION public.trg_notify_group_invite()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group_name TEXT;
BEGIN
  IF NEW.status = 'pending' THEN
    SELECT COALESCE(name, 'a group') INTO v_group_name FROM public.groups WHERE id = NEW.group_id;
    INSERT INTO public.notifications (
      recipient_id, type, title, body, href, reference_id
    )
    VALUES (
      NEW.user_id,
      'group_invite',
      'Group Invitation',
      'You were invited to join ' || v_group_name,
      '/?tab=requests',
      NEW.group_id::text
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_group_invite_notify ON public.group_members;
CREATE TRIGGER on_group_invite_notify
  AFTER INSERT ON public.group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_notify_group_invite();

CREATE OR REPLACE FUNCTION public.trg_notify_missed_call()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_name TEXT;
  v_href TEXT;
BEGIN
  IF OLD.status = 'ringing' AND NEW.status = 'missed' THEN
    v_caller_name := COALESCE(public.get_actor_label(NEW.caller_id), 'Someone');
    v_href := CASE
      WHEN NEW.call_type = 'group' THEN '/group/' || NEW.group_id::text
      ELSE '/chat/' || NEW.conversation_id::text
    END;

    INSERT INTO public.notifications (
      recipient_id, actor_id, type, title, body, href, reference_id
    )
    VALUES (
      NEW.recipient_id,
      NEW.caller_id,
      'missed_call',
      'Missed ' || CASE WHEN NEW.call_mode = 'audio' THEN 'Audio' ELSE 'Video' END || ' Call',
      'Missed call from ' || v_caller_name,
      v_href,
      COALESCE(NEW.conversation_id, NEW.group_id)::text
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_missed_call_notify ON public.call_invitations;
CREATE TRIGGER on_missed_call_notify
  AFTER UPDATE ON public.call_invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_notify_missed_call();

-- -------------------------------------------------------------
-- 4. Group Invite Link, Referral Signup & Username Persistence
-- -------------------------------------------------------------
ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS invite_code UUID DEFAULT gen_random_uuid() NOT NULL;

UPDATE public.groups
SET invite_code = gen_random_uuid()
WHERE invite_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_invite_code
  ON public.groups (invite_code);

CREATE OR REPLACE FUNCTION public.accept_group_invite_link(p_group_id UUID, p_code UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_valid BOOLEAN;
  v_existing TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.groups
    WHERE id = p_group_id AND invite_code = p_code
  ) INTO v_valid;

  IF NOT v_valid THEN
    RAISE EXCEPTION 'Invalid or expired group invite link' USING ERRCODE = '42501';
  END IF;

  SELECT status INTO v_existing
  FROM public.group_members
  WHERE group_id = p_group_id AND user_id = v_uid;

  IF v_existing = 'accepted' THEN
    RETURN 'already_member';
  ELSIF v_existing = 'pending' THEN
    UPDATE public.group_members
    SET status = 'accepted'
    WHERE group_id = p_group_id AND user_id = v_uid;
    RETURN 'joined';
  ELSE
    INSERT INTO public.group_members (group_id, user_id, role, status)
    VALUES (p_group_id, v_uid, 'member', 'accepted')
    ON CONFLICT (group_id, user_id) DO UPDATE SET status = 'accepted';
    RETURN 'joined';
  END IF;
END;
$$;

-- Connects caller to a friend by exact/case-insensitive username (for /join?ref=...)
CREATE OR REPLACE FUNCTION public.connect_by_username(p_username TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := lower(trim(COALESCE(p_username, '')));
  v_target RECORD;
  v_existing RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_clean = '' OR v_clean = 'a friend' THEN
    RETURN jsonb_build_object('status', 'skipped');
  END IF;

  SELECT id, COALESCE(display_name, username, split_part(email, '@', 1)) AS label
  INTO v_target
  FROM public.profiles
  WHERE lower(username) = v_clean
     OR lower(split_part(email, '@', 1)) = v_clean
  LIMIT 1;

  IF v_target.id IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_target.id = v_uid THEN
    RETURN jsonb_build_object('status', 'self');
  END IF;

  SELECT id, status, user_id, friend_id INTO v_existing
  FROM public.connections
  WHERE (user_id = v_uid AND friend_id = v_target.id)
     OR (user_id = v_target.id AND friend_id = v_uid)
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.status = 'blocked' THEN
      RETURN jsonb_build_object('status', 'blocked', 'label', v_target.label);
    ELSIF v_existing.status = 'accepted' THEN
      RETURN jsonb_build_object('status', 'already_connected', 'label', v_target.label);
    ELSIF v_existing.status = 'pending' AND v_existing.friend_id = v_uid THEN
      -- Incoming invite from target already existed -> accept automatically!
      UPDATE public.connections SET status = 'accepted' WHERE id = v_existing.id;
      RETURN jsonb_build_object('status', 'accepted', 'label', v_target.label);
    ELSE
      RETURN jsonb_build_object('status', 'already_pending', 'label', v_target.label);
    END IF;
  END IF;

  INSERT INTO public.connections (user_id, friend_id, status)
  VALUES (v_uid, v_target.id, 'pending');

  RETURN jsonb_build_object('status', 'sent', 'label', v_target.label);
END;
$$;

-- Persist raw_user_meta_data->>'username' cleanly during registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_display TEXT;
BEGIN
  v_username := NULLIF(lower(regexp_replace(trim(COALESCE(new.raw_user_meta_data->>'username', '')), '[^a-zA-Z0-9_.-]', '', 'g')), '');
  v_display := COALESCE(NULLIF(trim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));

  BEGIN
    INSERT INTO public.profiles (id, email, username, display_name)
    VALUES (new.id, new.email, v_username, v_display);
  EXCEPTION WHEN unique_violation THEN
    INSERT INTO public.profiles (id, email, username, display_name)
    VALUES (new.id, new.email, NULL, v_display);
  END;

  RETURN new;
END;
$$;

-- -------------------------------------------------------------
-- 5. P0 Security Hardening (Profiles, Group Roles, Group Messages, Audit Logs)
-- -------------------------------------------------------------

-- Prevent non-admin users from self-promoting profiles.role
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     AND auth.uid() IS NOT NULL
     AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Insufficient privileges to modify profile role' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

-- Tighten group_members INSERT & protect role column on self-update
DROP POLICY IF EXISTS "gm_insert" ON public.group_members;
CREATE POLICY "gm_insert" ON public.group_members FOR INSERT TO authenticated
WITH CHECK (
  public.is_group_admin(group_id)
  OR EXISTS (
    SELECT 1 FROM public.groups g
    WHERE g.id = group_id AND g.created_by = auth.uid()
  )
);

CREATE OR REPLACE FUNCTION public.protect_group_member_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     AND auth.uid() IS NOT NULL
     AND NOT public.is_group_admin(OLD.group_id) THEN
    RAISE EXCEPTION 'Only group admins may modify member roles' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_group_member_role ON public.group_members;
CREATE TRIGGER trg_protect_group_member_role
  BEFORE UPDATE ON public.group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_group_member_role();

-- Group Messages read updates & clear/delete moderation policies
DROP POLICY IF EXISTS "group_messages_update" ON public.group_messages;
CREATE POLICY "group_messages_update" ON public.group_messages FOR UPDATE TO authenticated
USING (public.is_group_member(group_id))
WITH CHECK (public.is_group_member(group_id));

DROP POLICY IF EXISTS "group_messages_delete" ON public.group_messages;
CREATE POLICY "group_messages_delete" ON public.group_messages FOR DELETE TO authenticated
USING (sender_id = auth.uid() OR public.is_group_admin(group_id));

-- Tighten audit_logs inserts (disallow anonymous NULL spoofing from authenticated clients)
DROP POLICY IF EXISTS "audit_logs_insert_own" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_own" ON public.audit_logs FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

-- Lock down RPC execution privileges
REVOKE EXECUTE ON FUNCTION public.create_call_invite(TEXT, UUID, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.respond_call_invite(UUID, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.mark_notifications_read(TEXT, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_actor_label(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.accept_group_invite_link(UUID, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.connect_by_username(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.protect_profile_role() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.protect_group_member_role() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_call_invite(TEXT, UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.respond_call_invite(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_actor_label(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_group_invite_link(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.connect_by_username(TEXT) TO authenticated, service_role;

-- -------------------------------------------------------------
-- 6. Enable Supabase Realtime Publication Tables (Idempotent)
-- -------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'call_invitations',
    'notifications',
    'connections',
    'group_members',
    'messages',
    'group_messages'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_object THEN NULL;
    END;
  END LOOP;
END $$;

-- =============================================================
-- ROLLBACK (Reversible DOWN script)
-- =============================================================
-- DROP TRIGGER IF EXISTS on_dm_message_notify ON public.messages;
-- DROP TRIGGER IF EXISTS on_group_message_notify ON public.group_messages;
-- DROP TRIGGER IF EXISTS on_connection_notify ON public.connections;
-- DROP TRIGGER IF EXISTS on_group_invite_notify ON public.group_members;
-- DROP TRIGGER IF EXISTS on_missed_call_notify ON public.call_invitations;
-- DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
-- DROP TRIGGER IF EXISTS trg_protect_group_member_role ON public.group_members;
-- DROP POLICY IF EXISTS "group_messages_update" ON public.group_messages;
-- DROP POLICY IF EXISTS "group_messages_delete" ON public.group_messages;
-- DROP INDEX IF EXISTS public.idx_groups_invite_code;
-- ALTER TABLE public.groups DROP COLUMN IF EXISTS invite_code;
-- DROP FUNCTION IF EXISTS public.create_call_invite(TEXT, UUID, TEXT);
-- DROP FUNCTION IF EXISTS public.respond_call_invite(UUID, TEXT);
-- DROP FUNCTION IF EXISTS public.mark_notifications_read(TEXT, UUID);
-- DROP FUNCTION IF EXISTS public.get_actor_label(UUID);
-- DROP FUNCTION IF EXISTS public.accept_group_invite_link(UUID, UUID);
-- DROP FUNCTION IF EXISTS public.connect_by_username(TEXT);
-- DROP FUNCTION IF EXISTS public.protect_profile_role();
-- DROP FUNCTION IF EXISTS public.protect_group_member_role();
-- DROP TABLE IF EXISTS public.notifications;
-- DROP TABLE IF EXISTS public.call_invitations;
