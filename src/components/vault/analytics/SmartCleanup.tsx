'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import { Trash2, AlertTriangle, Files, Clock, HardDrive, Loader2, CheckSquare, Square, Check, RefreshCw } from 'lucide-react'
import ConfirmModal from '@/components/ui/ConfirmModal'

interface SmartCleanupProps {
  currentUser: { id: string; email: string }
  vaultId: string
  onCleanupComplete: () => void
}

export default function SmartCleanup({ currentUser, vaultId, onCleanupComplete }: SmartCleanupProps) {
  const [activeTab, setActiveTab] = useState<'duplicates' | 'stale' | 'large'>('duplicates')
  const [loading, setLoading] = useState(true)
  const [purging, setPurging] = useState(false)
  const [supabase] = useState(() => createClient())

  const [duplicates, setDuplicates] = useState<any[]>([])
  const [staleFiles, setStaleFiles] = useState<any[]>([])
  const [largeFiles, setLargeFiles] = useState<any[]>([])
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false)

  useEffect(() => {
    fetchCandidates()
  }, [vaultId, activeTab])

  async function fetchCandidates() {
    setLoading(true)
    try {
      if (activeTab === 'duplicates') {
        const { data, error } = await supabase
          .from('v_duplicate_files')
          .select('*')
          .eq('vault_id', vaultId)

        if (error) throw error
        setDuplicates(data || [])
      } else if (activeTab === 'stale') {
        const { data, error } = await supabase
          .from('v_stale_files')
          .select('*')
          .eq('vault_id', vaultId)

        if (error) throw error
        setStaleFiles(data || [])
      } else if (activeTab === 'large') {
        // Large files defined as >50MB (52,428,800 bytes)
        const { data, error } = await supabase
          .from('vault_files')
          .select('*')
          .eq('vault_id', vaultId)
          .gt('size', 52428800)
          .order('size', { ascending: false })
          .limit(50)

        if (error) throw error
        setLargeFiles(data || [])
      }
      setSelectedIds({})
    } catch (err: any) {
      console.error('Error fetching cleanup candidates:', err)
      toast.error('Failed to load cleanup candidates')
    } finally {
      setLoading(false)
    }
  }

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }))
  }

  const selectAll = (filesList: any[]) => {
    const nextSelected: Record<string, boolean> = {}
    filesList.forEach(f => {
      nextSelected[f.id] = true
    })
    setSelectedIds(nextSelected)
  }

  const selectNone = () => {
    setSelectedIds({})
  }

  // Pre-select all duplicates except the first uploaded one in each group
  const selectDuplicatePurges = () => {
    const nextSelected: Record<string, boolean> = {}
    duplicates.forEach(group => {
      // In PostgreSQL view: file_ids array aggregates IDs of duplicate files
      // Keep the first (oldest, at index 0) and flag others for deletion
      if (group.file_ids && group.file_ids.length > 1) {
        group.file_ids.slice(1).forEach((id: string) => {
          nextSelected[id] = true
        })
      }
    })
    setSelectedIds(nextSelected)
    toast.success('Selected duplicate replicas for quick cleanup!')
  }

  const handleBatchDelete = () => {
    const idsToPurge = Object.keys(selectedIds).filter(id => selectedIds[id])
    if (idsToPurge.length === 0) return
    setConfirmPurgeOpen(true)
  }

  const executeBatchDelete = async () => {
    const idsToPurge = Object.keys(selectedIds).filter(id => selectedIds[id])
    if (idsToPurge.length === 0) return

    setConfirmPurgeOpen(false)
    setPurging(true)
    const toastId = toast.loading(`Purging ${idsToPurge.length} files from Vault...`)

    try {
      const res = await fetch('/api/vault/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: idsToPurge })
      })

      const result = await res.json()
      if (res.ok && result.success) {
        toast.success(`Successfully reclaimed ${formatSize(result.reclaimedBytes)}!`, { id: toastId })
        fetchCandidates()
        onCleanupComplete()
      } else {
        toast.error(result.error || 'Failed to delete files', { id: toastId })
      }
    } catch (err: any) {
      toast.error(err.message || 'Error occurred during cleanup', { id: toastId })
    } finally {
      setPurging(false)
    }
  }

  const getSelectedCount = () => {
    return Object.values(selectedIds).filter(Boolean).length
  }

  const getSelectedSize = (filesList: any[]) => {
    return filesList
      .filter(f => selectedIds[f.id])
      .reduce((sum, f) => sum + Number(f.size), 0)
  }

  const getDuplicateSelectedSize = () => {
    let size = 0
    duplicates.forEach(group => {
      if (group.file_ids) {
        group.file_ids.forEach((id: string, idx: number) => {
          if (selectedIds[id]) {
            size += Number(group.file_sizes[idx] || 0)
          }
        })
      }
    })
    return size
  }

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Trash2 className="text-red-400 shrink-0" size={18} />
            Smart Clean-up Toolkit
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Reclaim storage by removing duplicate assets, giant files, or long-dormant objects.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {getSelectedCount() > 0 && (
            <button
              onClick={handleBatchDelete}
              disabled={purging}
              className="min-h-10 px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {purging ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Trash2 size={14} />
              )}
              Delete Selected ({getSelectedCount()})
            </button>
          )}
          <button
            onClick={fetchCandidates}
            aria-label="Refresh cleanup candidates"
            className="min-h-10 min-w-10 flex items-center justify-center bg-[var(--bg-elevated)] hover:bg-[#232c3d] border border-[var(--border-subtle)] text-slate-400 hover:text-white rounded-xl transition-colors"
            title="Refresh candidates"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 bg-[var(--bg-canvas)] p-1 rounded-xl border border-[var(--border-subtle)] overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('duplicates')}
          className={`min-h-9 flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
            activeTab === 'duplicates'
              ? 'bg-[var(--bg-elevated)] text-white border border-[var(--border-strong)]'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Files size={14} /> Duplicates
        </button>
        <button
          onClick={() => setActiveTab('stale')}
          className={`min-h-9 flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
            activeTab === 'stale'
              ? 'bg-[var(--bg-elevated)] text-white border border-[var(--border-strong)]'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <Clock size={14} /> Stale (&gt;90d)
        </button>
        <button
          onClick={() => setActiveTab('large')}
          className={`min-h-9 flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
            activeTab === 'large'
              ? 'bg-[var(--bg-elevated)] text-white border border-[var(--border-strong)]'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          <HardDrive size={14} /> Large (&gt;50MB)
        </button>
      </div>

      {/* List Container */}
      <div className="overflow-y-auto max-h-96 pr-1 custom-scrollbar">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="animate-spin text-blue-500" size={30} />
          </div>
        ) : (
          <>
            {activeTab === 'duplicates' && (
              <div className="space-y-4">
                {duplicates.length > 0 && (
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
                    <button
                      onClick={selectDuplicatePurges}
                      className="text-blue-400 hover:text-blue-300 font-medium transition-colors"
                    >
                      Select duplicate copies
                    </button>
                    {getSelectedCount() > 0 && (
                      <span className="text-[var(--text-secondary)] font-medium">
                        Reclaiming {formatSize(getDuplicateSelectedSize())}
                      </span>
                    )}
                  </div>
                )}

                {duplicates.length === 0 ? (
                  <div className="text-center py-12 text-[var(--text-muted)] text-xs">
                    No duplicate files found in your vault.
                  </div>
                ) : (
                  duplicates.map((group, idx) => (
                    <div key={idx} className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-3.5 space-y-2.5">
                      <div className="flex justify-between items-center gap-2 border-b border-[var(--border-subtle)] pb-2 min-w-0">
                        <span className="text-xs font-semibold text-white truncate min-w-0 flex-1" title={group.file_names[0]}>
                          {group.file_names[0]}
                        </span>
                        <span className="shrink-0 text-[10px] text-amber-400 font-medium bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded flex items-center gap-1">
                          <AlertTriangle size={10} /> {group.duplicate_count} copies
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {group.file_ids.map((id: string, fileIdx: number) => {
                          const isSelected = !!selectedIds[id]
                          return (
                            <div
                              key={id}
                              role="checkbox"
                              aria-checked={isSelected}
                              tabIndex={0}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSelect(id); } }}
                              onClick={() => toggleSelect(id)}
                              className={`flex items-center justify-between gap-3 p-2 rounded-lg cursor-pointer transition-colors text-xs border ${
                                isSelected
                                  ? 'bg-red-950/20 border-red-500/30 text-white'
                                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-transparent text-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                {isSelected ? (
                                  <CheckSquare size={14} className="text-red-400 shrink-0" />
                                ) : (
                                  <Square size={14} className="text-slate-500 shrink-0" />
                                )}
                                <span className="truncate">{group.file_urls[fileIdx].split('/').pop()}</span>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                                  {formatSize(group.file_sizes[fileIdx])}
                                </span>
                                <span className="text-[10px] text-[var(--text-muted)]">
                                  {fileIdx === 0 ? 'Original' : `Copy ${fileIdx}`}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'stale' && (
              <div className="space-y-2">
                {staleFiles.length > 0 && (
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs mb-3">
                    <div className="flex gap-2">
                      <button onClick={() => selectAll(staleFiles)} className="text-slate-400 hover:text-white transition">Select All</button>
                      <span className="text-slate-700">|</span>
                      <button onClick={selectNone} className="text-slate-400 hover:text-white transition">Select None</button>
                    </div>
                    {getSelectedCount() > 0 && (
                      <span className="text-[var(--text-secondary)] font-medium">
                        Reclaiming {formatSize(getSelectedSize(staleFiles))}
                      </span>
                    )}
                  </div>
                )}

                {staleFiles.length === 0 ? (
                  <div className="text-center py-12 text-[var(--text-muted)] text-xs">
                    All vault files have been active or accessed within the last 90 days.
                  </div>
                ) : (
                  staleFiles.map(file => {
                    const isSelected = !!selectedIds[file.id]
                    return (
                      <div
                        key={file.id}
                        role="checkbox"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSelect(file.id); } }}
                        onClick={() => toggleSelect(file.id)}
                        className={`flex items-center justify-between gap-3 p-3 bg-[var(--bg-canvas)] border rounded-xl cursor-pointer transition-colors text-xs ${
                          isSelected
                            ? 'bg-red-950/20 border-red-500/30 text-white'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isSelected ? (
                            <CheckSquare size={14} className="text-red-400 shrink-0" />
                          ) : (
                            <Square size={14} className="text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">{file.file_name}</span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[10px]">
                          <span className="text-[var(--text-secondary)]">{formatSize(file.size)}</span>
                          <span className="text-amber-400">Untouched {Math.floor(file.dormant_duration.days || 90)}d</span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            )}

            {activeTab === 'large' && (
              <div className="space-y-2">
                {largeFiles.length > 0 && (
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs mb-3">
                    <div className="flex gap-2">
                      <button onClick={() => selectAll(largeFiles)} className="text-slate-400 hover:text-white transition">Select All</button>
                      <span className="text-slate-700">|</span>
                      <button onClick={selectNone} className="text-slate-400 hover:text-white transition">Select None</button>
                    </div>
                    {getSelectedCount() > 0 && (
                      <span className="text-[var(--text-secondary)] font-medium">
                        Reclaiming {formatSize(getSelectedSize(largeFiles))}
                      </span>
                    )}
                  </div>
                )}

                {largeFiles.length === 0 ? (
                  <div className="text-center py-12 text-[var(--text-muted)] text-xs">
                    No individual files greater than 50MB detected.
                  </div>
                ) : (
                  largeFiles.map(file => {
                    const isSelected = !!selectedIds[file.id]
                    return (
                      <div
                        key={file.id}
                        role="checkbox"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSelect(file.id); } }}
                        onClick={() => toggleSelect(file.id)}
                        className={`flex items-center justify-between gap-3 p-3 bg-[var(--bg-canvas)] border rounded-xl cursor-pointer transition-colors text-xs ${
                          isSelected
                            ? 'bg-red-950/20 border-red-500/30 text-white'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isSelected ? (
                            <CheckSquare size={14} className="text-red-400 shrink-0" />
                          ) : (
                            <Square size={14} className="text-slate-500 shrink-0" />
                          )}
                          <span className="truncate">{file.file_name || file.file_url.split('/').pop()}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 font-mono text-[10px]">
                          <span className="text-red-400 font-semibold">{formatSize(file.size)}</span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmModal
        open={confirmPurgeOpen}
        title="Permanently delete selected files?"
        description={`This will permanently purge ${getSelectedCount()} selected file(s) from your Vault storage.`}
        confirmLabel="Purge Files"
        loading={purging}
        onConfirm={executeBatchDelete}
        onCancel={() => setConfirmPurgeOpen(false)}
      />
    </div>
  )
}
