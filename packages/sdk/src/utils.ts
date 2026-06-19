import { ClickEvent } from './types'

/**
 * 获取元素的 XPath 路径
 */
export function getXPath(element: Element): string {
  if (element.id) {
    return `//*[@id="${element.id}"]`
  }

  const parts: string[] = []
  let current: Element | null = element

  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let index = 1
    let sibling: Element | null = current.previousElementSibling

    while (sibling) {
      if (sibling.tagName === current.tagName) {
        index++
      }
      sibling = sibling.previousElementSibling
    }

    const tagName = current.tagName.toLowerCase()
    const indexStr = index > 1 ? `[${index}]` : ''
    parts.unshift(`${tagName}${indexStr}`)

    current = current.parentElement
  }

  return '/' + parts.join('/')
}

/**
 * 获取元素文本内容（截取前 50 字符）
 */
export function getElementText(element: Element): string | undefined {
  const text = element.textContent?.trim()
  return text ? text.slice(0, 50) : undefined
}

/**
 * 获取元素类名（截取前 200 字符，确保包含变体类）
 */
export function getClassName(element: Element): string | undefined {
  const className = element.className
  if (typeof className === 'string' && className) {
    return className.slice(0, 200)
  }
  return undefined
}

/**
 * 生成唯一 ID
 */
export function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * 判断设备类型
 */
export function getDeviceType(): 'desktop' | 'mobile' | 'tablet' {
  const ua = navigator.userAgent.toLowerCase()
  if (/ipad|tablet|playbook|silk/.test(ua)) {
    return 'tablet'
  }
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)) {
    return 'mobile'
  }
  return 'desktop'
}

/**
 * 获取浏览器信息
 */
export function getBrowser(): string {
  const ua = navigator.userAgent
  if (ua.includes('Firefox')) return 'Firefox'
  if (ua.includes('Edg')) return 'Edge'
  if (ua.includes('Chrome')) return 'Chrome'
  if (ua.includes('Safari')) return 'Safari'
  if (ua.includes('Opera') || ua.includes('OPR')) return 'Opera'
  if (ua.includes('Trident') || ua.includes('MSIE')) return 'IE'
  return 'Unknown'
}

/**
 * 获取操作系统信息
 */
export function getOS(): string {
  const ua = navigator.userAgent
  if (ua.includes('Windows NT 10')) return 'Windows 10'
  if (ua.includes('Windows NT 6.3')) return 'Windows 8.1'
  if (ua.includes('Windows NT 6.2')) return 'Windows 8'
  if (ua.includes('Windows NT 6.1')) return 'Windows 7'
  if (ua.includes('Mac OS X')) {
    const match = ua.match(/Mac OS X (\d+[._]\d+)/)
    return match ? `macOS ${match[1].replace('_', '.')}` : 'macOS'
  }
  if (ua.includes('Android')) {
    const match = ua.match(/Android (\d+\.?\d*)/)
    return match ? `Android ${match[1]}` : 'Android'
  }
  if (ua.includes('iOS') || ua.includes('iPhone') || ua.includes('iPad')) {
    const match = ua.match(/OS (\d+[._]\d+)/)
    return match ? `iOS ${match[1].replace('_', '.')}` : 'iOS'
  }
  if (ua.includes('Linux')) return 'Linux'
  return 'Unknown'
}

/**
 * 获取屏幕分辨率
 */
export function getScreenSize(): string {
  return `${screen.width}x${screen.height}`
}

/**
 * 判断是否应该采样
 */
export function shouldSample(sampleRate: number): boolean {
  return Math.random() < sampleRate
}

/**
 * 从点击事件提取关键信息
 */
export function extractClickData(event: MouseEvent): ClickEvent {
  const target = event.target as Element
  const trackId = target.getAttribute('data-track-id') || undefined

  // 提取 SVG 图标名称（从 xlinkHref 或 href 属性）
  let iconName: string | undefined = undefined
  if (target.tagName.toLowerCase() === 'svg' || target.closest('svg')) {
    const svgEl = target.tagName.toLowerCase() === 'svg' ? target : target.closest('svg')
    if (svgEl) {
      // xlinkHref（旧版 SVG）
      const useEl = svgEl.querySelector('use')
      if (useEl) {
        const xlinkHref = useEl.getAttribute('xlink:href') || useEl.getAttribute('href')
        if (xlinkHref) {
          // 提取 #icon-xxx 中的 xxx
          const match = xlinkHref.match(/#?(icon-[\w-]+)/)
          if (match) {
            iconName = match[1]
          }
        }
      }
    }
  }

  return {
    timestamp: Date.now(),
    x: event.clientX,
    y: event.clientY,
    page: window.location.pathname + window.location.hash,
    target: {
      tag: target.tagName.toLowerCase(),
      id: target.id || undefined,
      className: getClassName(target),
      xpath: getXPath(target),
      text: getElementText(target),
      trackId,
      iconName,
    },
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    scroll: {
      x: window.scrollX,
      y: window.scrollY,
    },
  }
}

/**
 * 简单的 localStorage 封装
 */
export const storage = {
  get<T>(key: string): T | null {
    try {
      const item = localStorage.getItem(key)
      return item ? JSON.parse(item) : null
    } catch {
      return null
    }
  },
  set<T>(key: string, value: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // storage full, ignore
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key)
    } catch {
      // ignore
    }
  },
}