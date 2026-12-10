'use client'

import { Suspense, useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { Loader2, Lock, Info } from 'lucide-react'
import PlatformTour from '@/components/login/PlatformTour'

function LoginFormContent() {
  const searchParams = useSearchParams()
  const initialMode = searchParams.get('mode') === 'signup' ? false : true
  const refUser = searchParams.get('ref')?.trim() || ''
  const nextRaw = searchParams.get('next') || ''
  const safeNext =
    nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/'

  const [isLogin, setIsLogin] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(false)
  const [emailSent, setEmailSent] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    if (searchParams.get('mode') === 'signup') {
      setIsLogin(false)
    }
  }, [searchParams])

  const applyReferralIfPresent = async () => {
    if (!refUser || refUser === 'A friend') return
    try {
      const { data } = await supabase.rpc('connect_by_username', {
        p_username: refUser,
      })
      const status = (data as any)?.status
      if (status === 'sent') {
        toast.success(`Connection request sent to @${refUser}!`)
      } else if (status === 'accepted') {
        toast.success(`Connected with @${refUser}!`)
      }
    } catch {
      // Non-fatal
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    if (isLogin) {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        toast.error('Incorrect email or password')
        setLoading(false)
      } else {
        await applyReferralIfPresent()
        toast.success('Access Granted')
        router.push(safeNext)
        router.refresh()
      }
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username: username,
            ref: refUser || undefined,
          },
        },
      })

      if (error) {
        console.error('SUPABASE SIGNUP ERROR FULL DETAILS:', error, error.message, error.status)
        toast.error(`Signup failed: ${error.message}`)
        setLoading(false)
      } else {
        if (data?.session) {
          await applyReferralIfPresent()
          toast.success('Account created successfully!')
          router.push(safeNext)
          router.refresh()
        } else {
          setEmailSent(true)
          setLoading(false)
        }
      }
    }
  }

  if (emailSent) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4 text-[var(--text-primary)] pb-safe">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-2xl text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-white mb-2">Check your email</h2>
          <p className="text-sm text-[var(--text-secondary)] mb-6">
            We&apos;ve sent a verification link to <span className="text-white font-medium break-all">{email}</span>. Please click the link to activate your account.
          </p>
          <button
            onClick={() => {
              setEmailSent(false)
              setIsLogin(true)
            }}
            className="min-h-10 px-4 py-2 rounded-xl text-sm font-medium text-blue-400 hover:text-blue-300 hover:bg-[var(--bg-elevated)] transition-colors"
          >
            Return to Login
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4 text-[var(--text-primary)] pb-safe">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-2xl">
        <div className="mb-7 flex flex-col items-center justify-center space-y-2.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <Lock size={22} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Connect</h1>
          <p className="text-sm text-[var(--text-secondary)] text-center">
            {refUser && refUser !== 'A friend'
              ? `Connecting with @${refUser} after sign-in`
              : isLogin
                ? 'Private, secure communication space.'
                : 'Create an account to join the network.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label htmlFor="auth-username" className="mb-1.5 block text-sm font-medium text-slate-300">Username</label>
              <input
                id="auth-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-base sm:text-sm placeholder:text-[var(--text-muted)] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
                placeholder="Pick a unique username"
                autoComplete="username"
                required={!isLogin}
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-slate-300">Email</label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-base sm:text-sm placeholder:text-[var(--text-muted)] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
              placeholder="Enter your email"
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium text-slate-300">Password</label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-base sm:text-sm placeholder:text-[var(--text-muted)] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
              placeholder={isLogin ? 'Enter your private passcode' : 'Create a secure password'}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-[#121824] disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-5 text-center text-sm text-[var(--text-secondary)]">
          {isLogin ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            onClick={() => setIsLogin(!isLogin)}
            className="inline-flex min-h-10 items-center px-1.5 font-medium text-blue-400 hover:text-blue-300 transition-colors"
          >
            {isLogin ? 'Register here' : 'Log in instead'}
          </button>
        </div>

        <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-center">
          <button
            onClick={() => setShowTour(true)}
            type="button"
            className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold tracking-wide text-blue-400 hover:text-blue-300 transition-colors uppercase py-2.5 px-4 rounded-xl border border-blue-500/20 hover:border-blue-500/40 bg-blue-500/5 hover:bg-blue-500/10 cursor-pointer"
          >
            <Info size={14} />
            <span>What is Connect? Tour &amp; Specs</span>
          </button>
        </div>
      </div>

      {showTour && <PlatformTour onClose={() => setShowTour(false)} />}
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </main>
      }
    >
      <LoginFormContent />
    </Suspense>
  )
}
