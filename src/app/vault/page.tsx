import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import VaultUI from "@/components/vault/VaultUI"

export default async function VaultPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  // 1. Check if user has a personal vault
  let { data: personalVault, error } = await supabase
    .from('vaults')
    .select('id, type')
    .eq('owner_id', user.id)
    .eq('type', 'personal')
    .single()

  // 2. If not, create it
  if (error || !personalVault) {
    const { data: newVault, error: createError } = await supabase
      .from('vaults')
      .insert({
        owner_id: user.id,
        type: 'personal'
      })
      .select('id, type')
      .single()
      
    if (createError) {
      console.error("Failed to initialize personal vault", createError)
    } else {
      personalVault = newVault
    }
  }

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {personalVault ? (
        <VaultUI currentUser={{ id: user.id, email: user.email! }} vaultId={personalVault.id} />
      ) : (
        <div className="flex items-center justify-center h-full text-red-500">
          Failed to initialize Vault. Please try again.
        </div>
      )}
    </main>
  )
}
