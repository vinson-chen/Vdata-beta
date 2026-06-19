import { VdataConfig, ClickEvent, MoveEvent, ScrollEvent, TrackPayload, TrackerState } from './types'
import {
  generateId,
  getDeviceType,
  getBrowser,
  getOS,
  getScreenSize,
  storage,
} from './utils'

const STORAGE_KEY_USER_ID = '__vdata_user_id__'
const STORAGE_KEY_QUEUE = '__vdata_queue__'

// Move/Scroll 用更大的批量，减少请求次数
const MOVE_BATCH_SIZE = 50
const MOVE_BATCH_INTERVAL = 3000

export class Reporter {
  private state: TrackerState
  private batchTimer: number | null = null
  // move 和 scroll 使用独立队列，避免淹没 click 上报
  private moveQueue: MoveEvent[] = []
  private scrollQueue: ScrollEvent[] = []
  private moveScrollTimer: number | null = null

  constructor(state: TrackerState) {
    this.state = state
    this.init()
  }

  private init() {
    // 恢复未上报的 click 事件队列
    const savedQueue = storage.get<ClickEvent[]>(STORAGE_KEY_QUEUE)
    if (savedQueue && savedQueue.length > 0) {
      this.state.eventQueue.push(...savedQueue)
      if (this.state.config.debug) {
        console.log('[Vdata] 恢复未上报事件:', savedQueue.length)
      }
    }

    // 启动 click 定时上报
    this.startBatchTimer()

    // 启动 move/scroll 定时上报
    this.startMoveScrollTimer()

    // 页面离开前兜底上报
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.flush()
        this.flushMoveScroll()
      }
    })

    window.addEventListener('pagehide', () => {
      this.flush()
      this.flushMoveScroll()
    })
  }

  /**
   * 添加 click 事件到队列
   */
  addEvent(event: ClickEvent) {
    this.state.eventQueue.push(event)
    this.saveQueue()

    const { batchSize = 10 } = this.state.config
    if (this.state.eventQueue.length >= batchSize) {
      this.flush()
    }
  }

  /**
   * 添加 move 事件到独立队列
   */
  addMoveEvent(event: MoveEvent) {
    this.moveQueue.push(event)
    if (this.moveQueue.length >= MOVE_BATCH_SIZE) {
      this.flushMoveScroll()
    }
  }

  /**
   * 添加 scroll 事件到独立队列
   */
  addScrollEvent(event: ScrollEvent) {
    this.scrollQueue.push(event)
  }

  /**
   * 立即上报所有 click 事件
   */
  flush() {
    if (this.state.eventQueue.length === 0) return

    const events = [...this.state.eventQueue]
    this.state.eventQueue = []
    this.saveQueue()

    this.report(events)
  }

  /**
   * 立即上报所有 move/scroll 事件
   */
  flushMoveScroll() {
    const events: Array<MoveEvent | ScrollEvent> = [
      ...this.moveQueue,
      ...this.scrollQueue,
    ]
    if (events.length === 0) return

    this.moveQueue = []
    this.scrollQueue = []

    this.report(events)
  }

  /**
   * 上报数据到服务端
   */
  private async report(events: Array<ClickEvent | MoveEvent | ScrollEvent>) {
    const { config, userId } = this.state

    const payload: TrackPayload = {
      appId: config.appId,
      userId,
      userRole: config.userRole,
      deviceType: getDeviceType(),
      browser: getBrowser(),
      os: getOS(),
      screenSize: getScreenSize(),
      events,
      reportedAt: Date.now(),
    }

    if (config.debug) {
      console.log('[Vdata] 上报数据:', payload)
    }

    try {
      const data = JSON.stringify(payload)

      let sent = false
      if (navigator.sendBeacon) {
        const blob = new Blob([data], { type: 'application/json' })
        sent = navigator.sendBeacon(config.serverUrl, blob)
      }

      if (!sent) {
        await fetch(config.serverUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: data,
          keepalive: true,
          credentials: 'include',
        })
      }

      if (config.debug) {
        console.log('[Vdata] 上报成功:', events.length, '条事件')
      }
    } catch (error) {
      if (config.debug) {
        console.error('[Vdata] 上报失败:', error)
      }
      // 仅对 click 事件做失败重入（move/scroll 数据量太大，丢弃）
      const clickEvents = events.filter((e): e is ClickEvent => (e as any).eventType !== 'move' && (e as any).eventType !== 'scroll')
      if (clickEvents.length > 0) {
        this.state.eventQueue.unshift(...clickEvents)
        this.saveQueue()
      }
    }
  }

  /**
   * 保存 click 队列到 localStorage
   */
  private saveQueue() {
    storage.set(STORAGE_KEY_QUEUE, this.state.eventQueue)
  }

  /**
   * 启动 click 定时批量上报
   */
  private startBatchTimer() {
    const { batchInterval = 5000 } = this.state.config

    this.batchTimer = window.setInterval(() => {
      if (this.state.eventQueue.length > 0) {
        this.flush()
      }
    }, batchInterval)
  }

  /**
   * 启动 move/scroll 定时批量上报（更短间隔）
   */
  private startMoveScrollTimer() {
    this.moveScrollTimer = window.setInterval(() => {
      this.flushMoveScroll()
    }, MOVE_BATCH_INTERVAL)
  }

  /**
   * 停止定时器
   */
  destroy() {
    if (this.batchTimer) {
      clearInterval(this.batchTimer)
      this.batchTimer = null
    }
    if (this.moveScrollTimer) {
      clearInterval(this.moveScrollTimer)
      this.moveScrollTimer = null
    }
  }
}

/**
 * 获取或创建用户 ID
 */
export function getUserId(config: VdataConfig): string {
  // 优先使用配置中的 userId
  if (config.userId) {
    return config.userId
  }

  // 尝试从 localStorage 恢复
  let userId = storage.get<string>(STORAGE_KEY_USER_ID)
  if (!userId) {
    userId = generateId()
    storage.set(STORAGE_KEY_USER_ID, userId)
  }

  return userId
}