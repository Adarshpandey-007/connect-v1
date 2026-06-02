'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Loader2, Lock, Info } from 'lucide-react'
import PlatformTour from '@/components/login/PlatformTour'

export default function LoginPage() {
  const [isLogin, setIsLogin] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(false)
  const [emailSent, setEmailSent] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const router = useRouter()
  const supabase = createClient()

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
        toast.success('Access Granted')
        router.push('/')
        router.refresh()
      }
    } else {
      // Registration Flow
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username: username, // Saving the desired username to user metadata
          },
        },
      })

      if (error) {
        console.error('SUPABASE SIGNUP ERROR FULL DETAILS:', error, error.message, error.status)
        toast.error(`Signup failed: ${error.message}`)
        setLoading(false)
      } else {
        // If email confirmation is disabled in Supabase, data.session will exist immediately
        if (data?.session) {
          toast.success('Account created successfully!')
          router.push('/')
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
      <main className="flex min-h-screen items-center justify-center bg-[#0d1117] p-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-gray-800 bg-[#161b22] p-8 shadow-2xl text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-500/10 text-green-400">
            <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-white mb-2">Check your email</h2>
          <p className="text-gray-400 mb-6">
            We've sent a verification link to <span className="text-white font-medium">{email}</span>. Please click the link to activate your account.
          </p>
          <button
            onClick={() => {
              setEmailSent(false)
              setIsLogin(true)
            }}
            className="text-sm text-blue-400 hover:text-blue-300 transition-colors"
          >
            Return to Login
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0d1117] p-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-gray-800 bg-[#161b22] p-8 shadow-2xl">
        <div className="mb-8 flex flex-col items-center justify-center space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/10 text-blue-400">
            <Lock size={24} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Connect</h1>
          <p className="text-sm text-gray-400 text-center">
            {isLogin ? 'Private, secure communication space.' : 'Create an account to join the network.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-300">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-gray-700 bg-[#0d1117] px-4 py-3 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
                placeholder="Pick a unique username"
                autoComplete="username"
                required={!isLogin}
              />
            </div>
          )}

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-300">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-gray-700 bg-[#0d1117] px-4 py-3 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
              placeholder="Enter your email"
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-300">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-700 bg-[#0d1117] px-4 py-3 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
              placeholder={isLogin ? 'Enter your private passcode' : 'Create a secure password'}
              autoComplete={isLogin ? "current-password" : "new-password"}
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-6 flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-3 font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-[#161b22] disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : isLogin ? 'Unlock Base' : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-gray-400">
          {isLogin ? "Don't have an account? " : "Already have an account? "}
          <button
            onClick={() => setIsLogin(!isLogin)}
            className="font-medium text-blue-400 hover:text-blue-300 transition-colors"
          >
            {isLogin ? 'Register here' : 'Log in instead'}
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-800/60 text-center">
          <button
            onClick={() => setShowTour(true)}
            type="button"
            className="inline-flex items-center space-x-2 text-xs font-semibold tracking-wide text-blue-400 hover:text-blue-300 transition-colors uppercase py-2 px-4 rounded-lg border border-blue-500/10 hover:border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 cursor-pointer"
          >
            <Info size={12} />
            <span>What is Connect? Tour & Specs</span>
          </button>
        </div>
      </div>

      {showTour && <PlatformTour onClose={() => setShowTour(false)} />}
    </main>
  )
}
