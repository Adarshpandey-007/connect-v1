-- Migration: Connect V2 Storage Configuration (Avatar Bucket & RLS Policies)
-- Description: Provision a public storage bucket named 'avatars' to store and serve user profile pictures.
--              Configure Row Level Security (RLS) policies on storage.objects to control upload, update,
--              and deletion based on directory-level ownership constraints.

-- -------------------------------------------------------------
-- 1. Storage Bucket Creation
-- -------------------------------------------------------------

-- Create a public bucket for user profile pictures
INSERT INTO storage.buckets (id, name, public) 
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- -------------------------------------------------------------
-- 2. Storage Policies for "avatars" Bucket
-- -------------------------------------------------------------

-- Clean up any pre-existing avatar policies on storage.objects
DROP POLICY IF EXISTS "Avatar images are publicly accessible." ON storage.objects;
DROP POLICY IF EXISTS "Users can upload their own avatar." ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own avatar." ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own avatar." ON storage.objects;

-- Allow public read access to all avatars stored under the avatars bucket
CREATE POLICY "Avatar images are publicly accessible."
  ON storage.objects FOR SELECT
  USING ( bucket_id = 'avatars' );

-- Allow authenticated users to upload an avatar file to their own user directory
-- Note: Supabase stores files as 'avatars/user_uuid/avatar_name.ext'
-- foldername(name)[1] parses the first path segment (the user's UUID)
CREATE POLICY "Users can upload their own avatar."
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars' AND 
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Allow authenticated users to replace their own avatar file
CREATE POLICY "Users can update their own avatar."
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars' AND 
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Allow authenticated users to remove their own avatar file
CREATE POLICY "Users can delete their own avatar."
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars' AND 
    auth.uid()::text = (storage.foldername(name))[1]
  );
