import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { checkRateLimit } from '@/lib/security/rate-limit'

export async function POST(request: NextRequest) {
  try {
    // Rate limit: 30 log requests per 10 minutes per IP to prevent abuse
    const forwarded = request.headers.get('x-forwarded-for')
    const realIp = request.headers.get('x-real-ip')
    const ip = forwarded?.split(',')[0]?.trim() || realIp || 'unknown'

    const rateLimitResult = await checkRateLimit(`visitor-log:${ip}`)
    if (!rateLimitResult.success) {
      // Silently accept but don't log -- never reveal rate limiting to analytics callers
      return NextResponse.json({ ok: true })
    }

    const body = await request.json()
    const path = body?.path

    if (!path || typeof path !== 'string' || path.length > 512) {
      return NextResponse.json({ ok: true }) // Silent rejection for invalid payloads
    }

    // Sanitize: strip query params and fragments from path to prevent data leakage
    const sanitizedPath = path.split('?')[0].split('#')[0].slice(0, 256)

    const userAgent = (request.headers.get('user-agent') || 'unknown').slice(0, 512)
    const referrer = request.headers.get('referer')?.slice(0, 1024) || null

    // Attempt to get authenticated user (non-blocking)
    let userId: string | null = null
    try {
      const supabase = await createClient()
      const { data: { user } } = await supabase.auth.getUser()
      userId = user?.id || null
    } catch {
      // Anonymous visitor, proceed without user_id
    }

    // Insert using service role to bypass RLS (no INSERT policy for authenticated)
    const adminClient = createAdminClient()
    if (!adminClient) {
      return NextResponse.json({ ok: true })
    }

    await adminClient.from('visitor_logs').insert({
      ip_address: ip,
      user_agent: userAgent,
      path: sanitizedPath,
      referrer,
      user_id: userId,
    })

    return NextResponse.json({ ok: true })
  } catch {
    // Never block the user experience for analytics failures
    return NextResponse.json({ ok: true })
  }
}
