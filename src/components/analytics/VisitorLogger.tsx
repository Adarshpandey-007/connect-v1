'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Non-visual component that logs page visits via a background fetch.
 * Throttled to one log per path per 30-second window to prevent spam.
 */
export default function VisitorLogger() {
  const pathname = usePathname()
  const lastLogged = useRef<string | null>(null)
  const lastTime = useRef<number>(0)

  useEffect(() => {
    // Throttle: same path within 30s is skipped
    const now = Date.now()
    if (pathname === lastLogged.current && now - lastTime.current < 30_000) {
      return
    }

    lastLogged.current = pathname
    lastTime.current = now

    // Fire-and-forget background fetch
    try {
      fetch('/api/visitors/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: pathname }),
        keepalive: true,
      }).catch(() => {
        // Silently ignore network errors
      })
    } catch {
      // Ignore
    }
  }, [pathname])

  return null
}
