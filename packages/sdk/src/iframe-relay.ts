/**
 * iframe 中继模块
 *
 * 当 SDK 运行在 iframe 中时（window.parent !== window），
 * 通过 postMessage 将采集到的 click / move 事件实时转发给父窗口，
 * 供管理后台的「实时热力图」页面使用。
 *
 * 用法：在 Tracker 初始化后调用 startIframeRelay(state)。
 */

import type { TrackerState } from './types'

const RELAY_ORIGIN = '*' // 生产环境应限定为管理后台的 origin

export interface IframeRelayMessage {
  source: 'vdata-sdk'
  type: 'click' | 'move' | 'scroll' | 'resize'
  x?: number
  y?: number
  viewportWidth?: number
  viewportHeight?: number
  scrollX?: number
  scrollY?: number
  scrollDepth?: number
  pageHeight?: number
  timestamp: number
}

let relayActive = false

/**
 * 启动 iframe 事件中继。
 * 仅当 window.parent !== window 时生效。
 */
export function startIframeRelay(): void {
  if (relayActive) return
  if (window.parent === window) return

  relayActive = true

  // ── Click ──────────────────────────────────────────────
  document.addEventListener(
    'click',
    (e: MouseEvent) => {
      if (e.button !== 0) return
      const msg: IframeRelayMessage = {
        source: 'vdata-sdk',
        type: 'click',
        x: e.clientX,
        y: e.clientY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        timestamp: Date.now(),
      }
      window.parent.postMessage(msg, RELAY_ORIGIN)
    },
    false
  )

  // ── Mousemove (throttled) ──────────────────────────────
  let lastMoveTime = 0
  const THROTTLE_MS = 50

  document.addEventListener(
    'mousemove',
    (e: MouseEvent) => {
      const now = Date.now()
      if (now - lastMoveTime < THROTTLE_MS) return
      lastMoveTime = now

      const msg: IframeRelayMessage = {
        source: 'vdata-sdk',
        type: 'move',
        x: e.clientX,
        y: e.clientY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        timestamp: now,
      }
      window.parent.postMessage(msg, RELAY_ORIGIN)
    },
    { passive: true }
  )

  // ── Scroll (throttled, with depth) ─────────────────────
  let lastScrollTime = 0
  const SCROLL_THROTTLE_MS = 200

  document.addEventListener(
    'scroll',
    () => {
      const now = Date.now()
      if (now - lastScrollTime < SCROLL_THROTTLE_MS) return
      lastScrollTime = now

      const docHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      )
      const viewHeight = window.innerHeight
      const maxScroll = docHeight - viewHeight
      const depth = maxScroll > 0
        ? Math.round((window.scrollY / maxScroll) * 100)
        : 100

      const msg: IframeRelayMessage = {
        source: 'vdata-sdk',
        type: 'scroll',
        scrollY: window.scrollY,
        scrollDepth: depth,
        viewportHeight: viewHeight,
        pageHeight: docHeight,
        timestamp: now,
      }
      window.parent.postMessage(msg, RELAY_ORIGIN)
    },
    { passive: true }
  )

  // ── Resize / initial page size ─────────────────────────
  const sendResize = () => {
    const docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight
    )
    const msg: IframeRelayMessage = {
      source: 'vdata-sdk',
      type: 'resize',
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      pageHeight: docHeight,
      timestamp: Date.now(),
    }
    window.parent.postMessage(msg, RELAY_ORIGIN)
  }

  // 页面加载完成后发送尺寸信息
  if (document.readyState === 'complete') {
    sendResize()
  } else {
    window.addEventListener('load', sendResize, { once: true })
  }

  // DOM 变化时也重新发送（动态内容加载）
  if ('MutationObserver' in window) {
    let resizeTimer: ReturnType<typeof setTimeout> | null = null
    const observer = new MutationObserver(() => {
      if (resizeTimer) clearTimeout(resizeTimer)
      resizeTimer = setTimeout(sendResize, 500)
    })
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: false,
    })
  }

  if (typeof window.__VDATA_DEBUG__ !== 'undefined' && window.__VDATA_DEBUG__) {
    console.log('[Vdata] iframe relay started')
  }
}

/**
 * 停止 iframe 事件中继（在 Tracker.destroy 时调用）。
 */
export function stopIframeRelay(): void {
  relayActive = false
}

// 扩展 Window 类型
declare global {
  interface Window {
    __VDATA_DEBUG__?: boolean
  }
}
