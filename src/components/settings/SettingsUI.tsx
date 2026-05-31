'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { ArrowLeft, Upload, Loader2, Save, Lock, User, AtSign, Key, Share2, Copy, MessageCircle, HardDrive, Trash2, Cloud, Database, ShieldAlert, Sparkles } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'

export default function SettingsUI() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [profile, setProfile] = useState({
    id: '',
    email: '',
    username: '',
    display_name: '',
    avatar_url: ''
  })
  
  const [password, setPassword] = useState('')

  // BYOS / Storage states
  const [providers, setProviders] = useState<any[]>([])
  const [stats, setStats] = useState<any>(null)
  const [testingConnection, setTestingConnection] = useState(false)
  const [savingProvider, setSavingProvider] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  
  // Storage provider form states
  const [providerForm, setProviderForm] = useState({
    providerType: 'cloudflare_r2',
    bucketName: '',
    region: '',
    endpointUrl: '',
    accessKeyId: '',
    secretAccessKey: ''
  })

  useEffect(() => {
    fetchProfile()
    fetchStorageStats()
    fetchStorageProviders()
  }, [])

  const fetchStorageStats = async () => {
    try {
      const res = await fetch('/api/vault/storage-stats')
      if (res.ok) {
        const data = await res.json()
        setStats(data)
      }
    } catch (err) {
      console.error('Error fetching storage stats:', err)
    }
  }

  const fetchStorageProviders = async () => {
    try {
      const res = await fetch('/api/vault/storage-provider')
      if (res.ok) {
        const data = await res.json()
        setProviders(data.providers || [])
      }
    } catch (err) {
      console.error('Error fetching storage providers:', err)
    }
  }

  const handleTestConnection = async () => {
    setTestingConnection(true)
    const toastId = toast.loading('Testing S3 connection...')
    try {
      const res = await fetch('/api/vault/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(providerForm)
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Connection test passed! S3 bucket is writable and deletable.', { id: toastId })
      } else {
        toast.error(data.error || 'Connection failed', { id: toastId })
      }
    } catch (err: any) {
      toast.error(err.message || 'Connection test failed', { id: toastId })
    } finally {
      setTestingConnection(false)
    }
  }

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProvider(true)
    const toastId = toast.loading('Saving storage provider...')
    try {
      const res = await fetch('/api/vault/storage-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(providerForm)
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Storage provider saved & activated!', { id: toastId })
        setShowAddForm(false)
        setProviderForm({
          providerType: 'cloudflare_r2',
          bucketName: '',
          region: '',
          endpointUrl: '',
          accessKeyId: '',
          secretAccessKey: ''
        })
        fetchStorageProviders()
        fetchStorageStats()
      } else {
        toast.error(data.error || 'Failed to save provider', { id: toastId })
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to save provider', { id: toastId })
    } finally {
      setSavingProvider(false)
    }
  }

  const handleDeleteProvider = async (id: string) => {
    if (!confirm('Are you sure you want to delete this storage provider? Files already uploaded will remain in your bucket, but new uploads will fallback to default storage.')) return
    const toastId = toast.loading('Deleting storage provider...')
    try {
      const res = await fetch(`/api/vault/storage-provider?id=${id}`, {
        method: 'DELETE'
      })
      if (res.ok) {
        toast.success('Storage provider removed', { id: toastId })
        fetchStorageProviders()
        fetchStorageStats()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Failed to delete provider', { id: toastId })
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete provider', { id: toastId })
    }
  }

  const fetchProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (error) throw error
      
      if (data) {
        setProfile({
          id: data.id,
          email: data.email,
          username: data.username || '',
          display_name: data.display_name || '',
          avatar_url: data.avatar_url || ''
        })
      }
    } catch (err) {
      toast.error('Error loading profile')
    } finally {
      setLoading(false)
    }
  }

  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    try {
      setUploadingAvatar(true)
      
      if (!event.target.files || event.target.files.length === 0) {
        throw new Error('You must select an image to upload.')
      }
      
      const file = event.target.files[0]
      const fileExt = file.name.split('.').pop()
      const filePath = `${profile.id}/${Math.random()}.${fileExt}`

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file)

      if (uploadError) throw uploadError

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath)

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', profile.id)

      if (updateError) throw updateError

      setProfile(prev => ({ ...prev, avatar_url: publicUrl }))
      toast.success('Avatar updated!')
    } catch (error: any) {
      toast.error(error.message || 'Error uploading avatar')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    try {
      // Check if username is taken by someone else
      if (profile.username) {
        const { data: existingUser } = await supabase
          .from('profiles')
          .select('id')
          .eq('username', profile.username)
          .neq('id', profile.id)
          .maybeSingle()

        if (existingUser) {
          toast.error('Username is already taken')
          setSaving(false)
          return
        }
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: profile.display_name,
          username: profile.username
        })
        .eq('id', profile.id)

      if (error) throw error
      toast.success('Profile updated successfully')
    } catch (error: any) {
      toast.error(error.message || 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password || password.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      toast.success('Password updated successfully')
      setPassword('')
    } catch (error: any) {
      toast.error(error.message || 'Failed to update password')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#0d1117]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#0d1117] text-gray-200">
      <header className="flex items-center gap-4 border-b border-gray-800 bg-[#161b22] px-4 md:px-6 py-4 sticky top-0 z-10">
        <button onClick={() => router.push('/')} className="text-gray-400 hover:text-white transition p-2 -ml-2 rounded-lg hover:bg-gray-800">
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          Settings
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-8">
        <div className="max-w-2xl mx-auto space-y-8 pb-20 md:pb-0">
          
          {/* Share Profile Section */}
          <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row gap-8 items-center justify-between">
            <div className="space-y-4 flex-1">
              <h2 className="text-lg font-semibold text-white">Share Your Profile</h2>
              <p className="text-sm text-gray-400">
                Let friends scan your QR code or send them your personal link to connect instantly.
              </p>
              <div className="flex flex-wrap gap-3">
                <button 
                  onClick={() => {
                    const url = `${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`;
                    navigator.clipboard.writeText(url);
                    toast.success('Invite link copied!');
                  }}
                  className="flex items-center justify-center gap-2 rounded-lg bg-gray-800 px-4 py-2.5 text-sm font-medium hover:bg-gray-700 transition text-white"
                >
                  <Copy size={16} /> Copy Link
                </button>
                <button 
                  onClick={() => {
                    const url = `${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`;
                    window.open(`https://wa.me/?text=Join%20me%20on%20Connect!%20${encodeURIComponent(url)}`, '_blank');
                  }}
                  className="flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-4 py-2.5 text-sm font-medium hover:bg-[#20bd5a] transition text-white"
                >
                  <MessageCircle size={16} /> WhatsApp
                </button>
                <button 
                  onClick={() => {
                    const url = `${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`;
                    if (navigator.share) {
                      navigator.share({ title: 'Join Connect', text: 'Join me on Connect!', url });
                    } else {
                      window.open(`mailto:?subject=Join me on Connect&body=Hey! Join me on Connect for private 1-on-1 chats: ${url}`);
                    }
                  }}
                  className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium hover:bg-blue-500 transition text-white"
                >
                  <Share2 size={16} /> Share
                </button>
              </div>
            </div>
            
            <div className="shrink-0 bg-white p-4 rounded-xl shadow-inner">
              {typeof window !== 'undefined' && profile.email ? (
                <QRCodeSVG 
                  value={`${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`} 
                  size={120} 
                  fgColor="#000000"
                  bgColor="#ffffff"
                  level="Q"
                />
              ) : (
                <div className="w-[120px] h-[120px] bg-gray-200 animate-pulse rounded-lg"></div>
              )}
            </div>
          </div>
          
          {/* Avatar Section */}
          <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-white mb-6">Profile Picture</h2>
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="relative group">
                <div className="h-28 w-28 rounded-full overflow-hidden bg-gray-800 border-4 border-[#0d1117] shadow-lg flex items-center justify-center text-4xl font-bold text-gray-400">
                  {profile.avatar_url ? (
                    <img src={profile.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
                  ) : (
                    profile.username?.[0]?.toUpperCase() || profile.email[0]?.toUpperCase()
                  )}
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="absolute bottom-0 right-0 h-10 w-10 bg-blue-600 rounded-full flex items-center justify-center text-white border-4 border-[#161b22] hover:bg-blue-500 transition shadow-lg"
                >
                  {uploadingAvatar ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleAvatarUpload}
                  accept="image/*"
                  className="hidden"
                />
              </div>
              <div className="text-center sm:text-left">
                <p className="text-sm text-gray-400 mb-2">Upload a square image for best results. JPG, GIF or PNG.</p>
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-sm font-medium rounded-lg transition"
                >
                  Change Picture
                </button>
              </div>
            </div>
          </div>

          {/* Profile Details Section */}
          <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-white mb-6">Account Details</h2>
            <form onSubmit={handleProfileUpdate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">Email (Read Only)</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500">
                    <User size={16} />
                  </div>
                  <input
                    type="email"
                    value={profile.email}
                    disabled
                    className="w-full bg-[#0d1117] border border-gray-700 rounded-lg pl-10 pr-4 py-2.5 text-gray-500 opacity-70 cursor-not-allowed"
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">Username</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500">
                    <AtSign size={16} />
                  </div>
                  <input
                    type="text"
                    value={profile.username}
                    onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                    placeholder="Enter a unique username"
                    className="w-full bg-[#0d1117] border border-gray-700 rounded-lg pl-10 pr-4 py-2.5 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">Display Name</label>
                <input
                  type="text"
                  value={profile.display_name}
                  onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
                  placeholder="What should people call you?"
                  className="w-full bg-[#0d1117] border border-gray-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-lg font-medium transition disabled:opacity-50"
                >
                  {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                  Save Profile
                </button>
              </div>
            </form>
          </div>

          {/* Storage & Quotas Section (BYOS) */}
          <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <HardDrive className="text-blue-500" size={20} />
                  Storage & Quotas
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  Connect custom cloud storage (BYOS) to bypass central hosting limits.
                </p>
              </div>
              {!showAddForm && (
                <button
                  onClick={() => setShowAddForm(true)}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition"
                >
                  Link Provider
                </button>
              )}
            </div>

            {/* Quota Progress Bar */}
            {stats && (
              <div className="bg-[#0d1117] border border-gray-800 rounded-xl p-4">
                <div className="flex justify-between items-center text-xs font-medium mb-2">
                  <span className="text-gray-300">
                    {providers.some(p => p.is_active) ? 'BYOS Bucket Active' : 'Default Supabase Storage'}
                  </span>
                  <span className="text-gray-400">
                    {providers.some(p => p.is_active) ? (
                      <span className="text-emerald-400 flex items-center gap-1 font-mono">
                        <Sparkles size={12} /> Unlimited (∞)
                      </span>
                    ) : (
                      `${(stats.totalBytes / (1024 * 1024 * 1024)).toFixed(2)} GB / 10.00 GB`
                    )}
                  </span>
                </div>
                <div className="h-2 w-full bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      providers.some(p => p.is_active) 
                        ? 'w-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.3)]' 
                        : `${Math.min((stats.totalBytes / (10 * 1024 * 1024 * 1024)) * 100, 100)}% bg-blue-500`
                    }`}
                  />
                </div>
                <p className="text-[10px] text-gray-500 mt-2">
                  {providers.some(p => p.is_active) 
                    ? 'All file uploads are currently routing directly to your active custom S3 bucket.'
                    : 'Configure a custom cloud provider below to get unlimited storage for Raw 4K and DSLR images.'}
                </p>
              </div>
            )}

            {/* Active Provider List */}
            {providers.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Connected Providers</h3>
                {providers.map(p => (
                  <div key={p.id} className="flex items-center justify-between bg-[#0d1117] border border-gray-800 p-4 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className={`h-10 w-10 rounded-lg flex items-center justify-center border font-bold text-xs uppercase ${
                        p.is_active 
                          ? 'bg-emerald-950/20 text-emerald-400 border-emerald-500/20 shadow-[0_0_10px_rgba(16,185,129,0.05)]' 
                          : 'bg-gray-800/40 text-gray-400 border-gray-700/30'
                      }`}>
                        {p.provider_type === 'cloudflare_r2' ? 'R2' : p.provider_type === 'aws' ? 'S3' : 'S3'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-semibold text-white capitalize">{p.provider_type.replace('_', ' ')}</h4>
                          {p.is_active && (
                            <span className="text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400 font-mono mt-0.5">{p.bucket_name}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteProvider(p.id)}
                      className="text-gray-500 hover:text-red-400 transition p-2 rounded-lg hover:bg-red-500/10"
                      title="Remove Provider"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              !showAddForm && (
                <div className="flex flex-col items-center justify-center p-6 bg-[#0d1117] border border-dashed border-gray-800 rounded-xl text-center">
                  <Cloud size={32} className="text-gray-600 mb-2" />
                  <p className="text-xs text-gray-400 font-medium">No custom storage providers linked yet</p>
                </div>
              )
            )}

            {/* Provider Onboarding Wizard */}
            {showAddForm && (
              <form onSubmit={handleSaveProvider} className="bg-[#0d1117] border border-gray-800 rounded-xl p-5 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    <Cloud className="text-blue-500" size={16} />
                    Configure Storage Provider
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="text-gray-500 hover:text-white transition text-xs"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-gray-400 mb-1">Provider Type</label>
                    <select
                      value={providerForm.providerType}
                      onChange={(e) => setProviderForm({ ...providerForm, providerType: e.target.value })}
                      className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 transition font-medium"
                    >
                      <option value="cloudflare_r2">Cloudflare R2</option>
                      <option value="aws">AWS S3</option>
                      <option value="backblaze_b2">Backblaze B2</option>
                      <option value="digitalocean_spaces">DigitalOcean Spaces</option>
                      <option value="custom_s3">Custom S3 Compatible Endpoint</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-400 mb-1">Bucket Name</label>
                    <input
                      type="text"
                      required
                      value={providerForm.bucketName}
                      onChange={(e) => setProviderForm({ ...providerForm, bucketName: e.target.value })}
                      placeholder="e.g. my-connect-vault"
                      className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-400 mb-1">Region</label>
                    <input
                      type="text"
                      value={providerForm.region}
                      onChange={(e) => setProviderForm({ ...providerForm, region: e.target.value })}
                      placeholder="e.g. us-east-1 (or auto for R2)"
                      className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition font-medium"
                    />
                  </div>

                  {providerForm.providerType !== 'aws' && (
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold text-gray-400 mb-1">Endpoint URL</label>
                      <input
                        type="url"
                        required
                        value={providerForm.endpointUrl}
                        onChange={(e) => setProviderForm({ ...providerForm, endpointUrl: e.target.value })}
                        placeholder="https://<accountid>.r2.cloudflarestorage.com"
                        className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition font-medium"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-gray-400 mb-1">Access Key ID</label>
                    <input
                      type="text"
                      required
                      value={providerForm.accessKeyId}
                      onChange={(e) => setProviderForm({ ...providerForm, accessKeyId: e.target.value })}
                      placeholder="Enter Access Key ID"
                      className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-400 mb-1">Secret Access Key</label>
                    <input
                      type="password"
                      required
                      value={providerForm.secretAccessKey}
                      onChange={(e) => setProviderForm({ ...providerForm, secretAccessKey: e.target.value })}
                      placeholder="Enter Secret Access Key"
                      className="w-full bg-[#161b22] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition font-medium"
                    />
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={testingConnection || savingProvider}
                    onClick={handleTestConnection}
                    className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg font-medium text-xs transition flex items-center justify-center gap-1.5"
                  >
                    {testingConnection ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                    Test Connection
                  </button>

                  <button
                    type="submit"
                    disabled={testingConnection || savingProvider}
                    className="flex-1 bg-blue-600 hover:bg-blue-500 text-white py-2 rounded-lg font-medium text-xs transition flex items-center justify-center gap-1.5"
                  >
                    {savingProvider ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Save & Activate
                  </button>
                </div>

                {/* CORS Instruction Panel */}
                <div className="bg-[#161b22]/80 border border-gray-800 p-3.5 rounded-lg text-[10px] text-gray-400 space-y-1.5">
                  <span className="font-semibold text-amber-400 flex items-center gap-1">
                    <ShieldAlert size={12} /> Required: Enable CORS on your Bucket
                  </span>
                  <p>For direct browser uploads, configure your bucket's CORS policy to allow PUT uploads from this domain:</p>
                  <pre className="bg-[#0d1117] border border-gray-800 p-2 rounded text-gray-300 font-mono overflow-x-auto select-all">
{`[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedOrigins": ["*"],
    "ExposeHeaders": []
  }
]`}
                  </pre>
                </div>
              </form>
            )}
          </div>

          {/* Security Section */}
          <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-white mb-6">Security</h2>
            <form onSubmit={handlePasswordUpdate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">New Password</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500">
                    <Key size={16} />
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className="w-full bg-[#0d1117] border border-gray-700 rounded-lg pl-10 pr-4 py-2.5 text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving || !password}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 text-white px-6 py-2.5 rounded-lg font-medium transition disabled:opacity-50"
                >
                  {saving ? <Loader2 size={18} className="animate-spin" /> : <Lock size={18} />}
                  Update Password
                </button>
              </div>
            </form>
          </div>

        </div>
      </div>
    </div>
  )
}
