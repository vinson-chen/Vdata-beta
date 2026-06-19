import { Router, Request, Response } from 'express'
import { getSupabase } from './database'
import { processElementBatch } from './element-naming'
import type { SupabaseClient } from '@supabase/supabase-js'

const router = Router()

/**
 * 批量写入点击事件
 */
interface ClickEventItem {
  eventType?: 'click'
  timestamp: number
  x: number
  y: number
  page: string
  target: {
    tag: string
    id?: string
    className?: string
    xpath?: string
    text?: string
    trackId?: string
    iconName?: string
  }
  viewport: { width: number; height: number }
  scroll: { x: number; y: number }
  screenshot?: string
  screenshotDedupeKey?: string
}

interface MoveEventItem {
  eventType: 'move'
  timestamp: number
  x: number
  y: number
  page: string
  viewport: { width: number; height: number }
  scroll: { x: number; y: number }
}

interface ScrollEventItem {
  eventType: 'scroll'
  timestamp: number
  page: string
  scrollY: number
  scrollDepth: number
  maxDepth?: number
  viewport: { height: number }
  fullPageHeight?: number
}

type AnyEventItem = ClickEventItem | MoveEventItem | ScrollEventItem

interface TrackPayload {
  appId: string
  userId: string
  userRole?: string
  deviceType: string
  browser?: string
  os?: string
  screenSize?: string
  events: AnyEventItem[]
  reportedAt: number
}

