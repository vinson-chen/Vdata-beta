import { useRef, useEffect, useState } from 'react'
import type { HeatmapPoint, MovePoint, ScrollPoint, HeatmapType } from '../api'

interface HeatmapCanvasProps {
  data: HeatmapPoint[] | MovePoint[] | ScrollPoint[]
  heatmapType?: HeatmapType
  viewportWidth: number
  viewportHeight: number
  opacity: number
  radius: number
  pageScreenshot?: string | null
  fullPageHeight?: number
  screenshotViewportWidth?: number
  screenshotViewportHeight?: number
}

/**
 * 将 0-1 强度值映射为热图颜色 (蓝→青→绿→黄→红)
 */
function heatColor(t: number, opacity: number): string {
  let r, g, b
  if (t < 0.25) {
    const s = t / 0.25
    r = 0; g = Math.floor(s * 180); b = Math.floor(200 + s * 55)
  } else if (t < 0.5) {
    const s = (t - 0.25) / 0.25
    r = 0; g = Math.floor(180 + s * 75); b = Math.floor(255 - s * 255)
  } else if (t < 0.75) {
    const s = (t - 0.5) / 0.25
    r = Math.floor(s * 255); g = 255; b = 0
  } else {
    const s = (t - 0.75) / 0.25
    r = 255; g = Math.floor(255 - s * 255); b = 0
  }
  return `rgba(${r},${g},${b},${opacity})`
}

export function HeatmapCanvas({
  data = [],
  heatmapType = 'click',
  viewportWidth,
  viewportHeight,
  opacity,
  radius,
  pageScreenshot,
  fullPageHeight,
  screenshotViewportWidth,
  screenshotViewportHeight,
}: HeatmapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [containerWidth, setContainerWidth] = useState(800)

  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current?.parentElement) {
        setContainerWidth(canvasRef.current.parentElement.clientWidth)
      }
    }
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const referenceWidth = screenshotViewportWidth || viewportWidth
  const referenceHeight = screenshotViewportHeight || viewportHeight
  const baseHeight = fullPageHeight && fullPageHeight > 0 ? fullPageHeight : referenceHeight
  const scale = containerWidth / referenceWidth
  const canvasHeight = baseHeight * scale

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    // ── Click / Move 热力图（密度网格 + 径向渐变）────────────────────────
    const drawDensityHeatmap = () => {
      if (data.length === 0) return

      const points = (data as Array<HeatmapPoint | MovePoint>).map((p) => {
        const pointScale = referenceWidth / p.viewport_width
        return {
          x: p.x * pointScale * scale,
          y: (p.y + (p.scroll_y || 0)) * pointScale * scale,
        }
      })

      const gridSize = Math.max(radius, 10)
      const gridX = Math.ceil(canvas.width / gridSize)
      const gridY = Math.ceil(canvas.height / gridSize)
      const grid = new Array(gridX * gridY).fill(0)

      for (const pt of points) {
        const gx = Math.floor(pt.x / gridSize)
        const gy = Math.floor(pt.y / gridSize)
        if (gx >= 0 && gx < gridX && gy >= 0 && gy < gridY) {
          grid[gy * gridX + gx]++
        }
      }

      const maxDensity = Math.max(...grid, 1)

      for (let gy = 0; gy < gridY; gy++) {
        for (let gx = 0; gx < gridX; gx++) {
          const density = grid[gy * gridX + gx]
          if (density === 0) continue

          const intensity = density / maxDensity
          const cx = gx * gridSize + gridSize / 2
          const cy = gy * gridSize + gridSize / 2
          const r = radius * scale

          // Click / Move 统一使用多色热力色阶
          const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
          gradient.addColorStop(0, heatColor(intensity, opacity))
          gradient.addColorStop(0.5, heatColor(intensity * 0.6, opacity * 0.5))
          gradient.addColorStop(1, heatColor(intensity * 0.2, 0))
          ctx.fillStyle = gradient

          ctx.beginPath()
          ctx.arc(cx, cy, r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }

    // ── Scroll Map（纵向色带 + 百分比标注）──────────────────────────────
    const drawScrollMap = () => {
      if (data.length === 0) return

      const scrollData = data as ScrollPoint[]

      // 按深度区间（每 5%）统计到达次数
      const BUCKET = 5
      const bucketCount = 100 / BUCKET
      const buckets = new Array(bucketCount).fill(0)

      for (const pt of scrollData) {
        const idx = Math.min(Math.floor((pt.max_depth ?? pt.scroll_depth) / BUCKET), bucketCount - 1)
        for (let i = 0; i <= idx; i++) {
          buckets[i]++
        }
      }

      const maxBucket = Math.max(...buckets, 1)
      const bandH = canvas.height / bucketCount

      for (let i = 0; i < bucketCount; i++) {
        const intensity = buckets[i] / maxBucket
        // 顶部热（红），底部冷（蓝）
        const t = 1 - i / (bucketCount - 1)
        const color = heatColor(t * intensity, opacity * 0.7)

        ctx.fillStyle = color
        ctx.fillRect(0, i * bandH, canvas.width, bandH + 1)

        // 每隔 20% 标注一下
        if (i % (20 / BUCKET) === 0) {
          const depthLabel = `${i * BUCKET}%`
          const pct = Math.round((buckets[i] / (scrollData.length || 1)) * 100)
          ctx.fillStyle = 'rgba(0,0,0,0.55)'
          ctx.font = '12px sans-serif'
          ctx.fillText(`${depthLabel}  ${pct}% users`, 12, i * bandH + 16)
        }
      }
    }

    const doRender = () => {
      if (heatmapType === 'scroll') {
        drawScrollMap()
      } else {
        drawDensityHeatmap()
      }
    }

    if (pageScreenshot) {
      const img = new Image()
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        doRender()
      }
      img.src = `data:image/jpeg;base64,${pageScreenshot}`
    } else {
      doRender()
    }
  }, [data, heatmapType, scale, opacity, radius, canvasHeight, containerWidth, pageScreenshot, referenceWidth])

  const dataLength = data.length
  if (dataLength === 0 && !pageScreenshot) {
    return (
      <div className="flex items-center justify-center h-64 bg-white-100 rounded-lg border border-border">
        <p className="text-text-tertiary">暂无数据</p>
      </div>
    )
  }

  const typeLabel = heatmapType === 'move' ? '移动点' : heatmapType === 'scroll' ? '滚动点' : '点击数'

  return (
    <div className="bg-white-100 rounded-lg border border-border overflow-hidden">
      <div className="p-3 bg-neutral-1 border-b border-border text-xs text-text-tertiary">
        视口尺寸: {viewportWidth} x {viewportHeight}
        {screenshotViewportWidth && ` | 截图视口: ${screenshotViewportWidth} x ${screenshotViewportHeight}`}
        {fullPageHeight && fullPageHeight > 0 && ` | 页面高度: ${fullPageHeight}`}
        {' | '}{typeLabel}: {dataLength}
        {pageScreenshot && ' | ✅ 整页截图'}
      </div>
      <div className="overflow-auto" style={{ maxHeight: '70vh' }}>
        <canvas
          ref={canvasRef}
          width={containerWidth}
          height={canvasHeight}
          className="block"
          style={{ width: containerWidth, height: canvasHeight }}
        />
      </div>
    </div>
  )
}
