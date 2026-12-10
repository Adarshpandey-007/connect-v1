import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import VaultUI from '@/components/vault/VaultUI'

export const dynamic = 'force-dynamic'

export default async function ChatSharedVaultPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: conversationId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Provision or retrieve the mutual DM shared vault (validates accepted connection + membership)
  const { data: vaultId, error: vaultError } = await supabase.rpc(
    'get_or_create_dm_vault',
    { p_conversation_id: conversationId }
  )

  if (vaultError || !vaultId) {
    redirect('/')
  }

  // Fetch partner display name for header title
  const { data: friendParticipant } = await supabase
    .from('conversation_participants')
    .select('profiles(display_name, username, email)')
    .eq('conversation_id', conversationId)
    .neq('user_id', user.id)
    .maybeSingle()

  const profile = (friendParticipant as any)?.profiles
  const partnerName =
    profile?.display_name ||
    profile?.username ||
    profile?.email?.split('@')[0] ||
    'Partner'

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <VaultUI
        currentUser={{ id: user.id, email: user.email! }}
        vaultId={vaultId as string}
        title={`${partnerName} • Shared Vault`}
        backUrl={`/chat/${conversationId}`}
      />
    </main>
  )
}
