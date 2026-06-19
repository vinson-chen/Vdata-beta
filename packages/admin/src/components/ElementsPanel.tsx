import { useState, useEffect } from 'react'
import { api, type ElementInfo, type ElementDetail, type PageInfo } from '../api'
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue, DataTable } from '@vinson/vdesign'
import { getDateRange } from '../utils'
import { MousePointer } from 'lucide-react'
import { convertElementsToTableData } from '../utils/tableConverter'

interface ElementsPanelProps {
  appId: string
  dateRange: number
}

export function ElementsPanel({ appId, dateRange }: ElementsPanelProps) {
  const [pages, setPages] = useState<PageInfo[]>([])
  const [selectedPage, setSelectedPage] = useState<string>('')
  const [elements, setElements] = useState<ElementInfo[]>([])
  const [selectedElement, setSelectedElement] = useState<string | null>(null)
  const [elementDetail, setElementDetail] = useState<ElementDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 加载页面列表
  useEffect(() => {
    const loadPages = async () => {
      try {
        const data = await api.getPages({ appId })
        setPages(data)
        if (data.length > 0) {
          setSelectedPage(data[0].page)
        }
      } catch (err) {
        console.error('加载页面列表失败:', err)
      }
    }

    loadPages()
  }, [appId])

  // 加载元素排行
  useEffect(() => {
    if (!selectedPage) return

    const loadElements = async () => {
      setLoading(true)
      setError(null)
      try {
        const { start, end } = getDateRange(dateRange)
        const result = await api.getElements({
          appId,
          page: selectedPage,
          start,
          end,
          limit: 50,
        })
        // result 可能是数组或 { data, total } 对象
        const items = Array.isArray(result) ? result : (result?.data ?? [])
        setElements(items)
        setSelectedElement(null)
        setElementDetail(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        setLoading(false)
      }
    }

    loadElements()
  }, [appId, selectedPage, dateRange])

  // 加载元素详情
  useEffect(() => {
    if (!selectedElement || !selectedPage) return

    const loadDetail = async () => {
      try {
        const { start, end } = getDateRange(dateRange)
        const detail = await api.getElementDetail({
          appId,
          elementId: selectedElement,
          page: selectedPage,
          start,
          end,
        })
        setElementDetail(detail)
      } catch (err) {
        console.error('加载元素详情失败:', err)
      }
    }

    loadDetail()
  }, [appId, selectedPage, selectedElement, dateRange])

  return (
    <div className="space-y-4">
      {/* 页面选择 */}
      <div className="flex items-center gap-3">
        <Select value={selectedPage} onValueChange={setSelectedPage} size="base">
          <SelectTrigger className="w-64">
            <SelectValue placeholder="选择页面" />
          </SelectTrigger>
          <SelectContent>
            {pages.map((p) => (
              <SelectItem key={p.page} value={p.page}>
                {p.page} ({p.clicks} 次点击)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* 元素排行表格 */}
      <div className="bg-white-100 rounded-lg border border-neutral-2 overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-neutral-2">
          <MousePointer size={16} className="text-brand-5" />
          <span className="text-sm font-medium text-text">元素点击排行</span>
          <span className="text-xs text-text-tertiary">
            ({elements.length} 个元素)
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-text-tertiary">加载中...</div>
        ) : error ? (
          <div className="p-8 text-center text-error-5">{error}</div>
        ) : elements.length === 0 ? (
          <div className="p-8 text-center text-text-tertiary">暂无数据</div>
        ) : (
          <DataTable
            data={convertElementsToTableData(elements)}
            readOnly={true}
            variant="plain"
          />
        )}
      </div>

      {/* 元素详情 */}
      {selectedElement && elementDetail && (
        <div className="bg-white-100 rounded-lg border border-border p-4">
          <div className="text-sm font-medium text-text mb-4">
            {elements.find(e => e.elementId === selectedElement)?.displayName}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div className="p-3 bg-neutral-1 rounded-lg">
              <div className="text-xs text-text-tertiary">点击次数</div>
              <div className="text-lg font-semibold text-brand-5 mt-1">
                {elementDetail.clicks}
              </div>
            </div>
            <div className="p-3 bg-neutral-1 rounded-lg">
              <div className="text-xs text-text-tertiary">独立用户</div>
              <div className="text-lg font-semibold text-success-5 mt-1">
                {elementDetail.users}
              </div>
            </div>
          </div>

          {/* 角色分布 */}
          {elementDetail.byRole.length > 0 && (
            <div className="mb-4">
              <div className="text-xs text-text-tertiary mb-2">用户角色分布</div>
              <div className="flex gap-2">
                {elementDetail.byRole.slice(0, 5).map((r) => (
                  <div
                    key={r.role}
                    className="px-2 py-1 bg-neutral-1 rounded text-xs text-text-secondary"
                  >
                    {r.role} {r.percent}%
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 设备分布 */}
          {elementDetail.byDevice.length > 0 && (
            <div>
              <div className="text-xs text-text-tertiary mb-2">设备分布</div>
              <div className="flex gap-2">
                {elementDetail.byDevice.map((d) => (
                  <div
                    key={d.device}
                    className="px-2 py-1 bg-neutral-1 rounded text-xs text-text-secondary"
                  >
                    {d.device} {d.percent}%
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}