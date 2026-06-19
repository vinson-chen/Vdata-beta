import { ClickEvent } from './types'
import { extractClickData } from './utils'

export class Collector {
  private handleClick: (event: MouseEvent) => void

  constructor(
    private onCollect: (event: ClickEvent, targetElement?: Element) => void,
    private filter?: (event: ClickEvent) => boolean
  ) {
    this.handleClick = this.handle.bind(this)
    this.start()
  }

  private start() {
    // 使用冒泡阶段（不阻塞 capture 阶段的 React/SyntheticEvent）
    document.addEventListener('click', this.handleClick, false)
  }

  private handle(event: MouseEvent) {
    // 忽略非左键点击
    if (event.button !== 0) return

    const target = event.target as Element
    const clickEvent = extractClickData(event)

    // 应用过滤函数
    if (this.filter && !this.filter(clickEvent)) {
      return
    }

    // 传递点击事件和目标元素（用于截图）
    this.onCollect(clickEvent, target)
  }

  /**
   * 停止采集
   */
  destroy() {
    document.removeEventListener('click', this.handleClick, false)
  }
}