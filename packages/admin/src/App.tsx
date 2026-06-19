import { useState } from 'react'
import { StatsPanel } from './components/StatsPanel'
import { HeatmapView } from './components/HeatmapView'
import { RealtimeHeatmapView } from './components/RealtimeHeatmapView'
import { ElementsPanel } from './components/ElementsPanel'
import { Button, Select, SelectTrigger, SelectContent, SelectItem, SelectValue, NavigationItem } from '@vinson/vdesign'
import { useLocalStorage } from './utils'
import { Activity, BarChart3, MousePointer, Settings, Zap } from 'lucide-react'

type TabType = 'stats' | 'heatmap' | 'elements' | 'realtime-heatmap'

export function App() {
  const [appId, setAppId] = useLocalStorage('vdata_appId', 'vdesign-demo')
  const [dateRange, setDateRange] = useLocalStorage('vdata_dateRange', 7)
  const [activeTab, setActiveTab] = useState<TabType>('elements')
  const [showSettings, setShowSettings] = useState(false)
  const [tempAppId, setTempAppId] = useState(appId)

  const tabTitles = {
    stats: '数据概览',
    heatmap: '热力图分析',
    elements: '元素排行',
    'realtime-heatmap': '实时热力图',
  }

  return (
    <div className="min-h-screen bg-bg">
      {/* 顶栏 */}
      <header className="sticky top-0 z-50 h-12 flex items-center justify-between px-4 bg-white-100 border-b border-border">
        {/* 左侧 Logo + 导航 */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-brand-5 font-semibold">
            <Activity size={20} />
            <span>Vdata</span>
          </div>

          <div className="flex items-center gap-1">
            <NavigationItem
              variant={activeTab === 'stats' ? 'selected' : 'basic'}
              size="sm"
              onClick={() => setActiveTab('stats')}
            >
              <BarChart3 size={14} className="mr-1" />
              数据概览
            </NavigationItem>
            <NavigationItem
              variant={activeTab === 'elements' ? 'selected' : 'basic'}
              size="sm"
              onClick={() => setActiveTab('elements')}
            >
              <MousePointer size={14} className="mr-1" />
              元素排行
            </NavigationItem>
            <NavigationItem
              variant={activeTab === 'heatmap' ? 'selected' : 'basic'}
              size="sm"
              onClick={() => setActiveTab('heatmap')}
            >
              <Activity size={14} className="mr-1" />
              热力图
            </NavigationItem>
            <NavigationItem
              variant={activeTab === 'realtime-heatmap' ? 'selected' : 'basic'}
              size="sm"
              onClick={() => setActiveTab('realtime-heatmap')}
            >
              <Zap size={14} className="mr-1" />
              实时热力图
            </NavigationItem>
          </div>
        </div>

        {/* 右侧筛选 */}
        <div className="flex items-center gap-3">
          {/* 应用 ID */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-tertiary">应用</span>
            <div className="h-6 px-2 bg-neutral-1 rounded-md text-xs text-text-secondary flex items-center">
              {appId}
            </div>
          </div>

          {/* 时间范围 */}
          <Select value={String(dateRange)} onValueChange={(v) => setDateRange(Number(v))} size="sm">
            <SelectTrigger className="w-28">
              <SelectValue placeholder="选择时间" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">今天</SelectItem>
              <SelectItem value="7">最近 7 天</SelectItem>
              <SelectItem value="30">最近 30 天</SelectItem>
              <SelectItem value="90">最近 90 天</SelectItem>
            </SelectContent>
          </Select>

          {/* 设置按钮 */}
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => setShowSettings(!showSettings)}
          >
            <Settings size={14} />
          </Button>
        </div>
      </header>

      {/* 设置面板 */}
      {showSettings && (
        <div className="fixed inset-x-0 top-12 z-40 p-4 bg-white-100 border-b border-border shadow-[0_4px_8px_var(--black-5)]">
          <div className="max-w-md mx-auto flex items-center gap-3">
            <span className="text-sm text-text-secondary">切换应用 ID:</span>
            <input
              type="text"
              value={tempAppId}
              onChange={(e) => setTempAppId(e.target.value)}
              className="h-8 px-2 flex-1 border border-neutral-2 rounded-lg text-sm focus:border-brand-5 focus:outline-none"
              placeholder="输入应用 ID"
            />
            <Button
              variant="primary"
              size="base"
              onClick={() => {
                setAppId(tempAppId)
                setShowSettings(false)
              }}
            >
              确认
            </Button>
          </div>
        </div>
      )}

      {/* 内容区 */}
      <main className="p-6">
        <div className="max-w-5xl mx-auto">
          {/* 标题 */}
          {activeTab !== 'realtime-heatmap' && (
            <div className="mb-6">
              <h1 className="text-xl font-semibold text-text">
                {tabTitles[activeTab]}
              </h1>
              <p className="text-sm text-text-tertiary mt-1">
                最近 {dateRange} 天 · {appId}
              </p>
            </div>
          )}

          {/* 内容 */}
          {activeTab === 'stats' && (
            <StatsPanel appId={appId} dateRange={dateRange} />
          )}
          {activeTab === 'elements' && (
            <ElementsPanel appId={appId} dateRange={dateRange} />
          )}
          {activeTab === 'heatmap' && (
            <HeatmapView appId={appId} dateRange={dateRange} />
          )}
          {activeTab === 'realtime-heatmap' && (
            <RealtimeHeatmapView appId={appId} />
          )}
        </div>
      </main>
    </div>
  )
}