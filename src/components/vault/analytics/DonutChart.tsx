'use client'

import { useEffect, useState } from 'react'

interface DonutSegment {
  category: string
  bytes: number
  color: string
}

interface DonutChartProps {
  segments: DonutSegment[]
  totalBytes: number
  size?: number       // SVG viewport size (px)
  strokeWidth?: number // Ring thickness (px)
}

const CATEGORY_COLORS: Record<string, string> = {
  Photos:    '#3B82F6', // blue-500
  Videos:    '#8B5CF6', // violet-500
  Documents: '#10B981', // emerald-500
  Other:     '#6B7280', // gray-500
}

export default function DonutChart({
  segments,
  totalBytes,
  size = 200,
  strokeWidth = 24,
}: DonutChartProps) {
  const [animated, setAnimated] = useState(false)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const center = size / 2

  // Trigger entrance animation after mount
  useEffect(() => {
    const timer = setTimeout(() => setAnimated(true), 50)
    return () => clearTimeout(timer)
  }, [])

  // Compute cumulative offsets
  let cumulativePercent = 0
  const arcs = segments
    .filter(s => s.bytes > 0)
    .map(segment => {
      const percent = totalBytes > 0 ? segment.bytes / totalBytes : 0
      const dashLength = circumference * percent
      const dashGap = circumference - dashLength
      // Rotate so segments start from 12 o'clock (-90°), then offset by cumulative
      const rotation = -90 + cumulativePercent * 360
      cumulativePercent += percent

      return {
        ...segment,
        percent,
        dashArray: `${dashLength} ${dashGap}`,
        rotation,
        color: CATEGORY_COLORS[segment.category] || '#6B7280',
      }
    })

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
  }

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="transform"
      >
        {/* Background ring */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="#21262d"
          strokeWidth={strokeWidth}
        />

        {/* Animated segments */}
        {arcs.map((arc, i) => (
          <circle
            key={arc.category}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth={strokeWidth}
            strokeDasharray={animated ? arc.dashArray : `0 ${circumference}`}
            strokeDashoffset="0"
            strokeLinecap="round"
            transform={`rotate(${arc.rotation} ${center} ${center})`}
            className="transition-all duration-1000 ease-out"
            style={{
              transitionDelay: `${i * 150}ms`,
              filter: `drop-shadow(0 0 6px ${arc.color}40)`,
            }}
          />
        ))}
      </svg>

      {/* Center label */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-white">
          {formatBytes(totalBytes)}
        </span>
        <span className="text-xs text-gray-400">Total Used</span>
      </div>
    </div>
  )
}
