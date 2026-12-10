'use client'

import { useEffect, useState } from 'react'

interface StorageProgressBarProps {
  usedBytes: number
  quotaBytes: number
}

export default function StorageProgressBar({ usedBytes, quotaBytes }: StorageProgressBarProps) {
  const [width, setWidth] = useState(0)
  const isUnlimited = !Number.isFinite(quotaBytes) || quotaBytes <= 0
  const percent = isUnlimited ? 100 : Math.min((usedBytes / quotaBytes) * 100, 100)

  useEffect(() => {
    const timer = setTimeout(() => setWidth(percent), 100)
    return () => clearTimeout(timer)
  }, [percent])

  const getBarColor = () => {
    if (isUnlimited) return 'bg-emerald-500'
    if (percent > 90) return 'bg-red-500'
    if (percent > 70) return 'bg-amber-500'
    return 'bg-blue-500'
  }

  const formatBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes)) return 'Unlimited'
    if (bytes <= 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1)
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  return (
    <div className="w-full">
      <div className="flex justify-between items-center gap-2 mb-2">
        <span className="text-sm text-[var(--text-primary)] font-medium truncate">
          {formatBytes(usedBytes)} used
        </span>
        <span className="text-xs sm:text-sm text-[var(--text-secondary)] shrink-0">
          {isUnlimited ? 'Unlimited (BYOS)' : `of ${formatBytes(quotaBytes)}`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Storage quota usage"
        aria-valuenow={isUnlimited ? 0 : Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${getBarColor()}`}
          style={{ width: `${width}%` }}
        />
      </div>
      {!isUnlimited && percent > 90 && (
        <p className="text-xs text-red-400 mt-2">
          Storage nearly full — consider running Smart Clean-up.
        </p>
      )}
    </div>
  )
}
