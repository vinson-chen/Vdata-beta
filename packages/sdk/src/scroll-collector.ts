import { ScrollEvent } from './types'

const THROTTLE_MS = 200  // 滚动节流，200ms 采一次

export class ScrollCollector {
  private handleScroll: () => void
  private lastTime = 0
  private maxDepth = 0  // 本次页面访问的最大滚动深度

  constructor(private onCollect: (event: ScrollEvent) => void) {
    this.handleScroll = this.handle.bind(this)
    window.addEventListener('scroll', this.handleScroll, { passive: true })
  }

  private handle() {
    const now = Date.now()
    if (now - this.lastTime < THROTTLE_MS) return
    this.lastTime = now

    const scrollY = window.scrollY
    const viewportHeight = window.innerHeight
    const fullPageHeight = document.documentElement.scrollHeight

    // 计算滚动深度百分比（0-100）
    const scrollDepth =
      fullPageHeight <= viewportHeight
        ? 100
        : Math.min(100, Math.round(((scrollY + viewportHeight) / fullPageHeight) * 100))

    // 更新本次会话最大深度
    if (scrollDepth > this.maxDepth) {
      this.maxDepth = scrollDepth
    }

    this.onCollect({
      eventType: 'scroll',
      timestamp: now,
      page: window.location.pathname + window.location.hash,
      scrollY,
      scrollDepth,
      maxDepth: this.maxDepth,
      viewport: { height: viewportHeight },
      fullPageHeight,
    })
  }

  /** 页面路由切换时重置最大深度 */
  resetMaxDepth() {
    this.maxDepth = 0
  }

  destroy() {
    window.removeEventListener('scroll', this.handleScroll)
  }
}
