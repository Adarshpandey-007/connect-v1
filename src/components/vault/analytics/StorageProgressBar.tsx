'use client'

import { useEffect, useState } from 'react'

interface StorageProgressBarProps {
  usedBytes: number
  quotaBytes: number
}

export default function StorageProgressBar({ usedBytes, quotaBytes }: StorageProgressBarProps) {
  const [width, setWidth] = useState(0)
  const percent = Math.min((usedBytes / quotaBytes) * 100, 100)
  
  useEffect(() => {
    const timer = setTimeout(() => setWidth(percent), 100)
    return () => clearTimeout(timer)
  }, [percent])

  const getBarColor = () => {
    if (percent > 90) return 'bg-red-500 shadow-red-500/30'
    if (percent > 70) return 'bg-amber-500 shadow-amber-500/30'
    return 'bg-blue-500 shadow-blue-500/30'
  }

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  return (
    <div className="w-full">
      <div className="flex justify-between items-center mb-2">
        <span className="text-sm text-gray-300 font-medium">
          {formatBytes(usedBytes)} used
        </span>
        <span className="text-sm text-gray-500">
          of {formatBytes(quotaBytes)}
        </span>
      </div>
      <div className="h-3 bg-[#21262d] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-1000 ease-out shadow-lg ${getBarColor()}`}
          style={{ width: `${width}%` }}
        />
      </div>
      {percent > 90 && (
        <p className="text-xs text-red-400 mt-2 flex items-center gap-1">
          ⚠️ Storage nearly full — consider running Smart Clean-up
        </p>
      )}
    </div>
  )
}
