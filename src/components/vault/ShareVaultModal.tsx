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
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#161b22] w-full max-w-xl rounded-2xl border border-gray-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-800 shrink-0">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Share2 size={20} className="text-blue-500" />
              Share Vault
            </h2>
            <p className="text-sm text-gray-400 mt-1">Manage who has access to your personal vault.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition p-2 rounded-lg hover:bg-gray-800">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-6">
          
          {/* Current Access */}
          <div>
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">People with Access</h3>
            
            {loading ? (
              <div className="flex justify-center py-4">
                <Loader2 className="animate-spin text-blue-500" />
              </div>
            ) : permissions.length === 0 ? (
              <div className="bg-[#0d1117] border border-gray-800 rounded-xl p-4 text-center">
                <Shield size={24} className="mx-auto text-gray-600 mb-2" />
                <p className="text-sm text-gray-400">Only you have access to this vault.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {permissions.map((p) => {
                  const profile = p.profiles
                  const name = profile?.display_name || profile?.username || profile?.email?.split('@')[0]
                  
                  return (
                    <div key={p.user_id} className="flex items-center justify-between bg-[#0d1117] border border-gray-800 p-3 rounded-xl hover:border-gray-700 transition">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-gray-800 flex items-center justify-center overflow-hidden border border-gray-700">
                          {profile?.avatar_url ? (
                            <img src={profile.avatar_url} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-white font-bold">{name?.[0]?.toUpperCase()}</span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-white">{name}</p>
                          <p className="text-xs text-gray-500">@{profile?.username}</p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <select 
                          value={p.access_level}
                          onChange={(e) => updatePermission(p.user_id, e.target.value)}
                          disabled={actionLoading === p.user_id}
                          className="bg-[#161b22] border border-gray-700 text-white text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                        >
                          <option value="viewer">Viewer</option>
                          <option value="contributor">Contributor</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button 
                          onClick={() => removePermission(p.user_id)}
                          disabled={actionLoading === p.user_id}
                          className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-gray-800 rounded-lg transition disabled:opacity-50"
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
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Add Connections</h3>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={16} />
              <input
                type="text"
                placeholder="Search your connections..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-[#0d1117] border border-gray-800 rounded-xl pl-9 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 transition"
              />
            </div>
            
            <div className="space-y-2 max-h-[200px] overflow-y-auto custom-scrollbar pr-2">
              {filteredConnections.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-4">No connections found to invite.</p>
              ) : (
                filteredConnections.map((c) => (
                  <div key={c.id} className="flex items-center justify-between bg-[#0d1117] border border-gray-800 p-2.5 rounded-xl hover:border-gray-700 transition">
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-full bg-gray-800 flex items-center justify-center overflow-hidden border border-gray-700">
                        {c.avatar_url ? (
                          <img src={c.avatar_url} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-white text-xs font-bold">{c.username?.[0]?.toUpperCase()}</span>
                        )}
                      </div>
                      <span className="text-sm font-medium text-white">@{c.username}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => addPermission(c.id, 'viewer')}
                        disabled={actionLoading === c.id}
                        className="bg-gray-800 hover:bg-gray-700 text-white text-xs px-3 py-1.5 rounded-lg transition"
                      >
                        Add Viewer
                      </button>
                      <button 
                        onClick={() => addPermission(c.id, 'contributor')}
                        disabled={actionLoading === c.id}
                        className="bg-blue-600/20 hover:bg-blue-600/40 text-blue-400 border border-blue-500/30 text-xs px-3 py-1.5 rounded-lg transition"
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
