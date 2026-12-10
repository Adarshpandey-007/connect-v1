'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { X, Video, Lock, Loader2, HardDrive, Eye, Edit2, Users, Mail, RefreshCw } from 'lucide-react'
import { useRouter } from 'next/navigation'

export default function ContactInfo({
  partnerId,
  partnerName,
  currentUser,
  onClose,
  onStartCall,
  autoReconnect = false,
  onToggleAutoReconnect,
  connectionStatus = 'connected',
}: {
  partnerId: string
  partnerName: string
  currentUser: { id: string; email: string }
  onClose: () => void
  onStartCall?: () => void
  autoReconnect?: boolean
  onToggleAutoReconnect?: () => void
  connectionStatus?: string
}) {
  const [profile, setProfile] = useState<any>(null)
  const [commonGroups, setCommonGroups] = useState<any[]>([])
  const [vaultFiles, setVaultFiles] = useState<any[]>([])
  const [vaultFileCount, setVaultFileCount] = useState(0)
  const [accessLevel, setAccessLevel] = useState<'none' | 'viewer' | 'contributor' | 'admin'>('none')
  const [loading, setLoading] = useState(true)

  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    fetchContactData()
  }, [partnerId])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const fetchContactData = async () => {
    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', partnerId)
      .single()
    if (profileData) setProfile(profileData)

    const { data: myGroups } = await supabase
      .from('group_members')
      .select('group_id')
      .eq('user_id', currentUser.id)
      .eq('status', 'accepted')

    if (myGroups && myGroups.length > 0) {
      const myGroupIds = myGroups.map(g => g.group_id)
      const { data: shared } = await supabase
        .from('group_members')
        .select('groups(id, name, avatar_url)')
        .eq('user_id', partnerId)
        .eq('status', 'accepted')
        .in('group_id', myGroupIds)

      if (shared) {
        setCommonGroups(shared.map((s: any) => s.groups).filter(Boolean))
      }
    }

    const { data: vaultData } = await supabase
      .from('vaults')
      .select('id')
      .eq('owner_id', partnerId)
      .eq('type', 'personal')
      .single()

    if (vaultData) {
      const { data: perm } = await supabase
        .from('vault_permissions')
        .select('access_level')
        .eq('vault_id', vaultData.id)
        .eq('user_id', currentUser.id)
        .single()

      if (perm) {
        setAccessLevel(perm.access_level as any)

        const { data: files, count } = await supabase
          .from('vault_files')
          .select('*', { count: 'exact' })
          .eq('vault_id', vaultData.id)
          .order('created_at', { ascending: false })
          .limit(4)

        if (files) setVaultFiles(files)
        if (count !== null) setVaultFileCount(count)
      }
    }

    setLoading(false)
  }

  const navigateToVault = () => {
    router.push(`/user/${partnerId}/vault`)
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] md:bg-black/30"
        onClick={onClose}
      />

      {/* Drawer Panel */}
      <aside
        aria-label="Contact info"
        className="fixed inset-0 md:inset-auto md:right-0 md:top-0 md:bottom-0 md:w-[380px] z-[70] bg-[var(--bg-canvas)] border-l border-[var(--border-subtle)] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
          <button
            onClick={onClose}
            aria-label="Close contact info"
            className="min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <X size={20} />
          </button>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Contact Info</h2>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="animate-spin text-blue-500" size={28} />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[var(--border-subtle)]">
            {/* Profile Hero */}
            <div className="flex flex-col items-center py-7 px-5 bg-[var(--bg-surface)]/50 text-center">
              <div className="h-24 w-24 rounded-full overflow-hidden bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-3xl font-semibold text-white mb-4 shrink-0">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={partnerName} className="h-full w-full object-cover" />
                ) : (
                  partnerName?.[0]?.toUpperCase() || '?'
                )}
              </div>
              <h1 className="text-lg font-semibold text-[var(--text-primary)] break-words max-w-full">
                {partnerName}
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5 truncate max-w-full">
                @{profile?.username || profile?.email?.split('@')[0] || 'user'}
              </p>
              {profile?.email && (
                <p className="text-xs text-[var(--text-muted)] mt-1 flex items-center gap-1.5 break-all">
                  <Mail size={12} className="shrink-0" />
                  <span>{profile.email}</span>
                </p>
              )}

              {/* Real Working Actions */}
              <div className="grid grid-cols-2 gap-2.5 mt-6 w-full max-w-xs">
                {onStartCall && (
                  <button
                    onClick={() => {
                      onStartCall()
                      onClose()
                    }}
                    className="min-h-11 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-sm font-medium text-[var(--text-primary)] transition-colors"
                  >
                    <Video size={16} className="text-blue-400 shrink-0" />
                    <span>Video Call</span>
                  </button>
                )}
                <button
                  onClick={() => accessLevel !== 'none' && navigateToVault()}
                  disabled={accessLevel === 'none'}
                  className={`min-h-11 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
                    accessLevel !== 'none'
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 text-slate-500 cursor-not-allowed'
                  } ${!onStartCall ? 'col-span-2' : ''}`}
                >
                  {accessLevel !== 'none' ? (
                    <HardDrive size={16} className="text-emerald-400 shrink-0" />
                  ) : (
                    <Lock size={16} className="text-slate-500 shrink-0" />
                  )}
                  <span>{accessLevel !== 'none' ? 'Open Vault' : 'Vault Locked'}</span>
                </button>
              </div>
            </div>

            {/* Shared Vault Summary */}
            <div className="px-5 py-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Shared Vault Access
                </span>
                {accessLevel !== 'none' && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-slate-300 capitalize">
                    {accessLevel === 'viewer' ? <Eye size={12} className="text-emerald-400" /> : <Edit2 size={12} className="text-blue-400" />}
                    {accessLevel}
                  </span>
                )}
              </div>

              {accessLevel === 'none' ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  {partnerName} hasn&apos;t shared personal vault access with you.
                </p>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {vaultFileCount} {vaultFileCount === 1 ? 'file' : 'files'} shared
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      {vaultFiles.length > 0 ? 'Uncompressed media & documents' : 'Vault is currently empty'}
                    </p>
                  </div>
                  <button
                    onClick={navigateToVault}
                    className="min-h-9 shrink-0 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
                  >
                    Browse
                  </button>
                </div>
              )}
            </div>

            {/* Connection & Privacy */}
            <div className="px-5 py-4 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Connection &amp; Privacy
              </span>

              {onToggleAutoReconnect && (
                <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 cursor-pointer">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RefreshCw size={16} className="text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)]">Auto-Reconnect</p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        Status: <span className="capitalize">{connectionStatus}</span>
                      </p>
                    </div>
                  </div>
                  <div className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      checked={autoReconnect}
                      onChange={onToggleAutoReconnect}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-6 bg-slate-700 rounded-full peer peer-checked:bg-blue-600 transition-colors after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-white after:rounded-full after:h-[18px] after:w-[18px] after:transition-transform peer-checked:after:translate-x-4" />
                  </div>
                </label>
              )}

              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <Lock size={16} className="text-emerald-400 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)]">Transport &amp; Media Isolation</p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Room access is isolated via PostgreSQL Row-Level Security and authenticated LiveKit tokens.
                  </p>
                </div>
              </div>
            </div>

            {/* Common Groups */}
            {commonGroups.length > 0 && (
              <div className="px-5 py-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Users size={13} />
                  <span>{commonGroups.length} {commonGroups.length === 1 ? 'Group' : 'Groups'} in Common</span>
                </div>
                <div className="space-y-1.5">
                  {commonGroups.map(group => (
                    <button
                      key={group.id}
                      onClick={() => router.push(`/group/${group.id}`)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition-colors text-left"
                    >
                      <div className="h-10 w-10 rounded-full overflow-hidden bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center shrink-0 text-sm font-semibold text-white">
                        {group.avatar_url ? (
                          <img src={group.avatar_url} alt={group.name} className="h-full w-full object-cover" />
                        ) : (
                          group.name?.[0]?.toUpperCase() || 'G'
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">{group.name}</p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">Open group channel</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  )
}
