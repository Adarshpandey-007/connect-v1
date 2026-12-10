import { redirect } from 'next/navigation'

/**
 * Legacy personal-vault sharing route retired in favor of dedicated
 * per-chat DM Shared Vaults (/chat/[id]/vault) and Group Vaults (/group/[id]/vault).
 */
export default function LegacySharedVaultRedirect() {
  redirect('/')
}
