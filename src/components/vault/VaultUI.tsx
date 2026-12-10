'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { ArrowLeft, HardDrive, UploadCloud, File as FileIcon, Image as ImageIcon, Video, FileText, Trash2, Download, Share2, Loader2, X, Plus, Grid, PieChart } from 'lucide-react'
import ShareVaultModal from './ShareVaultModal'
import StorageAnalytics from './analytics/StorageAnalytics'
import { getCachedFile, encryptAndCacheFile } from '@/lib/cache/vault-cache'

type VaultFile = {
  id: string
  file_url: string
  file_name?: string
  size: number
  type: string
  storage_provider_id?: string
  object_key?: string
  created_at: string
}

export default function VaultUI({ 
  currentUser, 
  vaultId, 
  title = "Personal Vault", 
  backUrl = "/" 
}: { 
  currentUser: { id: string, email: string }
  vaultId: string
  title?: string
  backUrl?: string
}) {
  const [files, setFiles] = useState<VaultFile[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [vaultDetails, setVaultDetails] = useState<{ owner_id: string, type: string } | null>(null)
  const [accessLevel, setAccessLevel] = useState<'owner' | 'admin' | 'contributor' | 'viewer'>('viewer')
  const [showShareModal, setShowShareModal] = useState(false)
  const [activeTab, setActiveTab] = useState<'grid' | 'analytics'>('grid')
  const fileInputRef = useRef<HTMLInputElement>(null)
  
  const computeFileHash = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = async (event) => {
        try {
          const buffer = event.target?.result as ArrayBuffer
          const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer)
          const hashArray = Array.from(new Uint8Array(hashBuffer))
          const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
          resolve(hashHex)
        } catch (err) {
          reject(err)
        }
      }
      reader.onerror = (err) => reject(err)
      reader.readAsArrayBuffer(file)
    })
  }
  
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    fetchVaultDetails()
    fetchFiles()
  }, [vaultId])

  async function fetchVaultDetails() {
    const { data } = await supabase.from('vaults').select('owner_id, type').eq('id', vaultId).single()
    if (data) {
      setVaultDetails(data)
      if (data.owner_id === currentUser.id) {
        setAccessLevel('owner')
      } else {
        const { data: perm } = await supabase.from('vault_permissions').select('access_level').eq('vault_id', vaultId).eq('user_id', currentUser.id).single()
        if (perm) {
          setAccessLevel(perm.access_level as any)
        } else if (data.type === 'group') {
          setAccessLevel('contributor')
        }
      }
    }
  }

  async function fetchFiles() {
    const { data, error } = await supabase
      .from('vault_files')
      .select('*')
      .eq('vault_id', vaultId)
      .order('created_at', { ascending: false })

    if (!error && data) {
      setFiles(data)
    }
    setLoading(false)
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files
    if (!selectedFiles || selectedFiles.length === 0) return

    setUploading(true)
    setUploadProgress(0)

    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i]

      try {
        // 1. Calculate file hash client-side for analytics and deduplication
        const fileHash = await computeFileHash(file)
        
        // 2. Request upload instructions from backend (handles S3 presigned URL or fallback)
        const reqBody = {
          fileName: file.name,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
          vaultId: vaultId
        }

        const res = await fetch('/api/vault/upload-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqBody)
        })

        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || 'Upload request rejected by server')
        }

        const uploadTarget = await res.json()

        if (uploadTarget.provider === 'byos') {
          // Server-side proxy upload — avoids CORS preflight on B2/S3 providers
          // The Next.js server receives the file and streams it directly to the bucket
          const proxyForm = new FormData()
          proxyForm.append('file', file)
          proxyForm.append('vaultId', vaultId)
          proxyForm.append('objectKey', uploadTarget.objectKey)
          proxyForm.append('storageProviderId', uploadTarget.storageProviderId)

          const uploadRes = await fetch('/api/vault/upload-proxy', {
            method: 'POST',
            body: proxyForm,
          })

          if (!uploadRes.ok) {
            const errData = await uploadRes.json().catch(() => ({}))
            throw new Error(errData.error || `Proxy upload failed with status ${uploadRes.status}`)
          }

          // Insert file metadata linking the storage provider and calculated hash
          const { error: dbError } = await supabase
            .from('vault_files')
            .insert({
              vault_id: vaultId,
              file_url: uploadTarget.objectKey,
              file_name: file.name,
              size: file.size,
              type: file.type || 'application/octet-stream',
              uploaded_by: currentUser.id,
              storage_provider_id: uploadTarget.storageProviderId,
              object_key: uploadTarget.objectKey,
              file_hash: fileHash
            })

          if (dbError) throw dbError

        } else {
          // Fallback: standard Supabase storage bucket upload
          const fileExt = file.name.split('.').pop()
          const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`
          const filePath = `${vaultId}/${fileName}`

          const { error: uploadError } = await supabase.storage
            .from('vault')
            .upload(filePath, file, {
              cacheControl: '3600',
              upsert: false
            })

          if (uploadError) throw uploadError

          const { error: dbError } = await supabase
            .from('vault_files')
            .insert({
              vault_id: vaultId,
              file_url: filePath,
              file_name: file.name,
              size: file.size,
              type: file.type || 'application/octet-stream',
              uploaded_by: currentUser.id,
              file_hash: fileHash
            })

          if (dbError) throw dbError
        }

        setUploadProgress(Math.round(((i + 1) / selectedFiles.length) * 100))
      } catch (err: any) {
        console.error('Upload error:', err)
        toast.error(`Failed to upload ${file.name}: ${err.message || 'Unknown error'}`)
      }
    }

    // Refresh aggregated storage stats concurrently in DB
    try {
      await supabase.rpc('refresh_storage_stats')
    } catch (rpcErr) {
      console.warn('refresh_storage_stats error:', rpcErr)
    }

    toast.success('Upload complete!')
    setUploading(false)
    setUploadProgress(0)
    fetchFiles()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const downloadFile = async (fileId: string, originalName: string) => {
    const toastId = toast.loading('Checking local secure cache...')
    try {
      // 1. Check if the file is cached locally
      const cached = await getCachedFile(fileId)
      if (cached) {
        const objectUrl = URL.createObjectURL(cached.blob)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = originalName || cached.fileName
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        // Clean up object URL after a short delay
        setTimeout(() => URL.revokeObjectURL(objectUrl), 100)
        toast.success('Downloaded from local encrypted cache (Zero Egress!)', { id: toastId })
        return
      }

      // 2. Fallback: Request signed URL from server
      toast.loading('Generating secure link from server...', { id: toastId })
      const res = await fetch('/api/vault/download-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId })
      })

      const data = await res.json()
      if (!res.ok || !data.signedUrl) {
        throw new Error(data.error || 'Download request rejected by server')
      }

      // 3. Download the file from the signed URL to cache it
      toast.loading('Downloading and encrypting file locally...', { id: toastId })
      const fileRes = await fetch(data.signedUrl)
      if (!fileRes.ok) throw new Error('Failed to retrieve file content')
      const buffer = await fileRes.arrayBuffer()
      const contentType = fileRes.headers.get('Content-Type') || 'application/octet-stream'

      // Encrypt and cache
      await encryptAndCacheFile(fileId, buffer, contentType, originalName)

      // Trigger user download
      const blob = new Blob([buffer], { type: contentType })
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = originalName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(objectUrl), 100)

      toast.success('Download complete (File cached locally)', { id: toastId })
    } catch (err: any) {
      toast.error(err.message || 'Failed to download file', { id: toastId })
    }
  }

  const deleteFile = async (fileId: string) => {
    if (!window.confirm('Are you sure you want to delete this file?')) return

    try {
      const res = await fetch('/api/vault/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: [fileId] })
      })

      const result = await res.json()
      if (res.ok && result.success) {
        toast.success('File deleted')
        fetchFiles()
      } else {
        throw new Error(result.error || 'Failed to delete file from S3/Supabase storage')
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete file')
    }
  }

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
  }

  const getFileIcon = (type: string) => {
    if (type.startsWith('image/')) return <ImageIcon className="text-blue-400" size={32} />
    if (type.startsWith('video/')) return <Video className="text-purple-400" size={32} />
    if (type.includes('pdf') || type.includes('text')) return <FileText className="text-green-400" size={32} />
    return <FileIcon className="text-gray-400" size={32} />
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6 py-3 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button
            onClick={() => router.push(backUrl)}
            aria-label="Go back"
            className="min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-white transition hover:bg-[var(--bg-elevated)] rounded-xl shrink-0"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400 border border-blue-500/20 shrink-0">
            <HardDrive size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base sm:text-xl font-bold text-[var(--text-primary)] tracking-tight truncate">{title}</h1>
            <p className="text-xs text-[var(--text-secondary)] truncate">Uncompressed Media Gallery</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {vaultDetails?.owner_id === currentUser.id && vaultDetails?.type === 'personal' && (
            <button 
              onClick={() => setShowShareModal(true)}
              className="min-h-10 bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-slate-200 border border-[var(--border-strong)] px-3.5 py-2 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors shrink-0"
            >
              <Share2 size={16} /> Share
            </button>
          )}
          {accessLevel !== 'viewer' && (
            <button 
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="min-h-10 bg-blue-600 hover:bg-blue-500 text-white px-3.5 sm:px-4 py-2 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors disabled:opacity-50 shrink-0"
            >
              {uploading ? (
                <><Loader2 size={16} className="animate-spin" /> {uploadProgress}%</>
              ) : (
                <><Plus size={16} /> Upload<span className="hidden sm:inline"> Files</span></>
              )}
            </button>
          )}
        </div>
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileUpload} 
          className="hidden" 
          multiple 
          accept="image/*,video/*,application/pdf,application/zip"
        />
      </header>

      {/* Subheader / Tabs */}
      <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 px-4 sm:px-6 py-2 shrink-0 gap-2 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('grid')}
          className={`min-h-9 shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition ${
            activeTab === 'grid'
              ? 'bg-[var(--bg-elevated)] text-white border-[var(--border-strong)]'
              : 'text-slate-400 hover:text-white border-transparent'
          }`}
        >
          <Grid size={14} /> Grid View
        </button>
        <button
          onClick={() => setActiveTab('analytics')}
          className={`min-h-9 shrink-0 flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition ${
            activeTab === 'analytics'
              ? 'bg-[var(--bg-elevated)] text-white border-[var(--border-strong)]'
              : 'text-slate-400 hover:text-white border-transparent'
          }`}
        >
          <PieChart size={14} /> Storage Analytics
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 custom-scrollbar pb-safe">
        {activeTab === 'analytics' ? (
          <StorageAnalytics currentUser={currentUser} vaultId={vaultId} />
        ) : loading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="animate-spin text-blue-500" size={36} />
          </div>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto text-center space-y-5">
            <div className="w-24 h-24 rounded-2xl bg-[var(--bg-surface)] flex items-center justify-center border border-[var(--border-subtle)]">
              <UploadCloud size={40} className="text-slate-500" />
            </div>
            <div>
              <h3 className="text-xl font-semibold text-white mb-1.5">Your Vault is Empty</h3>
              <p className="text-[var(--text-secondary)] mb-5 text-sm">
                Securely store and share uncompressed photos, raw 4K videos, and important documents. Files here bypass WebRTC limits.
              </p>
            </div>
            {accessLevel !== 'viewer' && (
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="min-h-11 bg-blue-600 hover:bg-blue-500 text-white px-5 py-2.5 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors"
              >
                <UploadCloud size={18} /> Choose Files to Upload
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4 auto-rows-max">
            {files.map(file => {
              const fileName = file.file_name || file.file_url.split('/').pop() || 'download'
              return (
                <div key={file.id} className="group relative bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl overflow-hidden hover:border-[var(--border-strong)] transition-colors flex flex-col aspect-square">
                  {/* Preview Area */}
                  <div className="flex-1 bg-[var(--bg-canvas)] flex items-center justify-center p-4 relative overflow-hidden">
                    {file.type.startsWith('image/') ? (
                      <img 
                        src={`/api/vault/preview?fileId=${file.id}`} 
                        alt={file.file_name || 'Image preview'} 
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      getFileIcon(file.type)
                    )}
                    
                    {/* Desktop Hover / Focus Overlay */}
                    <div className="hidden md:flex absolute inset-0 bg-black/60 backdrop-blur-sm opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200 items-center justify-center gap-2.5">
                      <button 
                        onClick={() => downloadFile(file.id, fileName)}
                        aria-label={`Download ${fileName}`}
                        className="min-h-10 min-w-10 flex items-center justify-center bg-white/15 hover:bg-white/25 text-white rounded-full transition-colors"
                        title="Download Original"
                      >
                        <Download size={18} />
                      </button>
                      {accessLevel !== 'viewer' && (
                        <button 
                          onClick={() => deleteFile(file.id)}
                          aria-label={`Delete ${fileName}`}
                          className="min-h-10 min-w-10 flex items-center justify-center bg-red-500/25 hover:bg-red-500/40 text-red-300 rounded-full transition-colors"
                          title="Delete File"
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>

                    {/* Persistent Touch Controls on Mobile */}
                    <div className="md:hidden absolute top-1.5 right-1.5 flex items-center gap-1">
                      <button
                        onClick={() => downloadFile(file.id, fileName)}
                        aria-label={`Download ${fileName}`}
                        className="min-h-9 min-w-9 flex items-center justify-center bg-black/70 text-white rounded-lg border border-white/15"
                      >
                        <Download size={15} />
                      </button>
                      {accessLevel !== 'viewer' && (
                        <button
                          onClick={() => deleteFile(file.id)}
                          aria-label={`Delete ${fileName}`}
                          className="min-h-9 min-w-9 flex items-center justify-center bg-black/70 text-red-400 rounded-lg border border-white/15"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                  
                  {/* Meta Area */}
                  <div className="p-2.5 sm:p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate mb-1" title={fileName}>
                      {fileName}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] flex justify-between items-center gap-1">
                      <span className="truncate">{formatSize(file.size)}</span>
                      <span className="shrink-0 uppercase text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono font-semibold" title={file.storage_provider_id ? 'BYOS Bucket' : 'Supabase Storage'}>
                        {file.storage_provider_id ? 'BYOS' : 'SB'}
                      </span>
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showShareModal && (
        <ShareVaultModal 
          vaultId={vaultId}
          currentUser={currentUser}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  )
}
