// 类型导出
export type { VdataConfig, ClickEvent, MoveEvent, ScrollEvent, TrackPayload } from './types'

// 核心功能导出
export { init, getInstance, destroy } from './tracker'
export { Tracker } from './tracker'
export { Reporter } from './reporter'
export { Collector } from './collector'
export { MoveCollector } from './move-collector'
export { ScrollCollector } from './scroll-collector'

// 截图功能导出
export { getElementScreenshot, clearScreenshotCache, capturePageScreenshot } from './screenshot'
export type { PageScreenshotResult } from './screenshot'

// iframe 中继导出
export { startIframeRelay, stopIframeRelay } from './iframe-relay'
export type { IframeRelayMessage } from './iframe-relay'

// 工具函数导出（供高级使用）
export * from './utils'