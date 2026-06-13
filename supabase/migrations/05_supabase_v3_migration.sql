-- Migration: Connect V3 Schema (Group Collaboration & File Vault Infrastructure)
-- Description: Estends the schema to support group chats, roles, and a file vault
--              with granular user/group share permissions and custom storage policies.

-- -------------------------------------------------------------
-- 1. Table Creations
-- -------------------------------------------------------------

-- Groups metadata table
CREATE TABLE IF NOT EXISTS public.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  avatar_url TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Group membership and role junction table
CREATE TABLE IF NOT EXISTS public.group_members (
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')) DEFAULT 'member',
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')) DEFAULT 'pending',
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  PRIMARY KEY (group_id, user_id)
);

-- Group-specific message thread table
CREATE TABLE IF NOT EXISTS public.group_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE NOT NULL,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  content TEXT,
  type TEXT DEFAULT 'text' NOT NULL,
  file_url TEXT,
  status TEXT DEFAULT 'sent' NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Vault metadata table (houses file sharing containers)
CREATE TABLE IF NOT EXISTS public.vaults (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('personal', 'group')),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE, -- Nullable if personal
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Vault files metadata table
CREATE TABLE IF NOT EXISTS public.vault_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_id UUID REFERENCES public.vaults(id) ON DELETE CASCADE NOT NULL,
  file_url TEXT NOT NULL,
  size BIGINT,
  type TEXT,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Granular file/vault access mapping table
