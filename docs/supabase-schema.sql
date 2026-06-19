-- =============================================
-- Vdata 热力图系统 - Supabase PostgreSQL 建表 SQL
-- =============================================
-- 在 Supabase Dashboard → SQL Editor 中执行此脚本
-- =============================================

-- 应用表
CREATE TABLE IF NOT EXISTS apps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 点击事件表
CREATE TABLE IF NOT EXISTS click_events (
  id BIGSERIAL PRIMARY KEY,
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
  target_icon_name TEXT,
  screenshot_dedupe_key TEXT,
  timestamp BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 元素截图表（去重存储）
CREATE TABLE IF NOT EXISTS element_screenshots (
  id BIGSERIAL PRIMARY KEY,
  app_id TEXT NOT NULL,
  page TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  screenshot TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_element_screenshot UNIQUE (app_id, page, dedupe_key)
);

-- 整页截图表（每个页面只存一张）
CREATE TABLE IF NOT EXISTS page_screenshots (
  id BIGSERIAL PRIMARY KEY,
  app_id TEXT NOT NULL,
  page TEXT NOT NULL,
  screenshot TEXT NOT NULL,
  viewport_width INTEGER NOT NULL,
  viewport_height INTEGER NOT NULL,
  full_page_height INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_page_screenshot UNIQUE (app_id, page)
);

-- 鼠标移动事件表
CREATE TABLE IF NOT EXISTS move_events (
  id BIGSERIAL PRIMARY KEY,
  app_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_role TEXT,
  device_type TEXT NOT NULL,
  page TEXT NOT NULL,
  move_x INTEGER NOT NULL,
  move_y INTEGER NOT NULL,
  scroll_x INTEGER DEFAULT 0,
  scroll_y INTEGER DEFAULT 0,
  viewport_width INTEGER NOT NULL,
  viewport_height INTEGER NOT NULL,
  timestamp BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 滚动事件表
CREATE TABLE IF NOT EXISTS scroll_events (
  id BIGSERIAL PRIMARY KEY,
  app_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_role TEXT,
  device_type TEXT NOT NULL,
  page TEXT NOT NULL,
  scroll_y INTEGER NOT NULL,
  scroll_depth DOUBLE PRECISION NOT NULL,
  max_depth DOUBLE PRECISION,
  viewport_height INTEGER NOT NULL,
  full_page_height INTEGER,
  timestamp BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================
-- 索引（提升查询性能）
-- =============================================

CREATE INDEX IF NOT EXISTS idx_click_events_app_page ON click_events(app_id, page);
CREATE INDEX IF NOT EXISTS idx_click_events_timestamp ON click_events(timestamp);
CREATE INDEX IF NOT EXISTS idx_click_events_user ON click_events(user_id);
CREATE INDEX IF NOT EXISTS idx_click_events_role ON click_events(user_role);
CREATE INDEX IF NOT EXISTS idx_click_events_device ON click_events(device_type);
CREATE INDEX IF NOT EXISTS idx_click_events_element ON click_events(app_id, page, target_tag, target_class);

CREATE INDEX IF NOT EXISTS idx_move_events_app_page ON move_events(app_id, page);
CREATE INDEX IF NOT EXISTS idx_move_events_timestamp ON move_events(timestamp);

CREATE INDEX IF NOT EXISTS idx_scroll_events_app_page ON scroll_events(app_id, page);
CREATE INDEX IF NOT EXISTS idx_scroll_events_timestamp ON scroll_events(timestamp);

-- =============================================
-- Row Level Security (RLS) 策略
-- =============================================

-- 启用 RLS
ALTER TABLE apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE click_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE element_screenshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_screenshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE move_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE scroll_events ENABLE ROW LEVEL SECURITY;

-- 允许匿名用户插入事件（SDK 上报）
CREATE POLICY "Allow anonymous insert on click_events" ON click_events
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anonymous insert on move_events" ON move_events
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anonymous insert on scroll_events" ON scroll_events
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anonymous insert on apps" ON apps
  FOR INSERT TO anon WITH CHECK (true);

-- 允许匿名用户上传截图
CREATE POLICY "Allow anonymous insert on element_screenshots" ON element_screenshots
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anonymous insert on page_screenshots" ON page_screenshots
  FOR INSERT TO anon WITH CHECK (true);

-- 允许服务端（authenticated）查询所有数据
CREATE POLICY "Allow authenticated select on click_events" ON click_events
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow authenticated select on move_events" ON move_events
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow authenticated select on scroll_events" ON scroll_events
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow authenticated select on apps" ON apps
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow authenticated select on element_screenshots" ON element_screenshots
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow authenticated select on page_screenshots" ON page_screenshots
  FOR SELECT TO authenticated USING (true);

-- =============================================
-- 完成提示
-- =============================================
-- 执行完成后，你应该看到所有表和索引已创建
-- 可以在 Table Editor 中查看表结构