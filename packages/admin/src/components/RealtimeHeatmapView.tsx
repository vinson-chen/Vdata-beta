import { useRef, useEffect, useState, useCallback } from 'react'
import { Button, Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@vinson/vdesign'
import { Zap, RefreshCcw } from 'lucide-react'

// ── appId → 基础 URL 映射（用于动态拼接页面路径）────────────
const APP_BASE_URL_MAP: Record<string, string> = {
  'vdesign-demo': 'http://localhost:5173',
  'test-demo': 'http://localhost:3002',
  'test': 'http://localhost:3002',
  'test-frozen-table': 'http://localhost:3002',
  'test-simple': 'http://localhost:3002',
}

// 默认页面路径（可选）
const APP_DEFAULT_PATH_MAP: Record<string, string> = {
  'vdesign-demo': '/vdesign/#/table',
  'test-demo': '/demo.html',
  'test': '/demo.html',
  'test-frozen-table': '/test-frozen-table.html',
  'test-simple': '/test-simple-heatmap.html',
}

// ⭐ 每个应用的可用页面列表（预定义）
const APP_PAGES_MAP: Record<string, string[]> = {
  'vdesign-demo': ['/vdesign/#/table', '/vdesign/#/form', '/vdesign/#/dashboard'],
  'test-demo': ['/demo.html', '/test-simple-heatmap.html', '/test-frozen-table.html'],
  'test': ['/demo.html', '/test-simple-heatmap.html', '/test-frozen-table.html'],
  'test-frozen-table': ['/test-frozen-table.html'],
  'test-simple': ['/test-simple-heatmap.html'],
}

function getAppBaseUrl(appId: string): string | null {
  return APP_BASE_URL_MAP[appId] ?? null
}

function getAppDefaultPath(appId: string): string {
  return APP_DEFAULT_PATH_MAP[appId] ?? '/'
}

function getAppPages(appId: string): string[] {
  return APP_PAGES_MAP[appId] ?? []
}

function getAppUrl(appId: string, pagePath?: string): string | null {
  const baseUrl = APP_BASE_URL_MAP[appId]
  if (!baseUrl) return null

  // 如果提供了页面路径，拼接它
  if (pagePath) {
    // 处理 hash 路径的情况（如 /vdesign/#/table）
    return baseUrl + pagePath
  }

  // 否则使用默认路径
  return baseUrl + (APP_DEFAULT_PATH_MAP[appId] ?? '/')
}

// ── 热力图记录数据结构 ───────────────────────────────────
interface HeatmapRecord {
  id: string
  appId: string
  page: string
  startTime: number
  endTime: number
  name: string
  stats: {
    totalClicks: number
    totalMoves: number
  }
  regions: Array<{
    id: string
    type: 'main' | 'column' | 'row' | 'corner'
    clickData: Array<{ gridX: number; gridY: number; count: number }>
    moveData: Array<{ gridX: number; gridY: number; count: number }>
    gridSize: number
    canvasWidth: number
    canvasHeight: number
  }>
}

// ── localStorage 存储管理 ─────────────────────────────────
const STORAGE_KEY = 'vdata_heatmap_records'
const MAX_RECORDS = 50

function loadRecordsFromStorage(): HeatmapRecord[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    if (!data) return []
    return JSON.parse(data) as HeatmapRecord[]
  } catch (e) {
    console.error('[admin] 加载记录失败:', e)
    return []
  }
}

function saveRecordsToStorage(records: HeatmapRecord[]) {
  try {
    // 限制最大记录数
    const trimmed = records.slice(-MAX_RECORDS)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
    console.log('[admin] 保存记录成功，当前数量:', trimmed.length)
  } catch (e) {
    console.error('[admin] 保存记录失败:', e)
    // localStorage 可能满了，删除最旧的记录
    if (e instanceof DOMException && e.name === 'QuotaExceededError') {
      const trimmed = records.slice(-(MAX_RECORDS - 10))
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
      console.log('[admin] 清理旧记录后重新保存')
    }
  }
}

// ── postMessage 事件类型 ──────────────────────────────────
interface HeatmapMessage {
  source: string
  type: 'click' | 'move' | 'resize' | 'pagechange' | 'regions' | 'stats' | 'saveRecord'
  timestamp: number
  // regions
  regions?: Array<{
    id: string
    scrollWidth: number
    scrollHeight: number
    depth: number
  }>
  // stats
  clickCount?: number
  moveCount?: number
  // saveRecord
  record?: HeatmapRecord
  // additional fields for saveRecord
  id?: string
  appId?: string
  page?: string
  startTime?: number
  endTime?: number
  name?: string
  stats?: {
    totalClicks: number
    totalMoves: number
  }
}

