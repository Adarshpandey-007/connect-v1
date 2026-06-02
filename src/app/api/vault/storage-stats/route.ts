import { createClient, createAdminClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminClient = createAdminClient();

    // Proactively refresh stats using admin client to bypass guest RPC execute restrictions
    try {
      await adminClient.rpc('refresh_storage_stats');
    } catch (rpcErr) {
      console.warn('Could not execute refresh_storage_stats RPC concurrently:', rpcErr);
    }

    // 1. Fetch aggregated stats from materialized view via admin client to bypass REST view query restrictions
    const { data: stats, error: statsError } = await adminClient
      .from('mv_storage_stats')
      .select('*')
      .eq('user_id', user.id);

    if (statsError) {
      console.error('[storage-stats] stats view query error:', statsError);
      return NextResponse.json({ error: statsError.message }, { status: 500 });
    }

    // 2. Fetch provider metadata for labeling
    const { data: providers } = await supabase
      .from('storage_providers')
      .select('id, provider_type, bucket_name, is_active')
      .eq('user_id', user.id);

    // 3. Compute totals
    const totalBytes = stats?.reduce((sum, s) => sum + Number(s.total_bytes), 0) ?? 0;
    const totalFiles = stats?.reduce((sum, s) => sum + Number(s.file_count), 0) ?? 0;

    // 4. Build breakdown by category
    const categories = ['Photos', 'Videos', 'Documents', 'Other'];
    const breakdown = categories.map(cat => {
      const rows = stats?.filter(s => s.category === cat) ?? [];
      return {
        category: cat,
        bytes: rows.reduce((sum, r) => sum + Number(r.total_bytes), 0),
        count: rows.reduce((sum, r) => sum + Number(r.file_count), 0),
      };
    });

    return NextResponse.json({
      totalBytes,
      totalFiles,
      breakdown,
      providers: providers ?? [],
      defaultQuotaBytes: 10 * 1024 * 1024 * 1024, // 10 GB default
    });
  } catch (error: any) {
    console.error('[storage-stats] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
