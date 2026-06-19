import { useRef, useEffect } from 'react'

interface Point {
  x: number
  y: number
  viewport_width: number
  viewport_height: number
}

interface ElementPositionPreviewProps {
  points: Point[]
  width?: number
  height?: number
}

export function ElementPositionPreview({
  points,
  width = 80,
  height = 50,
}: ElementPositionPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || points.length === 0) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // 清空画布
    ctx.clearRect(0, 0, width, height)

    // 绘制背景（浅灰色）
    ctx.fillStyle = '#f3f4f6'
    ctx.fillRect(0, 0, width, height)

    // 绘制边框
    ctx.strokeStyle = '#e5e7eb'
    ctx.lineWidth = 1
    ctx.strokeRect(0, 0, width, height)

    // 找到最常见的视口尺寸
    const viewportCounts = new Map<string, number>()
    for (const p of points) {
      const key = `${p.viewport_width}x${p.viewport_height}`
      viewportCounts.set(key, (viewportCounts.get(key) || 0) + 1)
    }
    let maxViewport = '1920x1080'
    let maxCount = 0
    viewportCounts.forEach((count, key) => {
      if (count > maxCount) {
        maxCount = count
        maxViewport = key
      }
    })
    const [vw, vh] = maxViewport.split('x').map(Number)

    // 计算缩放比例
    const scaleX = width / (vw || 1920)
    const scaleY = height / (vh || 1080)

    // 绘制点击点
    ctx.fillStyle = 'rgba(8, 136, 255, 0.6)'
    for (const p of points) {
      const px = Math.min(width - 2, Math.max(2, p.x * scaleX))
      const py = Math.min(height - 2, Math.max(2, p.y * scaleY))
      ctx.beginPath()
      ctx.arc(px, py, 2, 0, Math.PI * 2)
      ctx.fill()
    }
  }, [points, width, height])

  if (points.length === 0) {
    return (
      <div
        style={{ width, height }}
        className="bg-neutral-1 rounded flex items-center justify-center"
      >
        <span className="text-xs text-text-tertiary">-</span>
      </div>
    )
  }

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="rounded"
      style={{ width, height }}
    />
  )
}