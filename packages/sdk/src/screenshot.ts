import { domToJpeg } from 'modern-screenshot'

// ==================== 元素截图（保留） ====================

/**
 * 截图缓存项
 */
interface ScreenshotCacheItem {
  screenshot: string
  bounds: { left: number; right: number; top: number; bottom: number }
  dedupeKey: string
}

const screenshotCache: Map<string, ScreenshotCacheItem[]> = new Map()
const MAX_WIDTH = 120
const MAX_HEIGHT = 80

function isPointInBounds(x: number, y: number, bounds: { left: number; right: number; top: number; bottom: number }): boolean {
  return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
}

function findCachedScreenshot(page: string, x: number, y: number): ScreenshotCacheItem | null {
  const pageCache = screenshotCache.get(page)
  if (!pageCache) return null
  for (const item of pageCache) {
    if (isPointInBounds(x, y, item.bounds)) return item
  }
  return null
}

function generateDedupeKey(element: Element): string {
  const tag = element.tagName.toLowerCase()
  const className = (element.className || '').split(' ')
    .filter(c => c.length > 0 && !c.match(/^(flex|inline|items|justify|gap|px|py|rounded|border|bg|text|font|w|h|overflow|cursor)/))
    .slice(0, 3).join('.')
  const text = (element.textContent?.trim().slice(0, 20) || '')
  return `${tag}.${className}.${text}`
}

/**
 * 对元素进行截图
 */
async function captureElement(element: Element, maxWidth: number = MAX_WIDTH, maxHeight: number = MAX_HEIGHT): Promise<string> {
  try {
    const rect = element.getBoundingClientRect()
    const targetWidth = Math.min(rect.width, maxWidth)
    const targetHeight = Math.min(rect.height, maxHeight)

    const dataUrl = await domToJpeg(element, {
      scale: 1,
      width: targetWidth,
      height: targetHeight,
      backgroundColor: '#ffffff',
      quality: 0.7
    })

    return dataUrl.replace(/^data:image\/jpeg;base64,/, '')
  } catch (error) {
    console.error('[Vdata] 元素截图失败:', error)
    return ''
  }
}

export async function getElementScreenshot(
  element: Element,
  page: string,
  x: number,
  y: number
): Promise<{ screenshot: string; dedupeKey: string } | null> {
  const cached = findCachedScreenshot(page, x, y)
  if (cached) return { screenshot: cached.screenshot, dedupeKey: cached.dedupeKey }

  const screenshot = await captureElement(element)
  if (!screenshot) return null

  const rect = element.getBoundingClientRect()
  const bounds = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
  const dedupeKey = generateDedupeKey(element)

  const pageCache = screenshotCache.get(page) || []
  pageCache.push({ screenshot, bounds, dedupeKey })
  screenshotCache.set(page, pageCache)

  return { screenshot, dedupeKey }
}

export function clearScreenshotCache(): void {
  screenshotCache.clear()
}

// ==================== 整页截图（新增） ====================

const PAGE_SCREENSHOT_KEY = '__vdata_page_screenshots__'

/**
 * 获取已截图的页面集合
 */
function getCapturedPages(): Set<string> {
  try {
    const raw = localStorage.getItem(PAGE_SCREENSHOT_KEY)
    return raw ? new Set(JSON.parse(raw)) : new Set()
  } catch {
    return new Set()
  }
}

/**
 * 标记页面已截图
 */
function markPageCaptured(page: string): void {
  try {
    const pages = getCapturedPages()
    pages.add(page)
    localStorage.setItem(PAGE_SCREENSHOT_KEY, JSON.stringify([...pages]))
  } catch {
    // localStorage 不可用时静默失败
  }
}

/**
 * 整页截图结果
 */
export interface PageScreenshotResult {
  screenshot: string
  viewportWidth: number
  viewportHeight: number
  fullPageHeight: number
}

/**
 * 对整个页面进行截图（异步，不阻塞页面）
 * 仅在首次访问该页面时执行，后续跳过
 */
export async function capturePageScreenshot(
  serverUrl: string,
  appId: string,
  debug?: boolean
): Promise<void> {
  const page = window.location.pathname + window.location.hash

  // 去重：已截图过的页面跳过
  const captured = getCapturedPages()
  if (captured.has(page)) {
    if (debug) console.log('[Vdata] 整页截图已存在，跳过:', page)
    return
  }

  try {
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    let fullPageHeight = document.documentElement.scrollHeight

    // 限制截图高度，避免超大页面导致截图失败
    const MAX_SCREENSHOT_HEIGHT = 3000
    if (fullPageHeight > MAX_SCREENSHOT_HEIGHT) {
      fullPageHeight = MAX_SCREENSHOT_HEIGHT
    }

    if (debug) console.log('[Vdata] 开始整页截图:', page, `${viewportWidth}x${fullPageHeight}`)

    // 自定义 fetchFn：跳过跨域资源获取失败的情况
    const safeFetchFn = async (url: string) => {
      try {
        const response = await fetch(url, { mode: 'cors' })
        if (!response.ok) return undefined
        return await response.text()
      } catch {
        return undefined
      }
    }

    const dataUrl = await domToJpeg(document.body, {
      scale: 1,
      width: viewportWidth,
      height: fullPageHeight,
      quality: 0.6,
      backgroundColor: '#ffffff',
      fetchFn: safeFetchFn as any,
    })

    const screenshot = dataUrl.replace(/^data:image\/jpeg;base64,/, '')

    if (!screenshot) {
      if (debug) console.warn('[Vdata] 整页截图结果为空')
      return
    }

    // 上报整页截图
    const payload = {
      appId,
      page,
      screenshot,
      viewportWidth,
      viewportHeight,
      fullPageHeight,
    }

    const url = serverUrl.replace(/\/track$/, '/page-screenshot')
    const data = JSON.stringify(payload)

    // 优先使用 fetch（更好的跨域支持）
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: data,
        keepalive: true,
      })
      // 标记已截图
      markPageCaptured(page)
      if (debug) console.log('[Vdata] 整页截图完成:', page, `${viewportWidth}x${fullPageHeight}`)
    } catch (fetchError) {
      // fetch 失败时尝试 sendBeacon
      if (navigator.sendBeacon) {
        const blob = new Blob([data], { type: 'application/json' })
        const sent = navigator.sendBeacon(url, blob)
        if (sent) {
          markPageCaptured(page)
          if (debug) console.log('[Vdata] 整页截图完成 (sendBeacon):', page)
          return
        }
      }
      if (debug) console.error('[Vdata] 整页截图上报失败:', fetchError)
    }
  } catch (error) {
    if (debug) console.error('[Vdata] 整页截图失败:', error)
  }
}
