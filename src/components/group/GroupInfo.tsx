'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { X, Pencil, Video, UserPlus, Search, Shield, LogOut, Trash2, Check, Crown, Link2, Loader2, ChevronRight, HardDrive, RefreshCw } from 'lucide-react'

type Member = {
  user_id: string
  role: 'admin' | 'member'
  status: string
  profiles: {
    id: string
    username?: string
    display_name?: string
    email?: string
    avatar_url?: string
  }
}

type GroupData = {
  id: string
  name: string
  description?: string
  avatar_url?: string
  invite_code?: string
  created_by: string
  created_at: string
}

export default function GroupInfo({
  groupId,
  currentUser,
  onClose,
  onStartCall,
  isVisible,
  autoReconnect = false,
  onToggleAutoReconnect,
  onManualReconnect,
  connectionStatus = 'connected',
}: {
  groupId: string
  currentUser: { id: string; email: string }
  onClose: () => void
  onStartCall?: () => void
  isVisible: boolean
  autoReconnect?: boolean
  onToggleAutoReconnect?: () => void
  onManualReconnect?: () => void
  connectionStatus?: string
}) {
  const [group, setGroup] = useState<GroupData | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [editingName, setEditingName] = useState(false)
  const [editingDesc, setEditingDesc] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [showAddMember, setShowAddMember] = useState(false)
  const [connections, setConnections] = useState<any[]>([])
  const [memberSearch, setMemberSearch] = useState('')
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [showExitConfirm, setShowExitConfirm] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const supabase = createClient()
  const router = useRouter()
  const isCreator = group?.created_by === currentUser.id
  const isAdmin = members.some(m => m.user_id === currentUser.id && m.role === 'admin')
  const acceptedMembers = members.filter(m => m.status === 'accepted')

  useEffect(() => {
    if (isVisible) {
      fetchGroupData()
      fetchMembers()
    }
  }, [isVisible, groupId])

  const fetchGroupData = async () => {
    const { data, error } = await supabase
      .from('groups')
      .select('*')
      .eq('id', groupId)
      .single()
    if (!error && data) {
      setGroup(data)
      setNewName(data.name)
      setNewDesc(data.description || '')
    }
    setLoading(false)
  }

  const fetchMembers = async () => {
    const { data, error } = await supabase
      .from('group_members')
      .select('user_id, role, status, profiles:user_id(id, username, display_name, email, avatar_url)')
      .eq('group_id', groupId)
    if (!error && data) setMembers(data as any)
  }

  const fetchConnections = async () => {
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
    // Filter out users already in the group
    const memberIds = new Set(members.map(m => m.user_id))
    setConnections(all.filter(c => c.id && !memberIds.has(c.id)))
  }

  const updateGroupName = async () => {
    if (!newName.trim() || !isAdmin) return
    const { error } = await supabase.from('groups').update({ name: newName.trim() }).eq('id', groupId)
    if (error) toast.error('Failed to update name')
    else {
      toast.success('Group name updated')
      setGroup(prev => prev ? { ...prev, name: newName.trim() } : prev)
      setEditingName(false)
    }
  }

  const updateGroupDesc = async () => {
    if (!isAdmin) return
    const { error } = await supabase.from('groups').update({ description: newDesc.trim() }).eq('id', groupId)
    if (error) toast.error('Failed to update description')
    else {
      toast.success('Description updated')
      setGroup(prev => prev ? { ...prev, description: newDesc.trim() } : prev)
      setEditingDesc(false)
    }
  }

  const inviteMember = async (userId: string) => {
    setActionLoading(userId)
    const { error } = await supabase.from('group_members').insert({
      group_id: groupId,
      user_id: userId,
      role: 'member',
      status: 'pending',
    })
    if (error) toast.error('Failed to send invite')
    else {
      toast.success('Invite sent!')
      setConnections(prev => prev.filter(c => c.id !== userId))
    }
    setActionLoading(null)
  }

  const removeMember = async (userId: string) => {
    if (!isAdmin) return
    setActionLoading(userId)
    const { error } = await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId)
    if (error) toast.error('Failed to remove member')
    else {
      toast.success('Member removed')
      fetchMembers()
    }
    setActionLoading(null)
  }

  const toggleAdmin = async (userId: string, currentRole: string) => {
    if (!isCreator) return
    const newRole = currentRole === 'admin' ? 'member' : 'admin'
    const { error } = await supabase.from('group_members').update({ role: newRole }).eq('group_id', groupId).eq('user_id', userId)
    if (error) toast.error('Failed to update role')
    else {
      toast.success(newRole === 'admin' ? 'Made admin' : 'Removed admin')
      fetchMembers()
    }
  }

  const exitGroup = async () => {
    const { error } = await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', currentUser.id)
    if (error) toast.error('Failed to exit group')
    else {
      toast.success('You left the group')
      router.push('/')
    }
  }

  const deleteGroup = async () => {
    if (!isCreator) return
    const { error } = await supabase.from('groups').delete().eq('id', groupId)
    if (error) toast.error('Failed to delete group')
    else {
      toast.success('Group deleted')
      router.push('/')
    }
  }

  const copyInviteLink = () => {
    const url = group?.invite_code
      ? `${window.location.origin}/join/group/${groupId}?code=${group.invite_code}`
      : `${window.location.origin}/group/${groupId}`
    navigator.clipboard.writeText(url)
    toast.success('Group invite link copied!')
  }

  const createdDate = group?.created_at
    ? new Date(group.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : ''

  const creatorProfile = members.find(m => m.user_id === group?.created_by)?.profiles

  useEffect(() => {
    if (!isVisible) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showAddMember) setShowAddMember(false)
        else if (showExitConfirm) setShowExitConfirm(false)
        else if (showDeleteConfirm) setShowDeleteConfirm(false)
        else onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isVisible, showAddMember, showExitConfirm, showDeleteConfirm, onClose])

  if (!isVisible) return null

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] md:bg-black/30" onClick={onClose} />

      {/* Panel */}
      <aside aria-label="Group info" className="fixed inset-0 md:inset-auto md:right-0 md:top-0 md:bottom-0 md:w-[380px] z-[70] bg-[var(--bg-canvas)] border-l border-[var(--border-subtle)] flex flex-col">
        
        {/* Close Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
          <button onClick={onClose} aria-label="Close group info" className="min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-white transition rounded-xl hover:bg-[var(--bg-elevated)]">
            <X size={20} />
          </button>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Group Info</h2>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center h-48">
              <Loader2 className="animate-spin text-blue-500" size={28} />
            </div>
          ) : (
            <>
              {/* Hero Section */}
              <div className="flex flex-col items-center py-7 px-5 bg-[var(--bg-surface)]/50 border-b border-[var(--border-subtle)]">
                <div className="h-24 w-24 rounded-full overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-3xl font-semibold text-white border border-[var(--border-strong)] mb-4 shrink-0">
                  {group?.avatar_url ? (
                    <img src={group.avatar_url} alt={group?.name || 'Group'} className="h-full w-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-blue-600/20 text-blue-400 flex items-center justify-center">
                      {group?.name?.[0]?.toUpperCase()}
                    </div>
                  )}
                </div>

                {/* Editable Name */}
                {editingName ? (
                  <div className="flex items-center gap-2 w-full max-w-xs">
                    <input
                      value={newName}
                      onChange={e => setNewName(e.target.value)}
                      aria-label="Group name"
                      className="flex-1 min-w-0 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg px-3 py-2 text-white text-center text-base focus:outline-none focus:border-blue-500"
                      autoFocus
                      onKeyDown={e => e.key === 'Enter' && updateGroupName()}
                    />
                    <button onClick={updateGroupName} aria-label="Save group name" className="min-h-10 min-w-10 flex items-center justify-center bg-blue-600 rounded-lg hover:bg-blue-500 transition">
                      <Check size={16} className="text-white" />
                    </button>
                    <button onClick={() => { setEditingName(false); setNewName(group?.name || '') }} aria-label="Cancel rename" className="min-h-10 min-w-10 flex items-center justify-center bg-[var(--bg-elevated)] rounded-lg hover:bg-[#232c3d] transition">
                      <X size={16} className="text-white" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 max-w-full">
                    <h3 className="text-lg font-semibold text-[var(--text-primary)] truncate">{group?.name}</h3>
                    {isAdmin && (
                      <button onClick={() => setEditingName(true)} aria-label="Edit group name" className="min-h-9 min-w-9 flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-[var(--bg-elevated)] transition shrink-0">
                        <Pencil size={14} />
                      </button>
                    )}
                  </div>
                )}

                <p className="text-xs text-[var(--text-secondary)] mt-1">Group · {acceptedMembers.length} member{acceptedMembers.length !== 1 ? 's' : ''}</p>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 px-4 sm:px-5 py-4 border-b border-[var(--border-subtle)]">
                {onStartCall && (
                  <button onClick={() => { onStartCall(); onClose(); }} className="min-h-16 flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition">
                    <Video size={18} className="text-emerald-400" />
                    <span className="text-xs text-slate-300 font-medium">Video</span>
                  </button>
                )}
                <button onClick={() => { setShowAddMember(true); fetchConnections(); }} className="min-h-16 flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition">
                  <UserPlus size={18} className="text-blue-400" />
                  <span className="text-xs text-slate-300 font-medium">Add</span>
                </button>
                <button onClick={() => router.push(`/group/${groupId}/vault`)} className="min-h-16 flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition">
                  <HardDrive size={18} className="text-amber-400" />
                  <span className="text-xs text-slate-300 font-medium">Vault</span>
                </button>
                <button onClick={copyInviteLink} className="min-h-16 flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition">
                  <Link2 size={18} className="text-sky-400" />
                  <span className="text-xs text-slate-300 font-medium">Invite Link</span>
                </button>
              </div>

              {/* Description */}
              <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
                {editingDesc ? (
                  <div className="space-y-2">
                    <textarea
                      value={newDesc}
                      onChange={e => setNewDesc(e.target.value)}
                      aria-label="Group description"
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500 resize-none"
                      rows={3}
                      placeholder="Add a group description..."
                      autoFocus
                    />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => { setEditingDesc(false); setNewDesc(group?.description || '') }} className="min-h-9 text-sm text-slate-400 px-3 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition">Cancel</button>
                      <button onClick={updateGroupDesc} className="min-h-9 text-sm text-white bg-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-500 transition">Save</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-200 break-words">{group?.description || 'No description'}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-1.5">Created by {creatorProfile?.display_name || creatorProfile?.username || creatorProfile?.email?.split('@')[0] || 'Unknown'} on {createdDate}</p>
                    </div>
                    {isAdmin && (
                      <button onClick={() => setEditingDesc(true)} aria-label="Edit group description" className="min-h-9 min-w-9 flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-[var(--bg-elevated)] transition shrink-0">
                        <Pencil size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Connection Setting */}
              {onToggleAutoReconnect && (
                <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RefreshCw size={16} className="text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-sm font-medium text-[var(--text-primary)] block">Auto-Reconnect</span>
                          <span className="text-xs text-[var(--text-secondary)] capitalize">Sync: {connectionStatus}</span>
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
                    {onManualReconnect && (
                      <button
                        type="button"
                        onClick={onManualReconnect}
                        className="w-full min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <RefreshCw size={13} /> Refresh Live Sync
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Members */}
              <div className="px-5 py-4">
                <div className="flex justify-between items-center mb-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{acceptedMembers.length} member{acceptedMembers.length !== 1 ? 's' : ''}</p>
                  {isAdmin && (
                    <button onClick={() => { setShowAddMember(true); fetchConnections(); }} aria-label="Add members" className="min-h-9 min-w-9 flex items-center justify-center rounded-lg text-blue-400 hover:text-blue-300 hover:bg-[var(--bg-elevated)] transition">
                      <UserPlus size={18} />
                    </button>
                  )}
                </div>

                <div className="space-y-1">
                  {acceptedMembers
                    .sort((a, b) => (a.role === 'admin' ? -1 : 1))
                    .map(member => {
                      const profile = member.profiles
                      const isMe = member.user_id === currentUser.id
                      const displayName = profile?.display_name || profile?.username || profile?.email?.split('@')[0] || 'Unknown'
                      return (
                        <div key={member.user_id} className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-[var(--bg-surface)] transition group/member">
                          <div className="h-10 w-10 rounded-full overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-sm font-semibold text-white border border-[var(--border-strong)] shrink-0">
                            {profile?.avatar_url ? (
                              <img src={profile.avatar_url} alt={displayName} className="h-full w-full object-cover" />
                            ) : (
                              displayName[0]?.toUpperCase()
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-[var(--text-primary)] truncate">{isMe ? 'You' : displayName}</p>
                            {profile?.username && <p className="text-xs text-[var(--text-muted)] truncate">@{profile.username}</p>}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {member.role === 'admin' && (
                              <span className="text-[11px] font-medium bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded-md border border-emerald-500/20">
                                {member.user_id === group?.created_by ? 'Creator' : 'Admin'}
                              </span>
                            )}
                            {isAdmin && !isMe && (
                              <div className="flex items-center gap-1 md:opacity-0 md:group-hover/member:opacity-100 md:group-focus-within/member:opacity-100 transition-opacity">
                                {isCreator && (
                                  <button
                                    onClick={() => toggleAdmin(member.user_id, member.role)}
                                    aria-label={member.role === 'admin' ? `Remove admin from ${displayName}` : `Make ${displayName} admin`}
                                    className="min-h-9 min-w-9 flex items-center justify-center rounded-lg hover:bg-[var(--bg-elevated)] transition text-slate-400 hover:text-amber-400"
                                    title={member.role === 'admin' ? 'Remove admin' : 'Make admin'}
                                  >
                                    <Shield size={14} />
                                  </button>
                                )}
                                <button
                                  onClick={() => removeMember(member.user_id)}
                                  aria-label={`Remove ${displayName}`}
                                  className="min-h-9 min-w-9 flex items-center justify-center rounded-lg hover:bg-[var(--bg-elevated)] transition text-slate-400 hover:text-red-400"
                                  title="Remove member"
                                >
                                  {actionLoading === member.user_id ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                </div>
              </div>

              {/* Danger Zone */}
              <div className="px-5 py-4 border-t border-[var(--border-subtle)] space-y-1 pb-safe">
                <button
                  onClick={() => setShowExitConfirm(true)}
                  className="w-full min-h-11 flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-red-500/10 transition text-red-400 text-sm font-medium"
                >
                  <LogOut size={18} /> Exit Group
                </button>
                {isCreator && (
                  <button
                    onClick={() => setShowDeleteConfirm(true)}
                    className="w-full min-h-11 flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-red-500/10 transition text-red-500 text-sm font-medium"
                  >
                    <Trash2 size={18} /> Delete Group
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Add Member Modal */}
      {showAddMember && (
        <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowAddMember(false)}>
          <div className="w-full md:max-w-md bg-[var(--bg-surface)] rounded-t-2xl md:rounded-2xl border border-[var(--border-subtle)] max-h-[80dvh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-[var(--border-subtle)]">
              <h3 className="text-base font-semibold text-white">Add Members</h3>
              <button onClick={() => setShowAddMember(false)} aria-label="Close add members dialog" className="min-h-9 min-w-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition"><X size={18} /></button>
            </div>
            <div className="p-4">
              <input
                type="text"
                value={memberSearch}
                onChange={e => setMemberSearch(e.target.value)}
                aria-label="Search connections"
                placeholder="Search connections..."
                className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-xl px-4 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition"
              />
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-2 custom-scrollbar">
              {connections.filter(c => !memberSearch || c.username?.toLowerCase().includes(memberSearch.toLowerCase()) || c.display_name?.toLowerCase().includes(memberSearch.toLowerCase())).length === 0 ? (
                <p className="text-slate-500 text-sm text-center py-6">No connections available to invite.</p>
              ) : (
                connections
                  .filter(c => !memberSearch || c.username?.toLowerCase().includes(memberSearch.toLowerCase()) || c.display_name?.toLowerCase().includes(memberSearch.toLowerCase()))
                  .map(conn => (
                    <div key={conn.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="h-10 w-10 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden text-sm font-semibold text-white border border-[var(--border-strong)] shrink-0">
                          {conn.avatar_url ? <img src={conn.avatar_url} alt="" className="w-full h-full object-cover" /> : conn.username?.[0]?.toUpperCase() || '?'}
                        </div>
                        <span className="text-sm font-medium text-white truncate">@{conn.username || conn.email?.split('@')[0]}</span>
                      </div>
                      <button
                        onClick={() => inviteMember(conn.id)}
                        disabled={actionLoading === conn.id}
                        className="min-h-9 shrink-0 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {actionLoading === conn.id ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
                        Invite
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation */}
      {showExitConfirm && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowExitConfirm(false)}>
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-subtle)] p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-white mb-2">Exit Group?</h3>
            <p className="text-sm text-[var(--text-secondary)] mb-6">You will no longer be able to send or receive messages in this group.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowExitConfirm(false)} className="flex-1 min-h-11 bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-white font-medium py-2.5 rounded-xl transition">Cancel</button>
              <button onClick={exitGroup} className="flex-1 min-h-11 bg-red-600 hover:bg-red-500 text-white font-medium py-2.5 rounded-xl transition">Exit</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-subtle)] p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-white mb-2">Delete Group?</h3>
            <p className="text-sm text-[var(--text-secondary)] mb-6">This will permanently delete the group, all messages, and remove all members. This action cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowDeleteConfirm(false)} className="flex-1 min-h-11 bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-white font-medium py-2.5 rounded-xl transition">Cancel</button>
              <button onClick={deleteGroup} className="flex-1 min-h-11 bg-red-600 hover:bg-red-500 text-white font-medium py-2.5 rounded-xl transition">Delete Forever</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