CREATE TABLE IF NOT EXISTS public.vault_permissions (
  vault_id UUID REFERENCES public.vaults(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  access_level TEXT NOT NULL CHECK (access_level IN ('viewer', 'contributor', 'admin')),
  PRIMARY KEY (vault_id, user_id)
);

-- -------------------------------------------------------------
-- 2. Performance Optimization Indexes
-- -------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_groups_created_by ON public.groups(created_by);
CREATE INDEX IF NOT EXISTS idx_group_members_user_id ON public.group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_group_messages_group_id ON public.group_messages(group_id);
CREATE INDEX IF NOT EXISTS idx_group_messages_sender_id ON public.group_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_vaults_owner_id ON public.vaults(owner_id);
CREATE INDEX IF NOT EXISTS idx_vaults_group_id ON public.vaults(group_id) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vault_files_vault_id ON public.vault_files(vault_id);
CREATE INDEX IF NOT EXISTS idx_vault_files_uploaded_by ON public.vault_files(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_vault_permissions_user_id ON public.vault_permissions(user_id);

-- -------------------------------------------------------------
-- 3. Security Definer Helper Functions (For RLS Policies)
-- -------------------------------------------------------------

-- Checks if a user is an accepted member of the group
CREATE OR REPLACE FUNCTION public.is_group_member(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND status = 'accepted'
  );
$$;

-- Checks if a user is an admin of the group
CREATE OR REPLACE FUNCTION public.is_group_admin(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND role = 'admin'
    AND status = 'accepted'
  );
$$;

-- Checks if a user has a pending invitation to the group
CREATE OR REPLACE FUNCTION public.has_pending_invite(check_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = check_group_id
    AND user_id = auth.uid()
    AND status = 'pending'
  );
$$;

-- Fetches the owner UUID of a vault
CREATE OR REPLACE FUNCTION public.get_vault_owner(check_vault_id UUID)
RETURNS UUID
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT owner_id FROM public.vaults WHERE id = check_vault_id;
$$;

-- Fetches the associated group UUID for group vaults
CREATE OR REPLACE FUNCTION public.get_vault_group(check_vault_id UUID)
RETURNS UUID
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT group_id FROM public.vaults WHERE id = check_vault_id AND type = 'group';
$$;

-- Checks if a user has explicit permissions for a vault
CREATE OR REPLACE FUNCTION public.has_vault_permission(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vault_permissions 
    WHERE vault_id = check_vault_id 
    AND user_id = auth.uid()
  );
$$;

-- Checks if a user has one of the specified vault access levels
CREATE OR REPLACE FUNCTION public.has_vault_access_level(check_vault_id UUID, allowed_levels TEXT[])
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vault_permissions 
    WHERE vault_id = check_vault_id 
    AND user_id = auth.uid()
    AND access_level = ANY(allowed_levels)
  );
$$;

-- Storage-specific RLS validation helpers (avoids circular policies on storage.objects)
CREATE OR REPLACE FUNCTION public.storage_is_vault_owner(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vaults
    WHERE id = check_vault_id
    AND owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.storage_has_vault_permission(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vault_permissions
    WHERE vault_id = check_vault_id
    AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.storage_is_group_vault_member(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vaults v
    JOIN public.group_members gm ON v.group_id = gm.group_id
    WHERE v.id = check_vault_id
    AND gm.user_id = auth.uid()
    AND gm.status = 'accepted'
    AND v.type = 'group'
  );
$$;

CREATE OR REPLACE FUNCTION public.storage_can_access_vault(check_vault_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER STABLE
AS $$
  SELECT public.storage_is_vault_owner(check_vault_id) 
      OR public.storage_has_vault_permission(check_vault_id)
      OR public.storage_is_group_vault_member(check_vault_id);
$$;

-- -------------------------------------------------------------
-- 4. Enable Row Level Security (RLS)
-- -------------------------------------------------------------
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_permissions ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------------
-- 5. RLS Policies Configuration
-- -------------------------------------------------------------

-- Groups policies
DROP POLICY IF EXISTS "groups_select" ON public.groups;
CREATE POLICY "groups_select" ON public.groups FOR SELECT TO authenticated
USING ( public.is_group_member(id) OR public.has_pending_invite(id) );

DROP POLICY IF EXISTS "groups_insert" ON public.groups;
CREATE POLICY "groups_insert" ON public.groups FOR INSERT TO authenticated
WITH CHECK ( auth.uid() = created_by );

DROP POLICY IF EXISTS "groups_update" ON public.groups;
CREATE POLICY "groups_update" ON public.groups FOR UPDATE TO authenticated
USING ( auth.uid() = created_by )
WITH CHECK ( auth.uid() = created_by );

DROP POLICY IF EXISTS "groups_delete" ON public.groups;
CREATE POLICY "groups_delete" ON public.groups FOR DELETE TO authenticated
USING ( auth.uid() = created_by );

-- Group Members policies
DROP POLICY IF EXISTS "gm_select" ON public.group_members;
CREATE POLICY "gm_select" ON public.group_members FOR SELECT TO authenticated
USING ( public.is_group_member(group_id) OR (user_id = auth.uid()) );

DROP POLICY IF EXISTS "gm_insert" ON public.group_members;
CREATE POLICY "gm_insert" ON public.group_members FOR INSERT TO authenticated
WITH CHECK ( auth.role() = 'authenticated' );

DROP POLICY IF EXISTS "gm_update" ON public.group_members;
CREATE POLICY "gm_update" ON public.group_members FOR UPDATE TO authenticated
USING ( user_id = auth.uid() OR public.is_group_admin(group_id) )
WITH CHECK ( user_id = auth.uid() OR public.is_group_admin(group_id) );

DROP POLICY IF EXISTS "gm_delete" ON public.group_members;
CREATE POLICY "gm_delete" ON public.group_members FOR DELETE TO authenticated
USING ( user_id = auth.uid() OR public.is_group_admin(group_id) );

-- Group Messages policies
DROP POLICY IF EXISTS "group_messages_select" ON public.group_messages;
CREATE POLICY "group_messages_select" ON public.group_messages FOR SELECT TO authenticated
USING ( public.is_group_member(group_id) );

DROP POLICY IF EXISTS "group_messages_insert" ON public.group_messages;
CREATE POLICY "group_messages_insert" ON public.group_messages FOR INSERT TO authenticated
WITH CHECK ( public.is_group_member(group_id) AND auth.uid() = sender_id );

-- Vaults policies
DROP POLICY IF EXISTS "vaults_select" ON public.vaults;
CREATE POLICY "vaults_select" ON public.vaults FOR SELECT TO authenticated
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND public.is_group_member(group_id))
  OR public.has_vault_permission(id)
);

DROP POLICY IF EXISTS "vaults_insert" ON public.vaults;
CREATE POLICY "vaults_insert" ON public.vaults FOR INSERT TO authenticated
WITH CHECK (
  (owner_id = auth.uid() AND type = 'personal')
  OR (type = 'group' AND public.is_group_admin(group_id))
);

DROP POLICY IF EXISTS "vaults_delete" ON public.vaults;
CREATE POLICY "vaults_delete" ON public.vaults FOR DELETE TO authenticated
USING (
  owner_id = auth.uid()
  OR (type = 'group' AND public.is_group_admin(group_id))
);

-- Vault Files policies
DROP POLICY IF EXISTS "vault_files_select" ON public.vault_files;
CREATE POLICY "vault_files_select" ON public.vault_files FOR SELECT TO authenticated
USING (
  public.get_vault_owner(vault_id) = auth.uid()
  OR public.is_group_member(public.get_vault_group(vault_id))
  OR public.has_vault_permission(vault_id)
);

DROP POLICY IF EXISTS "vault_files_insert" ON public.vault_files;
CREATE POLICY "vault_files_insert" ON public.vault_files FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND (
    public.get_vault_owner(vault_id) = auth.uid()
    OR public.is_group_member(public.get_vault_group(vault_id))
    OR public.has_vault_access_level(vault_id, ARRAY['contributor', 'admin'])
  )
);

DROP POLICY IF EXISTS "vault_files_delete" ON public.vault_files;
CREATE POLICY "vault_files_delete" ON public.vault_files FOR DELETE TO authenticated
USING (
  uploaded_by = auth.uid()
  OR public.get_vault_owner(vault_id) = auth.uid()
  OR public.is_group_admin(public.get_vault_group(vault_id))
  OR public.has_vault_access_level(vault_id, ARRAY['admin'])
  OR (uploaded_by = auth.uid() AND public.has_vault_access_level(vault_id, ARRAY['contributor']))
);

-- Vault Permissions policies
DROP POLICY IF EXISTS "vault_perms_select" ON public.vault_permissions;
CREATE POLICY "vault_perms_select" ON public.vault_permissions FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.get_vault_owner(vault_id) = auth.uid()
);

