import { ArrowRight, Shield, Zap, Users } from 'lucide-react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import JoinAcceptClient from '@/components/join/JoinAcceptClient'

export const metadata = {
  title: 'Join Connect',
  description: 'You have been invited to join Connect - a private 1-on-1 communication platform.',
}

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>
}) {
  const resolvedParams = await searchParams
  const rawRef = resolvedParams?.ref?.trim()
  const referrer = rawRef || 'A friend'
  const hasRealRef = Boolean(rawRef && rawRef !== 'A friend')

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const refQuery = hasRealRef ? `&ref=${encodeURIComponent(rawRef!)}` : ''
  const signUpHref = `/login?mode=signup${refQuery}`
  const signInHref = hasRealRef
    ? `/login?ref=${encodeURIComponent(rawRef!)}`
    : '/login'

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] p-4 pb-safe overflow-hidden">
      <div className="w-full max-w-md relative z-10">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <Users size={30} />
          </div>
          <h1 className="mb-2.5 text-2xl sm:text-3xl font-bold tracking-tight">You&apos;ve been invited</h1>
          <p className="text-base text-[var(--text-secondary)]">
            <span className="font-semibold text-white break-all">@{referrer}</span> wants to connect with you on a secure, private platform.
          </p>
        </div>

        <div className="mb-7 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Shield size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="font-medium text-sm text-[var(--text-primary)]">Private &amp; Secure</h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">Isolated 1-on-1 chats, calls, and shared vaults.</p>
            </div>
          </div>
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Zap size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="font-medium text-sm text-[var(--text-primary)]">Direct &amp; Real-Time</h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">SFU video calls and peer-to-peer file sharing.</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {user && hasRealRef ? (
            <>
              <JoinAcceptClient referrer={rawRef!} />
              <p className="text-center text-sm text-[var(--text-secondary)]">
                Signed in as <span className="text-white font-medium">{user.email}</span> ·{' '}
                <Link href="/" className="text-blue-400 hover:underline font-medium">
                  Open Dashboard
                </Link>
              </p>
            </>
          ) : user ? (
            <Link
              href="/"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
            >
              Go to Dashboard <ArrowRight size={18} />
            </Link>
          ) : (
            <>
              <Link
                href={signUpHref}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
              >
                Accept Invitation <ArrowRight size={18} />
              </Link>
              <p className="text-center text-sm text-[var(--text-secondary)]">
                Already have an account?{' '}
                <Link href={signInHref} className="inline-flex min-h-10 items-center px-1 text-blue-400 hover:underline font-medium">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
