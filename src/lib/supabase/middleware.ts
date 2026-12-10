import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Protect all routes except /login, /join, and /auth. Redirect unauthenticated users to /login with ?next= preserved.
  if (
    !user &&
    !request.nextUrl.pathname.startsWith('/login') &&
    !request.nextUrl.pathname.startsWith('/join') &&
    !request.nextUrl.pathname.startsWith('/auth')
  ) {
    const url = request.nextUrl.clone()
    const nextPath = request.nextUrl.pathname + request.nextUrl.search
    url.pathname = '/login'
    url.search = ''
    if (nextPath && nextPath !== '/') {
      url.searchParams.set('next', nextPath)
    }
    return NextResponse.redirect(url)
  }

  // Redirect authenticated users trying to access /login to ?next= (safe relative path) or dashboard
  if (user && request.nextUrl.pathname.startsWith('/login')) {
    const nextParam = request.nextUrl.searchParams.get('next')
    const url = request.nextUrl.clone()
    url.search = ''
    url.pathname =
      nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
        ? nextParam.split('?')[0]
        : '/'
    if (nextParam && nextParam.includes('?')) {
      const qs = nextParam.split('?').slice(1).join('?')
      url.search = `?${qs}`
    }
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
