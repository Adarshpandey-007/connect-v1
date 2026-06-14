-- Migration: Admin Dashboard Infrastructure (Phase 16)
-- Description: Adds admin role to profiles and creates visitor tracking.
-- Reversible: YES (see rollback at bottom)

-- =============================================================
-- 1. Add role column to profiles
-- =============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'
  CHECK (role IN ('user', 'admin'));

-- Auto-promote the oldest profile to admin if none exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
    UPDATE public.profiles
    SET role = 'admin'
    WHERE id = (SELECT id FROM public.profiles ORDER BY created_at ASC LIMIT 1);
  END IF;
END
$$;

-- =============================================================
-- 2. Visitor Logs table
-- =============================================================
CREATE TABLE IF NOT EXISTS public.visitor_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_address TEXT,
  user_agent TEXT,
  path TEXT NOT NULL,
  referrer TEXT,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visitor_logs_created_at ON public.visitor_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visitor_logs_user_id ON public.visitor_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_visitor_logs_path ON public.visitor_logs(path);

COMMENT ON TABLE public.visitor_logs IS 'Tracks page visits for admin analytics dashboard. Part of Phase 16.';

-- =============================================================
-- 3. Row Level Security for visitor_logs
-- =============================================================
ALTER TABLE public.visitor_logs ENABLE ROW LEVEL SECURITY;

-- Admins can read all visitor logs
CREATE POLICY "visitor_logs_select_admin"
  ON public.visitor_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Service role inserts (from API routes) bypass RLS.
-- No INSERT policy for authenticated users prevents client-side abuse.

-- =============================================================
-- 4. Admin check helper function
-- =============================================================
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public;

-- =============================================================
-- ROLLBACK
-- =============================================================
-- DROP FUNCTION IF EXISTS public.is_platform_admin();
-- DROP POLICY IF EXISTS "visitor_logs_select_admin" ON public.visitor_logs;
-- DROP INDEX IF EXISTS idx_visitor_logs_path;
-- DROP INDEX IF EXISTS idx_visitor_logs_user_id;
-- DROP INDEX IF EXISTS idx_visitor_logs_created_at;
-- DROP TABLE IF EXISTS public.visitor_logs;
-- ALTER TABLE public.profiles DROP COLUMN IF EXISTS role;
