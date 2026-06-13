-- Migration: Connect V4 Phase 14 Security Hardening (Linter Fixes)
-- File: supabase_v4_security_hardening_patch.sql
-- Reversible: YES
-- Reason: Fix Supabase Security Advisor warnings (mutable search path, materialized view API leak, anon function executions)

-- =============================================================
-- UP MIGRATION (Apply fix)
-- =============================================================

----------------------------------------------------------------
-- 1. Fix mutable search_path for critical functions
--    (Locks execution scope to the 'public' schema to prevent hijacking)
----------------------------------------------------------------
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.storage_is_group_vault_member(uuid) SET search_path = public;
ALTER FUNCTION public.storage_can_access_vault(uuid) SET search_path = public;
ALTER FUNCTION public.has_pending_invite(uuid) SET search_path = public;
ALTER FUNCTION public.is_group_member(uuid) SET search_path = public;
ALTER FUNCTION public.is_group_admin(uuid) SET search_path = public;
ALTER FUNCTION public.storage_is_vault_owner(uuid) SET search_path = public;
ALTER FUNCTION public.storage_has_vault_permission(uuid) SET search_path = public;
ALTER FUNCTION public.get_vault_owner(uuid) SET search_path = public;
ALTER FUNCTION public.get_vault_group(uuid) SET search_path = public;
ALTER FUNCTION public.has_vault_permission(uuid) SET search_path = public;
ALTER FUNCTION public.has_vault_access_level(uuid, text[]) SET search_path = public;
ALTER FUNCTION public.update_storage_providers_updated_at() SET search_path = public;
ALTER FUNCTION public.refresh_storage_stats() SET search_path = public;
ALTER FUNCTION public.touch_vault_file(uuid) SET search_path = public;

----------------------------------------------------------------
-- 2. Restrict public API access to Materialized Views
--    (Prevents anon or authenticated roles from directly querying raw stats over HTTP)
----------------------------------------------------------------
REVOKE SELECT ON TABLE public.mv_storage_stats FROM anon, authenticated;

----------------------------------------------------------------
-- 3. Revoke PUBLIC (anon/authenticated) execute context on critical functions
--    (Prevents clients from invoking background RPC functions directly over HTTP API)
----------------------------------------------------------------

-- Revoke handle_new_user from public (this is a system trigger, client API should never call it)
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;

-- Revoke direct execution of RLS permission helpers by anonymous guests
REVOKE EXECUTE ON FUNCTION public.get_vault_group(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_vault_owner(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_pending_invite(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_vault_access_level(uuid, text[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_vault_permission(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_group_admin(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_group_member(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.storage_can_access_vault(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.storage_has_vault_permission(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.storage_is_group_vault_member(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.storage_is_vault_owner(uuid) FROM PUBLIC;

-- Grant execution explicitly to trusted authenticators/service roles if needed
GRANT EXECUTE ON FUNCTION public.get_vault_group(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_vault_owner(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_pending_invite(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_vault_access_level(uuid, text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_vault_permission(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_group_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_can_access_vault(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_has_vault_permission(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_is_group_vault_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_is_vault_owner(uuid) TO authenticated, service_role;

----------------------------------------------------------------
-- 4. Harden permissive RLS policies on critical tables
--    (Harden insert policy to prevent authenticated users from forging user_ids)
----------------------------------------------------------------
ALTER POLICY "Users can insert participants" ON public.conversation_participants
WITH CHECK (auth.uid() = user_id);

ALTER POLICY "Users can create conversations" ON public.conversations
WITH CHECK (true); -- Conversations are allowed to be created by authenticated users

-- =============================================================
-- ROLLBACK SCRIPT (run to reverse this migration)
-- =============================================================
/*
-- Reset search paths to default
ALTER FUNCTION public.handle_new_user() RESET search_path;
ALTER FUNCTION public.storage_is_group_vault_member(uuid) RESET search_path;
ALTER FUNCTION public.storage_can_access_vault(uuid) RESET search_path;
ALTER FUNCTION public.has_pending_invite(uuid) RESET search_path;
ALTER FUNCTION public.is_group_member(uuid) RESET search_path;
ALTER FUNCTION public.is_group_admin(uuid) RESET search_path;
ALTER FUNCTION public.storage_is_vault_owner(uuid) RESET search_path;
ALTER FUNCTION public.storage_has_vault_permission(uuid) RESET search_path;
ALTER FUNCTION public.get_vault_owner(uuid) RESET search_path;
ALTER FUNCTION public.get_vault_group(uuid) RESET search_path;
ALTER FUNCTION public.has_vault_permission(uuid) RESET search_path;
ALTER FUNCTION public.has_vault_access_level(uuid, text[]) RESET search_path;
ALTER FUNCTION public.update_storage_providers_updated_at() RESET search_path;
ALTER FUNCTION public.refresh_storage_stats() RESET search_path;
ALTER FUNCTION public.touch_vault_file(uuid) RESET search_path;

-- Re-allow views querying in HTTP API
GRANT SELECT ON TABLE public.mv_storage_stats TO anon, authenticated;

-- Restore public execute privileges
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_vault_group(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_vault_owner(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_pending_invite(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_vault_access_level(uuid, text[]) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_vault_permission(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_group_admin(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.storage_can_access_vault(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.storage_has_vault_permission(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.storage_is_group_vault_member(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.storage_is_vault_owner(uuid) TO PUBLIC;

-- Restore permissive checks
ALTER POLICY "Users can insert participants" ON public.conversation_participants WITH CHECK (true);
*/
