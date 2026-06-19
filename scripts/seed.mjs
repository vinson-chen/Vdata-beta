/**
 * 生成模拟数据脚本
 * 运行: node scripts/seed.mjs
 */
import Database from 'better-sqlite3'
import { randomUUID } from 'crypto'
import { mkdirSync, existsSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DB_PATH = join(__dirname, '../packages/server/vdata.db')

// 确保目录存在
mkdirSync(dirname(DB_PATH), { recursive: true })

const db = new Database(DB_PATH)
db.pragma('journal_mode = WAL')

// 建表
db.exec(`
  CREATE TABLE IF NOT EXISTS apps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS click_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_role TEXT,
    device_type TEXT NOT NULL,
    browser TEXT,
    os TEXT,
    screen_size TEXT,
    page TEXT NOT NULL,
    click_x INTEGER NOT NULL,
    click_y INTEGER NOT NULL,
    scroll_x INTEGER DEFAULT 0,
    scroll_y INTEGER DEFAULT 0,
    viewport_width INTEGER NOT NULL,
    viewport_height INTEGER NOT NULL,
    target_tag TEXT,
    target_id TEXT,
    target_class TEXT,
    target_xpath TEXT,
    target_text TEXT,
    target_track_id TEXT,
    timestamp INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_events_app_page ON click_events(app_id, page);
  CREATE INDEX IF NOT EXISTS idx_events_timestamp ON click_events(timestamp);
  CREATE INDEX IF NOT EXISTS idx_events_user ON click_events(user_id);
  CREATE INDEX IF NOT EXISTS idx_events_role ON click_events(user_role);
  CREATE INDEX IF NOT EXISTS idx_events_device ON click_events(device_type);
`)

const APP_ID = 'demo-app'

// 插入应用
db.prepare('INSERT OR IGNORE INTO apps (id, name) VALUES (?, ?)').run(APP_ID, '演示应用')

// 模拟配置
const PAGES = [
  '/dashboard',
  '/users',
  '/orders',
  '/products',
  '/settings',
  '/reports',
]

const ROLES = ['admin', 'editor', 'viewer', null]
const DEVICES = ['desktop', 'mobile', 'tablet']
const BROWSERS = ['Chrome', 'Firefox', 'Safari', 'Edge']
const OS_LIST = ['macOS 14.5', 'Windows 10', 'Windows 11', 'iOS 17', 'Android 14']

// 每个页面的热区中心（模拟真实场景：用户倾向点击某些区域）
const PAGE_HOTSPOTS = {
  '/dashboard': [
    { x: 960, y: 100, spread: 80, tag: 'nav', text: '导航菜单' },
    { x: 200, y: 300, spread: 60, tag: 'div', text: '数据卡片-今日订单' },
    { x: 500, y: 300, spread: 60, tag: 'div', text: '数据卡片-今日用户' },
    { x: 800, y: 300, spread: 60, tag: 'div', text: '数据卡片-今日收入' },
    { x: 1100, y: 300, spread: 60, tag: 'div', text: '数据卡片-转化率' },
    { x: 600, y: 550, spread: 100, tag: 'div', text: '趋势图表' },
    { x: 300, y: 750, spread: 80, tag: 'table', text: '最近订单' },
    { x: 1800, y: 80, spread: 40, tag: 'button', text: '用户头像' },
  ],
  '/users': [
    { x: 960, y: 100, spread: 80, tag: 'nav', text: '导航菜单' },
    { x: 300, y: 200, spread: 60, tag: 'button', text: '添加用户', trackId: 'add-user' },
    { x: 300, y: 350, spread: 80, tag: 'input', text: '搜索用户', trackId: 'search-user' },
    { x: 600, y: 500, spread: 120, tag: 'table', text: '用户列表' },
    { x: 1700, y: 500, spread: 40, tag: 'button', text: '编辑' },
    { x: 1800, y: 500, spread: 40, tag: 'button', text: '删除' },
    { x: 960, y: 800, spread: 60, tag: 'button', text: '下一页' },
  ],
  '/orders': [
    { x: 960, y: 100, spread: 80, tag: 'nav', text: '导航菜单' },
    { x: 200, y: 200, spread: 50, tag: 'button', text: '新建订单', trackId: 'create-order' },
    { x: 500, y: 200, spread: 50, tag: 'select', text: '状态筛选' },
    { x: 960, y: 400, spread: 150, tag: 'table', text: '订单列表' },
    { x: 1500, y: 400, spread: 40, tag: 'button', text: '查看详情' },
    { x: 960, y: 750, spread: 60, tag: 'nav', text: '分页' },
  ],
  '/products': [
    { x: 960, y: 100, spread: 80, tag: 'nav', text: '导航菜单' },
    { x: 200, y: 200, spread: 50, tag: 'button', text: '添加商品', trackId: 'add-product' },
    { x: 400, y: 200, spread: 50, tag: 'button', text: '批量导入' },
    { x: 960, y: 450, spread: 120, tag: 'div', text: '商品卡片列表' },
    { x: 400, y: 750, spread: 60, tag: 'button', text: '加载更多' },
  ],
  '/settings': [
    { x: 960, y: 100, spread: 80, tag: 'nav', text: '导航菜单' },
    { x: 300, y: 300, spread: 80, tag: 'form', text: '基本设置' },
    { x: 300, y: 500, spread: 60, tag: 'input', text: '站点名称' },
    { x: 300, y: 650, spread: 60, tag: 'input', text: '联系邮箱' },
    { x: 500, y: 850, spread: 50, tag: 'button', text: '保存设置', trackId: 'save-settings' },
  ],
  '/reports': [
    { x: 960, y: 100, spread: 80, tag: 'nav', text: '导航菜单' },
    { x: 300, y: 200, spread: 60, tag: 'select', text: '报表类型' },
    { x: 600, y: 200, spread: 60, tag: 'button', text: '生成报表', trackId: 'gen-report' },
    { x: 960, y: 450, spread: 150, tag: 'div', text: '报表图表' },
    { x: 1700, y: 200, spread: 40, tag: 'button', text: '导出' },
  ],
}

// 生成高斯分布随机数
function gaussianRandom(mean, stddev) {
  let u = 0, v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  const num = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)
  return Math.round(num * stddev + mean)
}

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

