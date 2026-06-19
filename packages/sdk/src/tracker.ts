import { VdataConfig, ClickEvent, MoveEvent, ScrollEvent, TrackerState } from './types'
import { Reporter, getUserId } from './reporter'
import { Collector } from './collector'
import { MoveCollector } from './move-collector'
import { ScrollCollector } from './scroll-collector'
import { shouldSample } from './utils'
import { getElementScreenshot, capturePageScreenshot } from './screenshot'
import { startIframeRelay, stopIframeRelay } from './iframe-relay'

export class Tracker {
  private state: TrackerState
  private reporter: Reporter
  private collector: Collector | null = null
  private moveCollector: MoveCollector | null = null
  private scrollCollector: ScrollCollector | null = null
  private initDeferred: boolean = false
  private deferredInitTimer: number | null = null
  private pageScreenshotTimer: ReturnType<typeof setTimeout> | null = null

  constructor(config: VdataConfig) {
    // 验证必要配置
    if (!config.appId) {
      throw new Error('[Vdata] appId is required')
    }
    if (!config.serverUrl) {
      throw new Error('[Vdata] serverUrl is required')
    }

    // 采样率校验
    const sampleRate = config.sampleRate ?? 1
    if (sampleRate < 0 || sampleRate > 1) {
      console.warn('[Vdata] sampleRate should be between 0 and 1')
    }

    // 初始化状态
    this.state = {
      config: {
        sampleRate: 1,
        batchInterval: 5000,
        batchSize: 10,
        debug: false,
        deferInit: false, // 默认不延迟
        ...config,
      },
      userId: getUserId(config),
      eventQueue: [],
      isInitialized: false,
    }

    // 初始化上报器（提前初始化，不影响性能）
    this.reporter = new Reporter(this.state)

    // 延迟初始化策略
    if (config.deferInit) {
      this.initDeferred = true
      this.scheduleDeferredInit()
    } else {
      this.initCollector()
    }

    // 整页截图策略：延迟执行，不阻塞页面
    this.schedulePageScreenshot()

    // iframe postMessage 中继
    if (config.iframeRelay) {
      startIframeRelay()
    }

    if (this.state.config.debug) {
      console.log('[Vdata] Tracker 创建完成', {
        appId: this.state.config.appId,
        userId: this.state.userId,
        deferInit: config.deferInit || false,
      })
    }
  }

  /**
   * 调度整页截图（延迟执行，不阻塞页面）
   */
  private schedulePageScreenshot() {
    // 使用 requestIdleCallback 或定时器兜底
    const scheduleCapture = () => {
      capturePageScreenshot(
        this.state.config.serverUrl,
        this.state.config.appId,
        this.state.config.debug
      )
    }

    // 优先使用 requestIdleCallback（浏览器空闲时执行）
    if ('requestIdleCallback' in window) {
      requestIdleCallback(scheduleCapture, { timeout: 10000 })
    } else {
      // 兜底：5秒后执行（页面稳定后）
      this.pageScreenshotTimer = setTimeout(scheduleCapture, 5000)
    }
  }

  /**
   * 延迟初始化采集器
   */
  private scheduleDeferredInit() {
    // 策略1：等待首次用户交互
    const onFirstInteraction = () => {
      if (this.initDeferred && !this.state.isInitialized) {
        this.initCollector()
        this.state.isInitialized = true
        if (this.state.config.debug) {
          console.log('[Vdata] 延迟初始化完成 - 用户首次交互触发')
        }
      }
      // 移除监听器
      document.removeEventListener('click', onFirstInteraction, true)
      document.removeEventListener('keydown', onFirstInteraction, true)
      document.removeEventListener('scroll', onFirstInteraction, true)
      document.removeEventListener('mousemove', onFirstInteraction, true)
    }

    // 监听首次交互事件（使用 passive 避免阻塞）
    document.addEventListener('click', onFirstInteraction, { capture: true, passive: true, once: true })
    document.addEventListener('keydown', onFirstInteraction, { capture: true, passive: true, once: true })
    document.addEventListener('scroll', onFirstInteraction, { capture: true, passive: true, once: true })
    document.addEventListener('mousemove', onFirstInteraction, { capture: true, passive: true, once: true })

    // 策略2：兜底 - 3秒后自动初始化（如果用户无交互）
    this.deferredInitTimer = window.setTimeout(() => {
      if (this.initDeferred && !this.state.isInitialized) {
        this.initCollector()
        this.state.isInitialized = true
        if (this.state.config.debug) {
          console.log('[Vdata] 延迟初始化完成 - 定时器兜底触发')
        }
      }
    }, 3000)
  }

