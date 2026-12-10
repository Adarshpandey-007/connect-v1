'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { ArrowRight, Loader2, Check } from 'lucide-react'

export default function JoinAcceptClient({ referrer }: { referrer: string }) {
  const [loading, setLoading] = useState(false)
  const [connected, setConnected] = useState(false)
  const router = useRouter()
  const [supabase] = useState(() => createClient())

  const handleConnect = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase.rpc('connect_by_username', {
        p_username: referrer,
      })
      if (error) throw error

      const status = (data as any)?.status
      if (status === 'sent' || status === 'accepted') {
        setConnected(true)
        toast.success(
          status === 'accepted'
            ? `You are now connected with @${referrer}!`
            : `Connection request sent to @${referrer}!`
        )
        router.push('/')
        router.refresh()
      } else if (status === 'already_connected') {
        toast.success(`Already connected with @${referrer}`)
        router.push('/')
      } else if (status === 'already_pending') {
        toast(`Connection request already pending with @${referrer}`)
        router.push('/?tab=requests')
      } else if (status === 'self') {
        toast('That is your own invite link!')
        router.push('/')
      } else {
        toast.error(`Could not find user @${referrer}`)
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to accept invite')
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleConnect}
      disabled={loading || connected}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
    >
      {loading ? (
        <><Loader2 size={18} className="animate-spin" /> Connecting...</>
      ) : connected ? (
        <><Check size={18} /> Connected</>
      ) : (
        <>Accept &amp; Connect with @{referrer} <ArrowRight size={18} /></>
      )}
    </button>
  )
}
