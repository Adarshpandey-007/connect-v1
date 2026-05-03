'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { ArrowLeft, HardDrive, UploadCloud, File as FileIcon, Image as ImageIcon, Video, FileText, Trash2, Download, Share2, Loader2, X, Plus } from 'lucide-react'
import ShareVaultModal from './ShareVaultModal'

type VaultFile = {
  id: string
  file_url: string
  size: number
  type: string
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
  const fileInputRef = useRef<HTMLInputElement>(null)
  
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    fetchVaultDetails()
    fetchFiles()
  }, [vaultId])

  const fetchVaultDetails = async () => {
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

  const fetchFiles = async () => {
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
      const fileExt = file.name.split('.').pop()
      const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`
      const filePath = `${vaultId}/${fileName}`

      try {
        // Upload to Storage
        const { error: uploadError } = await supabase.storage
          .from('vault')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false
          })

        if (uploadError) throw uploadError

        // Get public URL (or signed URL depending on bucket privacy, we'll use publicUrl for now assuming the app will handle signed URLs later for private buckets)
        // Wait, the bucket is private. We need to create a signed URL or download it securely.
        // Actually, we store the filePath in `file_url` so we can generate signed URLs on demand.
        
        // Insert into DB
        const { error: dbError } = await supabase
          .from('vault_files')
          .insert({
            vault_id: vaultId,
            file_url: filePath,
            size: file.size,
            type: file.type || 'application/octet-stream',
            uploaded_by: currentUser.id
          })

        if (dbError) throw dbError

        setUploadProgress(Math.round(((i + 1) / selectedFiles.length) * 100))
      } catch (err) {
        console.error('Upload error:', err)
        toast.error(`Failed to upload ${file.name}`)
      }
    }

    toast.success('Upload complete!')
    setUploading(false)
    setUploadProgress(0)
    fetchFiles()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const downloadFile = async (filePath: string, originalName: string) => {
    const toastId = toast.loading('Generating download link...')
    try {
      const { data, error } = await supabase.storage.from('vault').createSignedUrl(filePath, 60)
      if (error) throw error
      
      // Create a temporary link to download
      const link = document.createElement('a')
      link.href = data.signedUrl
      link.download = originalName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      
      toast.success('Download started', { id: toastId })
    } catch (err) {
      toast.error('Failed to download file', { id: toastId })
    }
  }

  const deleteFile = async (fileId: string, filePath: string) => {
    if (!window.confirm('Are you sure you want to delete this file?')) return

    try {
      // 1. Delete from DB
      const { error: dbError } = await supabase.from('vault_files').delete().eq('id', fileId)
      if (dbError) throw dbError

      // 2. Delete from Storage
      const { error: storageError } = await supabase.storage.from('vault').remove([filePath])
      if (storageError) throw storageError

      toast.success('File deleted')
      fetchFiles()
    } catch (err) {
      toast.error('Failed to delete file')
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
    <div className="flex flex-col h-full bg-[#0d1117]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-gray-800 bg-[#161b22] px-6 py-4 shrink-0">
        <div className="flex items-center gap-4">
          <button onClick={() => router.push(backUrl)} className="text-gray-400 hover:text-white transition p-2 hover:bg-gray-800 rounded-lg">
            <ArrowLeft size={20} />
          </button>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-900/30 flex items-center justify-center text-blue-500 border border-blue-500/20 shadow-[0_0_15px_rgba(59,130,246,0.1)]">
              <HardDrive size={20} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">{title}</h1>
              <p className="text-xs text-gray-400 font-medium">Uncompressed Media Gallery</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {vaultDetails?.owner_id === currentUser.id && vaultDetails?.type === 'personal' && (
            <button 
              onClick={() => setShowShareModal(true)}
              className="bg-[#161b22] hover:bg-gray-800 text-gray-300 border border-gray-700 px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium transition-colors"
            >
              <Share2 size={18} /> Share
            </button>
          )}
          {accessLevel !== 'viewer' && (
            <button 
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium shadow-lg transition-all duration-300 hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
            >
              {uploading ? (
                <><Loader2 size={18} className="animate-spin" /> {uploadProgress}%</>
              ) : (
                <><Plus size={18} /> Upload Files</>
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

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="animate-spin text-blue-500" size={40} />
          </div>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto text-center space-y-6">
            <div className="w-32 h-32 rounded-full bg-[#161b22] flex items-center justify-center border-4 border-gray-800">
              <UploadCloud size={48} className="text-gray-600" />
            </div>
            <div>
              <h3 className="text-2xl font-bold text-white mb-2">Your Vault is Empty</h3>
              <p className="text-gray-400 mb-6 text-sm">
                Securely store and share uncompressed photos, raw 4K videos, and important documents. Files here bypass WebRTC limits.
              </p>
            </div>
            {accessLevel !== 'viewer' && (
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="bg-gray-800 hover:bg-gray-700 text-white px-6 py-3 rounded-xl flex items-center gap-2 font-medium transition shadow-md"
              >
                <UploadCloud size={20} /> Choose Files to Upload
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 auto-rows-max">
            {files.map(file => (
              <div key={file.id} className="group relative bg-[#161b22] border border-gray-800 rounded-xl overflow-hidden hover:border-gray-600 hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col aspect-square">
                {/* Preview Area */}
                <div className="flex-1 bg-[#0d1117] flex items-center justify-center p-4 relative overflow-hidden">
                  {getFileIcon(file.type)}
                  
                  {/* Hover Overlay */}
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center gap-3">
                    <button 
                      onClick={() => downloadFile(file.file_url, file.file_url.split('/').pop() || 'download')}
                      className="bg-white/10 hover:bg-white/20 text-white p-2 rounded-full backdrop-blur-md transition"
                      title="Download Original"
                    >
                      <Download size={18} />
                    </button>
                    {accessLevel !== 'viewer' && (
                      <button 
                        onClick={() => deleteFile(file.id, file.file_url)}
                        className="bg-red-500/20 hover:bg-red-500/40 text-red-400 p-2 rounded-full backdrop-blur-md transition"
                        title="Delete File"
                      >
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>
                </div>
                
                {/* Meta Area */}
                <div className="p-3 border-t border-gray-800 bg-[#161b22] shrink-0">
                  <p className="text-xs font-medium text-white truncate mb-1" title={file.file_url.split('/').pop()}>
                    {file.file_url.split('/').pop()}
                  </p>
                  <p className="text-[10px] text-gray-500 flex justify-between items-center">
                    <span>{formatSize(file.size)}</span>
                    <span className="uppercase text-[9px] px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700">
                      {file.type.split('/')[1] || file.type.split('/')[0] || 'FILE'}
                    </span>
                  </p>
                </div>
              </div>
            ))}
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
