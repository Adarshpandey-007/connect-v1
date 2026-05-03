'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { X, Search, Video, Phone, ChevronRight, Star, Bell, Clock, Shield, Lock, Ban, Trash2, AlertTriangle, Heart, List, ImageIcon, FileText, Loader2, HardDrive, Eye, Edit2 } from 'lucide-react'
import { useRouter } from 'next/navigation'

export default function ContactInfo({
  partnerId,
  partnerName,
  currentUser,
  onClose,
  onStartCall,
}: {
  partnerId: string
  partnerName: string
  currentUser: { id: string; email: string }
  onClose: () => void
  onStartCall?: () => void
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

  const fetchContactData = async () => {
    // 1. Fetch Profile
    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', partnerId)
      .single()
    if (profileData) setProfile(profileData)

    // 2. Fetch Common Groups
    // Find groups where both users are members
    const { data: myGroups } = await supabase.from('group_members').select('group_id').eq('user_id', currentUser.id)
    if (myGroups && myGroups.length > 0) {
      const myGroupIds = myGroups.map(g => g.group_id)
      const { data: shared } = await supabase
        .from('group_members')
        .select('groups(id, name, avatar_url)')
        .eq('user_id', partnerId)
        .in('group_id', myGroupIds)
      
      if (shared) {
        setCommonGroups(shared.map((s: any) => s.groups))
      }
    }

    // 3. Fetch Vault Details
    // See if we have access to their personal vault
    const { data: vaultData } = await supabase
      .from('vaults')
      .select('id')
      .eq('owner_id', partnerId)
      .eq('type', 'personal')
      .single()

    if (vaultData) {
      // Check our permission level
      const { data: perm } = await supabase
        .from('vault_permissions')
        .select('access_level')
        .eq('vault_id', vaultData.id)
        .eq('user_id', currentUser.id)
        .single()
      
      if (perm) {
        setAccessLevel(perm.access_level as any)
        
        // Get preview files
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

  if (loading) {
    return (
      <div className="fixed inset-0 md:inset-auto md:right-0 md:top-0 md:bottom-0 md:w-[400px] z-[70] bg-[#0d1117] border-l border-gray-800 flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-500" />
      </div>
    )
  }

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] md:bg-transparent md:backdrop-blur-none md:pointer-events-none" onClick={onClose} />

      {/* Panel */}
      <div className="fixed inset-0 md:inset-auto md:right-0 md:top-0 md:bottom-0 md:w-[400px] z-[70] bg-[#0b141a] border-l border-gray-800 flex flex-col transform transition-transform duration-300 ease-out translate-x-0">
        
        {/* Header */}
        <div className="flex items-center gap-4 p-4 bg-[#202c33] shrink-0 text-gray-200">
          <button onClick={onClose} className="hover:text-white transition p-1 rounded-full hover:bg-white/10">
            <X size={24} />
          </button>
          <h2 className="text-[17px] font-medium">Contact info</h2>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar bg-[#0b141a]">
          
          {/* Hero Section */}
          <div className="flex flex-col items-center py-6 px-4 bg-[#111b21] mb-2">
            <div className="h-40 w-40 rounded-full overflow-hidden bg-gray-700 flex items-center justify-center text-5xl font-semibold text-white mb-4">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
              ) : (
                partnerName?.[0]?.toUpperCase()
              )}
            </div>
            <h1 className="text-2xl font-normal text-[#e9edef]">{partnerName}</h1>
            <p className="text-[#8696a0] text-base mt-1">
              @{profile?.username || profile?.email?.split('@')[0]}
            </p>

            {/* Quick Actions Bar */}
            <div className="flex justify-center gap-4 mt-6 w-full px-4">
              <button className="flex flex-col items-center gap-2 text-[#00a884] hover:text-[#00c99f] transition flex-1 max-w-[80px]">
                <div className="p-3 w-full flex justify-center border border-[#00a884]/30 rounded-xl bg-transparent">
                  <Phone size={24} />
                </div>
                <span className="text-[13px] font-medium">Audio</span>
              </button>
              <button 
                onClick={() => { if(onStartCall) { onStartCall(); onClose(); } }}
                className="flex flex-col items-center gap-2 text-[#00a884] hover:text-[#00c99f] transition flex-1 max-w-[80px]"
              >
                <div className="p-3 w-full flex justify-center border border-[#00a884]/30 rounded-xl bg-transparent">
                  <Video size={24} />
                </div>
                <span className="text-[13px] font-medium">Video</span>
              </button>
              <button className="flex flex-col items-center gap-2 text-[#00a884] hover:text-[#00c99f] transition flex-1 max-w-[80px]">
                <div className="p-3 w-full flex justify-center border border-[#00a884]/30 rounded-xl bg-transparent">
                  <Search size={24} />
                </div>
                <span className="text-[13px] font-medium">Search</span>
              </button>
              <button 
                onClick={() => accessLevel !== 'none' && navigateToVault()}
                className={`flex flex-col items-center gap-2 transition flex-1 max-w-[80px] ${accessLevel !== 'none' ? 'text-[#00a884] hover:text-[#00c99f]' : 'text-gray-500 opacity-50 cursor-not-allowed'}`}
                disabled={accessLevel === 'none'}
              >
                <div className={`relative p-3 w-full flex justify-center border rounded-xl bg-transparent ${accessLevel !== 'none' ? 'border-[#00a884]/30' : 'border-gray-700'}`}>
                  {accessLevel !== 'none' ? <HardDrive size={24} /> : <Lock size={24} />}
                  
                  {/* Access Level Badge */}
                  {accessLevel === 'viewer' && (
                    <div className="absolute -bottom-1 -right-1 bg-[#111b21] rounded-full p-0.5">
                      <Eye size={12} className="text-green-500" />
                    </div>
                  )}
                  {(accessLevel === 'contributor' || accessLevel === 'admin') && (
                    <div className="absolute -bottom-1 -right-1 bg-[#111b21] rounded-full p-0.5">
                      <Edit2 size={12} className="text-blue-500" />
                    </div>
                  )}
                  {accessLevel === 'none' && (
                    <div className="absolute -bottom-1 -right-1 bg-[#111b21] rounded-full p-0.5">
                      <Lock size={12} className="text-red-500" />
                    </div>
                  )}
                </div>
                <span className="text-[13px] font-medium">Vault</span>
              </button>
            </div>
          </div>

          {/* About */}
          <div className="bg-[#111b21] px-6 py-4 mb-2">
            <p className="text-[#8696a0] text-sm mb-1">About</p>
            <p className="text-[#e9edef] text-[17px]">Connect User ✨</p>
          </div>

          {/* Media, links and docs (Chat Media) */}
          <div className="bg-[#111b21] mb-2 cursor-pointer hover:bg-[#202c33] transition">
            <div className="flex justify-between items-center px-6 py-4">
              <div className="flex items-center gap-4 text-[#8696a0]">
                <ImageIcon size={20} />
                <span className="text-[#e9edef] text-[17px] font-normal">Media, links and docs</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[#8696a0] text-sm">0</span>
                <ChevronRight size={20} className="text-[#8696a0]" />
              </div>
            </div>
          </div>

          {/* Settings Section */}
          <div className="bg-[#111b21] mb-2 flex flex-col">
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5">
              <Star size={22} className="text-[#8696a0]" />
              <span className="text-[#e9edef] text-[17px]">Starred messages</span>
            </button>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5">
              <Bell size={22} className="text-[#8696a0]" />
              <span className="text-[#e9edef] text-[17px]">Notification settings</span>
            </button>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5">
              <Clock size={22} className="text-[#8696a0]" />
              <div className="flex flex-col items-start">
                <span className="text-[#e9edef] text-[17px]">Disappearing messages</span>
                <span className="text-[#8696a0] text-sm">Off</span>
              </div>
            </button>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5">
              <Lock size={22} className="text-[#8696a0]" />
              <div className="flex flex-col items-start text-left">
                <span className="text-[#e9edef] text-[17px]">Encryption</span>
                <span className="text-[#8696a0] text-sm leading-tight mt-0.5">Messages are end-to-end encrypted. Click to verify.</span>
              </div>
            </button>
          </div>

          {/* Common Groups */}
          {commonGroups.length > 0 && (
            <div className="bg-[#111b21] mb-2">
              <div className="px-6 py-4 text-[#8696a0] text-sm font-medium">
                {commonGroups.length} group{commonGroups.length !== 1 ? 's' : ''} in common
              </div>
              <div className="flex flex-col pb-2">
                {commonGroups.map(group => (
                  <div key={group.id} className="flex items-center gap-4 px-6 py-3 hover:bg-[#202c33] transition cursor-pointer">
                    <div className="h-12 w-12 rounded-full overflow-hidden bg-gray-700 flex items-center justify-center shrink-0">
                      {group.avatar_url ? (
                        <img src={group.avatar_url} className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-white text-lg">{group.name?.[0]?.toUpperCase()}</span>
                      )}
                    </div>
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="text-[#e9edef] text-[17px] truncate">{group.name}</span>
                      <span className="text-[#8696a0] text-sm truncate">You, {partnerName} and others</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Danger Actions */}
          <div className="bg-[#111b21] mb-8 py-2">
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5 w-full text-[#f15c6d]">
              <Heart size={22} />
              <span className="text-[17px]">Add to favourites</span>
            </button>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5 w-full text-[#f15c6d]">
              <List size={22} />
              <span className="text-[17px]">Add to list</span>
            </button>
            <div className="w-[85%] mx-auto h-px bg-[#222d34] my-1"></div>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5 w-full text-[#f15c6d]">
              <Ban size={22} />
              <span className="text-[17px]">Block {partnerName}</span>
            </button>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5 w-full text-[#f15c6d]">
              <AlertTriangle size={22} />
              <span className="text-[17px]">Report {partnerName}</span>
            </button>
            <button className="flex items-center px-6 py-4 hover:bg-[#202c33] transition gap-5 w-full text-[#f15c6d]">
              <Trash2 size={22} />
              <span className="text-[17px]">Delete chat</span>
            </button>
          </div>

        </div>
      </div>
    </>
  )
}
