/**
 * Vdata Heatmap Tracker (Multi-Region + Frozen Area Version)
 *
 * 自动检测页面中的所有滚动区域，为每个区域创建独立的 Canvas。
 * 支持冻结行列区域的独立热力图渲染：
 *   - 冻结列：横向固定，纵向跟随表格区滚动
 *   - 冻结行：纵向固定，横向跟随表格区滚动
 *   - 冻结交叉区：完全固定
 *
 * 安装方式：
 *   <script src="http://localhost:<admin-port>/heatmap-tracker.js" defer></script>
 */
;(function () {
  'use strict'

  // 只在 iframe 中工作
  if (window.parent === window) return

  var ORIGIN = '*'

  // ── 配置 ─────────────────────────────────────────────
  var GRID_SIZE = 10
  var RADIUS = 40
  var THROTTLE_MS = 50
  var DEFAULT_OPACITY = 0.6
  var DEFAULT_MODE = 'move'

  // ── 状态 ─────────────────────────────────────────────
  var active = false  // 是否监听事件
  var visible = true  // 是否可见
  var canRender = false  // 是否允许渲染（历史记录或实时采集）
  var opacity = DEFAULT_OPACITY
  var currentMode = DEFAULT_MODE
  var totalClickCount = 0
  var totalMoveCount = 0

  // ── 区域数据 ─────────────────────────────────────────
  var regions = [] // { element, canvas, ctx, clickData, moveData, depth, frozenAreas }

  // 冻结区域类型
  var FROZEN_COLUMN = 'column'  // 冻结列：sticky left
  var FROZEN_ROW = 'row'        // 冻结行：sticky top
  var FROZEN_CORNER = 'corner'  // 交叉区：sticky left + top

  // ── DOM 变化监听 ─────────────────────────────────────
  var resizeTimer = null
  var mutationObserver = null

  // ── 渲染调度 ─────────────────────────────────────────
  var renderScheduled = false

  function scheduleRender() {
    if (!canRender || !visible || renderScheduled) return
    renderScheduled = true
    requestAnimationFrame(function () {
      renderScheduled = false
      renderAll()
    })
  }

  // ── 检测滚动容器（方案D：父容器有滚动子容器也检测）──────────
  function detectScrollContainers() {
    var allElements = document.querySelectorAll('*')

    // 第一步：收集所有 overflow:auto/scroll 的候选元素
    var candidates = []

    allElements.forEach(function (el) {
      if (el.classList.contains('vdata-heatmap-canvas')) return
      if (el === document.body || el === document.documentElement) return

      var style = getComputedStyle(el)
      var overflowX = style.overflowX
      var overflowY = style.overflowY

      var hasScrollStyle = (overflowX === 'auto' || overflowX === 'scroll') ||
                           (overflowY === 'auto' || overflowY === 'scroll')

      if (hasScrollStyle) {
        candidates.push({
          element: el,
          depth: getDepth(el)
        })
      }
    })

    // 第二步：筛选实际需要检测的容器
    // 条件：内容超出 OR 有滚动子容器
    var containers = []

    candidates.forEach(function (candidate) {
      var el = candidate.element
      var contentExceeds = el.scrollWidth > el.clientWidth + 5 ||
                           el.scrollHeight > el.clientHeight + 5

      // 检查是否有滚动子容器（候选列表中的元素是当前元素的子元素）
      var hasScrollingChild = candidates.some(function (other) {
        return other.element !== el && el.contains(other.element)
      })

      // 内容超出，或者有滚动子容器
      if (contentExceeds || hasScrollingChild) {
        containers.push({
          element: el,
          depth: candidate.depth,
          canScrollX: el.scrollWidth > el.clientWidth + 5,
          canScrollY: el.scrollHeight > el.clientHeight + 5,
          hasScrollingChild: hasScrollingChild
        })
      }
    })

    // 按深度降序排序（嵌套越深排前面）
    containers.sort(function (a, b) { return b.depth - a.depth })

    return containers
  }

  function getDepth(el) {
    var depth = 0
    while (el.parentElement) {
      depth++
      el = el.parentElement
    }
    return depth
  }

  // ── 检测冻结区域的尺寸（不创建 Canvas）──────────────
  function detectFrozenSizes(container) {
    // 查找容器内所有 sticky 元素
    var stickyElements = container.querySelectorAll('*')

    // 分类收集 sticky 元素
    var stickyLeftElements = []  // sticky left（冻结列）
    var stickyTopElements = []   // sticky top（冻结行）
    var stickyCornerElements = [] // sticky left + top（交叉区）

    stickyElements.forEach(function (el) {
      if (el.classList.contains('vdata-heatmap-canvas')) return

      var style = getComputedStyle(el)
      if (style.position === 'sticky') {
        var hasStickyLeft = style.left !== 'auto' && style.left !== ''
        var hasStickyTop = style.top !== 'auto' && style.top !== ''

        if (hasStickyLeft && hasStickyTop) {
          stickyCornerElements.push(el)
        } else if (hasStickyLeft) {
          stickyLeftElements.push(el)
        } else if (hasStickyTop) {
          stickyTopElements.push(el)
        }
      }
    })

    // 计算冻结区域的尺寸
    var columnWidth = 0
    var rowHeight = 0

    // 冻结列宽度：所有 sticky left 元素的最大宽度
    if (stickyLeftElements.length > 0) {
      columnWidth = Math.max.apply(null, stickyLeftElements.map(function (el) { return el.offsetWidth }))
    }

    // 冻结行高度：所有 sticky top 元素的最大高度
    if (stickyTopElements.length > 0) {
      rowHeight = Math.max.apply(null, stickyTopElements.map(function (el) { return el.offsetHeight }))
    }

    // 交叉区元素也会计入冻结列和冻结行
    if (stickyCornerElements.length > 0) {
      var cornerWidth = Math.max.apply(null, stickyCornerElements.map(function (el) { return el.offsetWidth }))
      var cornerHeight = Math.max.apply(null, stickyCornerElements.map(function (el) { return el.offsetHeight }))
      columnWidth = Math.max(columnWidth, cornerWidth)
      rowHeight = Math.max(rowHeight, cornerHeight)
    }

    return {
      columnWidth: columnWidth,
      rowHeight: rowHeight,
      stickyLeftElements: stickyLeftElements,
      stickyTopElements: stickyTopElements,
      stickyCornerElements: stickyCornerElements
    }
  }

  // ── 创建 Canvas ───────────────────────────────────────
  function createCanvas(container, frozenColumnWidth, frozenRowHeight) {
    var canvas = document.createElement('canvas')
    canvas.className = 'vdata-heatmap-canvas'

    // ⭐ 主 Canvas：排除冻结区域，只覆盖内容区
    // left: 冻结列宽度之后
    // top: 冻结行高度之后
    // z-index: 最低（9996）
    var left = frozenColumnWidth || 0
    var top = frozenRowHeight || 0
    var width = container.scrollWidth - left
    var height = container.scrollHeight - top

    canvas.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:9996;'
    canvas.width = width
    canvas.height = height

    // 确保容器有定位
    var position = getComputedStyle(container).position
    if (position === 'static') {
      container.style.position = 'relative'
    }

    container.appendChild(canvas)

    return canvas
  }

  function resizeCanvas(canvas, container, frozenColumnWidth, frozenRowHeight) {
    var left = frozenColumnWidth || 0
    var top = frozenRowHeight || 0

    canvas.width = container.scrollWidth - left
    canvas.height = container.scrollHeight - top
    canvas.style.width = (container.scrollWidth - left) + 'px'
    canvas.style.height = (container.scrollHeight - top) + 'px'
    canvas.style.left = left + 'px'
    canvas.style.top = top + 'px'
  }

  // ── 更新冻结区域的 Canvas 尺寸 ──────────────────────
  function resizeFrozenCanvas(frozenArea, container, frozenColumnWidth, frozenRowHeight) {
    var canvas = frozenArea.canvas

    if (frozenArea.type === FROZEN_COLUMN) {
      // 冻结列 Canvas：排除交叉区
      canvas.height = container.scrollHeight - frozenRowHeight
      canvas.style.height = (container.scrollHeight - frozenRowHeight) + 'px'
      canvas.style.top = frozenRowHeight + 'px'
    } else if (frozenArea.type === FROZEN_ROW) {
      // 冻结行 Canvas：排除交叉区
      canvas.width = container.scrollWidth - frozenColumnWidth
      canvas.style.width = (container.scrollWidth - frozenColumnWidth) + 'px'
      canvas.style.left = frozenColumnWidth + 'px'
    } else if (frozenArea.type === FROZEN_CORNER) {
      // 交叉区 Canvas：尺寸不变
    }
  }

  // ── 初始化区域 ───────────────────────────────────────
  function initRegions() {
    // 清除旧 Canvas
    regions.forEach(function (region) {
      if (region.canvas && region.canvas.parentNode) {
        region.canvas.parentNode.removeChild(region.canvas)
      }
      // 清除冻结区域的 Canvas
      if (region.frozenAreas) {
        region.frozenAreas.forEach(function (fa) {
          if (fa.canvas && fa.canvas.parentNode) {
            fa.canvas.parentNode.removeChild(fa.canvas)
          }
        })
      }
    })
    regions = []

    var containers = detectScrollContainers()

    console.log('[vdata-heatmap] 检测到 ' + containers.length + ' 个滚动容器')

    containers.forEach(function (container, index) {
      console.log('[vdata-heatmap] 处理容器 #' + index, container.element)

      // ⭐ Step 1: 先检测冻结尺寸（不创建 Canvas）
      var frozenSizes = detectFrozenSizes(container.element)
      var frozenColumnWidth = frozenSizes.columnWidth
      var frozenRowHeight = frozenSizes.rowHeight

      console.log('[vdata-heatmap] 冻结尺寸:', {
        columnWidth: frozenColumnWidth,
        rowHeight: frozenRowHeight
      })

      // ⭐ Step 2: 创建主 Canvas（基于冻结尺寸）
      var canvas = createCanvas(container.element, frozenColumnWidth, frozenRowHeight)

      var region = {
        id: 'region-' + index,
        element: container.element,
        canvas: canvas,
        ctx: canvas.getContext('2d'),
        clickData: [],
        moveData: [],
        depth: container.depth,
        frozenAreas: [], // 冻结区域的 Canvas 列表
        frozenColumnWidth: frozenColumnWidth, // ⭐ 记录冻结尺寸
        frozenRowHeight: frozenRowHeight
      }

      // ⭐ Step 3: 创建冻结区域的 Canvas（基于冻结尺寸）
      createFrozenCanvases(region, frozenSizes)

      // 设置滚动监听（更新冻结 Canvas 位置）
      setupScrollListener(region)

      regions.push(region)
    })

    console.log('[vdata-heatmap] 检测到 ' + regions.length + ' 个滚动区域:',
      regions.map(function(r) {
        return {
          id: r.id,
          depth: r.depth,
          frozenCount: r.frozenAreas.length,
          frozenColumnWidth: r.frozenColumnWidth,
          frozenRowHeight: r.frozenRowHeight
        }
      }))

    // 发送区域信息到父窗口
    sendRegionInfo()
  }

  // ── 检测容器内的冻结区域并创建 Canvas ───────────────
  // ── 创建冻结区域的 Canvas ───────────────────────────
  function createFrozenCanvases(region, frozenSizes) {
    var container = region.element
    var columnWidth = frozenSizes.columnWidth
    var rowHeight = frozenSizes.rowHeight

    // 冻结列 Canvas（排除交叉区）
    if (columnWidth > 0 && frozenSizes.stickyLeftElements.length > 0) {
      var frozenColumnCanvas = createFrozenCanvasBySize(
        columnWidth,
        container.scrollHeight - rowHeight,  // 高度：排除交叉区
        FROZEN_COLUMN,
        container,
        0,  // left: 0
        rowHeight,  // top: 从交叉区下方开始
        frozenSizes.stickyLeftElements[0]
      )

      region.frozenAreas.push({
        id: region.id + '-frozen-column',
        element: frozenSizes.stickyLeftElements[0],
        elements: frozenSizes.stickyLeftElements,
        type: FROZEN_COLUMN,
        canvas: frozenColumnCanvas,
        ctx: frozenColumnCanvas.getContext('2d'),
        clickData: [],
        moveData: []
      })
    }

    // 冻结行 Canvas（排除交叉区）
    if (rowHeight > 0 && frozenSizes.stickyTopElements.length > 0) {
      var frozenRowCanvas = createFrozenCanvasBySize(
        container.scrollWidth - columnWidth,  // 宽度：排除交叉区
        rowHeight,
        FROZEN_ROW,
        container,
        columnWidth,  // left: 从交叉区右侧开始
        0,  // top: 0
        frozenSizes.stickyTopElements[0]
      )

      region.frozenAreas.push({
        id: region.id + '-frozen-row',
        element: frozenSizes.stickyTopElements[0],
        elements: frozenSizes.stickyTopElements,
        type: FROZEN_ROW,
        canvas: frozenRowCanvas,
        ctx: frozenRowCanvas.getContext('2d'),
        clickData: [],
        moveData: []
      })
    }

    // 交叉区 Canvas
    if (columnWidth > 0 && rowHeight > 0 && frozenSizes.stickyCornerElements.length > 0) {
      var frozenCornerCanvas = createFrozenCanvasBySize(
        columnWidth,
        rowHeight,
        FROZEN_CORNER,
        container,
        0,  // left: 0
        0,  // top: 0
        frozenSizes.stickyCornerElements[0]
      )

      region.frozenAreas.push({
        id: region.id + '-frozen-corner',
        element: frozenSizes.stickyCornerElements[0],
        elements: frozenSizes.stickyCornerElements,
        type: FROZEN_CORNER,
        canvas: frozenCornerCanvas,
        ctx: frozenCornerCanvas.getContext('2d'),
        clickData: [],
        moveData: []
      })
    }

    console.log('[vdata-heatmap] 区域 ' + region.id + ' 创建冻结 Canvas:',
      '列:' + (frozenSizes.stickyLeftElements.length > 0 ? 1 : 0) + '个',
      '行:' + (frozenSizes.stickyTopElements.length > 0 ? 1 : 0) + '个',
      '交叉:' + (frozenSizes.stickyCornerElements.length > 0 ? 1 : 0) + '个')
  }

  // ── 根据尺寸创建冻结区域 Canvas ───────────────────────────
  function createFrozenCanvasBySize(width, height, frozenType, container, left, top, firstElement) {
    var canvas = document.createElement('canvas')
    canvas.className = 'vdata-heatmap-canvas'

    if (frozenType === FROZEN_COLUMN) {
      // 冻结列 Canvas：
      // - left = 0（从容器左侧开始）
      // - top = frozenRowHeight（从交叉区下方开始）
      // - z-index: 9998
      canvas.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:9998;will-change:transform;contain:layout style paint;'
      canvas.width = width
      canvas.height = height
    } else if (frozenType === FROZEN_ROW) {
      // 冻结行 Canvas：
      // - left = frozenColumnWidth（从交叉区右侧开始）
      // - top = 0（从容器顶部开始）
      // - z-index: 9997
      canvas.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:9997;will-change:transform;contain:layout style paint;'
      canvas.width = width
      canvas.height = height
    } else if (frozenType === FROZEN_CORNER) {
      // 交叉区 Canvas：
      // - left = 0
      // - top = 0
      // - z-index: 9999（最高）
      canvas.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:9999;will-change:transform;contain:layout style paint;'
      canvas.width = width
      canvas.height = height
    }

    // 确保容器有定位
    var position = getComputedStyle(container).position
    if (position === 'static') {
      container.style.position = 'relative'
    }
    container.appendChild(canvas)

    return canvas
  }

  // ── 监听滚动，动态调整冻结 Canvas 位置（同步策略）───────────────
  // 策略说明：
  // - 冻结列（sticky left: 0）：
  //   横向滚动时：Canvas 跟随内容左移，需要 translateX = -scrollLeft 反向补偿回右侧
  //   纵向滚动时：Canvas 自动跟随内容滚动，无需处理
  // - 冻结行（sticky top: 0）：
  //   纵向滚动时：Canvas 跟随内容上移，需要 translateY = -scrollTop 反向补偿回下方
  //   横向滚动时：Canvas 自动跟随内容滚动，无需处理
  // - 交叉区（sticky left + top）：
  //   双向固定：translate(-scrollLeft, -scrollTop) 反向补偿
  function setupScrollListener(region) {
    var container = region.element

    // 使用 requestAnimationFrame 平滑更新，避免抖动
    var scrollScheduled = false
    var lastScrollLeft = 0
    var lastScrollTop = 0

    function updateFrozenCanvasPosition() {
      region.frozenAreas.forEach(function (fa) {
        if (fa.type === FROZEN_COLUMN) {
          // 冻结列：横向固定，纵向跟随
          // Canvas left=0，横向滚动时需要 translateX(+scrollLeft) 固定在视口左侧
          fa.canvas.style.transform = 'translateX(' + lastScrollLeft + 'px)'
        } else if (fa.type === FROZEN_ROW) {
          // 冻结行：纵向固定，横向跟随
          // ⭐ Canvas left=frozenColumnWidth，横向滚动时：
          //    - Canvas 随框架向左移动 scrollLeft
          //    - 视口看到 Canvas 的 x=left+scrollLeft 位置（从冻结列右侧开始）
          //    - 需要让视口坐标正确对应到 Canvas 内容坐标
          //    - translateX(-scrollLeft) 让 Canvas 相对于视口向左偏移
          //    - 视口 x=0 对应 Canvas x=frozenColumnWidth-scrollLeft+(-scrollLeft)=frozenColumnWidth
          // ❌ 错误！这样视口 x=0 就对应 Canvas x=frozenColumnWidth，不对！
          // ⭐ 正确理解：Canvas 内容应该显示从 x=frozenColumnWidth+scrollLeft 开始的部分
          //    - Canvas 左边界（x=0）应该显示表格内容 x=frozenColumnWidth+scrollLeft
          //    - 视口 x=0（在冻结行区域）应该对应 Canvas x=0
          //    - Canvas 不需要 transform，视口坐标即 Canvas 坐标（减去 frozenColumnWidth）
          // ❌ 还是不对！Canvas 是 absolute，视口坐标 ≠ Canvas 坐标
          // ⭐ 最终方案：translateX(0)，不加横向补偿，让 Canvas 自然跟随横向滚动
          fa.canvas.style.transform = 'translateY(' + lastScrollTop + 'px)'
        } else if (fa.type === FROZEN_CORNER) {
          // 交叉区：双向固定
          fa.canvas.style.transform = 'translate(' + lastScrollLeft + 'px, ' + lastScrollTop + 'px)'
        }
      })
      scrollScheduled = false
    }

    // 立即更新：在 scroll 事件中同步读取并更新（避免 1 帧延迟）
    container.addEventListener('scroll', function () {
      lastScrollLeft = container.scrollLeft
      lastScrollTop = container.scrollTop

      // 直接更新 transform（减少延迟）
      updateFrozenCanvasPosition()
    }, { passive: true }) // passive 模式允许浏览器优化滚动性能
  }

  function sendRegionInfo() {
    var info = regions.map(function (r) {
      return {
        id: r.id,
        scrollWidth: r.element.scrollWidth,
        scrollHeight: r.element.scrollHeight,
        depth: r.depth,
        tagName: r.element.tagName,
        className: r.element.className.slice(0, 50) // 截取前50字符，避免太长
      }
    })

    send('regions', {
      regions: info,
      clickCount: totalClickCount,
      moveCount: totalMoveCount
    })
  }

  // ── 找最深的滚动容器 ─────────────────────────────────
  function findRegion(el) {
    for (var i = 0; i < regions.length; i++) {
      if (regions[i].element.contains(el)) {
        return regions[i]
      }
    }
    return null
  }

  // ── 检测是否在冻结区域（已废弃，改用坐标判断）───────────────
  // ⭐ 以下函数已废弃，保留空实现以防引用错误
  function getFrozenType(el) {
    return null
  }

  function getFrozenElement(el) {
    return null
  }

  // ── 找正确的归属区域（基于坐标精准判断）─────────────────
  function findTargetRegion(e) {
    var target = e.target

    // 1. 找 target 所在的滚动容器（region）
    var region = null
    for (var i = 0; i < regions.length; i++) {
      if (regions[i].element.contains(target)) {
        region = regions[i]
        break
      }
    }

    if (!region) return null

    // 2. 获取视口坐标（相对于容器视口的坐标）
    var containerRect = region.element.getBoundingClientRect()
    var viewportX = e.clientX - containerRect.left
    var viewportY = e.clientY - containerRect.top

    // 3. 获取冻结尺寸
    var frozenColumnWidth = region.frozenColumnWidth || 0
    var frozenRowHeight = region.frozenRowHeight || 0

    // 4. 基于视口坐标判断归属区域
    var frozenArea
    var frozenType
    var point

    // ⭐ 关键理解：
    // Canvas 是 absolute 定位，有 left/top，可能有 transform
    // 热力点绘制坐标是相对于 Canvas 本身的（不受 transform 影响）
    // 但 Canvas 有 left/top，所以视口坐标需要减去 Canvas 的 left/top

    if (viewportX < frozenColumnWidth && viewportY < frozenRowHeight) {
      // 交叉区：Canvas (left=0, top=0)，视口坐标即 Canvas 坐标
      frozenType = FROZEN_CORNER
      frozenArea = findFrozenAreaByType(region, FROZEN_CORNER)
      point = { x: viewportX, y: viewportY }

    } else if (viewportX < frozenColumnWidth) {
      // 冻结列：Canvas (left=0, top=frozenRowHeight)
      // ⭐ 横向固定在视口左侧（translateX(scrollLeft)），纵向跟随内容滚动
      // 横向：Canvas 视口位置 x=0，Canvas x=0 对应表格内容 x=0
      // 纵向：Canvas 视口位置 y=frozenRowHeight-scrollTop
      //      Canvas y=0 对应表格内容 y=frozenRowHeight+scrollTop
      frozenType = FROZEN_COLUMN
      frozenArea = findFrozenAreaByType(region, FROZEN_COLUMN)
      point = {
        x: viewportX,  // Canvas 视口起点 x=0，视口坐标即 Canvas 坐标
        y: viewportY - frozenRowHeight + region.element.scrollTop  // Canvas 内容坐标
      }

    } else if (viewportY < frozenRowHeight) {
      // 冻结行：Canvas (left=frozenColumnWidth, top=0)
      // ⭐ 横向跟随表格内容滚动，Canvas 视口位置 x = frozenColumnWidth - scrollLeft
      // 视口 viewportX 对应 Canvas 内容 x = viewportX - (frozenColumnWidth - scrollLeft)
      frozenType = FROZEN_ROW
      frozenArea = findFrozenAreaByType(region, FROZEN_ROW)
      point = {
        x: viewportX - frozenColumnWidth + region.element.scrollLeft,  // Canvas 内容坐标
        y: viewportY  // Canvas top=0，视口 y 即 Canvas y
      }

    } else {
      // 主区域：Canvas (left=frozenColumnWidth, top=frozenRowHeight)
      // ⭐ 完全跟随内容滚动，无 transform
      // Canvas 视口位置：(frozenColumnWidth - scrollLeft, frozenRowHeight - scrollTop)
      // 视口 viewportX 对应 Canvas 内容 x = viewportX - (frozenColumnWidth - scrollLeft)
      frozenType = null
      frozenArea = null
      point = {
        x: viewportX - frozenColumnWidth + region.element.scrollLeft,
        y: viewportY - frozenRowHeight + region.element.scrollTop
      }
    }

    // 调试日志
    console.log('[vdata-heatmap] 坐标计算:', {
      视口坐标: { x: viewportX, y: viewportY },
      归属区域: frozenType || '主区域',
      Canvas坐标: point,
      滚动: { scrollLeft: region.element.scrollLeft, scrollTop: region.element.scrollTop }
    })

    return {
      region: region,
      frozenArea: frozenArea,
      frozenType: frozenType,
      point: point
    }
  }

  // 辅助函数：根据类型找冻结区域
  function findFrozenAreaByType(region, type) {
    for (var i = 0; i < region.frozenAreas.length; i++) {
      if (region.frozenAreas[i].type === type) {
        return region.frozenAreas[i]
      }
    }
    return null
  }

  // ── 坐标计算（基于绝对坐标转换）────────────────────
  // 计算相对于主 Canvas 的坐标
  function getRelativePoint(absolutePoint, frozenColumnWidth, frozenRowHeight) {
    return {
      x: absolutePoint.x - frozenColumnWidth,
      y: absolutePoint.y - frozenRowHeight
    }
  }

  // 计算相对于冻结 Canvas 的坐标
  function getFrozenPoint(absolutePoint, frozenType, frozenColumnWidth, frozenRowHeight) {
    if (frozenType === FROZEN_COLUMN) {
      // 冻结列 Canvas：left=0, top=frozenRowHeight
      // 坐标相对于 Canvas 左上角
      return {
        x: absolutePoint.x,  // 相对于容器左侧（Canvas left=0）
        y: absolutePoint.y - frozenRowHeight  // 减去交叉区高度
      }
    } else if (frozenType === FROZEN_ROW) {
      // 冻结行 Canvas：left=frozenColumnWidth, top=0
      return {
        x: absolutePoint.x - frozenColumnWidth,  // 减去交叉区宽度
        y: absolutePoint.y  // 相对于容器顶部（Canvas top=0）
      }
    } else if (frozenType === FROZEN_CORNER) {
      // 交叉区 Canvas：left=0, top=0
      return {
        x: absolutePoint.x,  // 相对于容器左侧
        y: absolutePoint.y   // 相对于容器顶部
      }
    }

    // 默认：返回绝对坐标
    return absolutePoint
  }

  // ── 添加数据点 ───────────────────────────────────────
  function addPoint(region, type, x, y) {
    var gridX = Math.floor(x / GRID_SIZE)
    var gridY = Math.floor(y / GRID_SIZE)

    var data = type === 'click' ? region.clickData : region.moveData

    // 查找已有格子
    var found = null
    for (var i = 0; i < data.length; i++) {
      if (data[i].gridX === gridX && data[i].gridY === gridY) {
        found = data[i]
        break
      }
    }

    if (found) {
      found.count++
    } else {
      data.push({ gridX: gridX, gridY: gridY, count: 1 })
    }

    if (type === 'click') {
      totalClickCount++
    } else {
      totalMoveCount++
    }

    // 发送统计更新
    send('stats', {
      clickCount: totalClickCount,
      moveCount: totalMoveCount
    })
  }

  // ── 处理点击/移动事件（统一入口）──────────────────
  function handleInteractionEvent(e, eventType) {
    if (!active) return
    if (eventType === 'click' && e.button !== 0) return

    var targetInfo = findTargetRegion(e)
    if (!targetInfo || !targetInfo.region) return

    var region = targetInfo.region
    var frozenArea = targetInfo.frozenArea
    var frozenType = targetInfo.frozenType
    var point = targetInfo.point

    // 调试日志
    console.log('[vdata-heatmap] 事件归属:', {
      type: eventType,
      frozenType: frozenType || '主区域',
      point: point,
      viewportX: e.clientX - region.element.getBoundingClientRect().left,
      viewportY: e.clientY - region.element.getBoundingClientRect().top,
      scrollLeft: region.element.scrollLeft,
      scrollTop: region.element.scrollTop
    })

    // 选择目标 Canvas
    var targetCanvas
    if (frozenArea) {
      targetCanvas = frozenArea
    } else {
      targetCanvas = region
    }

    addPoint(targetCanvas, eventType, point.x, point.y)
    scheduleRender()
  }

  // ── 渲染热力图 ───────────────────────────────────────
  function heatColor(t) {
    var r, g, b
    if (t < 0.25) {
      var s = t / 0.25
      r = 0; g = Math.floor(s * 180); b = Math.floor(200 + s * 55)
    } else if (t < 0.5) {
      var s = (t - 0.25) / 0.25
      r = 0; g = Math.floor(180 + s * 75); b = Math.floor(255 - s * 255)
    } else if (t < 0.75) {
      var s = (t - 0.5) / 0.25
      r = Math.floor(s * 255); g = 255; b = 0
    } else {
      var s = (t - 0.75) / 0.25
      r = 255; g = Math.floor(255 - s * 255); b = 0
    }
    return [r, g, b]
  }

  function renderRegion(region) {
    var ctx = region.ctx
    var canvas = region.canvas

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    if (!visible) return

    var data = currentMode === 'click' ? region.clickData : region.moveData
    if (data.length === 0) return

    var maxCount = 1
    for (var i = 0; i < data.length; i++) {
      if (data[i].count > maxCount) maxCount = data[i].count
    }

    // ⭐ 添加裁剪区域（严格裁剪，防止热力点溢出）
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, canvas.width, canvas.height)
    ctx.clip()

    // 离屏 Canvas 绘制强度图
    var offCanvas = document.createElement('canvas')
    offCanvas.width = canvas.width
    offCanvas.height = canvas.height
    var offCtx = offCanvas.getContext('2d')

    data.forEach(function (cell) {
      var cx = cell.gridX * GRID_SIZE + GRID_SIZE / 2
      var cy = cell.gridY * GRID_SIZE + GRID_SIZE / 2
      var intensity = Math.min(cell.count / maxCount, 1)

      var grad = offCtx.createRadialGradient(cx, cy, 0, cx, cy, RADIUS)
      grad.addColorStop(0, 'rgba(0,0,0,' + intensity + ')')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      offCtx.fillStyle = grad
      offCtx.fillRect(cx - RADIUS, cy - RADIUS, RADIUS * 2, RADIUS * 2)
    })

    // 像素级色彩映射
    var imageData = offCtx.getImageData(0, 0, offCanvas.width, offCanvas.height)
    var pixels = imageData.data

    for (var i = 0; i < pixels.length; i += 4) {
      var alpha = pixels[i + 3]
      if (alpha < 2) continue

      var t = alpha / 255
      var color = heatColor(t)

      pixels[i] = color[0]
      pixels[i + 1] = color[1]
      pixels[i + 2] = color[2]
      pixels[i + 3] = Math.floor(alpha * opacity)
    }

    offCtx.putImageData(imageData, 0, 0)
    ctx.drawImage(offCanvas, 0, 0)

    // ⭐ 恢复裁剪区域
    ctx.restore()
  }

  function renderAll() {
    regions.forEach(function (region) {
      // 渲染主 Canvas
      renderRegion(region)

      // 渲染冻结区域的 Canvas
      if (region.frozenAreas) {
        region.frozenAreas.forEach(function (frozenArea) {
          renderRegion(frozenArea)
        })
      }
    })
  }

  // ── 收集热力图记录数据（与后端 API 格式统一）────────────
  function collectRecordData(startTime, endTime) {
    // ⭐ 获取完整路由（包括 hash 部分）
    var fullPath = window.location.pathname + window.location.hash
    var record = {
      id: 'record-' + startTime,
      appId: window.__vdata_app_id || 'unknown',
      page: fullPath,
      startTime: startTime,
      endTime: endTime,
      name: formatTimeRange(startTime, endTime),
      stats: {
        totalClicks: totalClickCount,
        totalMoves: totalMoveCount
      },
      regions: []
    }

    // 收集各区域数据
    regions.forEach(function (region) {
      var regionData = {
        id: region.id,
        type: 'main',
        clickData: region.clickData.slice(),  // 复制数组
        moveData: region.moveData.slice(),
        gridSize: GRID_SIZE,
        canvasWidth: region.canvas.width,
        canvasHeight: region.canvas.height
      }
      record.regions.push(regionData)

      // 冻结区域数据
      if (region.frozenAreas) {
        region.frozenAreas.forEach(function (fa) {
          var frozenData = {
            id: fa.id,
            type: fa.type,  // 'column' | 'row' | 'corner'
            clickData: fa.clickData.slice(),
            moveData: fa.moveData.slice(),
            gridSize: GRID_SIZE,
            canvasWidth: fa.canvas.width,
            canvasHeight: fa.canvas.height
          }
          record.regions.push(frozenData)
        })
      }
    })

    console.log('[vdata-heatmap] 收集记录数据:', record)
    return record
  }

  // ── 加载历史记录数据并渲染 ───────────────────────────
  function loadRecordData(record) {
    console.log('[vdata-heatmap] 加载历史记录:', record.name, 'regions数量:', record.regions.length)

    // ⭐ 如果 regions 未初始化，先初始化
    if (regions.length === 0) {
      console.log('[vdata-heatmap] regions 未初始化，开始初始化...')
      initRegions()

      // 等待 DOM 更新完成后再继续
      setTimeout(function () {
        console.log('[vdata-heatmap] regions 初始化完成，数量:', regions.length)
        doLoadRecordData(record)
      }, 100)
    } else {
      console.log('[vdata-heatmap] regions 已存在，数量:', regions.length)
      doLoadRecordData(record)
    }
  }

  // ── 实际加载历史数据 ─────────────────────────────────
  function doLoadRecordData(record) {
    console.log('[vdata-heatmap] 开始恢复数据，regions数量:', regions.length)

    // 清除当前数据
    regions.forEach(function (r) {
      r.clickData = []
      r.moveData = []
      if (r.frozenAreas) {
        r.frozenAreas.forEach(function (fa) {
          fa.clickData = []
          fa.moveData = []
        })
      }
    })

    // 恢复记录数据
    record.regions.forEach(function (regionData) {
      console.log('[vdata-heatmap] 恢复区域数据:', regionData.id, 'type:', regionData.type, 'clickData:', regionData.clickData.length, 'moveData:', regionData.moveData.length)

      // 找对应的 region 或 frozenArea
      if (regionData.type === 'main') {
        var region = regions.find(function (r) { return r.id === regionData.id })
        if (region) {
          region.clickData = regionData.clickData.slice()
          region.moveData = regionData.moveData.slice()
          console.log('[vdata-heatmap] 主区域数据已恢复:', region.id, 'clickData:', region.clickData.length)
        } else {
          console.warn('[vdata-heatmap] 未找到主区域:', regionData.id)
        }
      } else {
        // 冻结区域：遍历所有 region 的 frozenAreas
        var found = false
        regions.forEach(function (r) {
          if (r.frozenAreas) {
            var fa = r.frozenAreas.find(function (f) { return f.id === regionData.id })
            if (fa) {
              fa.clickData = regionData.clickData.slice()
              fa.moveData = regionData.moveData.slice()
              console.log('[vdata-heatmap] 冻结区域数据已恢复:', fa.id, 'type:', fa.type, 'clickData:', fa.clickData.length)
              found = true
            }
          }
        })
        if (!found) {
          console.warn('[vdata-heatmap] 未找到冻结区域:', regionData.id)
        }
      }
    })

    // 更新统计
    totalClickCount = record.stats.totalClicks
    totalMoveCount = record.stats.totalMoves

    console.log('[vdata-heatmap] 数据恢复完成，准备渲染，点击数:', totalClickCount, '移动数:', totalMoveCount)

    // 渲染
    visible = true
    canRender = true  // ⭐ 只允许渲染，不监听事件（active 保持 false）
    active = false  // ⭐ 确保不监听事件
    scheduleRender()

    send('stats', {
      clickCount: totalClickCount,
      moveCount: totalMoveCount
    })
  }

  // ── 格式化时间区间 ───────────────────────────────────
  function formatTimeRange(start, end) {
    var startDate = new Date(start)
    var endDate = new Date(end)

    var startStr = formatTime(startDate)
    var endStr = formatTime(endDate)

    return startStr + ' - ' + endStr
  }

  function formatTime(date) {
    var hours = String(date.getHours()).padStart(2, '0')
    var minutes = String(date.getMinutes()).padStart(2, '0')
    var seconds = String(date.getSeconds()).padStart(2, '0')
    return hours + ':' + minutes + ':' + seconds
  }

  // ── 发送消息到父窗口 ─────────────────────────────────
  function send(type, payload) {
    payload.source = 'vdata-heatmap'
    payload.type = type
    payload.timestamp = Date.now()

    console.log('[vdata-heatmap] 发送消息到父窗口:', {
      type: type,
      source: payload.source,
      hasRecord: !!payload.record,
      recordName: payload.record?.name
    })

    try {
      window.parent.postMessage(payload, ORIGIN)
      console.log('[vdata-heatmap] 消息发送成功')
    } catch (e) {
      console.error('[vdata-heatmap] 消息发送失败:', e)
    }
  }

  // ── 接收父窗口控制指令 ───────────────────────────────
  function handleControl(msg) {
    if (!msg || msg.source !== 'vdata-admin') return

    var action = msg.action

    switch (action) {
      case 'start':
        active = true
        canRender = true
        visible = true
        initRegions()
        scheduleRender()
        // ⭐ 记录开始时间和 appId
        window.__vdata_record_start_time = Date.now()
        if (msg.appId) {
          window.__vdata_app_id = msg.appId
        }
        console.log('[vdata-heatmap] 开始采集，时间:', window.__vdata_record_start_time, 'appId:', window.__vdata_app_id)
        break

      case 'stop':
        active = false  // ⭐ 只停止事件监听，保持 canRender=true 以便查看历史记录
        console.log('[vdata-heatmap] 停止采集')
        // ⭐ 收集数据并发送到父窗口保存
        if (window.__vdata_record_start_time) {
          console.log('[vdata-heatmap] 开始收集数据，时间范围:', window.__vdata_record_start_time, '-', Date.now())
          var recordData = collectRecordData(window.__vdata_record_start_time, Date.now())
          console.log('[vdata-heatmap] 收集完成，准备发送:', recordData.name, '点击数:', recordData.stats.totalClicks)
          send('saveRecord', recordData)
          window.__vdata_record_start_time = null
        } else {
          console.warn('[vdata-heatmap] 未找到开始时间，无法保存记录')
        }
        break

      case 'toggle':
        visible = !visible
        regions.forEach(function (r) {
          r.canvas.style.display = visible ? 'block' : 'none'
          // 冻结区域的 Canvas
          if (r.frozenAreas) {
            r.frozenAreas.forEach(function (fa) {
              fa.canvas.style.display = visible ? 'block' : 'none'
            })
          }
        })
        scheduleRender()
        break

      case 'clear':
        regions.forEach(function (r) {
          r.clickData = []
          r.moveData = []
          r.ctx.clearRect(0, 0, r.canvas.width, r.canvas.height)
          // 冻结区域的数据
          if (r.frozenAreas) {
            r.frozenAreas.forEach(function (fa) {
              fa.clickData = []
              fa.moveData = []
              fa.ctx.clearRect(0, 0, fa.canvas.width, fa.canvas.height)
            })
          }
        })
        totalClickCount = 0
        totalMoveCount = 0
        send('stats', { clickCount: 0, moveCount: 0 })
        break

      case 'setOpacity':
        if (msg.opacity != null) {
          opacity = msg.opacity
          scheduleRender()
        }
        break

      case 'setMode':
        if (msg.mode === 'click' || msg.mode === 'move') {
          currentMode = msg.mode
          scheduleRender()
        }
        break

      case 'redetect':
        initRegions()
        scheduleRender()
        break

      case 'loadRecord':
        // ⭐ 加载历史记录
        if (msg.record) {
          loadRecordData(msg.record)
        }
        break
    }
  }

  window.addEventListener('message', function (e) {
    handleControl(e.data)
  })

  // ── 监听路由变化并发送 pagechange 事件 ───────────────
  var currentPath = window.location.pathname + window.location.hash

  function checkRouteChange() {
    var newPath = window.location.pathname + window.location.hash
    if (newPath !== currentPath) {
      currentPath = newPath
      send('pagechange', { page: currentPath })
      console.log('[vdata-heatmap] 路由变化:', currentPath)
    }
  }

  // 监听 hashchange 事件
  window.addEventListener('hashchange', checkRouteChange)

  // 监听 popstate 事件（history API）
  window.addEventListener('popstate', checkRouteChange)

  // ⭐ 拦截 pushState/replaceState 以监听 SPA 路由变化
  var originalPushState = history.pushState
  var originalReplaceState = history.replaceState

  history.pushState = function () {
    originalPushState.apply(this, arguments)
    checkRouteChange()
  }

  history.replaceState = function () {
    originalReplaceState.apply(this, arguments)
    checkRouteChange()
  }

  // ── Click 事件 ────────────────────────────────────────
  document.addEventListener('click', function (e) {
    if (!active || e.button !== 0) return

    var targetInfo = findTargetRegion(e)
    if (!targetInfo || !targetInfo.region) return

    var region = targetInfo.region
    var frozenArea = targetInfo.frozenArea
    var frozenType = targetInfo.frozenType
    var point = targetInfo.point

    // 选择目标 Canvas
    var targetCanvas = frozenArea || region

    // 调试日志
    console.log('[vdata-heatmap] 点击:', {
      归属: frozenType || '主区域',
      坐标: point,
      Canvas尺寸: targetCanvas.canvas.width + 'x' + targetCanvas.canvas.height
    })

    addPoint(targetCanvas, 'click', point.x, point.y)
    scheduleRender()
  }, true)

  // ── Mousemove 事件（节流）─────────────────────────────
  var lastMoveTime = 0

  document.addEventListener('mousemove', function (e) {
    if (!active) return

    var now = Date.now()
    if (now - lastMoveTime < THROTTLE_MS) return
    lastMoveTime = now

    var targetInfo = findTargetRegion(e)
    if (!targetInfo || !targetInfo.region) return

    var region = targetInfo.region
    var frozenArea = targetInfo.frozenArea
    var frozenType = targetInfo.frozenType
    var point = targetInfo.point

    // 选择目标 Canvas
    var targetCanvas = frozenArea || region

    addPoint(targetCanvas, 'move', point.x, point.y)
    scheduleRender()
  }, { capture: true, passive: true })

  // ── DOM 变化监听（重新检测区域）──────────────────────
  function setupMutationObserver() {
    if (typeof MutationObserver === 'undefined') return

    mutationObserver = new MutationObserver(function () {
      if (!active) return

      if (resizeTimer) clearTimeout(resizeTimer)
      resizeTimer = setTimeout(function () {
        // 检查是否有新的滚动容器
        var newContainers = detectScrollContainers()
        var needsReinit = false

        // 简单判断：数量变化或尺寸变化
        if (newContainers.length !== regions.length) {
          needsReinit = true
        } else {
          for (var i = 0; i < newContainers.length; i++) {
            var existing = regions.find(function (r) {
              return r.element === newContainers[i].element
            })
            if (!existing) {
              needsReinit = true
              break
            }
            // 检查尺寸变化
            if (existing.canvas.width !== newContainers[i].element.scrollWidth - existing.frozenColumnWidth ||
                existing.canvas.height !== newContainers[i].element.scrollHeight - existing.frozenRowHeight) {
              resizeCanvas(existing.canvas, newContainers[i].element, existing.frozenColumnWidth, existing.frozenRowHeight)
            }
          }
        }

        if (needsReinit) {
          initRegions()
        }
        scheduleRender()
      }, 500)
    })

    mutationObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: false
    })
  }

  // ── 页面尺寸变化 ─────────────────────────────────────
  window.addEventListener('resize', function () {
    if (!active) return

    regions.forEach(function (r) {
      resizeCanvas(r.canvas, r.element, r.frozenColumnWidth, r.frozenRowHeight)

      // 更新冻结区域的 Canvas 尺寸
      if (r.frozenAreas) {
        r.frozenAreas.forEach(function (fa) {
          resizeFrozenCanvas(fa, r.element, r.frozenColumnWidth, r.frozenRowHeight)
        })
      }
    })
    scheduleRender()
  })

  // ── 初始化 ───────────────────────────────────────────
  if (document.readyState === 'complete') {
    setupMutationObserver()
  } else {
    window.addEventListener('load', function () {
      setupMutationObserver()
    }, { once: true })
  }

  console.log('[vdata-heatmap] Tracker loaded, waiting for control signal...')

})()