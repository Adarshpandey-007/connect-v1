'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Search, UserPlus, Users, Clock, Check, X, MessageSquare, LogOut } from 'lucide-react'

export default function DashboardUI({ currentUser }: { currentUser: { id: string, email: string } }) {
  const [activeTab, setActiveTab] = useState<'connections' | 'pending' | 'search'>('connections')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [connections, setConnections] = useState<any[]>([])
  const [pendingRequests, setPendingRequests] = useState<any[]>([])
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    fetchConnections()
    fetchPendingRequests()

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
      setConnections([...formattedInitiated, ...formattedReceived])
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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchQuery.trim()) return

    setLoading(true)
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
          <span className="text-sm text-gray-400">{currentUser.email}</span>
          <button onClick={handleLogout} className="text-gray-400 hover:text-white transition">
            <LogOut size={20} />
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar Nav */}
        <div className="w-64 border-r border-gray-800 bg-[#161b22] p-4 flex flex-col gap-2">
          <button
            onClick={() => setActiveTab('connections')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'connections' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <MessageSquare size={18} /> My Connections
          </button>
          <button
            onClick={() => setActiveTab('pending')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'pending' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <Clock size={18} /> Pending Requests
            {pendingRequests.length > 0 && (
              <span className="ml-auto rounded-full bg-blue-500 px-2 py-0.5 text-xs text-white">{pendingRequests.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('search')}
            className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${activeTab === 'search' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'}`}
          >
            <Search size={18} /> Find Users
          </button>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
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
                {searchResults.map((user) => (
                  <div key={user.id} className="flex items-center justify-between rounded-xl border border-gray-800 bg-[#161b22] p-4">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-full bg-gray-800 flex items-center justify-center text-xl font-bold text-gray-400">
                        {user.username?.[0]?.toUpperCase() || user.email[0].toUpperCase()}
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
                ))}
              </div>
            </div>
          )}

          {activeTab === 'pending' && (
            <div className="max-w-2xl mx-auto">
              <h2 className="text-2xl font-semibold mb-6 text-white">Pending Requests</h2>
              {pendingRequests.length === 0 ? (
                <p className="text-gray-500">No pending connection requests.</p>
              ) : (
                <div className="space-y-4">
                  {pendingRequests.map((req) => (
                    <div key={req.id} className="flex items-center justify-between rounded-xl border border-gray-800 bg-[#161b22] p-4">
                      <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-full bg-gray-800 flex items-center justify-center text-xl font-bold text-gray-400">
                          {req.profiles.username?.[0]?.toUpperCase() || req.profiles.email[0].toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-white">@{req.profiles.username}</p>
                          <p className="text-sm text-gray-400">wants to connect</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => acceptRequest(req.id, req.user_id)} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition">
                          <Check size={16} /> Accept
                        </button>
                      </div>
                    </div>
                  ))}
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
                          <div className="h-12 w-12 rounded-full bg-gray-800 flex items-center justify-center text-xl font-bold text-gray-400">
                            {conn.friend.username?.[0]?.toUpperCase() || conn.friend.email[0].toUpperCase()}
                          </div>
                          <div className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#161b22] ${isOnline ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]' : 'bg-gray-500'}`}></div>
                        </div>
                        <div>
                          <p className="font-medium text-white">@{conn.friend.username || 'unknown'}</p>
                          <p className="text-sm text-gray-400 truncate w-32">{conn.friend.display_name || conn.friend.email}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}