router.post('/track', async (req: Request, res: Response) => {
  try {
    const payload: TrackPayload = req.body

    if (!payload.appId || !payload.events || payload.events.length === 0) {
      res.status(400).json({ error: 'appId and events are required' })
      return
    }

    const supabase = getSupabase()

    // 确保 app 存在
    const { data: existingApp } = await supabase
      .from('apps')
      .select('id')
      .eq('id', payload.appId)
      .limit(1)

    if (!existingApp || existingApp.length === 0) {
      await supabase.from('apps').insert({ id: payload.appId, name: payload.appId })
    }

    // 分离不同类型的事件
    const clickEvents: any[] = []
    const moveEvents: any[] = []
    const scrollEvents: any[] = []
    const screenshots: any[] = []

    for (const event of payload.events) {
      const eventType = (event as any).eventType || 'click'

      if (eventType === 'move') {
        const e = event as MoveEventItem
        moveEvents.push({
          app_id: payload.appId,
          user_id: payload.userId,
          user_role: payload.userRole || null,
          device_type: payload.deviceType,
          page: e.page,
          move_x: e.x,
          move_y: e.y,
          scroll_x: e.scroll?.x || 0,
          scroll_y: e.scroll?.y || 0,
          viewport_width: e.viewport?.width || 0,
          viewport_height: e.viewport?.height || 0,
          timestamp: e.timestamp,
        })
      } else if (eventType === 'scroll') {
        const e = event as ScrollEventItem
        scrollEvents.push({
          app_id: payload.appId,
          user_id: payload.userId,
          user_role: payload.userRole || null,
          device_type: payload.deviceType,
          page: e.page,
          scroll_y: e.scrollY,
          scroll_depth: e.scrollDepth,
          max_depth: e.maxDepth ?? null,
          viewport_height: e.viewport?.height || 0,
          full_page_height: e.fullPageHeight ?? null,
          timestamp: e.timestamp,
        })
      } else {
        // click（默认）
        const e = event as ClickEventItem
        clickEvents.push({
          app_id: payload.appId,
          user_id: payload.userId,
          user_role: payload.userRole || null,
          device_type: payload.deviceType,
          browser: payload.browser || null,
          os: payload.os || null,
          screen_size: payload.screenSize || null,
          page: e.page,
          click_x: e.x,
          click_y: e.y,
          scroll_x: e.scroll?.x || 0,
          scroll_y: e.scroll?.y || 0,
          viewport_width: e.viewport?.width || 0,
          viewport_height: e.viewport?.height || 0,
          target_tag: e.target?.tag || null,
          target_id: e.target?.id || null,
          target_class: e.target?.className || null,
          target_xpath: e.target?.xpath || null,
          target_text: e.target?.text || null,
          target_track_id: e.target?.trackId || null,
          target_icon_name: e.target?.iconName || null,
          screenshot_dedupe_key: e.screenshotDedupeKey || null,
          timestamp: e.timestamp,
        })

        // 截图单独处理（去重）
        if (e.screenshot && e.screenshotDedupeKey && e.page) {
          screenshots.push({
            app_id: payload.appId,
            page: e.page,
            dedupe_key: e.screenshotDedupeKey,
            screenshot: e.screenshot,
          })
        }
      }
    }

    // 批量插入（并行）
    const insertPromises: Promise<any>[] = []

    if (clickEvents.length > 0) {
      insertPromises.push(supabase.from('click_events').insert(clickEvents))
    }
    if (moveEvents.length > 0) {
      insertPromises.push(supabase.from('move_events').insert(moveEvents))
    }
    if (scrollEvents.length > 0) {
      insertPromises.push(supabase.from('scroll_events').insert(scrollEvents))
    }
    if (screenshots.length > 0) {
      // 截图表有唯一约束，插入失败说明已存在，忽略即可
      insertPromises.push(
        supabase.from('element_screenshots').insert(screenshots).then(({ error }) => {
          if (error && error.code !== '23505') {
            // 23505 是唯一约束冲突，可以忽略
            console.error('[Vdata] 截图插入失败:', error.message)
          }
          return { error: null }
        })
      )
    }

    await Promise.all(insertPromises)

    res.json({ success: true, count: payload.events.length })
  } catch (error) {
    console.error('[Vdata] 写入事件失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 查询热力图数据
 * type: click（默认）| move | scroll
 */
router.get('/heatmap', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, page, start, end, userRole, deviceType, type = 'click' } = req.query

    if (!appId || !page) {
      res.status(400).json({ error: 'appId and page are required' })
      return
    }

    let query: any

    if (type === 'move') {
      query = supabase
        .from('move_events')
        .select('move_x, move_y, viewport_width, viewport_height, scroll_x, scroll_y, timestamp')
        .eq('app_id', appId)
        .eq('page', page)
    } else if (type === 'scroll') {
      query = supabase
        .from('scroll_events')
        .select('scroll_y, scroll_depth, max_depth, viewport_height, full_page_height, timestamp')
        .eq('app_id', appId)
        .eq('page', page)
    } else {
      query = supabase
        .from('click_events')
        .select(
          'click_x, click_y, viewport_width, viewport_height, scroll_x, scroll_y, target_tag, target_id, target_class, target_xpath, target_text, target_track_id, timestamp'
        )
        .eq('app_id', appId)
        .eq('page', page)
    }

    if (start) {
      query = query.gte('timestamp', Number(start))
    }
    if (end) {
      query = query.lte('timestamp', Number(end))
    }
    if (userRole) {
      query = query.eq('user_role', userRole)
    }
    if (deviceType) {
      query = query.eq('device_type', deviceType)
    }

    // 限制条数
    const limit = type === 'move' ? 100000 : 50000
    query = query.order('timestamp', { ascending: false }).limit(limit)

    const { data, error } = await query

    if (error) {
      console.error('[Vdata] 查询热力图失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    // 转换字段名（snake_case → camelCase）
    const events = (data || []).map((row: any) => {
      if (type === 'move') {
        return {
          x: row.move_x,
          y: row.move_y,
          viewport_width: row.viewport_width,
          viewport_height: row.viewport_height,
          scroll_x: row.scroll_x,
          scroll_y: row.scroll_y,
          timestamp: row.timestamp,
        }
      } else if (type === 'scroll') {
        return {
          scroll_y: row.scroll_y,
          scroll_depth: row.scroll_depth,
          max_depth: row.max_depth,
          viewport_height: row.viewport_height,
          full_page_height: row.full_page_height,
          timestamp: row.timestamp,
        }
      } else {
        return {
          x: row.click_x,
          y: row.click_y,
          viewport_width: row.viewport_width,
          viewport_height: row.viewport_height,
          scroll_x: row.scroll_x,
          scroll_y: row.scroll_y,
          target_tag: row.target_tag,
          target_id: row.target_id,
          target_class: row.target_class,
          target_xpath: row.target_xpath,
          target_text: row.target_text,
          target_track_id: row.target_track_id,
          timestamp: row.timestamp,
        }
      }
    })

    res.json({ success: true, data: events, total: events.length })
  } catch (error) {
    console.error('[Vdata] 查询热力图数据失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 查询统计概览
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, start, end } = req.query

    if (!appId) {
      res.status(400).json({ error: 'appId is required' })
      return
    }

    // 构建基础查询条件
    let baseQuery = supabase.from('click_events').select('*', { count: 'exact' }).eq('app_id', appId)

    if (start) {
      baseQuery = baseQuery.gte('timestamp', Number(start))
    }
    if (end) {
      baseQuery = baseQuery.lte('timestamp', Number(end))
    }

    // 总点击量
    const { count: totalClicks, error: countError } = await baseQuery
    if (countError) {
      console.error('[Vdata] 统计查询失败:', countError.message)
    }

    // 独立用户数（需要聚合查询，Supabase 不直接支持，用 RPC 或多次查询）
    // 这里简化为查询所有 user_id 后去重
    const { data: userIds } = await supabase
      .from('click_events')
      .select('user_id')
      .eq('app_id', appId)
      .gte('timestamp', start ? Number(start) : 0)
      .lte('timestamp', end ? Number(end) : Date.now())

    const uniqueUsers = new Set((userIds || []).map((r: any) => r.user_id)).size

    // 按页面统计 Top 10
    const { data: allPageEvents } = await supabase
      .from('click_events')
      .select('page, user_id')
      .eq('app_id', appId)
      .gte('timestamp', start ? Number(start) : 0)
      .lte('timestamp', end ? Number(end) : Date.now())
      .limit(10000) // Supabase 单次查询最大条数限制

    const pageMap = new Map<string, { clicks: number; users: Set<string> }>();
    (allPageEvents || []).forEach((row: any) => {
      const page = row.page
      if (!pageMap.has(page)) {
        pageMap.set(page, { clicks: 0, users: new Set() })
      }
      const stats = pageMap.get(page)!
      stats.clicks++
      stats.users.add(row.user_id)
    })

    const topPages = Array.from(pageMap.entries())
      .map(([page, stats]) => ({ page, clicks: stats.clicks, users: stats.users.size }))
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 10)

    // 按设备类型统计
    const { data: deviceData } = await supabase
      .from('click_events')
      .select('device_type')
      .eq('app_id', appId)
      .gte('timestamp', start ? Number(start) : 0)
      .lte('timestamp', end ? Number(end) : Date.now())

    const deviceCounts = new Map<string, number>();
    (deviceData || []).forEach((row: any) => {
      const device = row.device_type
      deviceCounts.set(device, (deviceCounts.get(device) || 0) + 1)
    })
    const byDevice = Array.from(deviceCounts.entries())
      .map(([device_type, count]) => ({ device_type, count }))
      .sort((a, b) => b.count - a.count)

    // 按角色统计
    const { data: roleData } = await supabase
      .from('click_events')
      .select('user_role')
      .eq('app_id', appId)
      .gte('timestamp', start ? Number(start) : 0)
      .lte('timestamp', end ? Number(end) : Date.now())

    const roleCounts = new Map<string, number>();
    (roleData || []).forEach((row: any) => {
      const role = row.user_role || 'unknown'
      roleCounts.set(role, (roleCounts.get(role) || 0) + 1)
    })
    const byRole = Array.from(roleCounts.entries())
      .map(([user_role, count]) => ({ user_role, count }))
      .sort((a, b) => b.count - a.count)

    // 页面列表
    const pages = Array.from(pageMap.keys()).sort()

    // 每日趋势（简化实现，查询数据后在内存聚合）
    const { data: dailyData } = await supabase
      .from('click_events')
      .select('timestamp, user_id')
      .eq('app_id', appId)
      .gte('timestamp', start ? Number(start) : 0)
      .lte('timestamp', end ? Number(end) : Date.now())
      .order('timestamp', { ascending: false })
      .limit(10000)

    const dailyMap = new Map<string, { clicks: number; users: Set<string> }>();
    (dailyData || []).forEach((row: any) => {
      const date = new Date(row.timestamp).toISOString().split('T')[0]
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { clicks: 0, users: new Set() })
      }
      const stats = dailyMap.get(date)!
      stats.clicks++
      stats.users.add(row.user_id)
    })

    const dailyTrend = Array.from(dailyMap.entries())
      .map(([date, stats]) => ({ date, clicks: stats.clicks, users: stats.users.size }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-30)

    res.json({
      success: true,
      data: {
        totalClicks: totalClicks || 0,
        uniqueUsers,
        topPages,
        byDevice,
        byRole,
        dailyTrend,
        pages,
      },
    })
  } catch (error) {
    console.error('[Vdata] 查询统计失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 获取页面列表
 */
router.get('/pages', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId } = req.query

    if (!appId) {
      res.status(400).json({ error: 'appId is required' })
      return
    }

    // Supabase 不支持 GROUP BY，需要在内存聚合
    const { data, error } = await supabase
      .from('click_events')
      .select('page, user_id, timestamp')
      .eq('app_id', appId)
      .order('timestamp', { ascending: false })
      .limit(50000)

    if (error) {
      console.error('[Vdata] 查询页面列表失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    const pageMap = new Map<
      string,
      { clicks: number; users: Set<string>; firstSeen: number; lastSeen: number }
    >();

    (data || []).forEach((row: any) => {
      const page = row.page
      if (!pageMap.has(page)) {
        pageMap.set(page, {
          clicks: 0,
          users: new Set(),
          firstSeen: row.timestamp,
          lastSeen: row.timestamp,
        })
      }
      const stats = pageMap.get(page)!
      stats.clicks++
      stats.users.add(row.user_id)
      stats.firstSeen = Math.min(stats.firstSeen, row.timestamp)
      stats.lastSeen = Math.max(stats.lastSeen, row.timestamp)
    })

    const pages = Array.from(pageMap.entries())
      .map(([page, stats]) => ({
        page,
        clicks: stats.clicks,
        users: stats.users.size,
        firstSeen: stats.firstSeen,
        lastSeen: stats.lastSeen,
      }))
      .sort((a, b) => b.clicks - a.clicks)

    res.json({ success: true, data: pages })
  } catch (error) {
    console.error('[Vdata] 查询页面列表失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 获取滚动深度分析
 */
router.get('/scroll-depth', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, page, start, end } = req.query

    if (!appId || !page) {
      res.status(400).json({ error: 'appId and page are required' })
      return
    }

    let query = supabase
      .from('scroll_events')
      .select('user_id, max_depth')
      .eq('app_id', appId)
      .eq('page', page)

    if (start) {
      query = query.gte('timestamp', Number(start))
    }
    if (end) {
      query = query.lte('timestamp', Number(end))
    }

    const { data, error } = await query

    if (error) {
      console.error('[Vdata] 查询滚动深度失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    // 按 user_id 取最大深度
    const maxByUser = new Map<string, number>();
    (data || []).forEach((row: any) => {
      const userId = row.user_id
      const depth = row.max_depth || row.scroll_depth || 0
      maxByUser.set(userId, Math.max(maxByUser.get(userId) || 0, depth))
    })

    const totalUsers = maxByUser.size
    if (totalUsers === 0) {
      res.json({ success: true, data: { totalUsers: 0, buckets: [], avgDepth: 0 } })
      return
    }

    // 按 10% 区间统计到达用户数
    const buckets: Array<{ depth: number; users: number; percent: number }> = []
    for (let d = 10; d <= 100; d += 10) {
      const reached = Array.from(maxByUser.values()).filter((depth) => depth >= d - 10).length
      buckets.push({
        depth: d,
        users: reached,
        percent: Math.round((reached / totalUsers) * 100),
      })
    }

    const avgDepth = Math.round(
      Array.from(maxByUser.values()).reduce((sum, d) => sum + d, 0) / totalUsers
    )

    res.json({ success: true, data: { totalUsers, buckets, avgDepth } })
  } catch (error) {
    console.error('[Vdata] 查询滚动深度失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 获取页面元素排行
 */
router.get('/elements', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, page, start, end, limit } = req.query

    if (!appId) {
      res.status(400).json({ error: 'appId is required' })
      return
    }

    let query = supabase
      .from('click_events')
      .select(
        'target_tag, target_class, target_text, target_track_id, target_icon_name, user_id, click_x, click_y, viewport_width, viewport_height, screenshot_dedupe_key'
      )
      .eq('app_id', appId)

    if (page) {
      query = query.eq('page', page)
    }
    if (start) {
      query = query.gte('timestamp', Number(start))
    }
    if (end) {
      query = query.lte('timestamp', Number(end))
    }

    const { data, error } = await query.limit(10000)

    if (error) {
      console.error('[Vdata] 查询元素排行失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    // 转换数据格式（snake_case → camelCase）
    const events = (data || []).map((row: any) => ({
      target_tag: row.target_tag,
      target_class: row.target_class,
      target_text: row.target_text,
      target_track_id: row.target_track_id,
      target_icon_name: row.target_icon_name,
      user_id: row.user_id,
      click_x: row.click_x,
      click_y: row.click_y,
      viewport_width: row.viewport_width,
      viewport_height: row.viewport_height,
      screenshot_dedupe_key: row.screenshot_dedupe_key,
    }))

    // 使用命名算法处理元素
    const elementMap = processElementBatch(events)

    // 转换为数组并排序
    const elements = Array.from(elementMap.entries())
      .map(([elementId, data]) => ({
        elementId,
        displayName: data.displayName,
        group: data.group,
        clicks: data.count,
      }))
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, Number(limit) || 50)

    // 计算每个元素的独立用户数和点击坐标样本
    const elementsWithDetails = await Promise.all(
      elements.map(async (el) => {
        // 找到该元素的所有点击事件
        const elementEvents = events.filter((e) => {
          const named = processElementBatch([e])
          const result = named.get(el.elementId)
          return result && result.count > 0
        })

        const uniqueUsers = new Set(elementEvents.map((e) => e.user_id)).size

        // 提取点击坐标样本（最多 50 个点）
        const samplePoints = elementEvents.slice(0, 50).map((e) => ({
          x: e.click_x,
          y: e.click_y,
          viewport_width: e.viewport_width,
          viewport_height: e.viewport_height,
        }))

        // 提取元素样本属性
        const firstEvent = elementEvents[0]
        const sampleTag = firstEvent?.target_tag || undefined
        const sampleClassName = firstEvent?.target_class || undefined
        const sampleText = firstEvent?.target_text || undefined
        const sampleIconName = firstEvent?.target_icon_name || undefined
        const screenshotDedupeKey = firstEvent?.screenshot_dedupe_key || undefined

        // 查询截图
        let sampleScreenshot: string | undefined = undefined
        if (screenshotDedupeKey && page) {
          const { data: screenshotRow } = await supabase
            .from('element_screenshots')
            .select('screenshot')
            .eq('app_id', appId)
            .eq('page', page)
            .eq('dedupe_key', screenshotDedupeKey)
            .limit(1)

          sampleScreenshot = (screenshotRow?.[0] as any)?.screenshot || undefined
        }

        return {
          ...el,
          users: uniqueUsers,
          samplePoints,
          sampleTag,
          sampleClassName,
          sampleText,
          sampleIconName,
          sampleScreenshot,
        }
      })
    )

    res.json({
      success: true,
      data: elementsWithDetails,
      total: elementMap.size,
    })
  } catch (error) {
    console.error('[Vdata] 查询元素排行失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 获取单个元素详情
 */
router.get('/element-detail', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, page, elementId, start, end } = req.query

    if (!appId || !elementId) {
      res.status(400).json({ error: 'appId and elementId are required' })
      return
    }

    let query = supabase
      .from('click_events')
      .select('timestamp, user_id, user_role, device_type, target_tag, target_class, target_text, target_track_id, target_icon_name')
      .eq('app_id', appId)

    if (page) {
      query = query.eq('page', page)
    }
    if (start) {
      query = query.gte('timestamp', Number(start))
    }
    if (end) {
      query = query.lte('timestamp', Number(end))
    }

    const { data, error } = await query.limit(10000)

    if (error) {
      console.error('[Vdata] 查询元素详情失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    // 匹配 elementId
    const matchedEvents = (data || []).filter((row: any) => {
      const batch = processElementBatch([
        {
          target_tag: row.target_tag,
          target_class: row.target_class,
          target_text: row.target_text,
          target_track_id: row.target_track_id,
          target_icon_name: row.target_icon_name,
        },
      ])
      return batch.has(String(elementId))
    })

    if (matchedEvents.length === 0) {
      res.json({
        success: true,
        data: {
          clicks: 0,
          users: 0,
          byRole: [],
          byDevice: [],
          dailyTrend: [],
        },
      })
      return
    }

    // 统计角色分布
    const roleCounts = new Map<string, number>()
    matchedEvents.forEach((row: any) => {
      const role = row.user_role || 'unknown'
      roleCounts.set(role, (roleCounts.get(role) || 0) + 1)
    })
    const byRole = Array.from(roleCounts.entries())
      .map(([role, count]) => ({
        role,
        count,
        percent: Math.round((count / matchedEvents.length) * 100),
      }))
      .sort((a, b) => b.count - a.count)

    // 统计设备分布
    const deviceCounts = new Map<string, number>()
    matchedEvents.forEach((row: any) => {
      deviceCounts.set(row.device_type, (deviceCounts.get(row.device_type) || 0) + 1)
    })
    const byDevice = Array.from(deviceCounts.entries())
      .map(([device, count]) => ({
        device,
        count,
        percent: Math.round((count / matchedEvents.length) * 100),
      }))
      .sort((a, b) => b.count - a.count)

    // 统计每日趋势
    const dailyCounts = new Map<string, number>()
    matchedEvents.forEach((row: any) => {
      const date = new Date(row.timestamp).toISOString().split('T')[0]
      dailyCounts.set(date, (dailyCounts.get(date) || 0) + 1)
    })
    const dailyTrend = Array.from(dailyCounts.entries())
      .map(([date, clicks]) => ({ date, clicks }))
      .sort((a, b) => a.date.localeCompare(b.date))

    // 独立用户数
    const uniqueUsers = new Set(matchedEvents.map((row: any) => row.user_id)).size

    res.json({
      success: true,
      data: {
        clicks: matchedEvents.length,
        users: uniqueUsers,
        byRole,
        byDevice,
        dailyTrend,
      },
    })
  } catch (error) {
    console.error('[Vdata] 查询元素详情失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 获取元素截图
 */
router.get('/screenshot', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, page, dedupeKey } = req.query

    if (!appId || !page || !dedupeKey) {
      res.status(400).json({ error: 'appId, page and dedupeKey are required' })
      return
    }

    const { data, error } = await supabase
      .from('element_screenshots')
      .select('screenshot')
      .eq('app_id', appId)
      .eq('page', page)
      .eq('dedupe_key', dedupeKey)
      .limit(1)

    if (error) {
      console.error('[Vdata] 查询截图失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    if (!data || data.length === 0) {
      res.status(404).json({ error: 'Screenshot not found' })
      return
    }

    res.json({
      success: true,
      data: {
        screenshot: (data[0] as any).screenshot,
        mimeType: 'image/jpeg',
      },
    })
  } catch (error) {
    console.error('[Vdata] 查询截图失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 接收整页截图
 */
router.post('/page-screenshot', async (req: Request, res: Response) => {
  try {
    const { appId, page, screenshot, viewportWidth, viewportHeight, fullPageHeight } = req.body

    if (!appId || !page || !screenshot) {
      res.status(400).json({ error: 'appId, page and screenshot are required' })
      return
    }

    const supabase = getSupabase()

    // 确保 app 存在
    const { data: existingApp } = await supabase
      .from('apps')
      .select('id')
      .eq('id', appId)
      .limit(1)

    if (!existingApp || existingApp.length === 0) {
      await supabase.from('apps').insert({ id: appId, name: appId })
    }

    // 使用 upsert 实现去重（同页面只保留最新）
    const { error } = await supabase.from('page_screenshots').upsert(
      {
        app_id: appId,
        page,
        screenshot,
        viewport_width: viewportWidth || 0,
        viewport_height: viewportHeight || 0,
        full_page_height: fullPageHeight || 0,
      },
      { onConflict: 'app_id,page' }
    )

    if (error) {
      console.error('[Vdata] 存储整页截图失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    if (process.env.DEBUG) {
      console.log('[Vdata] 整页截图已存储:', appId, page, `${viewportWidth}x${fullPageHeight}`)
    }

    res.json({ success: true })
  } catch (error) {
    console.error('[Vdata] 存储整页截图失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * 获取整页截图
 */
router.get('/page-screenshot', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabase()
    const { appId, page } = req.query

    if (!appId || !page) {
      res.status(400).json({ error: 'appId and page are required' })
      return
    }

    const { data, error } = await supabase
      .from('page_screenshots')
      .select('screenshot, viewport_width, viewport_height, full_page_height')
      .eq('app_id', appId)
      .eq('page', page)
      .limit(1)

    if (error) {
      console.error('[Vdata] 查询整页截图失败:', error.message)
      res.status(500).json({ error: error.message })
      return
    }

    if (!data || data.length === 0) {
      res.status(404).json({ error: 'Page screenshot not found' })
      return
    }

    const row = data[0] as any

    res.json({
      success: true,
      data: {
        screenshot: row.screenshot,
        viewportWidth: row.viewport_width,
        viewportHeight: row.viewport_height,
        fullPageHeight: row.full_page_height,
      },
    })
  } catch (error) {
    console.error('[Vdata] 查询整页截图失败:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

export default router