DROP POLICY IF EXISTS "vault_perms_manage" ON public.vault_permissions;
CREATE POLICY "vault_perms_manage" ON public.vault_permissions FOR ALL TO authenticated
USING ( public.get_vault_owner(vault_id) = auth.uid() );

-- -------------------------------------------------------------
-- 6. Private 'vault' Storage Bucket Configuration & RLS
-- -------------------------------------------------------------

-- Create private vault storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) 
VALUES (
  'vault', 
  'vault', 
  false, 
  5242880000, -- 5GB max file size
  ARRAY['image/*', 'video/*', 'application/pdf', 'application/zip', 'text/plain']
) 
ON CONFLICT (id) DO UPDATE SET 
  file_size_limit = 5242880000,
  allowed_mime_types = ARRAY['image/*', 'video/*', 'application/pdf', 'application/zip', 'text/plain'];

-- Storage policies for the 'vault' bucket
DROP POLICY IF EXISTS "Vault Read Access" ON storage.objects;
CREATE POLICY "Vault Read Access"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );

DROP POLICY IF EXISTS "Vault Insert Access" ON storage.objects;
CREATE POLICY "Vault Insert Access"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );

DROP POLICY IF EXISTS "Vault Update Access" ON storage.objects;
CREATE POLICY "Vault Update Access"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );

DROP POLICY IF EXISTS "Vault Delete Access" ON storage.objects;
CREATE POLICY "Vault Delete Access"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'vault' 
    AND public.storage_can_access_vault( (storage.foldername(name))[1]::uuid )
  );