  /**
   * 初始化采集器
   */
  private initCollector() {
    if (this.collector) return

    this.collector = new Collector(
      (event, targetElement) => this.onEventCollected(event, targetElement),
      this.state.config.filter
    )

    // Move 采集器
    this.moveCollector = new MoveCollector((event: MoveEvent) => {
      if (!shouldSample(this.state.config.sampleRate!)) return
      this.reporter.addMoveEvent(event)
    })

    // Scroll 采集器
    this.scrollCollector = new ScrollCollector((event: ScrollEvent) => {
      if (!shouldSample(this.state.config.sampleRate!)) return
      this.reporter.addScrollEvent(event)
    })

    // 清理定时器
    if (this.deferredInitTimer) {
      clearTimeout(this.deferredInitTimer)
      this.deferredInitTimer = null
    }
  }

  /**
   * 事件采集回调（异步处理截图）
   */
  private async onEventCollected(event: ClickEvent, targetElement?: Element) {
    // 采样判断
    if (!shouldSample(this.state.config.sampleRate!)) {
      return
    }

    // 异步截图（不阻塞点击响应）
    if (targetElement) {
      try {
        const screenshotData = await getElementScreenshot(
          targetElement,
          event.page,
          event.x,
          event.y
        )
        if (screenshotData) {
          event.screenshot = screenshotData.screenshot
          event.screenshotDedupeKey = screenshotData.dedupeKey
        }
      } catch (error) {
        if (this.state.config.debug) {
          console.error('[Vdata] 截图失败:', error)
        }
      }
    }

    this.reporter.addEvent(event)
  }

  /**
   * 手动上报（立即发送队列中的事件）
   */
  flush() {
    this.reporter.flush()
  }

  /**
   * 手动追踪自定义事件
   */
  track(event: Partial<ClickEvent>) {
    const fullEvent: ClickEvent = {
      timestamp: Date.now(),
      x: 0,
      y: 0,
      page: window.location.pathname,
      target: {
        tag: 'custom',
      },
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      scroll: {
        x: window.scrollX,
        y: window.scrollY,
      },
      ...event,
    }

    // 手动追踪不需要截图
    this.onEventCollected(fullEvent)
  }

  /**
   * 设置用户 ID
   */
  setUserId(userId: string) {
    this.state.userId = userId
  }

  /**
   * 设置用户角色
   */
  setUserRole(role: string) {
    this.state.config.userRole = role
  }

  /**
   * 销毁实例
   */
  destroy() {
    this.collector?.destroy()
    this.moveCollector?.destroy()
    this.scrollCollector?.destroy()
    this.reporter.destroy()
    if (this.deferredInitTimer) {
      clearTimeout(this.deferredInitTimer)
      this.deferredInitTimer = null
    }
    if (this.pageScreenshotTimer) {
      clearTimeout(this.pageScreenshotTimer)
      this.pageScreenshotTimer = null
    }
    stopIframeRelay()
    this.state.isInitialized = false
  }
}

// 单例实例
let instance: Tracker | null = null

/**
 * 初始化埋点 SDK
 */
export function init(config: VdataConfig): Tracker {
  if (instance) {
    console.warn('[Vdata] 已经初始化，请勿重复调用')
    return instance
  }

  instance = new Tracker(config)
  return instance
}

/**
 * 获取当前实例
 */
export function getInstance(): Tracker | null {
  return instance
}

/**
 * 销毁实例
 */
export function destroy() {
  if (instance) {
    instance.destroy()
    instance = null
  }
}