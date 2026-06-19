import { MoveEvent } from './types'

const THROTTLE_MS = 50   // 最多每 50ms 采一个点
const MIN_DISTANCE = 20  // 鼠标移动距离小于 20px 的点跳过（二次降采样）

export class MoveCollector {
  private handleMove: (event: MouseEvent) => void
  private lastTime = 0
  private lastX = -1
  private lastY = -1

  constructor(private onCollect: (event: MoveEvent) => void) {
    this.handleMove = this.handle.bind(this)
    document.addEventListener('mousemove', this.handleMove, { passive: true })
  }

  private handle(event: MouseEvent) {
    const now = Date.now()

    // 节流
    if (now - this.lastTime < THROTTLE_MS) return

    // 距离过滤
    const dx = event.clientX - this.lastX
    const dy = event.clientY - this.lastY
    if (this.lastX !== -1 && dx * dx + dy * dy < MIN_DISTANCE * MIN_DISTANCE) return

    this.lastTime = now
    this.lastX = event.clientX
    this.lastY = event.clientY

    this.onCollect({
      eventType: 'move',
      timestamp: now,
      x: event.clientX,
      y: event.clientY,
      page: window.location.pathname + window.location.hash,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      scroll: {
        x: window.scrollX,
        y: window.scrollY,
      },
    })
  }

  destroy() {
    document.removeEventListener('mousemove', this.handleMove)
  }
}
