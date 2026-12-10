'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import {
  ArrowLeft,
  HardDrive,
  UploadCloud,
  File as FileIcon,
  Image as ImageIcon,
  Video,
  FileText,
  Trash2,
  Download,
  Loader2,
  X,
  Plus,
  Grid,
  PieChart,
  FolderInput,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react'
import ImportFromPersonalModal from './ImportFromPersonalModal'
import StorageAnalytics from './analytics/StorageAnalytics'
import { getCachedFile, encryptAndCacheFile } from '@/lib/cache/vault-cache'

type VaultFile = {
  id: string
  file_url: string
  file_name?: string
  size: number
  type: string
  uploaded_by: string
  storage_provider_id?: string | null
  object_key?: string | null
  created_at: string
}

type QueueItem = {
  id: string
  file: File
  name: string
  size: number
  status: 'queued' | 'uploading' | 'done' | 'error' | 'canceled'
  progress: number
  error?: string
}

const MAX_CONCURRENT_UPLOADS = 3

export default function VaultUI({
  currentUser,
  vaultId,
  title = 'Personal Vault',
  backUrl = '/',
}: {
  currentUser: { id: string; email: string }
  vaultId: string
  title?: string
  backUrl?: string
}) {
  const [files, setFiles] = useState<VaultFile[]>([])
  const [loading, setLoading] = useState(true)
  const [vaultDetails, setVaultDetails] = useState<{
    owner_id: string
    type: 'personal' | 'dm' | 'group'
    group_id: string | null
  } | null>(null)
  const [isGroupAdmin, setIsGroupAdmin] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [activeTab, setActiveTab] = useState<'grid' | 'analytics'>('grid')
  const [isDragging, setIsDragging] = useState(false)
  const [uploadQueue, setUploadQueue] = useState<QueueItem[]>([])
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<{ id: string; name: string } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragCounterRef = useRef(0)
  const activeControllersRef = useRef<Map<string, () => void>>(new Map())
  const queueRunningRef = useRef(false)
  const queueRef = useRef<QueueItem[]>([])

  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    queueRef.current = uploadQueue
  }, [uploadQueue])

  const fetchVaultDetails = useCallback(async () => {
    const { data } = await supabase
      .from('vaults')
      .select('owner_id, type, group_id')
      .eq('id', vaultId)
      .single()

    if (data) {
      setVaultDetails(data as any)
      if (data.type === 'group' && data.group_id) {
        const { data: gm } = await supabase
          .from('group_members')
          .select('role')
          .eq('group_id', data.group_id)
          .eq('user_id', currentUser.id)
          .eq('status', 'accepted')
          .maybeSingle()
        setIsGroupAdmin(gm?.role === 'admin')
      } else {
        setIsGroupAdmin(false)
      }
    }
  }, [vaultId, currentUser.id])

  const fetchFiles = useCallback(async () => {
    const { data, error } = await supabase
      .from('vault_files')
      .select('*')
      .eq('vault_id', vaultId)
      .order('created_at', { ascending: false })

    if (!error && data) {
      setFiles(data as VaultFile[])
    }
    setLoading(false)
  }, [vaultId])

  useEffect(() => {
    fetchVaultDetails()
    fetchFiles()
  }, [fetchVaultDetails, fetchFiles])

  const computeFileHash = async (file: File): Promise<string> => {
    const buffer = await file.arrayBuffer()
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  const updateQueueItem = (id: string, patch: Partial<QueueItem>) => {
    setUploadQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const uploadSingleFile = async (item: QueueItem) => {
    const { id, file } = item
    let aborted = false
    const abortController = new AbortController()
    let activeXhr: XMLHttpRequest | null = null

    activeControllersRef.current.set(id, () => {
      aborted = true
      abortController.abort()
      if (activeXhr) activeXhr.abort()
    })

    try {
      updateQueueItem(id, { status: 'uploading', progress: 10, error: undefined })

      const fileHash = await computeFileHash(file)
      if (aborted) throw new DOMException('Aborted', 'AbortError')
      updateQueueItem(id, { progress: 25 })

      const res = await fetch('/api/vault/upload-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController.signal,
        body: JSON.stringify({
          fileName: file.name,
          fileType: file.type || 'application/octet-stream',
          fileSize: file.size,
          vaultId,
        }),
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Upload request rejected by server')
      }

      const uploadTarget = await res.json()
      if (aborted) throw new DOMException('Aborted', 'AbortError')

      if (uploadTarget.provider === 'byos') {
        const proxyForm = new FormData()
        proxyForm.append('file', file)
        proxyForm.append('vaultId', vaultId)
        proxyForm.append('objectKey', uploadTarget.objectKey)
        proxyForm.append('storageProviderId', uploadTarget.storageProviderId)

        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest()
          activeXhr = xhr
          xhr.open('POST', '/api/vault/upload-proxy')

          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              const pct = 25 + Math.round((ev.loaded / ev.total) * 65)
              updateQueueItem(id, { progress: Math.min(90, pct) })
            }
          }
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve()
            } else {
              try {
                const parsed = JSON.parse(xhr.responseText || '{}')
                reject(new Error(parsed.error || `Proxy upload failed (${xhr.status})`))
              } catch {
                reject(new Error(`Proxy upload failed (${xhr.status})`))
              }
            }
          }
          xhr.onerror = () => reject(new Error('Network error during proxy upload'))
          xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
          xhr.send(proxyForm)
        })

        if (aborted) throw new DOMException('Aborted', 'AbortError')
        updateQueueItem(id, { progress: 95 })

        const { error: dbError } = await supabase.from('vault_files').insert({
          vault_id: vaultId,
          file_url: uploadTarget.objectKey,
          file_name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
          uploaded_by: currentUser.id,
          storage_provider_id: uploadTarget.storageProviderId,
          object_key: uploadTarget.objectKey,
          file_hash: fileHash,
        })

        if (dbError) throw dbError
      } else {
        const ext = file.name.includes('.') ? file.name.split('.').pop() : ''
        const safeExt = ext ? ext.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) : ''
        const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}${safeExt ? `.${safeExt}` : ''}`
        const filePath = `${vaultId}/${fileName}`

        updateQueueItem(id, { progress: 45 })

        const { error: uploadError } = await supabase.storage
          .from('vault')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
          })

        if (uploadError) throw uploadError
        if (aborted) {
          await supabase.storage.from('vault').remove([filePath])
          throw new DOMException('Aborted', 'AbortError')
        }

        updateQueueItem(id, { progress: 90 })

        const { error: dbError } = await supabase.from('vault_files').insert({
          vault_id: vaultId,
          file_url: filePath,
          file_name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
          uploaded_by: currentUser.id,
          file_hash: fileHash,
        })

        if (dbError) throw dbError
      }

      updateQueueItem(id, { status: 'done', progress: 100 })
    } catch (err: any) {
      if (aborted || err?.name === 'AbortError') {
        updateQueueItem(id, { status: 'canceled', progress: 0 })
      } else {
        console.error('Upload error:', err)
        updateQueueItem(id, {
          status: 'error',
          error: err?.message || 'Upload failed',
        })
      }
    } finally {
      activeControllersRef.current.delete(id)
    }
  }

  const processUploadQueue = useCallback(async () => {
    if (queueRunningRef.current) return
    queueRunningRef.current = true

    let completedAny = false
    try {
      const worker = async () => {
        while (true) {
          const nextItem = queueRef.current.find((q) => q.status === 'queued')
          if (!nextItem) break
          nextItem.status = 'uploading'
          await uploadSingleFile(nextItem)
          completedAny = true
        }
      }

      const workers = Array.from({ length: MAX_CONCURRENT_UPLOADS }, () => worker())
      await Promise.all(workers)
    } finally {
      queueRunningRef.current = false
      if (completedAny) {
        try {
          await supabase.rpc('refresh_storage_stats')
        } catch {
          // Non-fatal
        }
        fetchFiles()
      }
    }
  }, [vaultId, currentUser.id, fetchFiles])

  const enqueueFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList)
    if (incoming.length === 0) return

    const newItems: QueueItem[] = incoming.map((file) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      file,
      name: file.name,
      size: file.size,
      status: 'queued',
      progress: 0,
    }))

    setUploadQueue((prev) => [...newItems, ...prev])
    queueRef.current = [...newItems, ...queueRef.current]
    processUploadQueue()
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFiles(e.target.files)
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!e.dataTransfer.types.includes('Files')) return
    dragCounterRef.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer.types.includes('Files')) {
      e.dataTransfer.dropEffect = 'copy'
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1)
    if (dragCounterRef.current === 0) {
      setIsDragging(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounterRef.current = 0
    setIsDragging(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setActiveTab('grid')
      enqueueFiles(e.dataTransfer.files)
    }
  }

  const cancelQueueItem = (id: string) => {
    const cancelFn = activeControllersRef.current.get(id)
    if (cancelFn) {
      cancelFn()
    } else {
      updateQueueItem(id, { status: 'canceled', progress: 0 })
    }
  }

  const retryQueueItem = (id: string) => {
    setUploadQueue((prev) => {
      const updated = prev.map((q) =>
        q.id === id ? { ...q, status: 'queued' as const, progress: 0, error: undefined } : q
      )
      queueRef.current = updated
      return updated
    })
    processUploadQueue()
  }

  const clearCompletedQueue = () => {
    setUploadQueue((prev) =>
      prev.filter((q) => q.status === 'queued' || q.status === 'uploading')
    )
  }

  const downloadFile = async (fileId: string, originalName: string) => {
    const toastId = toast.loading('Checking local secure cache...')
    try {
      const cached = await getCachedFile(fileId)
      if (cached) {
        const objectUrl = URL.createObjectURL(cached.blob)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = originalName
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        setTimeout(() => URL.revokeObjectURL(objectUrl), 100)

        fetch('/api/vault/touch-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileId }),
        }).catch(() => {})

        toast.success('Download complete (Served from encrypted local cache)', { id: toastId })
        return
      }

      toast.loading('Fetching original uncompressed file...', { id: toastId })
      const res = await fetch('/api/vault/download-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to get download link')
      }

      const data = await res.json()
      const fileRes = await fetch(data.signedUrl)
      if (!fileRes.ok) throw new Error('Storage download interrupted')

      const buffer = await fileRes.arrayBuffer()
      const contentType = fileRes.headers.get('Content-Type') || 'application/octet-stream'

      await encryptAndCacheFile(fileId, buffer, contentType, originalName)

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

  const executeDeleteFile = async () => {
    if (!confirmDeleteFile) return
    const { id: fileId } = confirmDeleteFile
    setDeletingId(fileId)
    try {
      const res = await fetch('/api/vault/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: [fileId] }),
      })

      const result = await res.json().catch(() => ({}))
      if (res.ok && result.success) {
        toast.success('File deleted')
        setConfirmDeleteFile(null)
        fetchFiles()
      } else {
        throw new Error(result.error || 'Failed to delete file')
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete file')
    } finally {
      setDeletingId(null)
    }
  }

  const canDeleteFile = (file: VaultFile): boolean => {
    if (!vaultDetails) return file.uploaded_by === currentUser.id
    if (vaultDetails.type === 'personal') return vaultDetails.owner_id === currentUser.id
    if (vaultDetails.type === 'dm') return file.uploaded_by === currentUser.id
    if (vaultDetails.type === 'group') return file.uploaded_by === currentUser.id || isGroupAdmin
    return false
  }

  const formatSize = (bytes: number) => {
    if (!bytes) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  const getFileIcon = (type: string) => {
    if (type.startsWith('image/')) return <ImageIcon className="text-blue-400" size={32} />
    if (type.startsWith('video/')) return <Video className="text-purple-400" size={32} />
    if (type.includes('pdf') || type.includes('text')) return <FileText className="text-emerald-400" size={32} />
    return <FileIcon className="text-slate-400" size={32} />
  }

  const activeUploadCount = uploadQueue.filter(
    (q) => q.status === 'queued' || q.status === 'uploading'
  ).length
  const isSharedTier = vaultDetails?.type === 'dm' || vaultDetails?.type === 'group'

  const subtitle =
    vaultDetails?.type === 'dm'
      ? 'Mutual Shared Chat Vault'
      : vaultDetails?.type === 'group'
        ? 'Group Shared Media & Files'
        : 'Private Uncompressed Storage'

  return (
    <div
      className="relative flex flex-col h-full bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-40 bg-[var(--bg-canvas)]/90 backdrop-blur-sm border-2 border-dashed border-blue-500 m-3 rounded-2xl flex flex-col items-center justify-center text-center p-6 pointer-events-none">
          <div className="h-16 w-16 rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 mb-4">
            <UploadCloud size={32} />
          </div>
          <p className="text-lg font-semibold text-white">Drop files to upload in bulk</p>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Files queue cleanly ({MAX_CONCURRENT_UPLOADS} concurrent) into this {vaultDetails?.type === 'personal' ? 'Private' : 'Shared'} Vault
          </p>
        </div>
      )}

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
            <h1 className="text-base sm:text-xl font-bold text-[var(--text-primary)] tracking-tight truncate">
              {title}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] truncate">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {isSharedTier && (
            <button
              onClick={() => setShowImportModal(true)}
              className="min-h-10 bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-slate-200 border border-[var(--border-strong)] px-3 sm:px-3.5 py-2 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors shrink-0"
            >
              <FolderInput size={16} className="text-blue-400 shrink-0" />
              <span>Add from My Vault</span>
            </button>
          )}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="min-h-10 bg-blue-600 hover:bg-blue-500 text-white px-3.5 sm:px-4 py-2 rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors shrink-0"
          >
            {activeUploadCount > 0 ? (
              <><Loader2 size={16} className="animate-spin" /> Uploading ({activeUploadCount})</>
            ) : (
              <><Plus size={16} /> Upload<span className="hidden sm:inline"> Files</span></>
            )}
          </button>
        </div>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileInputChange}
          className="hidden"
          multiple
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

      {/* Upload Queue Tray */}
      {uploadQueue.length > 0 && (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6 py-3 shrink-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-slate-200">
              Upload Queue ({uploadQueue.filter((q) => q.status === 'done').length}/{uploadQueue.length})
            </span>
            {activeUploadCount === 0 && (
              <button
                onClick={clearCompletedQueue}
                className="text-xs text-slate-400 hover:text-white transition-colors"
              >
                Clear list
              </button>
            )}
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-1">
            {uploadQueue.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl px-3 py-2"
              >
                <div className="shrink-0">
                  {item.status === 'done' ? (
                    <CheckCircle2 size={16} className="text-emerald-400" />
                  ) : item.status === 'error' ? (
                    <AlertCircle size={16} className="text-red-400" />
                  ) : item.status === 'canceled' ? (
                    <X size={16} className="text-slate-500" />
                  ) : (
                    <Loader2 size={16} className="animate-spin text-blue-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-white truncate">{item.name}</p>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                      {item.status === 'error'
                        ? 'Failed'
                        : item.status === 'canceled'
                          ? 'Canceled'
                          : `${item.progress}%`}
                    </span>
                  </div>
                  {item.error ? (
                    <p className="text-[11px] text-red-400 truncate mt-0.5">{item.error}</p>
                  ) : (
                    <div className="h-1.5 w-full bg-[var(--bg-elevated)] rounded-full overflow-hidden mt-1.5">
                      <div
                        className={`h-full transition-all duration-200 ${
                          item.status === 'done'
                            ? 'bg-emerald-500'
                            : item.status === 'canceled'
                              ? 'bg-slate-600'
                              : 'bg-blue-500'
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </div>
                {(item.status === 'queued' || item.status === 'uploading') && (
                  <button
                    onClick={() => cancelQueueItem(item.id)}
                    aria-label={`Cancel upload ${item.name}`}
                    className="min-h-8 min-w-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-400 hover:bg-[var(--bg-elevated)]"
                  >
                    <X size={14} />
                  </button>
                )}
                {(item.status === 'error' || item.status === 'canceled') && (
                  <button
                    onClick={() => retryQueueItem(item.id)}
                    aria-label={`Retry upload ${item.name}`}
                    className="min-h-8 min-w-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-400 hover:bg-[var(--bg-elevated)]"
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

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
              <h3 className="text-xl font-semibold text-white mb-1.5">
                {isSharedTier ? 'Shared Vault is Empty' : 'Your Personal Vault is Empty'}
              </h3>
              <p className="text-[var(--text-secondary)] mb-5 text-sm">
                Drag & drop multiple files anywhere here, upload from your device{isSharedTier ? ', or import items from My Vault' : ''}.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {isSharedTier && (
                <button
                  onClick={() => setShowImportModal(true)}
                  className="min-h-11 bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-white border border-[var(--border-strong)] px-4 py-2.5 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors"
                >
                  <FolderInput size={17} className="text-blue-400" /> Add from My Vault
                </button>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="min-h-11 bg-blue-600 hover:bg-blue-500 text-white px-5 py-2.5 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors"
              >
                <UploadCloud size={18} /> Choose Files to Upload
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4 auto-rows-max">
            {files.map((file) => {
              const fileName = file.file_name || file.file_url.split('/').pop() || 'download'
              const allowDelete = canDeleteFile(file)
              return (
                <div
                  key={file.id}
                  className="group relative bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl overflow-hidden hover:border-[var(--border-strong)] transition-colors flex flex-col aspect-square"
                >
                  {/* Preview Area */}
                  <div className="flex-1 bg-[var(--bg-canvas)] flex items-center justify-center p-4 relative overflow-hidden">
                    {file.type.startsWith('image/') && !file.type.includes('svg') ? (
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
                      {allowDelete && (
                        <button
                          onClick={() => setConfirmDeleteFile({ id: file.id, name: fileName })}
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
                      {allowDelete && (
                        <button
                          onClick={() => setConfirmDeleteFile({ id: file.id, name: fileName })}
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
                      <span
                        className="shrink-0 uppercase text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono font-semibold"
                        title={file.storage_provider_id ? 'BYOS Bucket' : 'Managed Vault'}
                      >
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

      {/* Add from My Vault Modal (DM & Group Vaults) */}
      {showImportModal && isSharedTier && (
        <ImportFromPersonalModal
          currentUserId={currentUser.id}
          targetVaultId={vaultId}
          onClose={() => setShowImportModal(false)}
          onImported={fetchFiles}
        />
      )}

      {/* Custom Obsidian Delete Confirmation Dialog (replaces window.confirm) */}
      {confirmDeleteFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => !deletingId && setConfirmDeleteFile(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="vault-delete-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="space-y-1.5">
              <h3 id="vault-delete-title" className="text-base font-semibold text-white">
                Delete file from Vault?
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] break-words">
                <span className="text-white font-medium">{confirmDeleteFile.name}</span> will be permanently removed from this vault.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                disabled={!!deletingId}
                className="min-h-10 px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-slate-200 text-xs sm:text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeDeleteFile}
                disabled={!!deletingId}
                className="min-h-10 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {deletingId ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
