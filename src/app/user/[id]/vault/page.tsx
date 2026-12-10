import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import VaultUI from "@/components/vault/VaultUI"

export const dynamic = 'force-dynamic'

export default async function SharedVaultPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const resolvedParams = await params
  const partnerId = resolvedParams.id

  if (!user) {
    redirect("/login")
  }

  // 1. Get contact's details for UI title
  const { data: profile } = await supabase
    .from('profiles')
    .select('username, display_name, email')
    .eq('id', partnerId)
    .single()

  const displayName = profile?.display_name || profile?.username || profile?.email?.split('@')[0] || 'User'

  // 2. Fetch the target user's personal vault ID via our permissions
  const { data: perm, error } = await supabase
    .from('vault_permissions')
    .select('vault_id, vaults!inner(id, type, owner_id)')
    .eq('user_id', user.id)
    .eq('vaults.owner_id', partnerId)
    .eq('vaults.type', 'personal')
    .single()

  const contactVaultId = perm?.vault_id

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {contactVaultId ? (
        <VaultUI 
          currentUser={{ id: user.id, email: user.email! }} 
          vaultId={contactVaultId} 
          title={`${displayName}'s Vault`}
          backUrl={`/`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center h-full text-center space-y-4 px-6">
          <div className="w-20 h-20 bg-gray-800 rounded-full flex items-center justify-center mb-2">
            <svg className="w-10 h-10 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-white">Access Denied</h2>
          <p className="text-gray-400 max-w-md">
            You don't have permission to view {displayName}'s personal vault. They must explicitly grant you access via the Share menu.
          </p>
          <a href="/" className="mt-4 px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition">
            Go Back
          </a>
        </div>
      )}
    </main>
  )
}
