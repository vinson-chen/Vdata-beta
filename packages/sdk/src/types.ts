/**
 * 埋点系统配置类型
 */
export interface VdataConfig {
  /** 应用 ID */
  appId: string
  /** 数据上报地址 */
  serverUrl: string
  /** 采样率 0-1，默认 1（全量采集） */
  sampleRate?: number
  /** 批量上报间隔（ms），默认 5000 */
  batchInterval?: number
  /** 批量上报阈值，默认 10 条 */
  batchSize?: number
  /** 是否开启调试日志 */
  debug?: boolean
  /** 用户自定义 ID（可选，不传则自动生成） */
  userId?: string
  /** 用户角色/分组信息 */
  userRole?: string
  /** 过滤函数，返回 false 则不采集该点击 */
  filter?: (event: ClickEvent) => boolean
  /** 延迟初始化：等待页面加载完成、用户首次交互后再启动采集，避免阻塞页面渲染 */
  deferInit?: boolean
  /** 启用 iframe postMessage 中继，当页面运行在 iframe 中时向父窗口实时转发事件 */
  iframeRelay?: boolean
}

/**
 * 点击事件原始数据
 */
export interface ClickEvent {
  /** 点击时间戳 */
  timestamp: number
  /** 相对于视口的 X 坐标 */
  x: number
  /** 相对于视口的 Y 坐标 */
  y: number
  /** 页面相对 URL */
  page: string
  /** 目标元素信息 */
  target: {
    tag: string
    id?: string
    className?: string
    /** 元素 XPath 路径 */
    xpath?: string
    /** 元素文本内容（前 50 字符） */
    text?: string
    /** 自定义追踪 ID（data-track-id 属性） */
    trackId?: string
    /** SVG 图标名称（从 xlinkHref 提取，如 icon-arrow-left） */
    iconName?: string
  }
  /** 视口尺寸 */
  viewport: {
    width: number
    height: number
  }
  /** 页面滚动位置 */
  scroll: {
    x: number
    y: number
  }
  /** 元素截图（base64，JPEG 格式） */
  screenshot?: string
  /** 截图去重标识（用于服务端去重存储） */
  screenshotDedupeKey?: string
}

/**
 * 鼠标移动事件
 */
export interface MoveEvent {
  eventType: 'move'
  timestamp: number
  x: number
  y: number
  page: string
  viewport: { width: number; height: number }
  scroll: { x: number; y: number }
}

/**
 * 滚动事件
 */
export interface ScrollEvent {
  eventType: 'scroll'
  timestamp: number
  page: string
  scrollY: number
  /** 当前滚动深度百分比 0-100 */
  scrollDepth: number
  /** 本次访问最大滚动深度百分比 */
  maxDepth?: number
  viewport: { height: number }
  fullPageHeight?: number
}

/**
 * 上报数据结构
 */
export interface TrackPayload {
  /** 应用 ID */
  appId: string
  /** 用户唯一标识 */
  userId: string
  /** 用户角色 */
  userRole?: string
  /** 设备类型 */
  deviceType: 'desktop' | 'mobile' | 'tablet'
  /** 浏览器信息 */
  browser: string
  /** 操作系统 */
  os: string
  /** 屏幕分辨率 */
  screenSize: string
  /** 事件列表 */
  events: Array<ClickEvent | MoveEvent | ScrollEvent>
  /** 上报时间 */
  reportedAt: number
}

/**
 * SDK 内部状态
 */
export interface TrackerState {
  config: VdataConfig
  userId: string
  eventQueue: ClickEvent[]
  isInitialized: boolean
}