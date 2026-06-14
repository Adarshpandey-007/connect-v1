import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

interface HealthCheck {
  service: string
  status: 'operational' | 'degraded' | 'offline'
  latencyMs: number | null
  detail: string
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

    const checks: HealthCheck[] = []

    // 1. Supabase Database
    const dbStart = Date.now()
    try {
      const adminClient = createAdminClient()
      const client = adminClient || supabase
      const { error } = await client.from('profiles').select('id').limit(1)
      const latency = Date.now() - dbStart
      checks.push({
        service: 'Supabase Database',
        status: error ? 'degraded' : 'operational',
        latencyMs: latency,
        detail: error ? error.message : `Query completed in ${latency}ms`,
      })
    } catch {
      checks.push({
        service: 'Supabase Database',
        status: 'offline',
        latencyMs: Date.now() - dbStart,
        detail: 'Connection failed',
      })
    }

    // 2. Supabase Auth
    const authStart = Date.now()
    try {
      const { error } = await supabase.auth.getUser()
      const latency = Date.now() - authStart
      checks.push({
        service: 'Supabase Auth',
        status: error ? 'degraded' : 'operational',
        latencyMs: latency,
        detail: error ? error.message : `Session validated in ${latency}ms`,
      })
    } catch {
      checks.push({
        service: 'Supabase Auth',
        status: 'offline',
        latencyMs: Date.now() - authStart,
        detail: 'Auth service unreachable',
      })
    }

    // 3. Upstash Redis
    const redisStart = Date.now()
    try {
      const redisUrl = process.env.UPSTASH_REDIS_REST_URL
      const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN
      if (!redisUrl || !redisToken) {
        checks.push({
          service: 'Upstash Redis',
          status: 'offline',
          latencyMs: null,
          detail: 'Environment variables not configured',
        })
      } else {
        const res = await fetch(`${redisUrl}/ping`, {
          headers: { Authorization: `Bearer ${redisToken}` },
          signal: AbortSignal.timeout(5000),
        })
        const latency = Date.now() - redisStart
        checks.push({
          service: 'Upstash Redis',
          status: res.ok ? 'operational' : 'degraded',
          latencyMs: latency,
          detail: res.ok ? `PONG received in ${latency}ms` : `HTTP ${res.status}`,
        })
      }
    } catch {
      checks.push({
        service: 'Upstash Redis',
        status: 'offline',
        latencyMs: Date.now() - redisStart,
        detail: 'Redis ping timed out or failed',
      })
    }

    // 4. LiveKit SFU
    const lkStart = Date.now()
    try {
      const lkUrl = process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL
      const lkKey = process.env.LIVEKIT_API_KEY
      const lkSecret = process.env.LIVEKIT_API_SECRET
      if (!lkUrl || !lkKey || !lkSecret) {
        checks.push({
          service: 'LiveKit SFU',
          status: 'offline',
          latencyMs: null,
          detail: 'Environment variables not configured',
        })
      } else {
        // Simple HTTP check to the LiveKit server health endpoint
        const healthUrl = lkUrl.replace('wss://', 'https://').replace('ws://', 'http://')
        const res = await fetch(healthUrl, {
          signal: AbortSignal.timeout(5000),
        })
        const latency = Date.now() - lkStart
        checks.push({
          service: 'LiveKit SFU',
          status: res.ok || res.status === 404 ? 'operational' : 'degraded',
          latencyMs: latency,
          detail: `Server responded in ${latency}ms (HTTP ${res.status})`,
        })
      }
    } catch {
      checks.push({
        service: 'LiveKit SFU',
        status: 'offline',
        latencyMs: Date.now() - lkStart,
        detail: 'LiveKit server unreachable',
      })
    }

    // Overall status
    const overallStatus = checks.every(c => c.status === 'operational')
      ? 'operational'
      : checks.some(c => c.status === 'offline')
        ? 'degraded'
        : 'degraded'

    return NextResponse.json({
      status: overallStatus,
      checks,
      timestamp: new Date().toISOString(),
    }, { headers: SECURITY_HEADERS })
  } catch (error: unknown) {
    console.error('[admin/health] Error:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500, headers: SECURITY_HEADERS })
  }
}
