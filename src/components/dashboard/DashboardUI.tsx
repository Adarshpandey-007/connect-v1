'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Search, UserPlus, Users, Clock, Check, X, MessageSquare, LogOut, Settings, Share2, Mail, MessageCircle, Copy, Loader2, HardDrive, Shield } from 'lucide-react'

export default function DashboardUI({ currentUser }: { currentUser: { id: string, email: string } }) {
  const [activeTab, setActiveTab] = useState<'connections' | 'groups' | 'pending' | 'search'>('connections')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [connections, setConnections] = useState<any[]>([])
  const [groups, setGroups] = useState<any[]>([])
  const [pendingRequests, setPendingRequests] = useState<any[]>([])
  const [pendingGroupInvites, setPendingGroupInvites] = useState<any[]>([])
  const [isCreatingGroup, setIsCreatingGroup] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedFriends, setSelectedFriends] = useState<string[]>([])
  const [groupCreateStep, setGroupCreateStep] = useState(1)
  const [hasSearched, setHasSearched] = useState(false)
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    fetchConnections()
    fetchPendingRequests()
    fetchGroups()
    fetchPendingGroupInvites()
    checkAdminStatus()

    // Initialize Supabase Presence
    const channel = supabase.channel('online-users')

    channel
      .on('presence', { event: 'sync' }, () => {
        const newState = channel.presenceState()
        const onlineIds = new Set<string>()
        
        for (const id in newState) {
          // extract the user_id from the presence payload
          const presenceArray = newState[id] as any[]
          if (presenceArray && presenceArray.length > 0) {
            onlineIds.add(presenceArray[0].user_id)
          }
        }
        setOnlineUsers(onlineIds)
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        setOnlineUsers(prev => {
          const updated = new Set(prev)
          newPresences.forEach((p: any) => updated.add(p.user_id))
          return updated
        })
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        setOnlineUsers(prev => {
          const updated = new Set(prev)
          leftPresences.forEach((p: any) => updated.delete(p.user_id))
          return updated
        })
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: currentUser.id,
            online_at: new Date().toISOString(),
          })
        }
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const checkAdminStatus = async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', currentUser.id)
        .single()
      if (!error && data?.role === 'admin') {
        setIsAdmin(true)
      }
    } catch (err) {
      console.error('Error checking admin status:', err)
    }
  }

  const fetchConnections = async () => {
    // Fetch accepted connections where the user is either user_id or friend_id
    const { data: initiated, error: err1 } = await supabase
      .from('connections')
      .select('id, friend_id, profiles!connections_friend_id_fkey(id, username, display_name, avatar_url, email)')
      .eq('user_id', currentUser.id)
      .eq('status', 'accepted')

    const { data: received, error: err2 } = await supabase
      .from('connections')
      .select('id, user_id, profiles!connections_user_id_fkey(id, username, display_name, avatar_url, email)')
      .eq('friend_id', currentUser.id)
      .eq('status', 'accepted')

    if (!err1 && !err2) {
      const formattedInitiated = initiated?.map(c => ({ id: c.id, friendId: c.friend_id, friend: c.profiles })) || []
      const formattedReceived = received?.map(c => ({ id: c.id, friendId: c.user_id, friend: c.profiles })) || []
      const allConns = [...formattedInitiated, ...formattedReceived]
      const uniqueConns = Array.from(new Map(allConns.map(item => [item.friendId, item])).values())
      setConnections(uniqueConns)
    }
  }

  const fetchPendingRequests = async () => {
    const { data, error } = await supabase
      .from('connections')
      .select('id, user_id, profiles!connections_user_id_fkey(username, display_name, avatar_url, email)')
      .eq('friend_id', currentUser.id)
      .eq('status', 'pending')

    if (!error && data) {
      setPendingRequests(data)
    }
  }

  const fetchGroups = async () => {
    const { data, error } = await supabase
      .from('group_members')
      .select('groups(id, name, avatar_url, created_by)')
      .eq('user_id', currentUser.id)
      .eq('status', 'accepted')

    if (!error && data) {
      setGroups(data.map((m: any) => m.groups).filter(Boolean))
    }
  }

  const fetchPendingGroupInvites = async () => {
    const { data, error } = await supabase
      .from('group_members')
      .select('group_id, groups(id, name, avatar_url, created_by, created_at)')
      .eq('user_id', currentUser.id)
      .eq('status', 'pending')

    if (!error && data) {
      setPendingGroupInvites(data.map((m: any) => m.groups).filter(Boolean))
    }
  }

  const acceptGroupInvite = async (groupId: string) => {
    const { error } = await supabase
      .from('group_members')
      .update({ status: 'accepted' })
      .eq('group_id', groupId)
      .eq('user_id', currentUser.id)
    if (error) toast.error('Failed to accept invite')
    else {
      toast.success('Joined the group!')
      fetchPendingGroupInvites()
      fetchGroups()
    }
  }

  const rejectGroupInvite = async (groupId: string) => {
    const { error } = await supabase
      .from('group_members')
      .delete()
      .eq('group_id', groupId)
      .eq('user_id', currentUser.id)
    if (error) toast.error('Failed to reject invite')
    else {
      toast.success('Invite declined')
      fetchPendingGroupInvites()
    }
  }

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      toast.error('Group name is required')
      return
    }
    
    setLoading(true)
    const groupId = crypto.randomUUID()
    
    // 1. Create the Group
    const { error: groupError } = await supabase
      .from('groups')
      .insert({
        id: groupId,
        name: groupName.trim(),
        created_by: currentUser.id
      })
      
    if (groupError) {
      toast.error('Failed to create group')
      setLoading(false)
      return
    }
    
    // 2. Add members (creator = accepted, friends = pending invite)
    const members = [
      { group_id: groupId, user_id: currentUser.id, role: 'admin', status: 'accepted' },
      ...selectedFriends.map(id => ({ group_id: groupId, user_id: id, role: 'member', status: 'pending' }))
    ]
    
    const { error: membersError } = await supabase
      .from('group_members')
      .insert(members)
      
    if (membersError) {
      toast.error('Group created but failed to add some members')
    } else {
      toast.success('Group created successfully!')
    }
    
    setLoading(false)
    setIsCreatingGroup(false)
    setGroupName('')
    setSelectedFriends([])
    setGroupCreateStep(1)
    fetchGroups()
    setActiveTab('groups')
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchQuery.trim()) return

    setLoading(true)
    setHasSearched(true)
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, email, avatar_url')
      .neq('id', currentUser.id)
      .or(`username.ilike.%${searchQuery}%,email.ilike.%${searchQuery}%`)
      .limit(10)

    if (!error && data) {
      setSearchResults(data)
    }
    setLoading(false)
  }

  const sendRequest = async (friendId: string) => {
    const { data: existing } = await supabase
      .from('connections')
      .select('status')
      .or(`and(user_id.eq.${currentUser.id},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${currentUser.id})`)
      .maybeSingle()

    if (existing?.status === 'blocked') {
      toast.error('Cannot connect with this user.')
      return
    }

    const { error } = await supabase
      .from('connections')
      .insert({ user_id: currentUser.id, friend_id: friendId, status: 'pending' })

    if (error) {
      toast.error('Failed to send request. You may have already sent one.')
    } else {
      toast.success('Connection request sent!')
      setSearchQuery('')
      setSearchResults([])
    }
  }

  const acceptRequest = async (connectionId: string, friendId: string) => {
    // 1. Update connection status
    const { error: updateErr } = await supabase
      .from('connections')
      .update({ status: 'accepted' })
      .eq('id', connectionId)

    if (updateErr) {
      toast.error('Failed to accept request')
      return
    }

    // 2. Create a conversation room
    const convId = crypto.randomUUID()
    const { error: convErr } = await supabase
      .from('conversations')
      .insert({ id: convId })

    if (!convErr) {
      // 3. Add both participants
      await supabase.from('conversation_participants').insert([
        { conversation_id: convId, user_id: currentUser.id },
        { conversation_id: convId, user_id: friendId }
      ])
    }

    toast.success('Connection accepted!')
    fetchPendingRequests()
    fetchConnections()
    setActiveTab('connections')
  }

  const rejectRequest = async (connectionId: string) => {
    const { error } = await supabase.from('connections').delete().eq('id', connectionId)
    if (error) toast.error('Failed to reject request')
    else { toast.success('Request rejected'); fetchPendingRequests(); }
  }

  const blockRequest = async (connectionId: string) => {
    const { error } = await supabase.from('connections').update({ status: 'blocked' }).eq('id', connectionId)
    if (error) toast.error('Failed to block user')
    else { toast.success('User blocked'); fetchPendingRequests(); }
  }

  const removeConnection = async (connectionId: string) => {
    if (!window.confirm("Are you sure you want to remove this connection?")) return;
    const { error } = await supabase.from('connections').delete().eq('id', connectionId)
    if (error) toast.error('Failed to remove connection')
    else { toast.success('Connection removed'); fetchConnections(); }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <div className="flex h-full w-full flex-col bg-[#0d1117] text-gray-200">
      <header className="flex items-center justify-between border-b border-gray-800 bg-[#161b22] px-6 py-4">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Users className="text-blue-500" />
          Connect
        </h1>
        <div className="flex items-center gap-4">
          {isAdmin && (
            <button
              onClick={() => router.push('/admin')}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-400 hover:bg-amber-500/20 hover:text-amber-300 transition-all"
              title="Admin Panel"
            >
              <Shield size={14} />
              Admin
            </button>
          )}
          <span className="text-sm text-gray-400 hidden sm:inline">{currentUser.email}</span>
          <button onClick={() => router.push('/settings')} className="text-gray-400 hover:text-white transition" title="Settings">
            <Settings size={20} />
          </button>
          <button onClick={handleLogout} className="text-gray-400 hover:text-white transition" title="Log Out">
            <LogOut size={20} />
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden relative">
        {/* Sidebar Nav (Desktop) */}
        <div className="hidden md:flex w-64 border-r border-gray-800 bg-[#161b22] p-4 flex-col gap-2">
          <button
            onClick={() => setActiveTab('connections')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'connections' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <MessageSquare size={18} /> My Connections
          </button>
          <button
            onClick={() => setActiveTab('groups')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'groups' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <Users size={18} /> My Groups
          </button>
          <button
            onClick={() => router.push('/vault')}
            className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-gray-400 hover:bg-gray-800 hover:text-gray-200 transition-colors"
          >
            <HardDrive size={18} /> My Vault
          </button>
          <button
            onClick={() => setActiveTab('pending')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'pending' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <Clock size={18} /> Pending Requests
            {(pendingRequests.length + pendingGroupInvites.length) > 0 && (
              <span className="ml-auto rounded-full bg-blue-500 px-2 py-0.5 text-xs text-white">{pendingRequests.length + pendingGroupInvites.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'search' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <Search size={18} /> Find Users
          </button>
          {isAdmin && (
            <button
              onClick={() => router.push('/admin')}
              className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-gray-400 hover:bg-gray-800 hover:text-gray-200 transition-colors"
            >
              <Shield size={18} className="text-amber-500" /> Admin Dashboard
            </button>
          )}
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 mb-16 md:mb-0">
          {activeTab === 'search' && (
            <div className="max-w-2xl mx-auto">
              <h2 className="text-2xl font-semibold mb-6 text-white">Find New Connections</h2>
              <form onSubmit={handleSearch} className="flex gap-2 mb-8">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by username or email..."
                  className="flex-1 rounded-lg border border-gray-700 bg-[#0d1117] px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button type="submit" disabled={loading} className="rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2">
                  <Search size={18} /> Search
                </button>
              </form>

              <div className="space-y-4">
                {searchResults.length > 0 ? (
                  searchResults.map((user) => (
                    <div key={user.id} className="flex items-center justify-between rounded-xl border border-gray-800 bg-[#161b22] p-4">
                      <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-full overflow-hidden bg-gray-800 flex items-center justify-center text-xl font-bold text-gray-400 shrink-0 border border-gray-700">
                          {user.avatar_url ? (
                            <img src={user.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
                          ) : (
                            user.username?.[0]?.toUpperCase() || user.email[0].toUpperCase()
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-white">@{user.username || 'unknown'}</p>
                          <p className="text-sm text-gray-400">{user.display_name || user.email}</p>
                        </div>
                      </div>
                      <button onClick={() => sendRequest(user.id)} className="flex items-center gap-2 rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium hover:bg-gray-700 transition">
                        <UserPlus size={16} /> Connect
                      </button>
                    </div>
                  ))
                ) : hasSearched && !loading ? (
                  <div className="rounded-xl border border-blue-900/50 bg-blue-900/10 p-6 text-center">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/20 text-blue-400">
                      <Share2 size={24} />
                    </div>
                    <h3 className="mb-2 text-lg font-semibold text-white">Can't find your friend?</h3>
                    <p className="mb-6 text-sm text-gray-400">
                      Invite them to Connect using your personal link. They'll be able to create an account and connect with you instantly.
                    </p>
                    
                    <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
                      <button 
                        onClick={() => {
                          const url = `${window.location.origin}/join?ref=${currentUser.email.split('@')[0]}`;
                          navigator.clipboard.writeText(url);
                          toast.success('Invite link copied!');
                        }}
                        className="flex items-center justify-center gap-2 rounded-lg bg-gray-800 px-4 py-2.5 text-sm font-medium hover:bg-gray-700 transition text-white"
                      >
                        <Copy size={16} /> Copy Link
                      </button>
                      <button 
                        onClick={() => {
                          const url = `${window.location.origin}/join?ref=${currentUser.email.split('@')[0]}`;
                          window.open(`https://wa.me/?text=Join%20me%20on%20Connect!%20${encodeURIComponent(url)}`, '_blank');
                        }}
                        className="flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-4 py-2.5 text-sm font-medium hover:bg-[#20bd5a] transition text-white"
                      >
                        <MessageCircle size={16} /> WhatsApp
                      </button>
                      <button 
                        onClick={() => {
                          const url = `${window.location.origin}/join?ref=${currentUser.email.split('@')[0]}`;
                          if (navigator.share) {
                            navigator.share({ title: 'Join Connect', text: 'Join me on Connect!', url });
                          } else {
                            window.open(`mailto:?subject=Join me on Connect&body=Hey! Join me on Connect for private 1-on-1 chats: ${url}`);
                          }
                        }}
                        className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium hover:bg-blue-500 transition text-white"
                      >
                        <Share2 size={16} /> Share More
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {activeTab === 'pending' && (
            <div className="max-w-2xl mx-auto">
              <h2 className="text-2xl font-semibold mb-6 text-white">Pending Requests</h2>
              {pendingRequests.length === 0 && pendingGroupInvites.length === 0 ? (
                <p className="text-gray-500">No pending requests or invites.</p>
              ) : (
                <div className="space-y-6">
                  {/* Connection Requests */}
                  {pendingRequests.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-medium text-gray-400 uppercase tracking-wide">Connection Requests</h3>
                      {pendingRequests.map((req) => (
                        <div key={req.id} className="flex items-center justify-between rounded-xl border border-gray-800 bg-[#161b22] p-4">
                          <div className="flex items-center gap-4">
                            <div className="h-12 w-12 rounded-full overflow-hidden bg-gray-800 flex items-center justify-center text-xl font-bold text-gray-400 shrink-0 border border-gray-700">
                              {req.profiles.avatar_url ? (
                                <img src={req.profiles.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
                              ) : (
                                req.profiles.username?.[0]?.toUpperCase() || req.profiles.email[0].toUpperCase()
                              )}
                            </div>
                            <div>
                              <p className="font-medium text-white">@{req.profiles.username}</p>
                              <p className="text-sm text-gray-400">wants to connect</p>
                            </div>
                          </div>
                          <div className="flex flex-col sm:flex-row items-center gap-2">
                            <button onClick={() => acceptRequest(req.id, req.user_id)} className="flex-1 sm:flex-none w-full justify-center flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition">
                              <Check size={16} /> Accept
                            </button>
                            <button onClick={() => rejectRequest(req.id)} className="flex-1 sm:flex-none w-full justify-center flex items-center gap-2 rounded-lg bg-gray-700 px-4 py-2 text-sm font-medium text-white hover:bg-gray-600 transition">
                              <X size={16} /> Reject
                            </button>
                            <button onClick={() => blockRequest(req.id)} className="flex-1 sm:flex-none w-full justify-center flex items-center gap-2 rounded-lg bg-red-600/20 text-red-500 px-4 py-2 text-sm font-medium hover:bg-red-600/30 transition">
                              Block
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Group Invites */}
                  {pendingGroupInvites.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-medium text-gray-400 uppercase tracking-wide">Group Invites</h3>
                      {pendingGroupInvites.map((group) => (
                        <div key={group.id} className="flex items-center justify-between rounded-xl border border-gray-800 bg-[#161b22] p-4">
                          <div className="flex items-center gap-4">
                            <div className="h-12 w-12 rounded-2xl overflow-hidden bg-gray-800 flex items-center justify-center text-xl font-bold text-white shrink-0 border border-gray-700">
                              {group.avatar_url ? (
                                <img src={group.avatar_url} alt="Group" className="h-full w-full object-cover" />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                                  {group.name?.[0]?.toUpperCase()}
                                </div>
                              )}
                            </div>
                            <div>
                              <p className="font-medium text-white">{group.name}</p>
                              <p className="text-sm text-gray-400">invited you to join</p>
                            </div>
                          </div>
                          <div className="flex flex-col sm:flex-row items-center gap-2">
                            <button onClick={() => acceptGroupInvite(group.id)} className="flex-1 sm:flex-none w-full justify-center flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition">
                              <Check size={16} /> Join
                            </button>
                            <button onClick={() => rejectGroupInvite(group.id)} className="flex-1 sm:flex-none w-full justify-center flex items-center gap-2 rounded-lg bg-gray-700 px-4 py-2 text-sm font-medium text-white hover:bg-gray-600 transition">
                              <X size={16} /> Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'connections' && (
            <div className="max-w-2xl mx-auto">
              <h2 className="text-2xl font-semibold mb-6 text-white">My Connections</h2>
              {connections.length === 0 ? (
                <p className="text-gray-500">You don't have any connections yet. Go to Find Users to start connecting!</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {connections.map((conn) => {
                    const isOnline = onlineUsers.has(conn.friendId)
                    
                    return (
                      <div 
                        key={conn.id} 
                        className="flex items-center gap-4 rounded-xl border border-gray-800 bg-[#161b22] p-4 cursor-pointer hover:border-gray-600 transition" 
                        onClick={async () => {
                          const toastId = toast.loading('Opening chat...');
                          try {
                            // Look up the conversation_id for this connection
                            const { data: myConvsData } = await supabase
                              .from('conversation_participants')
                              .select('conversation_id')
                              .eq('user_id', currentUser.id)
                              
                            let sharedConvId = null;

                            if (myConvsData && myConvsData.length > 0) {
                              const myConvs = myConvsData.map(d => d.conversation_id)
                              const { data: shared } = await supabase
                                .from('conversation_participants')
                                .select('conversation_id')
                                .eq('user_id', conn.friendId)
                                .in('conversation_id', myConvs)
                                .limit(1)
                                .maybeSingle()
                                
                              if (shared) {
                                sharedConvId = shared.conversation_id;
                              }
                            }

                            // Fallback: If no shared conversation exists (legacy connection), create it!
                            if (!sharedConvId) {
                                // Generate a new UUID locally so we don't need to ask Supabase to bypass SELECT RLS
                                const newConvId = crypto.randomUUID();
                                
                                const { error: newConvError } = await supabase
                                  .from('conversations')
                                  .insert({ id: newConvId })
                                  
                                if (!newConvError) {
                                  sharedConvId = newConvId;
                                  await supabase.from('conversation_participants').insert([
                                    { conversation_id: sharedConvId, user_id: currentUser.id },
                                    { conversation_id: sharedConvId, user_id: conn.friendId }
                                  ])
                                } else {
                                  console.error('Failed to create fallback conversation', newConvError)
                              }
                            }

                            if (sharedConvId) {
                              toast.dismiss(toastId);
                              router.push(`/chat/${sharedConvId}`);
                            } else {
                              toast.error('Could not open chat room', { id: toastId });
                            }
                          } catch (err) {
                            console.error(err);
                            toast.error('Failed to open chat.', { id: toastId });
                          }
                        }}
                      >
                        <div className="relative">
                          <div className="h-12 w-12 rounded-full overflow-hidden bg-gray-800 flex items-center justify-center text-xl font-bold text-gray-400 shrink-0 border border-gray-700">
                            {conn.friend.avatar_url ? (
                              <img src={conn.friend.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
                            ) : (
                              conn.friend.username?.[0]?.toUpperCase() || conn.friend.email[0].toUpperCase()
                            )}
                          </div>
                          <div className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#161b22] ${isOnline ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]' : 'bg-gray-500'}`}></div>
                        </div>
                        <div>
                          <p className="font-medium text-white">@{conn.friend.username || 'unknown'}</p>
                          <p className="text-sm text-gray-400 truncate w-32">{conn.friend.display_name || conn.friend.email}</p>
                        </div>
                        <button 
                          onClick={(e) => { e.stopPropagation(); removeConnection(conn.id); }}
                          className="ml-auto text-gray-500 hover:text-red-400 transition"
                          title="Remove Connection"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'groups' && (
            <div className="max-w-4xl mx-auto">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-semibold text-white">My Groups</h2>
                <button 
                  onClick={() => setIsCreatingGroup(true)}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium shadow-lg transition-all duration-300 hover:scale-105"
                >
                  <Users size={18} /> Create Group
                </button>
              </div>
              
              {groups.length === 0 ? (
                <p className="text-gray-500 text-center py-12">You aren't in any groups yet. Create one to get started!</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {groups.map((group) => (
                    <div 
                      key={group.id} 
                      className="flex flex-col rounded-xl border border-gray-800 bg-[#161b22] overflow-hidden cursor-pointer hover:border-gray-600 transition group" 
                      onClick={() => router.push(`/group/${group.id}`)}
                    >
                      <div className="h-24 bg-gradient-to-r from-blue-900 to-indigo-900 relative">
                        <div className="absolute -bottom-6 left-4 h-16 w-16 rounded-2xl overflow-hidden bg-gray-800 flex items-center justify-center text-2xl font-bold text-white border-4 border-[#161b22] shadow-lg transition-transform group-hover:scale-105">
                          {group.avatar_url ? (
                            <img src={group.avatar_url} alt="Group Avatar" className="h-full w-full object-cover" />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                              {group.name?.[0]?.toUpperCase()}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-4 pt-8">
                        <p className="font-semibold text-white text-lg">{group.name}</p>
                        <p className="text-xs text-gray-500 mt-1">Group Chat & Vault</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Create Group Modal */}
      {isCreatingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-opacity">
          <div className="bg-[#161b22] border border-gray-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col transform transition-all duration-300 scale-100">
            <div className="flex justify-between items-center p-5 border-b border-gray-800">
              <h3 className="text-xl font-bold text-white">Create New Group</h3>
              <button onClick={() => { setIsCreatingGroup(false); setGroupCreateStep(1); setGroupName(''); setSelectedFriends([]) }} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>
            
            <div className="p-6">
              {groupCreateStep === 1 && (
                <div className="space-y-6 animate-in slide-in-from-right-8 duration-300">
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-2">Group Name</label>
                    <input 
                      type="text" 
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      className="w-full bg-[#0d1117] border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                      placeholder="e.g. Weekend Trip, Work Team..."
                      autoFocus
                    />
                  </div>
                  <div className="flex justify-center">
                    <div className="h-24 w-24 rounded-2xl overflow-hidden bg-gray-800 flex items-center justify-center text-3xl font-bold text-white border-2 border-gray-700 shadow-inner">
                       {groupName.trim() ? (
                         <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                           {groupName.trim()[0].toUpperCase()}
                         </div>
                       ) : (
                         <Users className="text-gray-600" size={32} />
                       )}
                    </div>
                  </div>
                  <button 
                    onClick={() => setGroupCreateStep(2)}
                    disabled={!groupName.trim()}
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 rounded-xl transition disabled:opacity-50 mt-4"
                  >
                    Next: Add Members
                  </button>
                </div>
              )}
              
              {groupCreateStep === 2 && (
                <div className="space-y-6 animate-in slide-in-from-right-8 duration-300">
                  <div>
                    <label className="block text-sm font-medium text-gray-400 mb-3">Select Friends</label>
                    <div className="max-h-60 overflow-y-auto pr-2 space-y-2 custom-scrollbar">
                      {connections.length === 0 ? (
                        <p className="text-gray-500 text-sm text-center py-4">You have no connections to add.</p>
                      ) : (
                        connections.map(conn => {
                           const isSelected = selectedFriends.includes(conn.friendId);
                           return (
                             <div 
                               key={conn.friendId}
                               onClick={() => {
                                 if (isSelected) setSelectedFriends(p => p.filter(id => id !== conn.friendId));
                                 else setSelectedFriends(p => [...p, conn.friendId]);
                               }}
                               className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${isSelected ? 'border-blue-500 bg-blue-900/20' : 'border-gray-800 bg-[#0d1117] hover:border-gray-600'}`}
                             >
                               <div className="flex items-center gap-3">
                                 <div className="h-10 w-10 rounded-full bg-gray-800 flex items-center justify-center overflow-hidden">
                                    {conn.friend.avatar_url ? <img src={conn.friend.avatar_url} className="w-full h-full object-cover" /> : conn.friend.username?.[0]?.toUpperCase()}
                                 </div>
                                 <span className="text-sm font-medium text-white">@{conn.friend.username}</span>
                               </div>
                               <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${isSelected ? 'bg-blue-500 border-blue-500' : 'border-gray-600'}`}>
                                 {isSelected && <Check size={12} className="text-white" />}
                               </div>
                             </div>
                           )
                        })
                      )}
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button 
                      onClick={() => setGroupCreateStep(1)}
                      className="flex-1 bg-gray-800 hover:bg-gray-700 text-white font-medium py-3 rounded-xl transition"
                    >
                      Back
                    </button>
                    <button 
                      onClick={handleCreateGroup}
                      disabled={loading}
                      className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 rounded-xl transition disabled:opacity-50 flex justify-center items-center gap-2"
                    >
                      {loading ? <Loader2 className="animate-spin" size={18} /> : <><Check size={18} /> Create Group</>}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 border-t border-gray-800 bg-[#161b22] flex items-center justify-around p-3 z-50 pb-safe">
        <button
          onClick={() => setActiveTab('connections')}
          className={`flex flex-col items-center gap-1 ${activeTab === 'connections' ? 'text-blue-500' : 'text-gray-400'}`}
        >
          <MessageSquare size={24} />
          <span className="text-[10px] font-medium">Chats</span>
        </button>
        <button
          onClick={() => setActiveTab('groups')}
          className={`flex flex-col items-center gap-1 ${activeTab === 'groups' ? 'text-blue-500' : 'text-gray-400'}`}
        >
          <Users size={24} />
          <span className="text-[10px] font-medium">Groups</span>
        </button>
        <button
          onClick={() => router.push('/vault')}
          className="flex flex-col items-center gap-1 text-gray-400"
        >
          <HardDrive size={24} />
          <span className="text-[10px] font-medium">Vault</span>
        </button>
        <button
          onClick={() => setActiveTab('pending')}
          className={`flex flex-col items-center gap-1 relative ${activeTab === 'pending' ? 'text-blue-500' : 'text-gray-400'}`}
        >
          <div className="relative">
            <Clock size={24} />
            {(pendingRequests.length + pendingGroupInvites.length) > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-blue-500 text-[10px] text-white">
                {pendingRequests.length + pendingGroupInvites.length}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium">Pending</span>
        </button>
        <button
          onClick={() => setActiveTab('search')}
          className={`flex flex-col items-center gap-1 ${activeTab === 'search' ? 'text-blue-500' : 'text-gray-400'}`}
        >
          <Search size={24} />
          <span className="text-[10px] font-medium">Find</span>
        </button>
      </div>
    </div>
  )
}