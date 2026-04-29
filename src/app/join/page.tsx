import { ArrowRight, Sparkles, Shield, Zap } from 'lucide-react'
import Link from 'next/link'

export const metadata = {
  title: 'Join Connect',
  description: 'You have been invited to join Connect - a private 1-on-1 communication platform.',
}

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>
}) {
  const resolvedParams = await searchParams;
  const referrer = resolvedParams?.ref || 'A friend';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0d1117] text-white p-4">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/20 via-[#0d1117] to-[#0d1117]"></div>
      
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-600 to-purple-600 shadow-[0_0_40px_rgba(37,99,235,0.3)]">
            <Sparkles size={40} className="text-white" />
          </div>
          <h1 className="mb-3 text-3xl font-bold tracking-tight">You've been invited!</h1>
          <p className="text-lg text-gray-400">
            <span className="font-semibold text-white">@{referrer}</span> wants to connect with you on a secure, private platform.
          </p>
        </div>

        <div className="mb-8 space-y-4 rounded-2xl border border-gray-800 bg-[#161b22]/80 p-6 backdrop-blur-xl">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500/10 text-blue-400">
              <Shield size={20} />
            </div>
            <div>
              <h3 className="font-medium text-white">Private & Secure</h3>
              <p className="text-sm text-gray-400">Peer-to-peer 1-on-1 chats and calls.</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-500/10 text-purple-400">
              <Zap size={20} />
            </div>
            <div>
              <h3 className="font-medium text-white">Lightning Fast</h3>
              <p className="text-sm text-gray-400">Real-time sync with no delays.</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <Link 
            href="/login" 
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-4 font-semibold text-white transition hover:bg-blue-500 hover:shadow-[0_0_20px_rgba(37,99,235,0.4)]"
          >
            Accept Invitation <ArrowRight size={20} />
          </Link>
          <p className="text-center text-sm text-gray-500">
            Already have an account? <Link href="/login" className="text-blue-400 hover:underline">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
