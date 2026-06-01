import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function checkDb() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('Missing Supabase environment variables');
    return;
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  console.log('Checking connection...');
  const { data, error } = await supabase.from('profiles').select('id').limit(1);
  if (error) {
    console.error('Error connecting to database:', error.message);
  } else {
    console.log('Successfully connected to profiles. Row sample:', data);
  }

  console.log('Checking if audit_logs exists...');
  const { data: auditData, error: auditError } = await supabase.from('audit_logs').select('id').limit(1);
  if (auditError) {
    console.log('audit_logs table does not exist or is inaccessible:', auditError.message);
  } else {
    console.log('audit_logs table exists! Row sample:', auditData);
  }

  console.log('Checking if storage_providers exists...');
  const { data: provData, error: provError } = await supabase.from('storage_providers').select('id').limit(1);
  if (provError) {
    console.log('storage_providers table does not exist or is inaccessible:', provError.message);
  } else {
    console.log('storage_providers table exists! Row sample:', provData);
  }
}

checkDb();
