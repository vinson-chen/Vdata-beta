const API_BASE = '/api'

export interface HeatmapPoint {
  x: number
  y: number
  viewport_width: number
  viewport_height: number
  scroll_x: number
  scroll_y: number
  target_tag: string | null
  target_id: string | null
  target_class: string | null
  target_xpath: string | null
  target_text: string | null
  target_track_id: string | null
  timestamp: number
}

export interface MovePoint {
  x: number
  y: number
  viewport_width: number
  viewport_height: number
  scroll_x: number
  scroll_y: number
  timestamp: number
}

export interface ScrollPoint {
  scroll_y: number
  scroll_depth: number
  max_depth: number | null
  viewport_height: number
  full_page_height: number | null
  timestamp: number
}

export interface ScrollDepthData {
  totalUsers: number
  avgDepth: number
  buckets: Array<{ depth: number; users: number; percent: number }>
}

export type HeatmapType = 'click' | 'move' | 'scroll'

export interface Stats {
  totalClicks: number
  uniqueUsers: number
  topPages: Array<{
    page: string
    clicks: number
    users: number
  }>
  byDevice: Array<{
    device_type: string
    count: number
  }>
  byRole: Array<{
    user_role: string | null
    count: number
  }>
  dailyTrend: Array<{
    date: string
    clicks: number
    users: number
  }>
  pages: string[]
}

export interface PageInfo {
  page: string
  clicks: number
  users: number
  firstSeen: number
  lastSeen: number
}

export interface ElementInfo {
  elementId: string
  displayName: string
  group: string
  clicks: number
  users: number
  // 点击坐标样本
  samplePoints?: Array<{ x: number; y: number; viewport_width: number; viewport_height: number }>
  // 元素样本属性
  sampleTag?: string
  sampleClassName?: string
  sampleText?: string
  sampleIconName?: string
  // 元素截图（base64 JPEG）
  sampleScreenshot?: string
}

export interface ElementDetail {
  clicks: number
  users: number
  byRole: Array<{ role: string; count: number; percent: number }>
  byDevice: Array<{ device: string; count: number; percent: number }>
  dailyTrend: Array<{ date: string; clicks: number }>
}

export interface PageScreenshot {
  screenshot: string  // base64 JPEG
  viewportWidth: number
  viewportHeight: number
  fullPageHeight: number
}

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(res.status, data.error || 'Request failed')
  }

  const data = await res.json()
  return data.data
}

export const api = {
  async getHeatmap(params: {
    appId: string
    page: string
    start?: number
    end?: number
    userRole?: string
    deviceType?: string
    type?: HeatmapType
  }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    query.set('page', params.page)
    if (params.start) query.set('start', String(params.start))
    if (params.end) query.set('end', String(params.end))
    if (params.userRole) query.set('userRole', params.userRole)
    if (params.deviceType) query.set('deviceType', params.deviceType)
    if (params.type) query.set('type', params.type)

    return fetchApi<{ total: number; data: HeatmapPoint[] | MovePoint[] | ScrollPoint[] }>(`/heatmap?${query}`)
  },

  async getStats(params: { appId: string; start?: number; end?: number }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    if (params.start) query.set('start', String(params.start))
    if (params.end) query.set('end', String(params.end))

    return fetchApi<Stats>(`/stats?${query}`)
  },

  async getPages(params: { appId: string }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)

    return fetchApi<PageInfo[]>(`/pages?${query}`)
  },

  async getElements(params: {
    appId: string
    page?: string
    start?: number
    end?: number
    limit?: number
  }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    if (params.page) query.set('page', params.page)
    if (params.start) query.set('start', String(params.start))
    if (params.end) query.set('end', String(params.end))
    if (params.limit) query.set('limit', String(params.limit))

    return fetchApi<{ data: ElementInfo[]; total: number }>(`/elements?${query}`)
  },

  async getScreenshot(params: { appId: string; page: string; dedupeKey: string }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    query.set('page', params.page)
    query.set('dedupeKey', params.dedupeKey)

    return fetchApi<{ screenshot: string; mimeType: string }>(`/screenshot?${query}`)
  },

  async getElementDetail(params: {
    appId: string
    elementId: string
    page?: string
    start?: number
    end?: number
  }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    query.set('elementId', params.elementId)
    if (params.page) query.set('page', params.page)
    if (params.start) query.set('start', String(params.start))
    if (params.end) query.set('end', String(params.end))

    return fetchApi<ElementDetail>(`/element-detail?${query}`)
  },

  async getPageScreenshot(params: { appId: string; page: string }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    query.set('page', params.page)

    return fetchApi<PageScreenshot>(`/page-screenshot?${query}`)
  },

  async getScrollDepth(params: {
    appId: string
    page: string
    start?: number
    end?: number
  }) {
    const query = new URLSearchParams()
    query.set('appId', params.appId)
    query.set('page', params.page)
    if (params.start) query.set('start', String(params.start))
    if (params.end) query.set('end', String(params.end))

    return fetchApi<ScrollDepthData>(`/scroll-depth?${query}`)
  },
}