import { useState, useEffect } from 'react'
import { api, type HeatmapPoint, type MovePoint, type ScrollPoint, type PageInfo, type HeatmapType } from '../api'
import { HeatmapCanvas } from './HeatmapCanvas'
import { getDateRange } from '../utils'
import { Button, Select, SelectTrigger, SelectContent, SelectItem, SelectValue, Input } from '@vinson/vdesign'
import { RefreshCw } from 'lucide-react'

interface PageHeatmapData {
  page: PageInfo
  heatmapData: HeatmapPoint[] | MovePoint[] | ScrollPoint[]
  viewportWidth: number
  viewportHeight: number
  pageScreenshot: string | null
  screenshotViewportWidth: number
  screenshotViewportHeight: number
  fullPageHeight: number
  loading: boolean
  error: string | null
}

interface HeatmapViewProps {
  appId: string
  dateRange: number
}

export function HeatmapView({ appId, dateRange }: HeatmapViewProps) {
  const [pagesData, setPagesData] = useState<PageHeatmapData[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 热力图参数
  const [opacity, setOpacity] = useState(0.6)
  const [radius, setRadius] = useState(30)
  const [deviceType, setDeviceType] = useState<string>('')
  const [userRole, setUserRole] = useState<string>('')
  const [heatmapType, setHeatmapType] = useState<HeatmapType>('click')

  // 加载所有页面的数据
  const loadAllPagesData = async () => {
    setLoading(true)
    setError(null)
    try {
      const { start, end } = getDateRange(dateRange)

      // 获取页面列表
      const pages = await api.getPages({ appId })
      if (pages.length === 0) {
        setPagesData([])
        return
      }

      // 初始化页面数据状态
      setPagesData(
        pages.map((page) => ({
          page,
          heatmapData: [],
          viewportWidth: 1920,
          viewportHeight: 1080,
          pageScreenshot: null,
          screenshotViewportWidth: 1920,
          screenshotViewportHeight: 1080,
          fullPageHeight: 0,
          loading: true,
          error: null,
        }))
      )

      // 并行加载每个页面的数据
      const results = await Promise.allSettled(
        pages.map(async (pageInfo) => {
          const [heatmapResult, screenshotResult] = await Promise.allSettled([
            api.getHeatmap({
              appId,
              page: pageInfo.page,
              start,
              end,
              deviceType: deviceType || undefined,
              userRole: userRole || undefined,
              type: heatmapType,
            }),
            api.getPageScreenshot({ appId, page: pageInfo.page }),
          ])

          let viewportWidth = 1920
          let viewportHeight = 1080
          let heatmapData: HeatmapPoint[] | MovePoint[] | ScrollPoint[] = []
          let pageScreenshot: string | null = null
          let screenshotViewportWidth = 1920
          let screenshotViewportHeight = 1080
          let fullPageHeight = 0
          let error: string | null = null

          if (heatmapResult.status === 'fulfilled') {
            const points = Array.isArray(heatmapResult.value)
              ? heatmapResult.value
              : heatmapResult.value?.data ?? []
            heatmapData = points

            // 从数据推断视口尺寸（取众数，scroll 点没有 viewport_width，跳过）
            if (points.length > 0 && heatmapType !== 'scroll') {
              const clickMovePoints = points as Array<HeatmapPoint | MovePoint>
              const viewportCounts = new Map<string, number>()
              for (const p of clickMovePoints) {
                if (!p.viewport_width) continue
                const key = `${p.viewport_width}x${p.viewport_height}`
                viewportCounts.set(key, (viewportCounts.get(key) || 0) + 1)
              }
              let maxCount = 0
              let mostCommon = '1920x1080'
              viewportCounts.forEach((count, key) => {
                if (count > maxCount) {
                  maxCount = count
                  mostCommon = key
                }
              })
              const [w, h] = mostCommon.split('x').map(Number)
              viewportWidth = w || 1920
              viewportHeight = h || 1080
            }
          } else {
            error = '加载热力图数据失败'
          }

          if (screenshotResult.status === 'fulfilled' && screenshotResult.value) {
            pageScreenshot = screenshotResult.value.screenshot
            fullPageHeight = screenshotResult.value.fullPageHeight || 0
            // 提取截图时的视口尺寸，用于对齐
            screenshotViewportWidth = screenshotResult.value.viewportWidth || 1920
            screenshotViewportHeight = screenshotResult.value.viewportHeight || 1080
          }

          return {
            page: pageInfo,
            heatmapData,
            viewportWidth,
            viewportHeight,
            pageScreenshot,
            screenshotViewportWidth,
            screenshotViewportHeight,
            fullPageHeight,
            loading: false,
            error,
          }
        })
      )

      setPagesData(
        results.map((result) =>
          result.status === 'fulfilled'
            ? result.value
            : {
                page: { page: '', clicks: 0, users: 0, firstSeen: 0, lastSeen: 0 } as PageInfo,
                heatmapData: [],
                viewportWidth: 1920,
                viewportHeight: 1080,
                pageScreenshot: null,
                screenshotViewportWidth: 1920,
                screenshotViewportHeight: 1080,
                fullPageHeight: 0,
                loading: false,
                error: '加载失败',
              }
        )
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }

  // 初始加载（类型切换也触发重新加载）
  useEffect(() => {
    loadAllPagesData()
  }, [appId, dateRange, deviceType, userRole, heatmapType])

  return (
    <div className="space-y-4">
      {/* 热图类型切换 */}
      <div className="flex gap-1 bg-neutral-1 rounded-lg p-1 w-fit border border-border">
        {(['click', 'move', 'scroll'] as HeatmapType[]).map((t) => (
          <button
            key={t}
            onClick={() => setHeatmapType(t)}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              heatmapType === t
                ? 'bg-white-100 text-text shadow-sm border border-border'
                : 'text-text-tertiary hover:text-text-secondary'
            }`}
          >
            {t === 'click' ? 'Click Map' : t === 'move' ? 'Move Map' : 'Scroll Map'}
          </button>
        ))}
      </div>

      {/* 筛选栏 */}
      <div className="p-4 bg-white-100 rounded-lg border border-border">
        <div className="flex flex-wrap items-end gap-3">
          {/* 设备类型 */}
          <div className="w-32">
            <label className="block text-xs text-text-tertiary mb-1">设备类型</label>
            <Select value={deviceType || 'all'} onValueChange={(v) => setDeviceType(v === 'all' ? '' : v)} size="base">
              <SelectTrigger className="w-full">
                <SelectValue placeholder="全部" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value="desktop">桌面</SelectItem>
                <SelectItem value="mobile">移动端</SelectItem>
                <SelectItem value="tablet">平板</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* 用户角色 */}
          <div className="w-32">
            <label className="block text-xs text-text-tertiary mb-1">用户角色</label>
            <Input
              size="base"
              value={userRole}
              onChange={(e) => setUserRole(e.target.value)}
              placeholder="输入角色"
            />
          </div>

          {/* 透明度 */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-text-tertiary">透明度:</label>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.1"
              value={opacity}
              onChange={(e) => setOpacity(parseFloat(e.target.value))}
              className="w-20"
            />
            <span className="text-xs text-text-secondary">{opacity.toFixed(1)}</span>
          </div>

          {/* 半径 */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-text-tertiary">半径:</label>
            <input
              type="range"
              min="10"
              max="100"
              step="5"
              value={radius}
              onChange={(e) => setRadius(parseInt(e.target.value))}
              className="w-20"
            />
            <span className="text-xs text-text-secondary">{radius}px</span>
          </div>

          {/* 刷新按钮 */}
          <Button
            variant="outline"
            size="base"
            onClick={loadAllPagesData}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            刷新
          </Button>
        </div>
      </div>

      {/* 全局错误 */}
      {error && (
        <div className="p-3 bg-error-1 border border-error-5 text-error-5 rounded-lg">
          {error}
        </div>
      )}

      {/* 全局加载 */}
      {loading && pagesData.length === 0 ? (
        <div className="flex items-center justify-center h-64 bg-white-100 rounded-lg border border-border">
          <div className="text-text-tertiary">加载中...</div>
        </div>
      ) : pagesData.length === 0 ? (
        <div className="flex items-center justify-center h-64 bg-white-100 rounded-lg border border-border">
          <p className="text-text-tertiary">暂无页面数据</p>
        </div>
      ) : (
        /* 所有页面纵向平铺展示 */
        pagesData.map((pd) => (
          <div key={pd.page.page} className="space-y-0">
            {/* 页面标题栏 */}
            <div className="p-3 bg-white-100 rounded-t-lg border border-border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-text">{pd.page.page}</span>
                <span className="text-xs text-text-tertiary">({pd.page.clicks} 次点击)</span>
              </div>
              {pd.loading && (
                <span className="text-xs text-text-tertiary">加载中...</span>
              )}
            </div>

            {/* 页面错误 */}
            {pd.error && (
              <div className="p-3 bg-error-1 border border-error-5 text-error-5">
                {pd.error}
              </div>
            )}

            {/* 页面热力图 */}
            {pd.loading ? (
              <div className="flex items-center justify-center h-32 bg-white-100 rounded-b-lg border border-t-0 border-border">
                <div className="text-text-tertiary text-sm">加载中...</div>
              </div>
            ) : (
              <div className="rounded-b-lg overflow-hidden border border-t-0 border-border">
                <HeatmapCanvas
                  data={pd.heatmapData}
                  heatmapType={heatmapType}
                  viewportWidth={pd.viewportWidth}
                  viewportHeight={pd.viewportHeight}
                  opacity={opacity}
                  radius={radius}
                  pageScreenshot={pd.pageScreenshot}
                  fullPageHeight={pd.fullPageHeight}
                  screenshotViewportWidth={pd.screenshotViewportWidth}
                  screenshotViewportHeight={pd.screenshotViewportHeight}
                />
              </div>
            )}
          </div>
        ))
      )}
    </div>
  )
}