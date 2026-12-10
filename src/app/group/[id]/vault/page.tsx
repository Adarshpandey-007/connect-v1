import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import VaultUI from "@/components/vault/VaultUI"

export default async function GroupVaultPage({ params }: { params: { id: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  // 1. Verify user is in the group
  const { data: membership } = await supabase
    .from('group_members')
    .select('role')
    .eq('group_id', params.id)
    .eq('user_id', user.id)
    .eq('status', 'accepted')
    .single()

  if (!membership) {
    redirect("/")
  }

  // 2. Check if group vault exists
  let { data: groupVault, error } = await supabase
    .from('vaults')
    .select('id')
    .eq('group_id', params.id)
    .eq('type', 'group')
    .single()

  // 3. If not, create it
  if (error || !groupVault) {
    const { data: newVault, error: createError } = await supabase
      .from('vaults')
      .insert({
        owner_id: user.id, // Group vaults have the creator as owner_id
        type: 'group',
        group_id: params.id
      })
      .select('id')
      .single()
      
    if (createError) {
      console.error("Failed to initialize group vault", createError)
    } else {
      groupVault = newVault
    }
  }

  // 4. Get Group Details for UI
  const { data: groupDetails } = await supabase
    .from('groups')
    .select('name')
    .eq('id', params.id)
    .single()

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {groupVault ? (
        <VaultUI 
          currentUser={{ id: user.id, email: user.email! }} 
          vaultId={groupVault.id} 
          title={`${groupDetails?.name || 'Group'} Vault`}
          backUrl={`/group/${params.id}`}
        />
      ) : (
        <div className="flex items-center justify-center h-full text-red-500">
          Failed to initialize Group Vault. Please try again.
        </div>
      )}
    </main>
  )
}
