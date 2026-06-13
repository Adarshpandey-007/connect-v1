-- Phase 10: Vault Tables & RLS Migration
-- Description: Sets up vaults, vault_files, and vault_permissions metadata tables,
--              enables Row-Level Security, and configures user/group access policies.

-- -------------------------------------------------------------
-- 1. Table Creations
-- -------------------------------------------------------------

-- Vaults folder metadata
CREATE TABLE IF NOT EXISTS public.vaults (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('personal', 'group')),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Files associated with individual vaults
CREATE TABLE IF NOT EXISTS public.vault_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_id UUID REFERENCES public.vaults(id) ON DELETE CASCADE NOT NULL,
  file_url TEXT NOT NULL,
  size BIGINT NOT NULL,
  type TEXT NOT NULL,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Permissions mapping for shared user access to vaults
CREATE TABLE IF NOT EXISTS public.vault_permissions (
  vault_id UUID REFERENCES public.vaults(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  access_level TEXT NOT NULL CHECK (access_level IN ('viewer', 'contributor', 'admin')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  PRIMARY KEY (vault_id, user_id)
);

-- -------------------------------------------------------------
-- 2. Performance Optimization Indexes
-- -------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_vaults_owner_id ON public.vaults(owner_id);
CREATE INDEX IF NOT EXISTS idx_vaults_group_id ON public.vaults(group_id) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vault_files_vault_id ON public.vault_files(vault_id);
CREATE INDEX IF NOT EXISTS idx_vault_files_uploaded_by ON public.vault_files(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_vault_permissions_user_id ON public.vault_permissions(user_id);

-- -------------------------------------------------------------
-- 3. Row Level Security Configuration
-- -------------------------------------------------------------
ALTER TABLE public.vaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_permissions ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------------
-- 4. RLS Policies (Idempotent Drops & Creation)
-- -------------------------------------------------------------

-- Vaults policies
DROP POLICY IF EXISTS "Users can view relevant vaults" ON public.vaults;
CREATE POLICY "Users can view relevant vaults"
  ON public.vaults FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid() 
    OR (type = 'group' AND public.is_group_member(group_id))
    OR EXISTS (SELECT 1 FROM public.vault_permissions WHERE vault_id = id AND user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users can create personal vaults" ON public.vaults;
CREATE POLICY "Users can create personal vaults"
  ON public.vaults FOR INSERT TO authenticated
  WITH CHECK ( owner_id = auth.uid() AND type = 'personal' );

DROP POLICY IF EXISTS "Admins can create group vaults" ON public.vaults;
CREATE POLICY "Admins can create group vaults"
  ON public.vaults FOR INSERT TO authenticated
  WITH CHECK ( type = 'group' AND public.is_group_admin(group_id) );

-- Vault Files policies
DROP POLICY IF EXISTS "Users can view files in their accessible vaults" ON public.vault_files;
CREATE POLICY "Users can view files in their accessible vaults"
  ON public.vault_files FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.vaults v WHERE v.id = vault_id AND (
        v.owner_id = auth.uid() OR
        (v.type = 'group' AND public.is_group_member(v.group_id)) OR
        EXISTS (SELECT 1 FROM public.vault_permissions vp WHERE vp.vault_id = v.id AND vp.user_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Users can upload to vaults they have access to" ON public.vault_files;
CREATE POLICY "Users can upload to vaults they have access to"
  ON public.vault_files FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid() AND
    EXISTS (
      SELECT 1 FROM public.vaults v WHERE v.id = vault_id AND (
        v.owner_id = auth.uid() OR
        (v.type = 'group' AND public.is_group_member(v.group_id)) OR
        EXISTS (
          SELECT 1 FROM public.vault_permissions vp 
          WHERE vp.vault_id = v.id 
          AND vp.user_id = auth.uid() 
          AND vp.access_level IN ('contributor', 'admin')
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete their own files or admins can delete any" ON public.vault_files;
CREATE POLICY "Users can delete their own files or admins can delete any"
  ON public.vault_files FOR DELETE TO authenticated
  USING (
    uploaded_by = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.vaults v WHERE v.id = vault_id AND (
        v.owner_id = auth.uid() OR
        (v.type = 'group' AND public.is_group_admin(v.group_id)) OR
        EXISTS (
          SELECT 1 FROM public.vault_permissions vp 
          WHERE vp.vault_id = v.id 
          AND vp.user_id = auth.uid() 
          AND vp.access_level = 'admin'
        )
      )
    )
  );

-- Vault Permissions policies
DROP POLICY IF EXISTS "Users can view permissions for accessible vaults" ON public.vault_permissions;
CREATE POLICY "Users can view permissions for accessible vaults"
  ON public.vault_permissions FOR SELECT TO authenticated
  USING (
    user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.vaults v WHERE v.id = vault_id AND (
        v.owner_id = auth.uid() OR
        (v.type = 'group' AND public.is_group_member(v.group_id))
      )
    )
  );

DROP POLICY IF EXISTS "Vault owners and admins can manage permissions" ON public.vault_permissions;
CREATE POLICY "Vault owners and admins can manage permissions"
  ON public.vault_permissions FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.vaults v WHERE v.id = vault_id AND (
        v.owner_id = auth.uid() OR
        (v.type = 'group' AND public.is_group_admin(v.group_id)) OR
        EXISTS (
          SELECT 1 FROM public.vault_permissions vp 
          WHERE vp.vault_id = v.id 
          AND vp.user_id = auth.uid() 
          AND vp.access_level = 'admin'
        )
      )
    )
  );
