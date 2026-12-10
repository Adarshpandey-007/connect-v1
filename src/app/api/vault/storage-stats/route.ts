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
    // Use admin client if available (has service_role key), otherwise fall back to user's authenticated client
    const queryClient = adminClient || supabase;

    // Proactively refresh stats, ignoring errors if refresh function isn't available or permissioned
    try {
      await queryClient.rpc('refresh_storage_stats');
    } catch (rpcErr) {
      console.warn('Could not execute refresh_storage_stats RPC:', rpcErr);
    }

    let stats: any[] | null = null;
    let statsError: any = null;

    // Try materialized view first (requires admin client or SELECT grant)
    const viewResult = await queryClient
      .from('mv_storage_stats')
      .select('*')
      .eq('user_id', user.id);

    if (!viewResult.error) {
      stats = viewResult.data;
    } else {
      console.warn('[storage-stats] Materialized view unavailable, falling back to vault_files:', viewResult.error.message);

      // Fallback: compute stats directly from vault_files uploaded by this user
      const { data: files, error: filesError } = await supabase
        .from('vault_files')
        .select('type, size')
        .eq('uploaded_by', user.id);

      if (filesError) {
        console.error('[storage-stats] fallback query error:', filesError);
        return NextResponse.json({ error: filesError.message }, { status: 500 });
      }

      // Categorize files the same way the materialized view does
      const categorize = (type: string): string => {
        if (!type) return 'Other';
        const t = type.toLowerCase();
        if (t.startsWith('image/')) return 'Photos';
        if (t.startsWith('video/')) return 'Videos';
        if (t.startsWith('application/pdf') || t.startsWith('text/') || t.includes('document') || t.includes('spreadsheet') || t.includes('presentation')) return 'Documents';
        return 'Other';
      };

      // Aggregate manually
      const aggregated: Record<string, { total_bytes: number; file_count: number }> = {};
      for (const file of (files || [])) {
        const cat = categorize(file.type || '');
        if (!aggregated[cat]) aggregated[cat] = { total_bytes: 0, file_count: 0 };
        aggregated[cat].total_bytes += Number(file.size || 0);
        aggregated[cat].file_count += 1;
      }

      stats = Object.entries(aggregated).map(([category, data]) => ({
        user_id: user.id,
        category,
        total_bytes: data.total_bytes,
        file_count: data.file_count,
        storage_provider_id: null,
      }));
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
