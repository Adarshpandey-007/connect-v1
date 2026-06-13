-- Migration: Connect V4 Security Hardening & Linter Resolutions
-- Description: Addresses security vulnerabilities flagged by the Supabase Security Advisor.
--              1. Hardens critical security definer functions against hijack attacks by locking their search_path to public.
--              2. Revokes public/anonymous access to administrative metrics views.
--              3. Revokes execute permissions on internal permission helpers from PUBLIC, re-granting them only to authenticated and service_role.
--              4. Tightens conversational RLS policies to prevent sender ID spoofing.

-- -------------------------------------------------------------
-- 1. Mutability Hardening: Lock function search_path
-- -------------------------------------------------------------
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

-- -------------------------------------------------------------
-- 2. Restrict Direct View Querying via HTTP API
-- -------------------------------------------------------------
REVOKE SELECT ON TABLE public.mv_storage_stats FROM anon, authenticated;

-- -------------------------------------------------------------
-- 3. Restrict HTTP RPC Execution of System Helper Functions
-- -------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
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

-- Explicitly re-grant execution permissions to authenticators and system routines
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

-- -------------------------------------------------------------
-- 4. Tighten Conversational RLS Permissions
-- -------------------------------------------------------------

-- Prevent sender identity spoofing in conversations junction table
ALTER POLICY "Users can insert participants" ON public.conversation_participants
WITH CHECK (auth.uid() = user_id);

-- Restrict conversation creation check to active authenticated users
ALTER POLICY "Users can create conversations" ON public.conversations
WITH CHECK (auth.role() = 'authenticated');
