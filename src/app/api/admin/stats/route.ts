import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify admin role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (!profile || profile.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const adminClient = createAdminClient()
    const queryClient = adminClient || supabase

    // --- Aggregate Stats ---

    // Total users
    const { count: totalUsers } = await queryClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })

    // New users (last 24h)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count: newUsers24h } = await queryClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', oneDayAgo)

    // New users (last 7 days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const { count: newUsers7d } = await queryClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', sevenDaysAgo)

    // Total groups
    const { count: totalGroups } = await queryClient
      .from('groups')
      .select('*', { count: 'exact', head: true })

    // Total conversations (1-on-1 rooms)
    const { count: totalConversations } = await queryClient
      .from('conversations')
      .select('*', { count: 'exact', head: true })

    // Total vault files and aggregate size
    const { data: vaultStats } = await queryClient
      .from('vault_files')
      .select('size')

    const totalVaultFiles = vaultStats?.length || 0
    const totalStorageBytes = vaultStats?.reduce((sum, f) => sum + Number(f.size || 0), 0) || 0

    // Total BYOS storage providers
    const { count: totalProviders } = await queryClient
      .from('storage_providers')
      .select('*', { count: 'exact', head: true })

    // Total connections
    const { count: totalConnections } = await queryClient
      .from('connections')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'accepted')

    // --- Visitor Stats ---

    // Total page views (all time)
    const { count: totalPageViews } = await queryClient
      .from('visitor_logs')
      .select('*', { count: 'exact', head: true })

    // Unique visitors today
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const { data: todayVisitors } = await queryClient
      .from('visitor_logs')
      .select('ip_address')
      .gte('created_at', todayStart.toISOString())

    const uniqueVisitorsToday = new Set(todayVisitors?.map(v => v.ip_address)).size

    // Recent visitors (last 20)
    const { data: recentVisitors } = await queryClient
      .from('visitor_logs')
      .select('id, ip_address, user_agent, path, user_id, created_at')
      .order('created_at', { ascending: false })
      .limit(20)

    // Recent sign-ups (last 10)
    const { data: recentSignups } = await queryClient
      .from('profiles')
      .select('id, email, display_name, avatar_url, created_at')
      .order('created_at', { ascending: false })
      .limit(10)

    return NextResponse.json({
      users: {
        total: totalUsers || 0,
        new24h: newUsers24h || 0,
        new7d: newUsers7d || 0,
      },
      platform: {
        totalGroups: totalGroups || 0,
        totalConversations: totalConversations || 0,
        totalConnections: totalConnections || 0,
      },
      storage: {
        totalFiles: totalVaultFiles,
        totalBytes: totalStorageBytes,
        totalProviders: totalProviders || 0,
        quotaBytes: 10 * 1024 * 1024 * 1024,
      },
      visitors: {
        totalPageViews: totalPageViews || 0,
        uniqueToday: uniqueVisitorsToday,
        recent: recentVisitors || [],
      },
      recentSignups: recentSignups || [],
    }, { headers: SECURITY_HEADERS })
  } catch (error: unknown) {
    console.error('[admin/stats] Error:', error instanceof Error ? error.message : error)
    // Never leak internal error details to the client
    return NextResponse.json({ error: 'Internal server error' }, { status: 500, headers: SECURITY_HEADERS })
  }
}
