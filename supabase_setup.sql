-- 1. Create a table for User Profiles
CREATE TABLE profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- 2. Create a table for Messages
CREATE TABLE messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sender_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  content TEXT,
  type TEXT DEFAULT 'text' CHECK (type IN ('text', 'image', 'audio')),
  file_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- 3. Secure the Database (Row Level Security)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- 4. Add security policies (Only logged-in users can read/write)
-- Because we will disable public sign-ups, ONLY you and your friend can ever be "authenticated"
CREATE POLICY "Allow authenticated to read profiles" ON profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow users to update own profile" ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

CREATE POLICY "Allow authenticated to read messages" ON messages FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated to insert messages" ON messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = sender_id);
-- Allow either user to clear/delete messages
CREATE POLICY "Allow authenticated to delete messages" ON messages FOR DELETE TO authenticated USING (true);

-- 5. Automate profile creation
-- Every time you manually create an account in Supabase, this automatically makes them a profile!
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (new.id, new.email, split_part(new.email, '@', 1));
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 6. Set up the Storage Bucket for Images and Voice Notes
INSERT INTO storage.buckets (id, name, public) VALUES ('chat-attachments', 'chat-attachments', true);