// 生成用户 ID 池（500个用户）
const USER_IDS = Array.from({ length: 500 }, () => randomUUID())

console.log('开始生成模拟数据...')

const insertStmt = db.prepare(`
  INSERT INTO click_events (
    app_id, user_id, user_role, device_type, browser, os, screen_size,
    page, click_x, click_y, scroll_x, scroll_y,
    viewport_width, viewport_height,
    target_tag, target_id, target_class, target_xpath, target_text, target_track_id,
    timestamp
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const insertMany = db.transaction((events) => {
  for (const e of events) {
    insertStmt.run(...e)
  }
})

const now = Date.now()
const ONE_DAY = 24 * 60 * 60 * 1000
const TOTAL_EVENTS = 50000

const allEvents = []
let eventId = 0

for (let i = 0; i < TOTAL_EVENTS; i++) {
  const page = randomFrom(PAGES)
  const hotspots = PAGE_HOTSPOTS[page]
  const hotspot = randomFrom(hotspots)

  // 80% 的点击集中在热点区域，20% 随机分布
  const isHotClick = Math.random() < 0.8
  let clickX, clickY

  if (isHotClick) {
    clickX = gaussianRandom(hotspot.x, hotspot.spread)
    clickY = gaussianRandom(hotspot.y, hotspot.spread)
  } else {
    clickX = Math.round(Math.random() * 1920)
    clickY = Math.round(Math.random() * 1200)
  }

  // 限制在视口范围内
  clickX = Math.max(0, Math.min(1920, clickX))
  clickY = Math.max(0, Math.min(1200, clickY))

  const userId = randomFrom(USER_IDS)
  const role = randomFrom(ROLES)
  const device = randomFrom(DEVICES)
  const viewportW = device === 'mobile' ? randomFrom([375, 414, 390]) : device === 'tablet' ? 1024 : 1920
  const viewportH = device === 'mobile' ? randomFrom([667, 896, 844]) : device === 'tablet' ? 768 : 1080

  // 时间分布：工作日白天多，晚上少
  const daysAgo = Math.floor(Math.random() * 30)
  const hourOfDay = Math.random() < 0.7
    ? Math.floor(Math.random() * 10) + 9  // 9-18 点，70% 概率
    : Math.floor(Math.random() * 24)       // 其他时间
  const timestamp = now - daysAgo * ONE_DAY + hourOfDay * 3600 * 1000

  const scrollY = Math.random() < 0.3 ? Math.round(Math.random() * 500) : 0

  allEvents.push([
    APP_ID,
    userId,
    role,
    device,
    randomFrom(BROWSERS),
    randomFrom(OS_LIST),
    `${viewportW}x${viewportH}`,
    page,
    clickX,
    clickY,
    0,
    scrollY,
    viewportW,
    viewportH,
    hotspot.tag,
    null,
    `v-${hotspot.tag}-style`,
    `//html/body/div/main/${hotspot.tag}`,
    hotspot.text,
    hotspot.trackId || null,
    timestamp,
  ])

  // 分批写入
  if (allEvents.length >= 5000) {
    insertMany(allEvents)
    eventId += allEvents.length
    console.log(`  已生成 ${eventId} / ${TOTAL_EVENTS} 条...`)
    allEvents.length = 0
  }
}

// 写入剩余
if (allEvents.length > 0) {
  insertMany(allEvents)
  eventId += allEvents.length
}

console.log(`\n✅ 完成! 共生成 ${eventId} 条模拟点击数据`)
console.log(`📊 数据库: ${DB_PATH}`)
console.log(`\n页面数据量:`)

const counts = db.prepare(`
  SELECT page, COUNT(*) as count
  FROM click_events
  WHERE app_id = ?
  GROUP BY page
  ORDER BY count DESC
`).all(APP_ID)

for (const row of counts) {
  console.log(`  ${row.page}: ${row.count} 次点击`)
}

db.close()