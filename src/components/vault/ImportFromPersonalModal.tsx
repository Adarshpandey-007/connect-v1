'use client'

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import {
  X,
  Search,
  Check,
  Loader2,
  HardDrive,
  Image as ImageIcon,
  Video,
  FileText,
  File as FileIcon,
  FolderInput,
} from 'lucide-react'

type PersonalFile = {
  id: string
  file_url: string
  file_name?: string
  size: number
  type: string
  created_at: string
}

export default function ImportFromPersonalModal({
  currentUserId,
  targetVaultId,
  onClose,
  onImported,
}: {
  currentUserId: string
  targetVaultId: string
  onClose: () => void
  onImported: () => void
}) {
  const [files, setFiles] = useState<PersonalFile[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [importing, setImporting] = useState(false)

  const supabase = createClient()

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, importing])

  useEffect(() => {
    fetchPersonalFiles()
  }, [currentUserId])

  async function fetchPersonalFiles() {
    setLoading(true)
    try {
      const { data: personalVault } = await supabase
        .from('vaults')
        .select('id')
        .eq('owner_id', currentUserId)
        .eq('type', 'personal')
        .maybeSingle()

      if (!personalVault) {
        setFiles([])
        return
      }

      const { data: vaultFiles, error } = await supabase
        .from('vault_files')
        .select('id, file_url, file_name, size, type, created_at')
        .eq('vault_id', personalVault.id)
        .order('created_at', { ascending: false })

      if (!error && vaultFiles) {
        setFiles(vaultFiles)
      }
    } catch {
      toast.error('Failed to load your Personal Vault files')
    } finally {
      setLoading(false)
    }
  }

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return files
    return files.filter((f) => {
      const name = (f.file_name || f.file_url.split('/').pop() || '').toLowerCase()
      return name.includes(q)
    })
  }, [files, searchQuery])

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        if (next.size >= 50) {
          toast.error('Select up to 50 files per import')
          return prev
        }
        next.add(id)
      }
      return next
    })
  }

  const handleImport = async () => {
    if (selectedIds.size === 0 || importing) return
    setImporting(true)
    const toastId = toast.loading(
      `Copying ${selectedIds.size} ${selectedIds.size === 1 ? 'file' : 'files'} to shared vault...`
    )

    try {
      const res = await fetch('/api/vault/import-from-personal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceFileIds: Array.from(selectedIds),
          targetVaultId,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Import failed')
      }

      toast.success(
        `Added ${data.importedCount} ${data.importedCount === 1 ? 'item' : 'items'} from My Vault`,
        { id: toastId }
      )
      onImported()
      onClose()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to import files', { id: toastId })
    } finally {
      setImporting(false)
    }
  }

  const formatSize = (bytes: number) => {
    if (!bytes) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  const renderIcon = (type: string) => {
    if (type.startsWith('image/')) return <ImageIcon size={20} className="text-blue-400" />
    if (type.startsWith('video/')) return <Video size={20} className="text-purple-400" />
    if (type.includes('pdf') || type.includes('text')) return <FileText size={20} className="text-emerald-400" />
    return <FileIcon size={20} className="text-slate-400" />
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 pb-safe"
      onClick={() => !importing && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-personal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
              <HardDrive size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="import-personal-title" className="text-base font-semibold text-white truncate">
                Add from My Vault
              </h2>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                Selected files are copied safely without exposing your private vault
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={importing}
            aria-label="Close modal"
            className="min-h-9 min-w-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[var(--bg-elevated)] transition-colors disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search Bar */}
        <div className="p-4 border-b border-[var(--border-subtle)] shrink-0">
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your Personal Vault files..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500/60"
            />
          </div>
        </div>

        {/* File Picker List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 custom-scrollbar">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-[var(--text-secondary)]">
              <Loader2 size={28} className="animate-spin text-blue-500" />
              <span className="text-xs">Loading Personal Vault...</span>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center px-4">
              <HardDrive size={32} className="text-slate-600 mb-3" />
              <p className="text-sm font-medium text-slate-300">
                {files.length === 0 ? 'Your Personal Vault is empty' : 'No matching files found'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {files.length === 0
                  ? 'Upload files to My Vault first, or upload directly from your device.'
                  : 'Try another filename keyword.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredFiles.map((file) => {
                const displayName = file.file_name || file.file_url.split('/').pop() || 'file'
                const isSelected = selectedIds.has(file.id)
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => toggleSelect(file.id)}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-500/10 border-blue-500/50 text-white'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-slate-200'
                    }`}
                  >
                    <div className="h-11 w-11 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden shrink-0">
                      {file.type.startsWith('image/') ? (
                        <img
                          src={`/api/vault/preview?fileId=${file.id}`}
                          alt={displayName}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        renderIcon(file.type || '')
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate" title={displayName}>
                        {displayName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono">
                        {formatSize(file.size)}
                      </p>
                    </div>
                    <div
                      className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      {isSelected && <Check size={13} />}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
          <span className="text-xs text-[var(--text-secondary)]">
            {selectedIds.size} {selectedIds.size === 1 ? 'item' : 'items'} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="min-h-10 px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[#232c3d] text-slate-200 text-xs sm:text-sm font-medium transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={selectedIds.size === 0 || importing}
              className="min-h-10 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {importing ? (
                <><Loader2 size={15} className="animate-spin" /> Copying...</>
              ) : (
                <><FolderInput size={15} /> Copy to Shared Vault</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
