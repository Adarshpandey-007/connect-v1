'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { X, Search, Shield, UserPlus, Trash2, Loader2, Link2, Share2 } from 'lucide-react'

type Permission = {
  user_id: string
  access_level: 'viewer' | 'contributor' | 'admin'
  profiles: {
    id: string
    username?: string
    display_name?: string
    email?: string
    avatar_url?: string
  }
}

export default function ShareVaultModal({
  vaultId,
  currentUser,
  onClose
}: {
  vaultId: string
  currentUser: { id: string, email: string }
  onClose: () => void
}) {
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [connections, setConnections] = useState<any[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  
  const supabase = createClient()

  useEffect(() => {
    fetchPermissions()
    fetchConnections()
  }, [])

  const fetchPermissions = async () => {
    const { data, error } = await supabase
      .from('vault_permissions')
      .select('user_id, access_level, profiles(id, username, display_name, email, avatar_url)')
      .eq('vault_id', vaultId)
    
    if (!error && data) {
      setPermissions(data as unknown as Permission[])
    }
    setLoading(false)
  }

  const fetchConnections = async () => {
    // Get accepted connections
    const { data: initiated } = await supabase
      .from('connections')
      .select('friend_id, profiles!connections_friend_id_fkey(id, username, display_name, avatar_url, email)')
      .eq('user_id', currentUser.id)
      .eq('status', 'accepted')

    const { data: received } = await supabase
      .from('connections')
      .select('user_id, profiles!connections_user_id_fkey(id, username, display_name, avatar_url, email)')
      .eq('friend_id', currentUser.id)
      .eq('status', 'accepted')

    const all = [
      ...(initiated?.map(c => ({ id: (c as any).profiles?.id, ...(c as any).profiles })) || []),
      ...(received?.map(c => ({ id: (c as any).profiles?.id, ...(c as any).profiles })) || []),
    ]
    
    // Filter out duplicates by ID
    const uniqueIds = new Set()
    const uniqueConnections = all.filter(c => {
      if (!c.id) return false
      if (uniqueIds.has(c.id)) return false
      uniqueIds.add(c.id)
      return true
    })
    
    setConnections(uniqueConnections)
  }

  const addPermission = async (userId: string, level: string) => {
    setActionLoading(userId)
    const { error } = await supabase
      .from('vault_permissions')
      .insert({
        vault_id: vaultId,
        user_id: userId,
        access_level: level
      })

    if (error) {
      toast.error('Failed to add permission')
    } else {
      toast.success('Access granted')
      fetchPermissions()
    }
    setActionLoading(null)
  }

  const removePermission = async (userId: string) => {
    setActionLoading(userId)
    const { error } = await supabase
      .from('vault_permissions')
      .delete()
      .eq('vault_id', vaultId)
      .eq('user_id', userId)

    if (error) {
      toast.error('Failed to remove access')
    } else {
      toast.success('Access removed')
      fetchPermissions()
    }
    setActionLoading(null)
  }

  const updatePermission = async (userId: string, level: string) => {
    setActionLoading(userId)
    const { error } = await supabase
      .from('vault_permissions')
      .update({ access_level: level })
      .eq('vault_id', vaultId)
      .eq('user_id', userId)

    if (error) {
      toast.error('Failed to update permission')
    } else {
      toast.success('Access updated')
      fetchPermissions()
    }
    setActionLoading(null)
  }

  // Filter connections to only show those who don't already have access
  const existingIds = new Set(permissions.map(p => p.user_id))
  const availableConnections = connections.filter(c => !existingIds.has(c.id))
  const filteredConnections = availableConnections.filter(c => 
    !searchQuery || 
    c.username?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    c.display_name?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-vault-title"
        className="bg-[var(--bg-surface)] w-full max-w-xl rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
        onClick={e => e.stopPropagation()}
      >
        
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-[var(--border-subtle)] shrink-0">
          <div className="min-w-0">
            <h2 id="share-vault-title" className="text-lg sm:text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Share2 size={18} className="text-blue-400 shrink-0" />
              Share Vault
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">Manage who has access to your personal vault.</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close share vault dialog"
            className="min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-white transition rounded-xl hover:bg-[var(--bg-elevated)] shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-6">
          
          {/* Current Access */}
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-3">People with Access</h3>
            
            {loading ? (
              <div className="flex justify-center py-4">
                <Loader2 className="animate-spin text-blue-500" />
              </div>
            ) : permissions.length === 0 ? (
              <div className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-4 text-center">
                <Shield size={22} className="mx-auto text-slate-500 mb-2" />
                <p className="text-sm text-[var(--text-secondary)]">Only you have access to this vault.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {permissions.map((p) => {
                  const profile = p.profiles
                  const name = profile?.display_name || profile?.username || profile?.email?.split('@')[0] || 'User'
                  
                  return (
                    <div key={p.user_id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 rounded-xl">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="h-10 w-10 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden border border-[var(--border-strong)] shrink-0">
                          {profile?.avatar_url ? (
                            <img src={profile.avatar_url} alt={name} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-white font-semibold">{name?.[0]?.toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">{name}</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">@{profile?.username || profile?.email?.split('@')[0]}</p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2 shrink-0 justify-end">
                        <select 
                          aria-label={`Access level for ${name}`}
                          value={p.access_level}
                          onChange={(e) => updatePermission(p.user_id, e.target.value)}
                          disabled={actionLoading === p.user_id}
                          className="min-h-9 bg-[var(--bg-surface)] border border-[var(--border-strong)] text-white text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                        >
                          <option value="viewer">Viewer</option>
                          <option value="contributor">Contributor</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button 
                          onClick={() => removePermission(p.user_id)}
                          disabled={actionLoading === p.user_id}
                          aria-label={`Revoke access for ${name}`}
                          className="min-h-9 min-w-9 flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition disabled:opacity-50"
                        >
                          {actionLoading === p.user_id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Add Access */}
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-3">Add Connections</h3>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
              <input
                type="text"
                aria-label="Search connections to share vault with"
                placeholder="Search your connections..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-xl pl-9 pr-4 py-2.5 text-base sm:text-sm text-white placeholder:text-[var(--text-muted)] focus:outline-none focus:border-blue-500 transition"
              />
            </div>
            
            <div className="space-y-2 max-h-[220px] overflow-y-auto custom-scrollbar pr-1">
              {filteredConnections.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-4">No connections found to invite.</p>
              ) : (
                filteredConnections.map((c) => (
                  <div key={c.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 rounded-xl">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="h-9 w-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden border border-[var(--border-strong)] shrink-0">
                        {c.avatar_url ? (
                          <img src={c.avatar_url} alt={c.username || c.display_name || 'Connection'} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-white text-xs font-semibold">{(c.username || c.display_name || '?')[0]?.toUpperCase()}</span>
                        )}
                      </div>
                      <span className="text-sm font-medium text-[var(--text-primary)] truncate">@{c.username || c.display_name || 'user'}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button 
                        onClick={() => addPermission(c.id, 'viewer')}
                        disabled={actionLoading === c.id}
                        className="flex-1 sm:flex-none min-h-9 bg-[var(--bg-elevated)] hover:bg-[#232c3d] border border-[var(--border-strong)] text-white text-xs px-3 py-1.5 rounded-lg transition font-medium"
                      >
                        Add Viewer
                      </button>
                      <button 
                        onClick={() => addPermission(c.id, 'contributor')}
                        disabled={actionLoading === c.id}
                        className="flex-1 sm:flex-none min-h-9 bg-blue-600/15 hover:bg-blue-600/25 text-blue-300 border border-blue-500/30 text-xs px-3 py-1.5 rounded-lg transition font-medium"
                      >
                        Add Contributor
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
