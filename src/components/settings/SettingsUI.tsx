'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { ArrowLeft, Upload, Loader2, Save, Lock, User, AtSign, Key, Share2, Copy, MessageCircle, HardDrive, Trash2, Cloud, Database, ShieldAlert, Sparkles, Bell, Volume2, BellOff } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useGlobalRealtime } from '@/components/realtime/GlobalRealtimeProvider'
import ConfirmModal from '@/components/ui/ConfirmModal'

export default function SettingsUI() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const {
    dndEnabled,
    soundEnabled,
    desktopNotifsEnabled,
    setDndEnabled,
    setSoundEnabled,
    requestDesktopPermission,
  } = useGlobalRealtime()
  const [confirmProviderId, setConfirmProviderId] = useState<string | null>(null)
  const [deletingProvider, setDeletingProvider] = useState(false)
  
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

  const handleDeleteProvider = (id: string) => {
    setConfirmProviderId(id)
  }

  const executeDeleteProvider = async () => {
    if (!confirmProviderId) return
    setDeletingProvider(true)
    const toastId = toast.loading('Deleting storage provider...')
    try {
      const res = await fetch(`/api/vault/storage-provider?id=${confirmProviderId}`, {
        method: 'DELETE'
      })
      if (res.ok) {
        toast.success('Storage provider removed', { id: toastId })
        setConfirmProviderId(null)
        fetchStorageProviders()
        fetchStorageStats()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Failed to delete provider', { id: toastId })
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete provider', { id: toastId })
    } finally {
      setDeletingProvider(false)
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
    <div className="flex min-h-dvh w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 md:px-6 py-3 sticky top-0 z-10">
        <button
          onClick={() => router.push('/')}
          aria-label="Back to dashboard"
          className="min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-white transition rounded-xl hover:bg-[var(--bg-elevated)]"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
          Settings
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-8 pb-safe">
        <div className="max-w-2xl mx-auto space-y-6 pb-12 md:pb-0">
          
          {/* Share Profile Section */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row gap-6 items-center justify-between">
            <div className="space-y-3.5 flex-1 min-w-0">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Share Your Profile</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Let friends scan your QR code or send them your personal link to connect instantly.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button 
                  onClick={() => {
                    const url = `${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`;
                    navigator.clipboard.writeText(url);
                    toast.success('Invite link copied!');
                  }}
                  className="min-h-10 flex items-center justify-center gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-4 py-2 text-sm font-medium hover:bg-[#232c3d] transition-colors text-white"
                >
                  <Copy size={16} /> Copy Link
                </button>
                <button 
                  onClick={() => {
                    const url = `${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`;
                    window.open(`https://wa.me/?text=Join%20me%20on%20Connect!%20${encodeURIComponent(url)}`, '_blank');
                  }}
                  className="min-h-10 flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2 text-sm font-medium hover:bg-[#20bd5a] transition-colors text-white"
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
                  className="min-h-10 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium hover:bg-blue-500 transition-colors text-white"
                >
                  <Share2 size={16} /> Share
                </button>
              </div>
            </div>
            
            <div className="shrink-0 bg-white p-3.5 rounded-xl">
              {typeof window !== 'undefined' && profile.email ? (
                <QRCodeSVG 
                  value={`${window.location.origin}/join?ref=${profile.username || profile.email.split('@')[0]}`} 
                  size={120} 
                  fgColor="#000000"
                  bgColor="#ffffff"
                  level="Q"
                />
              ) : (
                <div className="w-[120px] h-[120px] bg-slate-200 rounded-lg" />
              )}
            </div>
          </div>
          
          {/* Avatar Section */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-5">Profile Picture</h2>
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="relative shrink-0">
                <div className="h-24 w-24 rounded-full overflow-hidden bg-[var(--bg-elevated)] border-2 border-[var(--border-strong)] flex items-center justify-center text-3xl font-bold text-slate-300">
                  {profile.avatar_url ? (
                    <img src={profile.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
                  ) : (
                    profile.username?.[0]?.toUpperCase() || profile.email[0]?.toUpperCase()
                  )}
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  aria-label="Upload new profile picture"
                  className="absolute bottom-0 right-0 h-10 w-10 bg-blue-600 rounded-full flex items-center justify-center text-white border-2 border-[var(--bg-surface)] hover:bg-blue-500 transition-colors"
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
                <p className="text-sm text-[var(--text-secondary)] mb-3">Upload a square image for best results. JPG, GIF or PNG.</p>
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="min-h-10 px-4 py-2 bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:bg-[#232c3d] text-sm font-medium rounded-xl transition-colors"
                >
                  Change Picture
                </button>
              </div>
            </div>
          </div>

          {/* Profile Details Section */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-5">Account Details</h2>
            <form onSubmit={handleProfileUpdate} className="space-y-4">
              <div>
                <label htmlFor="profile-email" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">Email (Read Only)</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <User size={16} />
                  </div>
                  <input
                    id="profile-email"
                    type="email"
                    value={profile.email}
                    disabled
                    className="w-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-sm text-slate-500 opacity-75 cursor-not-allowed"
                  />
                </div>
              </div>
              
              <div>
                <label htmlFor="profile-username" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">Username</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <AtSign size={16} />
                  </div>
                  <input
                    id="profile-username"
                    type="text"
                    value={profile.username}
                    onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                    placeholder="Enter a unique username"
                    className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="profile-display-name" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">Display Name</label>
                <input
                  id="profile-display-name"
                  type="text"
                  value={profile.display_name}
                  onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
                  placeholder="What should people call you?"
                  className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-xl px-4 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto min-h-11 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                  Save Profile
                </button>
              </div>
            </form>
          </div>

          {/* Storage & Quotas Section (BYOS) */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <HardDrive className="text-blue-400 shrink-0" size={20} />
                  Storage &amp; Quotas
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Connect custom cloud storage (BYOS) to bypass central hosting limits.
                </p>
              </div>
              {!showAddForm && (
                <button
                  onClick={() => setShowAddForm(true)}
                  className="min-h-10 shrink-0 whitespace-nowrap px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors"
                >
                  Link Provider
                </button>
              )}
            </div>

            {/* Quota Progress Bar */}
            {stats && (
              <div className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-4">
                <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-medium mb-2">
                  <span className="text-slate-300">
                    {providers.some(p => p.is_active) ? 'BYOS Bucket Active' : 'Default Supabase Storage'}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {providers.some(p => p.is_active) ? (
                      <span className="text-emerald-400 flex items-center gap-1 font-mono">
                        <Sparkles size={12} /> Unlimited (∞)
                      </span>
                    ) : (
                      `${(stats.totalBytes / (1024 * 1024 * 1024)).toFixed(2)} GB / 10.00 GB`
                    )}
                  </span>
                </div>
                <div className="h-2 w-full bg-[var(--bg-elevated)] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      providers.some(p => p.is_active) 
                        ? 'bg-emerald-500' 
                        : 'bg-blue-500'
                    }`}
                    style={{
                      width: providers.some(p => p.is_active)
                        ? '100%'
                        : `${Math.min((stats.totalBytes / (10 * 1024 * 1024 * 1024)) * 100, 100)}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-2">
                  {providers.some(p => p.is_active) 
                    ? 'All file uploads are currently routing directly to your active custom S3 bucket.'
                    : 'Configure a custom cloud provider below to get unlimited storage for Raw 4K and DSLR images.'}
                </p>
              </div>
            )}

            {/* Active Provider List */}
            {providers.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">Connected Providers</h3>
                {providers.map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 rounded-xl">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className={`h-10 w-10 rounded-lg flex items-center justify-center border font-semibold text-xs uppercase shrink-0 ${
                        p.is_active 
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' 
                          : 'bg-[var(--bg-elevated)] text-slate-400 border-[var(--border-subtle)]'
                      }`}>
                        {p.provider_type === 'cloudflare_r2' ? 'R2' : 'S3'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold text-white capitalize">{p.provider_type.replace('_', ' ')}</h4>
                          {p.is_active && (
                            <span className="text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] font-mono mt-0.5 truncate">{p.bucket_name}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteProvider(p.id)}
                      aria-label={`Remove provider ${p.bucket_name}`}
                      className="min-h-10 min-w-10 shrink-0 flex items-center justify-center text-slate-400 hover:text-red-400 transition rounded-xl hover:bg-red-500/10"
                      title="Remove Provider"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              !showAddForm && (
                <div className="flex flex-col items-center justify-center p-6 bg-[var(--bg-canvas)] border border-dashed border-[var(--border-subtle)] rounded-xl text-center">
                  <Cloud size={28} className="text-slate-500 mb-2" />
                  <p className="text-xs text-[var(--text-secondary)] font-medium">No custom storage providers linked yet</p>
                </div>
              )
            )}

            {/* Provider Onboarding Wizard */}
            {showAddForm && (
              <form onSubmit={handleSaveProvider} className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-4 sm:p-5 space-y-4 animate-fade-in">
                <div className="flex justify-between items-center gap-2">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <Cloud className="text-blue-400 shrink-0" size={16} />
                    Configure Storage Provider
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="min-h-9 px-2.5 text-slate-400 hover:text-white transition text-xs rounded-lg hover:bg-[var(--bg-elevated)]"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="provider-type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Provider Type</label>
                    <select
                      id="provider-type"
                      value={providerForm.providerType}
                      onChange={(e) => setProviderForm({ ...providerForm, providerType: e.target.value })}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition font-medium"
                    >
                      <option value="cloudflare_r2">Cloudflare R2</option>
                      <option value="aws">AWS S3</option>
                      <option value="backblaze_b2">Backblaze B2</option>
                      <option value="digitalocean_spaces">DigitalOcean Spaces</option>
                      <option value="custom_s3">Custom S3 Compatible Endpoint</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="provider-bucket" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Bucket Name</label>
                    <input
                      id="provider-bucket"
                      type="text"
                      required
                      value={providerForm.bucketName}
                      onChange={(e) => setProviderForm({ ...providerForm, bucketName: e.target.value })}
                      placeholder="e.g. my-connect-vault"
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition"
                    />
                  </div>

                  <div>
                    <label htmlFor="provider-region" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Region</label>
                    <input
                      id="provider-region"
                      type="text"
                      value={providerForm.region}
                      onChange={(e) => setProviderForm({ ...providerForm, region: e.target.value })}
                      placeholder="e.g. us-east-1 or auto"
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition"
                    />
                  </div>

                  {providerForm.providerType !== 'aws' && (
                    <div className="sm:col-span-2">
                      <label htmlFor="provider-endpoint" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Endpoint URL</label>
                      <input
                        id="provider-endpoint"
                        type="url"
                        required
                        value={providerForm.endpointUrl}
                        onChange={(e) => setProviderForm({ ...providerForm, endpointUrl: e.target.value })}
                        placeholder="https://<accountid>.r2.cloudflarestorage.com"
                        className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="provider-access-key" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Access Key ID</label>
                    <input
                      id="provider-access-key"
                      type="text"
                      required
                      value={providerForm.accessKeyId}
                      onChange={(e) => setProviderForm({ ...providerForm, accessKeyId: e.target.value })}
                      placeholder="Enter Access Key ID"
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition"
                    />
                  </div>

                  <div>
                    <label htmlFor="provider-secret-key" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Secret Access Key</label>
                    <input
                      id="provider-secret-key"
                      type="password"
                      required
                      value={providerForm.secretAccessKey}
                      onChange={(e) => setProviderForm({ ...providerForm, secretAccessKey: e.target.value })}
                      placeholder="Enter Secret Access Key"
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 transition"
                    />
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={testingConnection || savingProvider}
                    onClick={handleTestConnection}
                    className="flex-1 min-h-11 bg-[var(--bg-elevated)] hover:bg-[#232c3d] border border-[var(--border-strong)] text-white py-2.5 rounded-xl font-medium text-xs transition flex items-center justify-center gap-1.5"
                  >
                    {testingConnection ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                    Test Connection
                  </button>

                  <button
                    type="submit"
                    disabled={testingConnection || savingProvider}
                    className="flex-1 min-h-11 bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl font-medium text-xs transition flex items-center justify-center gap-1.5"
                  >
                    {savingProvider ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Save &amp; Activate
                  </button>
                </div>

                {/* CORS Instruction Panel */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 rounded-xl text-[11px] text-[var(--text-secondary)] space-y-1.5">
                  <span className="font-semibold text-amber-400 flex items-center gap-1.5">
                    <ShieldAlert size={13} /> Required: Enable CORS on your Bucket
                  </span>
                  <p>For direct browser uploads, configure your bucket&apos;s CORS policy to allow PUT uploads from this domain:</p>
                  <pre className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 rounded-lg text-slate-300 font-mono overflow-x-auto select-all text-[11px]">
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

          {/* Notifications & Alerts Section */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Bell size={18} className="text-blue-400" /> Notifications &amp; Alerts
            </h2>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">Desktop &amp; OS Alerts</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Receive browser notifications for incoming calls and messages when this tab is hidden.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => requestDesktopPermission()}
                  className={`min-h-9 shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    desktopNotifsEnabled
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-blue-600 hover:bg-blue-500 text-white'
                  }`}
                >
                  {desktopNotifsEnabled ? 'Enabled' : 'Enable Alerts'}
                </button>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 cursor-pointer">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Volume2 size={16} className="text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">Sound &amp; Ringtone</p>
                    <p className="text-xs text-[var(--text-secondary)]">Play ringtones on calls and soft chimes on alerts.</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => setSoundEnabled(e.target.checked)}
                  className="h-4 w-4 accent-blue-600 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 cursor-pointer">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BellOff size={16} className="text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">Do Not Disturb</p>
                    <p className="text-xs text-[var(--text-secondary)]">Mute popup toasts and sounds while keeping your inbox updated.</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={dndEnabled}
                  onChange={(e) => setDndEnabled(e.target.checked)}
                  className="h-4 w-4 accent-amber-500 shrink-0"
                />
              </label>
            </div>
          </div>

          {/* Security Section */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-5">Security</h2>
            <form onSubmit={handlePasswordUpdate} className="space-y-4">
              <div>
                <label htmlFor="new-password" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">New Password</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Key size={16} />
                  </div>
                  <input
                    id="new-password"
                    name="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving || !password}
                  className="w-full sm:w-auto min-h-11 flex items-center justify-center gap-2 bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:bg-[#232c3d] text-white px-6 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 size={18} className="animate-spin" /> : <Lock size={18} />}
                  Update Password
                </button>
              </div>
            </form>
          </div>

        </div>
      </div>

      <ConfirmModal
        open={!!confirmProviderId}
        title="Delete storage provider?"
        description="Existing files remain in your S3 bucket, and new personal vault uploads will fallback to managed storage."
        confirmLabel="Remove Provider"
        loading={deletingProvider}
        onConfirm={executeDeleteProvider}
        onCancel={() => setConfirmProviderId(null)}
      />
    </div>
  )
}
