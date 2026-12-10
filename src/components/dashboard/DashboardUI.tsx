'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Search, UserPlus, Users, Clock, Check, X, MessageSquare, LogOut, Settings, Share2, Mail, MessageCircle, Copy, Loader2, HardDrive, Shield, Video, PhoneIncoming, PhoneMissed, PhoneOutgoing } from 'lucide-react'
import { useGlobalRealtime } from '@/components/realtime/GlobalRealtimeProvider'
import NotificationBell from '@/components/realtime/NotificationBell'
import ConfirmModal from '@/components/ui/ConfirmModal'

export default function DashboardUI({ currentUser }: { currentUser: { id: string, email: string } }) {
  const [activeTab, setActiveTab] = useState<'connections' | 'groups' | 'calls' | 'pending' | 'search'>('connections')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [connections, setConnections] = useState<any[]>([])
  const [convByFriend, setConvByFriend] = useState<Record<string, string>>({})
  const [groups, setGroups] = useState<any[]>([])
  const [callHistory, setCallHistory] = useState<any[]>([])
  const [pendingRequests, setPendingRequests] = useState<any[]>([])
  const [pendingGroupInvites, setPendingGroupInvites] = useState<any[]>([])
  const [isCreatingGroup, setIsCreatingGroup] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedFriends, setSelectedFriends] = useState<string[]>([])
  const [groupCreateStep, setGroupCreateStep] = useState(1)
  const [hasSearched, setHasSearched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [confirmRemoveConn, setConfirmRemoveConn] = useState<{ id: string; label: string } | null>(null)
  const [removingConn, setRemovingConn] = useState(false)
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const { onlineUsers, unreadByReference, notifications } = useGlobalRealtime()

  const fetchCallHistory = useCallback(async () => {
    const { data, error } = await supabase
      .from('call_sessions')
      .select('id, room_name, conversation_id, group_id, initiated_by, started_at, ended_at, duration_seconds, call_type, status, groups(name)')
      .order('started_at', { ascending: false })
      .limit(25)

    if (!error && data) {
      setCallHistory(data)
    }
  }, [supabase])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab')
      if (tab === 'requests') setActiveTab('pending')
      else if (tab === 'calls') setActiveTab('calls')
      else if (tab === 'groups') setActiveTab('groups')
    }
    fetchConnections()
    fetchPendingRequests()
    fetchGroups()
    fetchPendingGroupInvites()
    fetchCallHistory()
    checkAdminStatus()
  }, [])

  // Auto-refresh dashboard lists when new real-time notifications arrive
  const latestNotificationId = notifications[0]?.id
  useEffect(() => {
    if (!latestNotificationId) return
    const latest = notifications[0]
    if (latest.type === 'connection_request') fetchPendingRequests()
    else if (latest.type === 'connection_accepted') fetchConnections()
    else if (latest.type === 'group_invite') fetchPendingGroupInvites()
    else if (latest.type === 'missed_call') fetchCallHistory()
  }, [latestNotificationId])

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

      // Map friendId -> conversation_id for live unread indicators on cards
      const { data: myConvs } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('user_id', currentUser.id)

      const convIds = myConvs?.map(c => c.conversation_id) || []
      if (convIds.length > 0) {
        const { data: peerRows } = await supabase
          .from('conversation_participants')
          .select('conversation_id, user_id')
          .in('conversation_id', convIds)
          .neq('user_id', currentUser.id)

        if (peerRows) {
          const map: Record<string, string> = {}
          for (const row of peerRows) {
            map[row.user_id] = row.conversation_id
          }
          setConvByFriend(map)
        }
      }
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

    // 2. Provision or retrieve the 1-on-1 conversation room via hardened RPC
    const { error: convErr } = await supabase.rpc('get_or_create_dm_conversation', {
      target_user_id: friendId,
    })

    if (convErr) {
      console.error('Failed to create DM conversation:', convErr)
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

  const removeConnection = (connectionId: string, label: string) => {
    setConfirmRemoveConn({ id: connectionId, label })
  }

  const executeRemoveConnection = async () => {
    if (!confirmRemoveConn) return
    setRemovingConn(true)
    const { error } = await supabase.from('connections').delete().eq('id', confirmRemoveConn.id)
    if (error) {
      toast.error('Failed to remove connection')
    } else {
      toast.success('Connection removed')
      setConfirmRemoveConn(null)
      fetchConnections()
    }
    setRemovingConn(false)
  }

  const openDirectChat = async (friendId: string, startCall = false) => {
    const toastId = toast.loading(startCall ? 'Starting call...' : 'Opening chat...');
    try {
      const { data: sharedConvId, error: convError } = await supabase.rpc(
        'get_or_create_dm_conversation',
        { target_user_id: friendId }
      );

      if (convError || !sharedConvId) {
        console.error('Failed to open DM conversation:', convError);
        toast.error('Could not open chat room', { id: toastId });
        return;
      }

      toast.dismiss(toastId);
      router.push(startCall ? `/chat/${sharedConvId}?call=1` : `/chat/${sharedConvId}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to open chat.', { id: toastId });
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6 py-3 shrink-0">
        <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2 shrink-0">
          <Users className="text-blue-500" size={22} />
          Connect
        </h1>
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {isAdmin && (
            <button
              onClick={() => router.push('/admin')}
              className="md:hidden min-h-10 flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-400 hover:bg-amber-500/20 transition-colors shrink-0"
              title="Admin Panel"
            >
              <Shield size={14} />
              Admin
            </button>
          )}
          <span className="text-sm text-[var(--text-secondary)] hidden sm:inline truncate max-w-[200px] lg:max-w-xs">
            {currentUser.email}
          </span>
          <NotificationBell />
          <button
            onClick={() => router.push('/settings')}
            aria-label="Settings"
            className="min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            title="Settings"
          >
            <Settings size={20} />
          </button>
          <button
            onClick={handleLogout}
            aria-label="Log out"
            className="min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            title="Log Out"
          >
            <LogOut size={20} />
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Sidebar Nav (Desktop) */}
        <nav aria-label="Primary navigation" className="hidden md:flex w-64 shrink-0 overflow-y-auto custom-scrollbar border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex-col gap-1.5">
          <button
            onClick={() => setActiveTab('connections')}
            className={`min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${activeTab === 'connections' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100'}`}
          >
            <MessageSquare size={18} /> My Connections
          </button>
          <button
            onClick={() => setActiveTab('groups')}
            className={`min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${activeTab === 'groups' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100'}`}
          >
            <Users size={18} /> My Groups
          </button>
          <button
            onClick={() => router.push('/vault')}
            className="min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100 transition-colors"
          >
            <HardDrive size={18} /> My Vault
          </button>
          <button
            onClick={() => { setActiveTab('calls'); fetchCallHistory(); }}
            className={`min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${activeTab === 'calls' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100'}`}
          >
            <PhoneIncoming size={18} /> Call History
          </button>
          <button
            onClick={() => setActiveTab('pending')}
            className={`min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${activeTab === 'pending' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100'}`}
          >
            <Clock size={18} /> Pending Requests
            {(pendingRequests.length + pendingGroupInvites.length) > 0 && (
              <span className="ml-auto rounded-full bg-blue-500 px-2 py-0.5 text-xs text-white font-semibold">{pendingRequests.length + pendingGroupInvites.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${activeTab === 'search' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100'}`}
          >
            <Search size={18} /> Find Users
          </button>
          {isAdmin && (
            <button
              onClick={() => router.push('/admin')}
              className="min-h-11 flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-400 hover:bg-[var(--bg-elevated)] hover:text-slate-100 transition-colors mt-auto"
            >
              <Shield size={18} className="text-amber-400" /> Admin Dashboard
            </button>
          )}
        </nav>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-24 md:pb-6">
          {activeTab === 'search' && (
            <div className="max-w-2xl mx-auto">
              <h2 className="text-xl sm:text-2xl font-semibold mb-5 text-[var(--text-primary)]">Find New Connections</h2>
              <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5 mb-6">
                <label htmlFor="user-search-input" className="sr-only">Search by username or email</label>
                <input
                  id="user-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by username or email..."
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button type="submit" disabled={loading} className="min-h-11 shrink-0 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                  <Search size={18} /> Search
                </button>
              </form>

              <div className="space-y-3">
                {searchResults.length > 0 ? (
                  searchResults.map((user) => (
                    <div key={user.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div className="h-11 w-11 rounded-full overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-lg font-semibold text-slate-300 shrink-0 border border-[var(--border-strong)]">
                          {user.avatar_url ? (
                            <img src={user.avatar_url} alt={user.username || user.email} className="h-full w-full object-cover" />
                          ) : (
                            user.username?.[0]?.toUpperCase() || user.email[0].toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-[var(--text-primary)] truncate">@{user.username || 'unknown'}</p>
                          <p className="text-sm text-[var(--text-secondary)] truncate">{user.display_name || user.email}</p>
                        </div>
                      </div>
                      <button onClick={() => sendRequest(user.id)} className="min-h-10 shrink-0 flex items-center justify-center gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[#232c3d] transition-colors">
                        <UserPlus size={16} /> Connect
                      </button>
                    </div>
                  ))
                ) : hasSearched && !loading ? (
                  <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-6 text-center">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/15 text-blue-400">
                      <Share2 size={22} />
                    </div>
                    <h3 className="mb-2 text-lg font-semibold text-[var(--text-primary)]">Can&apos;t find your friend?</h3>
                    <p className="mb-6 text-sm text-[var(--text-secondary)]">
                      Invite them to Connect using your personal link. They&apos;ll be able to create an account and connect with you instantly.
                    </p>
                    
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                      <button 
                        onClick={() => {
                          const url = `${window.location.origin}/join?ref=${currentUser.email.split('@')[0]}`;
                          navigator.clipboard.writeText(url);
                          toast.success('Invite link copied!');
                        }}
                        className="min-h-11 flex items-center justify-center gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium hover:bg-[#232c3d] transition-colors text-white"
                      >
                        <Copy size={16} /> Copy Link
                      </button>
                      <button 
                        onClick={() => {
                          const url = `${window.location.origin}/join?ref=${currentUser.email.split('@')[0]}`;
                          window.open(`https://wa.me/?text=Join%20me%20on%20Connect!%20${encodeURIComponent(url)}`, '_blank');
                        }}
                        className="min-h-11 flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-medium hover:bg-[#20bd5a] transition-colors text-white"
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
                        className="min-h-11 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium hover:bg-blue-500 transition-colors text-white"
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
              <h2 className="text-xl sm:text-2xl font-semibold mb-5 text-[var(--text-primary)]">Pending Requests</h2>
              {pendingRequests.length === 0 && pendingGroupInvites.length === 0 ? (
                <p className="text-[var(--text-muted)]">No pending requests or invites.</p>
              ) : (
                <div className="space-y-6">
                  {/* Connection Requests */}
                  {pendingRequests.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">Connection Requests</h3>
                      {pendingRequests.map((req) => (
                        <div key={req.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="h-11 w-11 rounded-full overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-lg font-semibold text-slate-300 shrink-0 border border-[var(--border-strong)]">
                              {req.profiles.avatar_url ? (
                                <img src={req.profiles.avatar_url} alt={req.profiles.username || req.profiles.email} className="h-full w-full object-cover" />
                              ) : (
                                req.profiles.username?.[0]?.toUpperCase() || req.profiles.email[0].toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-[var(--text-primary)] truncate">@{req.profiles.username || req.profiles.email?.split('@')[0]}</p>
                              <p className="text-sm text-[var(--text-secondary)]">wants to connect</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                            <button onClick={() => acceptRequest(req.id, req.user_id)} className="flex-1 sm:flex-none min-h-10 justify-center flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors">
                              <Check size={16} /> Accept
                            </button>
                            <button onClick={() => rejectRequest(req.id)} className="flex-1 sm:flex-none min-h-10 justify-center flex items-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#232c3d] transition-colors">
                              <X size={16} /> Reject
                            </button>
                            <button onClick={() => blockRequest(req.id)} className="flex-1 sm:flex-none min-h-10 justify-center flex items-center gap-1.5 rounded-xl bg-red-500/15 border border-red-500/25 text-red-400 px-3.5 py-2 text-sm font-medium hover:bg-red-500/25 transition-colors">
                              Block
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Group Invites */}
                  {pendingGroupInvites.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">Group Invites</h3>
                      {pendingGroupInvites.map((group) => (
                        <div key={group.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="h-11 w-11 rounded-xl overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-lg font-semibold text-white shrink-0 border border-[var(--border-strong)]">
                              {group.avatar_url ? (
                                <img src={group.avatar_url} alt={group.name} className="h-full w-full object-cover" />
                              ) : (
                                <div className="w-full h-full bg-blue-600/20 text-blue-400 flex items-center justify-center">
                                  {group.name?.[0]?.toUpperCase()}
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-[var(--text-primary)] truncate">{group.name}</p>
                              <p className="text-sm text-[var(--text-secondary)]">invited you to join</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button onClick={() => acceptGroupInvite(group.id)} className="flex-1 sm:flex-none min-h-10 justify-center flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors">
                              <Check size={16} /> Join
                            </button>
                            <button onClick={() => rejectGroupInvite(group.id)} className="flex-1 sm:flex-none min-h-10 justify-center flex items-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#232c3d] transition-colors">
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
              <h2 className="text-xl sm:text-2xl font-semibold mb-5 text-[var(--text-primary)]">My Connections</h2>
              {connections.length === 0 ? (
                <p className="text-[var(--text-muted)]">You don&apos;t have any connections yet. Go to Find Users to start connecting!</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {connections.map((conn) => {
                    const isOnline = onlineUsers.has(conn.friendId)
                    const convId = convByFriend[conn.friendId]
                    const unread = convId ? (unreadByReference[convId] || 0) : 0
                    const friendLabel = conn.friend.display_name || conn.friend.username || conn.friend.email

                    return (
                      <div 
                        key={conn.id}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDirectChat(conn.friendId); } }}
                        className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/60 transition-colors min-w-0" 
                        onClick={() => openDirectChat(conn.friendId)}
                      >
                        <div className="relative shrink-0">
                          <div className="h-11 w-11 rounded-full overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-lg font-semibold text-slate-300 border border-[var(--border-strong)]">
                            {conn.friend.avatar_url ? (
                              <img src={conn.friend.avatar_url} alt={conn.friend.username || conn.friend.email} className="h-full w-full object-cover" />
                            ) : (
                              conn.friend.username?.[0]?.toUpperCase() || conn.friend.email[0].toUpperCase()
                            )}
                          </div>
                          <div className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] ${isOnline ? 'bg-emerald-500' : 'bg-slate-500'}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="font-medium text-[var(--text-primary)] truncate">@{conn.friend.username || 'unknown'}</p>
                            {unread > 0 && (
                              <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
                                {unread > 99 ? '99+' : unread}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-[var(--text-secondary)] truncate">{conn.friend.display_name || conn.friend.email}</p>
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); openDirectChat(conn.friendId, true); }}
                          aria-label={`Video call ${friendLabel}`}
                          className="shrink-0 min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                          title="Start Video Call"
                        >
                          <Video size={17} />
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); removeConnection(conn.id, friendLabel); }}
                          aria-label={`Remove ${conn.friend.username || conn.friend.email}`}
                          className="shrink-0 min-h-10 min-w-10 flex items-center justify-center rounded-xl text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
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
              <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
                <h2 className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">My Groups</h2>
                <button 
                  onClick={() => setIsCreatingGroup(true)}
                  className="min-h-10 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors shrink-0"
                >
                  <Users size={18} /> Create Group
                </button>
              </div>
              
              {groups.length === 0 ? (
                <p className="text-[var(--text-muted)] text-center py-12">You aren&apos;t in any groups yet. Create one to get started!</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {groups.map((group) => (
                    <div 
                      key={group.id} 
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); router.push(`/group/${group.id}`); } }}
                      className="flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/50 transition-colors min-w-0" 
                      onClick={() => router.push(`/group/${group.id}`)}
                    >
                      <div className="h-20 bg-gradient-to-r from-[#131d31] to-[#1a2438] border-b border-[var(--border-subtle)] relative">
                        <div className="absolute -bottom-6 left-4 h-14 w-14 rounded-xl overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-xl font-bold text-white border-2 border-[var(--bg-surface)]">
                          {group.avatar_url ? (
                            <img src={group.avatar_url} alt={group.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="w-full h-full bg-blue-600/20 text-blue-400 flex items-center justify-center">
                              {group.name?.[0]?.toUpperCase()}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-4 pt-8 min-w-0 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text-primary)] text-base truncate">{group.name}</p>
                          <p className="text-xs text-[var(--text-muted)] mt-1">Group Chat &amp; Vault</p>
                        </div>
                        {(unreadByReference[group.id] || 0) > 0 && (
                          <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
                            {unreadByReference[group.id] > 99 ? '99+' : unreadByReference[group.id]}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'calls' && (
            <div className="max-w-2xl mx-auto">
              <div className="flex items-center justify-between gap-3 mb-5">
                <h2 className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">Call History</h2>
                <button
                  type="button"
                  onClick={fetchCallHistory}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-slate-300 transition-colors"
                >
                  Refresh
                </button>
              </div>
              {callHistory.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-12 px-6 text-center">
                  <PhoneIncoming size={28} className="mx-auto text-slate-600 mb-2.5" />
                  <p className="text-sm font-medium text-slate-300">No calls recorded yet</p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Outgoing, completed, declined, and missed calls will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {callHistory.map((call) => {
                    const isMissed = call.status === 'missed'
                    const isRejected = call.status === 'rejected'
                    const isOutgoing = call.initiated_by === currentUser.id
                    const matchedFriend = call.conversation_id
                      ? Object.entries(convByFriend).find(([, cid]) => cid === call.conversation_id)?.[0]
                      : null
                    const connObj = matchedFriend
                      ? connections.find((c) => c.friendId === matchedFriend)
                      : null
                    const label =
                      call.call_type === 'group'
                        ? call.groups?.name || 'Group Call'
                        : connObj?.friend?.display_name ||
                          connObj?.friend?.username ||
                          'Direct Call'
                    const targetRoute =
                      call.call_type === 'group' && call.group_id
                        ? `/group/${call.group_id}`
                        : call.conversation_id
                          ? `/chat/${call.conversation_id}`
                          : '/'

                    return (
                      <div
                        key={call.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border ${
                              isMissed || isRejected
                                ? 'bg-red-500/10 text-red-400 border-red-500/25'
                                : isOutgoing
                                  ? 'bg-blue-500/10 text-blue-400 border-blue-500/25'
                                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                            }`}
                          >
                            {isMissed || isRejected ? (
                              <PhoneMissed size={17} />
                            ) : isOutgoing ? (
                              <PhoneOutgoing size={17} />
                            ) : (
                              <PhoneIncoming size={17} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{label}</p>
                            <p className="text-xs text-[var(--text-secondary)] truncate">
                              <span className="capitalize">{call.status}</span>
                              {call.duration_seconds ? ` · ${call.duration_seconds}s` : ''} ·{' '}
                              {new Date(call.started_at).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => router.push(`${targetRoute}?call=1`)}
                          aria-label={`Call back ${label}`}
                          className="min-h-9 shrink-0 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[#232c3d] border border-[var(--border-strong)] text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
                        >
                          <Video size={14} className="text-blue-400" /> Call
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Create Group Modal */}
      {isCreatingGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => { setIsCreatingGroup(false); setGroupCreateStep(1); setGroupName(''); setSelectedFriends([]) }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-group-title"
            className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl shadow-2xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
              <h3 id="create-group-title" className="text-lg font-semibold text-[var(--text-primary)]">Create New Group</h3>
              <button
                onClick={() => { setIsCreatingGroup(false); setGroupCreateStep(1); setGroupName(''); setSelectedFriends([]) }}
                aria-label="Close create group dialog"
                className="min-h-9 min-w-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="p-5 overflow-y-auto custom-scrollbar flex-1">
              {groupCreateStep === 1 && (
                <div className="space-y-5 animate-fade-in">
                  <div>
                    <label htmlFor="new-group-name" className="block text-sm font-medium text-[var(--text-secondary)] mb-2">Group Name</label>
                    <input 
                      id="new-group-name"
                      type="text" 
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-xl px-4 py-3 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition-colors"
                      placeholder="e.g. Weekend Trip, Work Team..."
                      autoFocus
                    />
                  </div>
                  <div className="flex justify-center">
                    <div className="h-20 w-20 rounded-2xl overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center text-2xl font-bold text-white border border-[var(--border-strong)]">
                       {groupName.trim() ? (
                         <div className="w-full h-full bg-blue-600/20 text-blue-400 flex items-center justify-center">
                           {groupName.trim()[0].toUpperCase()}
                         </div>
                       ) : (
                         <Users className="text-slate-500" size={28} />
                       )}
                    </div>
                  </div>
                  <button 
                    onClick={() => setGroupCreateStep(2)}
                    disabled={!groupName.trim()}
                    className="w-full min-h-11 bg-blue-600 hover:bg-blue-500 text-white font-medium py-2.5 rounded-xl transition disabled:opacity-50"
                  >
                    Next: Add Members
                  </button>
                </div>
              )}
              
              {groupCreateStep === 2 && (
                <div className="space-y-5 animate-fade-in">
                  <div>
                    <span className="block text-sm font-medium text-[var(--text-secondary)] mb-3">Select Friends</span>
                    <div className="max-h-60 overflow-y-auto pr-1 space-y-2 custom-scrollbar">
                      {connections.length === 0 ? (
                        <p className="text-[var(--text-muted)] text-sm text-center py-4">You have no connections to add.</p>
                      ) : (
                        connections.map(conn => {
                           const isSelected = selectedFriends.includes(conn.friendId);
                           return (
                             <button
                               type="button"
                               key={conn.friendId}
                               onClick={() => {
                                 if (isSelected) setSelectedFriends(p => p.filter(id => id !== conn.friendId));
                                 else setSelectedFriends(p => [...p, conn.friendId]);
                               }}
                               className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${isSelected ? 'border-blue-500 bg-blue-500/10' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'}`}
                             >
                               <div className="flex items-center gap-3 min-w-0 flex-1">
                                 <div className="h-10 w-10 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden shrink-0">
                                    {conn.friend.avatar_url ? <img src={conn.friend.avatar_url} alt={conn.friend.username || conn.friend.email} className="w-full h-full object-cover" /> : conn.friend.username?.[0]?.toUpperCase()}
                                 </div>
                                 <span className="text-sm font-medium text-white truncate">@{conn.friend.username || conn.friend.email?.split('@')[0]}</span>
                               </div>
                               <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${isSelected ? 'bg-blue-500 border-blue-500' : 'border-slate-600'}`}>
                                 {isSelected && <Check size={12} className="text-white" />}
                               </div>
                             </button>
                           )
                        })
                      )}
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button 
                      onClick={() => setGroupCreateStep(1)}
                      className="flex-1 min-h-11 bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-white font-medium py-2.5 rounded-xl transition"
                    >
                      Back
                    </button>
                    <button 
                      onClick={handleCreateGroup}
                      disabled={loading}
                      className="flex-1 min-h-11 bg-blue-600 hover:bg-blue-500 text-white font-medium py-2.5 rounded-xl transition disabled:opacity-50 flex justify-center items-center gap-2"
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
      <nav aria-label="Mobile navigation" className="md:hidden fixed bottom-0 left-0 right-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-around px-2 pt-2 pb-safe z-40">
        <button
          onClick={() => setActiveTab('connections')}
          className={`min-h-11 min-w-12 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 ${activeTab === 'connections' ? 'text-blue-400' : 'text-slate-400'}`}
        >
          <MessageSquare size={20} />
          <span className="text-[10px] font-medium">Chats</span>
        </button>
        <button
          onClick={() => setActiveTab('groups')}
          className={`min-h-11 min-w-12 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 ${activeTab === 'groups' ? 'text-blue-400' : 'text-slate-400'}`}
        >
          <Users size={20} />
          <span className="text-[10px] font-medium">Groups</span>
        </button>
        <button
          onClick={() => { setActiveTab('calls'); fetchCallHistory(); }}
          className={`min-h-11 min-w-12 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 ${activeTab === 'calls' ? 'text-blue-400' : 'text-slate-400'}`}
        >
          <PhoneIncoming size={20} />
          <span className="text-[10px] font-medium">Calls</span>
        </button>
        <button
          onClick={() => router.push('/vault')}
          className="min-h-11 min-w-12 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-slate-400"
        >
          <HardDrive size={20} />
          <span className="text-[10px] font-medium">Vault</span>
        </button>
        <button
          onClick={() => setActiveTab('pending')}
          className={`min-h-11 min-w-12 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 relative ${activeTab === 'pending' ? 'text-blue-400' : 'text-slate-400'}`}
        >
          <div className="relative">
            <Clock size={20} />
            {(pendingRequests.length + pendingGroupInvites.length) > 0 && (
              <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-blue-500 text-[10px] font-semibold text-white">
                {pendingRequests.length + pendingGroupInvites.length}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium">Pending</span>
        </button>
        <button
          onClick={() => setActiveTab('search')}
          className={`min-h-11 min-w-12 flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 ${activeTab === 'search' ? 'text-blue-400' : 'text-slate-400'}`}
        >
          <Search size={20} />
          <span className="text-[10px] font-medium">Find</span>
        </button>
      </nav>

      <ConfirmModal
        open={!!confirmRemoveConn}
        title="Remove connection?"
        description={`Removing ${confirmRemoveConn?.label || 'this user'} revokes access to your direct chat and mutual shared vault.`}
        confirmLabel="Remove"
        loading={removingConn}
        onConfirm={executeRemoveConnection}
        onCancel={() => setConfirmRemoveConn(null)}
      />
    </div>
  )
}