import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default async function GroupInviteJoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ code?: string }>
}) {
  const { id: groupId } = await params
  const { code } = await searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    const nextPath = `/join/group/${groupId}${code ? `?code=${encodeURIComponent(code)}` : ''}`
    redirect(`/login?next=${encodeURIComponent(nextPath)}`)
  }

  let errorMsg: string | null = null

  if (!code) {
    errorMsg = 'Missing group invite code.'
  } else {
    const { error } = await supabase.rpc('accept_group_invite_link', {
      p_group_id: groupId,
      p_code: code,
    })

    if (!error) {
      redirect(`/group/${groupId}`)
    }
    errorMsg = error.message || 'This group invite link is invalid or expired.'
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] p-4 pb-safe">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 text-center space-y-4">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-400">
          <AlertTriangle size={26} />
        </div>
        <h1 className="text-xl font-bold text-white">Unable to Join Group</h1>
        <p className="text-sm text-[var(--text-secondary)]">{errorMsg}</p>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>
      </div>
    </main>
  )
}
