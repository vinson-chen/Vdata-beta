import { createClient, SupabaseClient } from '@supabase/supabase-js'

/**
 * Supabase 客户端初始化（延迟加载环境变量）
 */
let supabase: SupabaseClient | null = null

function getSupabaseConfig() {
  const SUPABASE_URL = process.env.SUPABASE_URL || ''
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || ''

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('[Vdata] 缺少 Supabase 配置，请设置环境变量：')
    console.error('  SUPABASE_URL=https://xxx.supabase.co')
    console.error('  SUPABASE_ANON_KEY=eyJhbGciOiJ...')
    return null
  }

  return { url: SUPABASE_URL, key: SUPABASE_ANON_KEY }
}

export function getSupabase(): SupabaseClient {
  if (!supabase) {
    const config = getSupabaseConfig()
    if (!config) {
      throw new Error('Supabase configuration missing')
    }

    supabase = createClient(config.url, config.key, {
      auth: {
        persistSession: false,
      },
    })
    console.log('[Vdata] Supabase 客户端初始化完成:', config.url)
  }
  return supabase
}

/**
 * 测试数据库连接
 */
export async function testConnection(): Promise<boolean> {
  const client = getSupabase()

  try {
    const { error } = await client.from('apps').select('id').limit(1)

    if (error) {
      console.error('[Vdata] Supabase 连接测试失败:', error.message)
      return false
    }

    console.log('[Vdata] Supabase 连接成功')
    return true
  } catch (err) {
    console.error('[Vdata] Supabase 连接异常:', err)
    return false
  }
}

// 兼容旧代码的 getDb 函数（返回 Supabase 客户端）
export function getDb(): SupabaseClient {
  return getSupabase()
}