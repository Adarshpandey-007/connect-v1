'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { X, Pencil, Video, UserPlus, Search, Shield, LogOut, Trash2, Check, Crown, Link2, Loader2, ChevronRight, HardDrive } from 'lucide-react'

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
  created_by: string
  created_at: string
}

export default function GroupInfo({
  groupId,
  currentUser,
  onClose,
  onStartCall,
  isVisible,
}: {
  groupId: string
  currentUser: { id: string; email: string }
  onClose: () => void
  onStartCall?: () => void
  isVisible: boolean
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
      .eq('status', 'accepted')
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
      window.location.href = '/'
    }
  }

  const deleteGroup = async () => {
    if (!isCreator) return
    const { error } = await supabase.from('groups').delete().eq('id', groupId)
    if (error) toast.error('Failed to delete group')
    else {
      toast.success('Group deleted')
      window.location.href = '/'
    }
  }

  const copyInviteLink = () => {
    const url = `${window.location.origin}/group/${groupId}`
    navigator.clipboard.writeText(url)
    toast.success('Group link copied!')
  }

  const createdDate = group?.created_at
    ? new Date(group.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : ''

  const creatorProfile = members.find(m => m.user_id === group?.created_by)?.profiles

  if (!isVisible) return null

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] md:bg-transparent md:backdrop-blur-none md:pointer-events-none" onClick={onClose} />

      {/* Panel */}
      <div className={`fixed inset-0 md:inset-auto md:right-0 md:top-0 md:bottom-0 md:w-[400px] z-[70] bg-[#0d1117] border-l border-gray-800 flex flex-col transform transition-transform duration-300 ease-out ${isVisible ? 'translate-x-0' : 'translate-x-full'}`}>
        
        {/* Close Header */}
        <div className="flex items-center gap-3 p-4 border-b border-gray-800 bg-[#161b22] shrink-0">
          <button onClick={onClose} className="text-gray-400 hover:text-white transition p-1 rounded-lg hover:bg-gray-800">
            <X size={22} />
          </button>
          <h2 className="text-lg font-semibold text-white">Group Info</h2>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center h-48">
              <Loader2 className="animate-spin text-blue-500" size={32} />
            </div>
          ) : (
            <>
              {/* Hero Section */}
              <div className="flex flex-col items-center py-8 px-6 bg-gradient-to-b from-[#161b22] to-[#0d1117]">
                <div className="h-28 w-28 rounded-full overflow-hidden bg-gray-800 flex items-center justify-center text-4xl font-bold text-white border-4 border-gray-700 shadow-2xl mb-4">
                  {group?.avatar_url ? (
                    <img src={group.avatar_url} alt="Group" className="h-full w-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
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
                      className="flex-1 bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-white text-center text-lg focus:outline-none focus:border-blue-500"
                      autoFocus
                      onKeyDown={e => e.key === 'Enter' && updateGroupName()}
                    />
                    <button onClick={updateGroupName} className="p-2 bg-blue-600 rounded-lg hover:bg-blue-500 transition">
                      <Check size={16} className="text-white" />
                    </button>
                    <button onClick={() => { setEditingName(false); setNewName(group?.name || '') }} className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition">
                      <X size={16} className="text-white" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-bold text-white">{group?.name}</h3>
                    {isAdmin && (
                      <button onClick={() => setEditingName(true)} className="text-gray-500 hover:text-white transition p-1">
                        <Pencil size={14} />
                      </button>
                    )}
                  </div>
                )}

                <p className="text-sm text-gray-400 mt-1">Group · {acceptedMembers.length} member{acceptedMembers.length !== 1 ? 's' : ''}</p>
              </div>

              {/* Quick Actions */}
              <div className="flex justify-center gap-4 px-6 py-4 border-b border-gray-800">
                {onStartCall && (
                  <button onClick={() => { onStartCall(); onClose(); }} className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-gray-800 bg-[#161b22] hover:border-gray-600 transition min-w-[72px]">
                    <Video size={22} className="text-green-400" />
                    <span className="text-[11px] text-gray-400 font-medium">Video</span>
                  </button>
                )}
                <button onClick={() => { setShowAddMember(true); fetchConnections(); }} className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-gray-800 bg-[#161b22] hover:border-gray-600 transition min-w-[72px]">
                  <UserPlus size={22} className="text-blue-400" />
                  <span className="text-[11px] text-gray-400 font-medium">Add</span>
                </button>
                <button onClick={() => window.location.href = `/group/${groupId}/vault`} className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-gray-800 bg-[#161b22] hover:border-gray-600 transition min-w-[72px]">
                  <HardDrive size={22} className="text-yellow-400" />
                  <span className="text-[11px] text-gray-400 font-medium">Vault</span>
                </button>
                <button onClick={copyInviteLink} className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-gray-800 bg-[#161b22] hover:border-gray-600 transition min-w-[72px]">
                  <Link2 size={22} className="text-purple-400" />
                  <span className="text-[11px] text-gray-400 font-medium">Link</span>
                </button>
              </div>

              {/* Description */}
              <div className="px-6 py-4 border-b border-gray-800">
                {editingDesc ? (
                  <div className="space-y-2">
                    <textarea
                      value={newDesc}
                      onChange={e => setNewDesc(e.target.value)}
                      className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500 resize-none"
                      rows={3}
                      placeholder="Add a group description..."
                      autoFocus
                    />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => { setEditingDesc(false); setNewDesc(group?.description || '') }} className="text-sm text-gray-400 px-3 py-1.5 rounded-lg hover:bg-gray-800 transition">Cancel</button>
                      <button onClick={updateGroupDesc} className="text-sm text-white bg-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-500 transition">Save</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-sm text-gray-200">{group?.description || 'No description'}</p>
                      <p className="text-xs text-gray-500 mt-2">Created by {creatorProfile?.display_name || creatorProfile?.username || creatorProfile?.email?.split('@')[0] || 'Unknown'} on {createdDate}</p>
                    </div>
                    {isAdmin && (
                      <button onClick={() => setEditingDesc(true)} className="text-gray-500 hover:text-white transition p-1 shrink-0">
                        <Pencil size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Members */}
              <div className="px-6 py-4">
                <div className="flex justify-between items-center mb-4">
                  <p className="text-sm font-medium text-gray-400">{acceptedMembers.length} member{acceptedMembers.length !== 1 ? 's' : ''}</p>
                  {isAdmin && (
                    <button onClick={() => { setShowAddMember(true); fetchConnections(); }} className="text-blue-400 hover:text-blue-300 transition">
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
                        <div key={member.user_id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-[#161b22] transition group/member">
                          <div className="h-10 w-10 rounded-full overflow-hidden bg-gray-800 flex items-center justify-center text-sm font-bold text-white border border-gray-700 shrink-0">
                            {profile?.avatar_url ? (
                              <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              displayName[0]?.toUpperCase()
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-white truncate">{isMe ? 'You' : displayName}</p>
                            {profile?.username && <p className="text-xs text-gray-500 truncate">@{profile.username}</p>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {member.role === 'admin' && (
                              <span className="text-[10px] font-medium bg-green-900/40 text-green-400 px-2 py-0.5 rounded-full border border-green-800/50">
                                {member.user_id === group?.created_by ? 'Creator' : 'Admin'}
                              </span>
                            )}
                            {/* Admin actions on other members */}
                            {isAdmin && !isMe && (
                              <div className="hidden group-hover/member:flex items-center gap-1">
                                {isCreator && (
                                  <button
                                    onClick={() => toggleAdmin(member.user_id, member.role)}
                                    className="p-1.5 rounded-lg hover:bg-gray-700 transition text-gray-500 hover:text-yellow-400"
                                    title={member.role === 'admin' ? 'Remove admin' : 'Make admin'}
                                  >
                                    <Shield size={14} />
                                  </button>
                                )}
                                <button
                                  onClick={() => removeMember(member.user_id)}
                                  className="p-1.5 rounded-lg hover:bg-gray-700 transition text-gray-500 hover:text-red-400"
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
              <div className="px-6 py-4 border-t border-gray-800 space-y-1 mb-8">
                <button
                  onClick={() => setShowExitConfirm(true)}
                  className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-red-900/20 transition text-red-400 text-sm font-medium"
                >
                  <LogOut size={18} /> Exit Group
                </button>
                {isCreator && (
                  <button
                    onClick={() => setShowDeleteConfirm(true)}
                    className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-red-900/20 transition text-red-500 text-sm font-medium"
                  >
                    <Trash2 size={18} /> Delete Group
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Member Modal */}
      {showAddMember && (
        <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowAddMember(false)}>
          <div className="w-full md:max-w-md bg-[#161b22] rounded-t-2xl md:rounded-2xl border border-gray-800 max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-gray-800">
              <h3 className="text-lg font-semibold text-white">Add Members</h3>
              <button onClick={() => setShowAddMember(false)} className="text-gray-400 hover:text-white transition"><X size={20} /></button>
            </div>
            <div className="p-4">
              <input
                type="text"
                value={memberSearch}
                onChange={e => setMemberSearch(e.target.value)}
                placeholder="Search connections..."
                className="w-full bg-[#0d1117] border border-gray-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 transition"
              />
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-2">
              {connections.filter(c => !memberSearch || c.username?.toLowerCase().includes(memberSearch.toLowerCase()) || c.display_name?.toLowerCase().includes(memberSearch.toLowerCase())).length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-6">No connections available to invite.</p>
              ) : (
                connections
                  .filter(c => !memberSearch || c.username?.toLowerCase().includes(memberSearch.toLowerCase()) || c.display_name?.toLowerCase().includes(memberSearch.toLowerCase()))
                  .map(conn => (
                    <div key={conn.id} className="flex items-center justify-between p-3 rounded-xl border border-gray-800 bg-[#0d1117] hover:border-gray-600 transition">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-gray-800 flex items-center justify-center overflow-hidden text-sm font-bold text-white border border-gray-700">
                          {conn.avatar_url ? <img src={conn.avatar_url} className="w-full h-full object-cover" /> : conn.username?.[0]?.toUpperCase() || '?'}
                        </div>
                        <span className="text-sm font-medium text-white">@{conn.username || conn.email?.split('@')[0]}</span>
                      </div>
                      <button
                        onClick={() => inviteMember(conn.id)}
                        disabled={actionLoading === conn.id}
                        className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition disabled:opacity-50 flex items-center gap-1"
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
          <div className="bg-[#161b22] rounded-2xl border border-gray-800 p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-white mb-2">Exit Group?</h3>
            <p className="text-sm text-gray-400 mb-6">You will no longer be able to send or receive messages in this group.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowExitConfirm(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white font-medium py-2.5 rounded-xl transition">Cancel</button>
              <button onClick={exitGroup} className="flex-1 bg-red-600 hover:bg-red-500 text-white font-medium py-2.5 rounded-xl transition">Exit</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowDeleteConfirm(false)}>
          <div className="bg-[#161b22] rounded-2xl border border-gray-800 p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-white mb-2">Delete Group?</h3>
            <p className="text-sm text-gray-400 mb-6">This will permanently delete the group, all messages, and remove all members. This action cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowDeleteConfirm(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white font-medium py-2.5 rounded-xl transition">Cancel</button>
              <button onClick={deleteGroup} className="flex-1 bg-red-600 hover:bg-red-500 text-white font-medium py-2.5 rounded-xl transition">Delete Forever</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
