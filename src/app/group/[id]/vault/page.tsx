import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import VaultUI from "@/components/vault/VaultUI"

export const dynamic = 'force-dynamic'

export default async function GroupVaultPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: groupId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  // 1. Verify accepted group membership
  const { data: membership } = await supabase
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('user_id', user.id)
    .eq('status', 'accepted')
    .single()

  if (!membership) {
    redirect("/")
  }

  // 2. Atomically retrieve or initialize group vault (any accepted member may open)
  const { data: vaultId, error: vaultError } = await supabase.rpc(
    'get_or_create_group_vault',
    { p_group_id: groupId }
  )

  if (vaultError) {
    console.error("Failed to initialize group vault", vaultError)
  }

  // 3. Get Group Details for UI
  const { data: groupDetails } = await supabase
    .from('groups')
    .select('name')
    .eq('id', groupId)
    .single()

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {vaultId ? (
        <VaultUI
          currentUser={{ id: user.id, email: user.email! }}
          vaultId={vaultId as string}
          title={`${groupDetails?.name || 'Group'} Vault`}
          backUrl={`/group/${groupId}`}
        />
      ) : (
        <div className="flex items-center justify-center h-full text-red-500">
          Failed to initialize Group Vault. Please try again.
        </div>
      )}
    </main>
  )
}
