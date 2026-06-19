import { config } from 'dotenv'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import express from 'express'
import cors from 'cors'
import routes from './routes'
import { testConnection } from './database'

// 获取当前文件目录（ESM 模块）
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 加载 .env 文件（从 packages/server 目录）
config({ path: resolve(__dirname, '../.env') })

const app = express()
const PORT = process.env.PORT || 3001

// 中间件
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:5175',
    'http://localhost:5176',
  ],
  credentials: true,
}))
app.use(express.json({ limit: '10mb' }))

// 路由
app.use('/api', routes)

// 健康检查
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() })
})

app.listen(PORT, async () => {
  console.log(`[Vdata] 数据服务已启动: http://localhost:${PORT}`)
  console.log(`[Vdata] API 地址: http://localhost:${PORT}/api`)

  // 测试 Supabase 连接
  await testConnection()
})

export default app