interface ControlMessage {
  source: 'vdata-admin'
  action: 'start' | 'stop' | 'toggle' | 'clear' | 'setOpacity' | 'setMode' | 'redetect'
  opacity?: number
  mode?: 'click' | 'move'
  appId?: string
}

// ── Props ─────────────────────────────────────────────────
interface RealtimeHeatmapViewProps {
  appId: string
}

export function RealtimeHeatmapView({ appId }: RealtimeHeatmapViewProps) {
  // 状态
  const [currentMode, setCurrentMode] = useState<'click' | 'move' | 'hidden'>('click')
  const [opacity, setOpacity] = useState(0.6)
  const [clickCount, setClickCount] = useState(0)
  const [moveCount, setMoveCount] = useState(0)
  const [_isConnected, setIsConnected] = useState(false)
  const [lastEventTime, setLastEventTime] = useState<number | null>(null)
  const [relayActive, setRelayActive] = useState(false)
  const [visible, setVisible] = useState(true)
  const [regions, setRegions] = useState<HeatmapMessage['regions']>([])
  const [currentPage, setCurrentPage] = useState('')
  const currentPageRef = useRef('')
  currentPageRef.current = currentPage
  const [_knownPages, setKnownPages] = useState<string[]>([])
  const knownPagesRef = useRef<string[]>([])
  knownPagesRef.current = _knownPages

  // ⭐ 热力图记录相关状态
  const [records, setRecords] = useState<HeatmapRecord[]>([])
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null)
  const [isViewingHistory, setIsViewingHistory] = useState(false)
  // ⭐ 页面选择器状态：有记录的页面列表 + 选中的页面
  const [pagesWithRecords, setPagesWithRecords] = useState<string[]>([])
  const [selectedPage, setSelectedPage] = useState<string>('')

  // ⭐ 合并预定义页面和有历史记录的页面（去重）
  const predefinedPages = getAppPages(appId)
  const allPages = [...new Set([...predefinedPages, ...pagesWithRecords])].sort()

  // DOM refs
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const iframeDisplayHeight = 600

  // ⭐ 动态生成 iframe URL：根据选中的页面路径
  const baseUrl = getAppBaseUrl(appId)
  const defaultPath = getAppDefaultPath(appId)

  // iframe 的实际 URL：优先使用选中的页面，否则使用默认页面
  const iframeUrl = baseUrl ? (baseUrl + (selectedPage || defaultPath)) : null

  // ⭐ 初始化：加载历史记录和页面列表
  useEffect(() => {
    const savedRecords = loadRecordsFromStorage()
    const appIdRecords = savedRecords.filter(r => r.appId === appId)

    // ⭐ 提取有记录的页面列表
    const pages = [...new Set(appIdRecords.map(r => r.page))].sort()
    setPagesWithRecords(pages)

    // ⭐ 按 appId 和选中的页面过滤记录
    const targetPage = selectedPage || currentPage || defaultPath
    const filteredRecords = appIdRecords.filter(r =>
      targetPage ? r.page === targetPage : true
    )
    // ⭐ 按时间排序（最近的在前）
    const sortedRecords = filteredRecords.sort((a, b) => b.startTime - a.startTime)
    setRecords(sortedRecords)

    // ⭐ 选择页面后，自动选中最近的一条历史记录
    if (selectedPage && sortedRecords.length > 0) {
      const latestRecord = sortedRecords[0]
      setSelectedRecordId(latestRecord.id)
      setIsViewingHistory(true)
      // 发送加载历史记录指令到 iframe
      setTimeout(() => {
        sendControl('loadRecord', { record: latestRecord })
      }, 100)
    }

    console.log('[admin] 加载历史记录:', sortedRecords.length, '条, 页面:', targetPage || '全部', '有记录的页面:', pages.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, selectedPage, currentPage, defaultPath])

  // ── 发送控制指令到 iframe ───────────────────────────────
  const sendControl = useCallback((action: ControlMessage['action'], extra?: Partial<ControlMessage>) => {
    if (!iframeRef.current?.contentWindow) return

    const msg: ControlMessage = {
      source: 'vdata-admin',
      action,
      appId: appId,  // ⭐ 添加 appId
      ...extra
    }

    iframeRef.current.contentWindow.postMessage(msg, '*')
  }, [appId])

  // ── 开启/关闭实时采集 ────────────────────────────────────
  const toggleRelay = useCallback(() => {
    const next = !relayActive
    setRelayActive(next)

    if (next) {
      // ⭐ 开启实时采集时，退出历史记录模式
      if (isViewingHistory) {
        setIsViewingHistory(false)
        setSelectedRecordId(null)
        console.log('[admin] 退出历史记录模式')
      }
      sendControl('start')
      // ⭐ 同步当前选中的模式到 iframe
      if (currentMode !== 'hidden') {
        sendControl('setMode', { mode: currentMode })
        if (!visible) {
          sendControl('toggle')
          setVisible(true)
        }
      } else {
        // 如果当前是隐藏模式，开启采集时切换到点击模式
        setCurrentMode('click')
        sendControl('setMode', { mode: 'click' })
        if (!visible) {
          sendControl('toggle')
          setVisible(true)
        }
      }
    } else {
      // ⭐ 关闭实时采集时，只停止采集，保持当前显示效果
      sendControl('stop')
      setIsConnected(false)
    }
  }, [relayActive, sendControl, isViewingHistory, currentMode, visible])

  // ⭐ 加载历史记录
  const loadRecord = useCallback((recordId: string) => {
    const record = records.find(r => r.id === recordId)
    if (!record) {
      console.error('[admin] 记录不存在:', recordId)
      return
    }

    console.log('[admin] 加载历史记录:', record.name, 'regions数量:', record.regions.length)
    setSelectedRecordId(recordId)
    setIsViewingHistory(true)
    setRelayActive(false)  // 停止实时采集

    // 发送到 iframe
    if (iframeRef.current?.contentWindow) {
      console.log('[admin] 发送加载记录消息到 iframe:', record.id)
      iframeRef.current.contentWindow.postMessage({
        source: 'vdata-admin',
        action: 'loadRecord',
        record: record
      }, '*')
      console.log('[admin] 消息已发送')
    } else {
      console.error('[admin] iframe 未准备好')
    }

    // 更新统计显示
    setClickCount(record.stats.totalClicks)
    setMoveCount(record.stats.totalMoves)
  }, [records])

  // ── 重新检测滚动区域 ─────────────────────────────────────
  const redetectRegions = useCallback(() => {
    sendControl('redetect')
  }, [sendControl])

  // ── 设置透明度 ───────────────────────────────────────────
  const handleOpacityChange = useCallback((value: number) => {
    setOpacity(value)
    sendControl('setOpacity', { opacity: value })
  }, [sendControl])

  // ── 设置模式 ─────────────────────────────────────────────
  const handleModeChange = useCallback((mode: 'click' | 'move' | 'hidden') => {
    setCurrentMode(mode)
    if (mode === 'hidden') {
      // 隐藏模式
      if (visible) {
        sendControl('toggle')
        setVisible(false)
      }
    } else {
      // 点击或移动模式
      if (!visible) {
        sendControl('toggle')
        setVisible(true)
      }
      sendControl('setMode', { mode })
    }
  }, [sendControl, visible])

  // ── postMessage 监听 ────────────────────────────────────
  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      const msg: HeatmapMessage = e.data

      if (!msg || msg.source !== 'vdata-heatmap') return

      setIsConnected(true)
      setLastEventTime(Date.now())

      switch (msg.type) {
        case 'regions': {
          if (msg.regions) {
            setRegions(msg.regions)
            console.log('[admin] 收到区域信息:', msg.regions)
          }
          if (msg.clickCount != null) setClickCount(msg.clickCount)
          if (msg.moveCount != null) setMoveCount(msg.moveCount)
          break
        }

        case 'stats': {
          if (msg.clickCount != null) setClickCount(msg.clickCount)
          if (msg.moveCount != null) setMoveCount(msg.moveCount)
          break
        }

        case 'saveRecord': {
          // ⭐ 消息对象本身就是记录（没有额外的 record 字段）
          console.log('[admin] 收到保存记录请求:', msg.name, 'appId:', msg.appId, 'page:', msg.page, '点击数:', msg.stats?.totalClicks)

          // ⭐ msg 本身就是 HeatmapRecord
          const record = msg as unknown as HeatmapRecord

          // ⭐ 先从 localStorage 加载全部记录（包含所有页面），追加新记录后再保存
          const allSavedRecords = loadRecordsFromStorage()
          const allNewRecords = [...allSavedRecords, record]
          saveRecordsToStorage(allNewRecords)
          console.log('[admin] 保存成功，全部记录数:', allNewRecords.length)

          // ⭐ 更新页面列表
          const appIdRecords = allNewRecords.filter(r => r.appId === appId)
          const pages = [...new Set(appIdRecords.map(r => r.page))].sort()
          setPagesWithRecords(pages)

          // ⭐ 自动选中当前页面（新记录所在的页面）
          if (record.page && !selectedPage) {
            setSelectedPage(record.page)
          }

          // ⭐ 更新当前页面的记录列表
          const targetPage = selectedPage || record.page || currentPageRef.current || defaultPage
          const pageRecords = appIdRecords.filter(r => r.page === targetPage)
          setRecords(pageRecords)

          // ⭐ 自动显示刚保存的记录，保持当前效果
          setSelectedRecordId(record.id)
          setIsViewingHistory(true)
          break
        }

        case 'resize': {
          // iframe 内页面尺寸变化
          break
        }

        case 'pagechange': {
          // ⭐ 路由变化：更新当前页面并重新过滤历史记录
          if (msg.page) {
            setCurrentPage(msg.page)
            currentPageRef.current = msg.page
            console.log('[admin] 页面路由变化:', msg.page)

            // 重新加载该页面的历史记录
            const savedRecords = loadRecordsFromStorage()
            const pageRecords = savedRecords.filter(r =>
              r.appId === appId && r.page === msg.page
            )
            setRecords(pageRecords)
            console.log('[admin] 加载页面历史记录:', pageRecords.length, '条')

            // 如果正在查看历史记录，需要清除（因为页面变了）
            if (isViewingHistory) {
              setIsViewingHistory(false)
              setSelectedRecordId(null)
              sendControl('clear')
            }
          }
          break
        }
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])  // ⭐ 依赖项改为空数组，避免重复注册

  // ── 连接状态检测 ────────────────────────────────────────
  useEffect(() => {
    if (!relayActive) return

    const timer = setInterval(() => {
      if (lastEventTime && Date.now() - lastEventTime > 5000) {
        setIsConnected(false)
      }
    }, 2000)

    return () => clearInterval(timer)
  }, [relayActive, lastEventTime])

  // ── 初始化默认页面 ──────────────────────────────────────
  useEffect(() => {
    if (defaultPath && !currentPageRef.current) {
      currentPageRef.current = defaultPath
      setCurrentPage(defaultPath)
      knownPagesRef.current = [defaultPath]
      setKnownPages([defaultPath])
    }
  }, [defaultPath])

  // ── appId 变化时重置 ────────────────────────────────────
  useEffect(() => {
    setRelayActive(false)
    setIsConnected(false)
    setClickCount(0)
    setMoveCount(0)
    setRegions([])
    setIsViewingHistory(false)
    setSelectedRecordId(null)
    setSelectedPage('')  // ⭐ 清空选中的页面

    // 重新加载该 appId 的历史记录和页面列表
    const savedRecords = loadRecordsFromStorage()
    const appIdRecords = savedRecords.filter(r => r.appId === appId)

    // ⭐ 提取有记录的页面列表
    const pages = [...new Set(appIdRecords.map(r => r.page))].sort()
    setPagesWithRecords(pages)

    // ⭐ 不按页面过滤，显示全部记录
    setRecords(appIdRecords)
  }, [appId])

  if (!iframeUrl) {
    return (
      <div className="flex flex-col items-center justify-center h-64 bg-white-100 rounded-lg border border-border gap-4">
        <p className="text-text-secondary text-sm">
          应用 <span className="font-mono text-brand-5">{appId}</span> 未配置嵌入 URL
        </p>
        <p className="text-text-tertiary text-xs">
          请在 <code className="bg-neutral-1 px-1 rounded">APP_BASE_URL_MAP</code> 中添加映射
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* 工具栏 */}
      <div className="p-3 bg-white-100 rounded-lg border border-border">
        <div className="flex flex-wrap items-center gap-3">
          {/* 模式切换 - 点击、移动、隐藏 */}
          <div className="flex gap-1 bg-neutral-1 rounded-lg p-1">
            <button
              onClick={() => handleModeChange('click')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                currentMode === 'click'
                  ? 'bg-white-100 text-text shadow-sm border border-border'
                  : 'text-text-tertiary hover:text-text-secondary'
              }`}
            >
              点击
            </button>
            <button
              onClick={() => handleModeChange('move')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                currentMode === 'move'
                  ? 'bg-white-100 text-text shadow-sm border border-border'
                  : 'text-text-tertiary hover:text-text-secondary'
              }`}
            >
              移动
            </button>
            <button
              onClick={() => handleModeChange('hidden')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                currentMode === 'hidden'
                  ? 'bg-white-100 text-text shadow-sm border border-border'
                  : 'text-text-tertiary hover:text-text-secondary'
              }`}
            >
              隐藏
            </button>
          </div>

          <div className="w-px h-6 bg-border" />

          {/* 透明度 */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-tertiary">透明度</span>
            <input
              type="range"
              min="10"
              max="100"
              value={Math.round(opacity * 100)}
              onChange={(e) => handleOpacityChange(Number(e.target.value) / 100)}
              className="w-20"
            />
            <span className="text-xs text-text-secondary">{opacity.toFixed(1)}</span>
          </div>

          <div className="flex-1" />

          {/* 页面选择器 + 历史记录选择器 - 贴右位置 */}
          <div className="flex items-center gap-2">
            {/* ⭐ 页面选择器 */}
            <label className="text-xs text-text-tertiary">页面:</label>
            <Select
              value={selectedPage || 'all'}
              onValueChange={(value) => {
                // ⭐ 切换页面时清空当前选中，让 useEffect 自动选中最近的记录
                setIsViewingHistory(false)
                setSelectedRecordId(null)
                sendControl('clear')

                if (value === 'all') {
                  setSelectedPage('')
                } else {
                  setSelectedPage(value)
                }
              }}
              disabled={relayActive}
              size="sm"
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="全部页面" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部页面</SelectItem>
                {allPages.map(page => (
                  <SelectItem key={page} value={page}>
                    {page}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="w-px h-6 bg-border" />

            {/* 历史记录选择器 */}
            <label className="text-xs text-text-tertiary">历史记录:</label>
            <Select
              value={selectedRecordId || ''}
              onValueChange={(value) => {
                loadRecord(value)
              }}
              disabled={relayActive || records.length === 0}
              size="sm"
            >
              <SelectTrigger className="w-60">
                <SelectValue placeholder={records.length === 0 ? '无记录' : '选择历史记录'} />
              </SelectTrigger>
              <SelectContent>
                {records.map(record => (
                  <SelectItem key={record.id} value={record.id}>
                    {record.name} ({record.stats.totalClicks} clicks)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* iframe 容器 */}
      <div className="bg-white-100 rounded-lg border border-border overflow-hidden">
        {/* 页面信息栏 */}
        <div className="p-3 bg-neutral-1 border-b border-border flex items-center justify-between">
          {/* 左侧：开启实时采集 + 重新检测 按钮 */}
          <div className="flex items-center gap-2">
            <Button
              variant={relayActive ? 'primary' : 'outline'}
              size="base"
              onClick={toggleRelay}
            >
              <Zap size={14} className="mr-1" />
              {relayActive ? '采集中…' : '开启实时采集'}
            </Button>

            {relayActive && (
              <Button variant="outline" size="base" onClick={redetectRegions}>
                <RefreshCcw size={14} className="mr-1" />
                重新检测
              </Button>
            )}
          </div>

          {/* 右侧：滚动区域统计信息 */}
          <div className="flex items-center gap-3 text-xs text-text-tertiary">
            <span>
              滚动区域: <b className="text-text font-medium">{regions?.length || 0}</b>
            </span>
            <span>
              Click: <b className="text-text font-medium">{clickCount}</b>
            </span>
            <span>
              Move: <b className="text-text font-medium">{moveCount}</b>
            </span>
          </div>
        </div>

        {/* iframe 区域 */}
        <div className="relative" style={{ height: iframeDisplayHeight }}>
          <iframe
            ref={iframeRef}
            src={iframeUrl || ''}
            className="w-full border-0"
            style={{ height: iframeDisplayHeight }}
            title="实时热力图目标页面"
            onLoad={() => {
              console.log('[admin] iframe 加载完成')
              // ⭐ iframe 加载完成后，发送初始化消息
              if (relayActive) {
                console.log('[admin] iframe 加载完成，重新发送 start 命令')
                sendControl('start')
                sendControl('setMode', { mode: currentMode })
              }
            }}
          />
        </div>
      </div>
    </div>
  )
}