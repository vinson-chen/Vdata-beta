# Vdata - 轻量级无埋点系统

一个即插即用的埋点解决方案，包含 SDK、数据服务和管理后台。

## 项目结构

```
vdata/
├── packages/
│   ├── sdk/          # 埋点采集 SDK
│   ├── server/       # 数据服务 API
│   └── admin/        # 管理后台界面
├── package.json
└── pnpm-workspace.yaml
```

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

### 2. 启动数据服务

```bash
pnpm dev:server
```

服务将在 http://localhost:3001 启动，数据会存储在 `packages/server/vdata.db`。

### 3. 启动管理后台

```bash
pnpm dev:admin
```

管理后台将在 http://localhost:3000 启动。

### 4. 在业务系统中接入 SDK

#### 方式一：NPM 包（推荐）

```bash
# 在业务项目中
pnpm add @vdata/sdk
```

```typescript
// main.ts 或入口文件
import { init } from '@vdata/sdk'

init({
  appId: 'your-app-id',           // 应用标识
  serverUrl: 'http://localhost:3001/api/track',  // 数据上报地址
  sampleRate: 1,                   // 采样率 0-1
  debug: true,                     // 开启调试日志
})
```

#### 方式二：Script 标签

```html
<script src="path/to/vdata-sdk.umd.js"></script>
<script>
  VdataTracker.init({
    appId: 'your-app-id',
    serverUrl: 'http://localhost:3001/api/track'
  })
</script>
```

## SDK 配置项

| 配置项 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `appId` | string | ✅ | - | 应用唯一标识 |
| `serverUrl` | string | ✅ | - | 数据上报地址 |
| `sampleRate` | number | ❌ | 1 | 采样率，0-1 之间 |
| `batchInterval` | number | ❌ | 5000 | 批量上报间隔（ms） |
| `batchSize` | number | ❌ | 10 | 批量上报阈值 |
| `debug` | boolean | ❌ | false | 是否开启调试日志 |
| `userId` | string | ❌ | 自动生成 | 用户唯一标识 |
| `userRole` | string | ❌ | - | 用户角色/分组 |
| `filter` | function | ❌ | - | 过滤函数，返回 false 不采集 |

## 高级用法

### 设置用户信息

```typescript
import { getInstance } from '@vdata/sdk'

const tracker = getInstance()

// 设置用户 ID
tracker?.setUserId('user-123')

// 设置用户角色
tracker?.setUserRole('admin')
```

### 手动上报事件

```typescript
tracker?.track({
  x: 100,
  y: 200,
  page: '/custom-page',
  target: {
    tag: 'button',
    text: '提交'
  }
})
```

### 过滤特定元素

```typescript
init({
  appId: 'your-app-id',
  serverUrl: 'http://localhost:3001/api/track',
  filter: (event) => {
    // 不采集特定类名的元素
    if (event.target.className?.includes('no-track')) {
      return false
    }
    return true
  }
})
```

### 为关键元素添加追踪 ID

在业务代码中，可以为重要元素添加 `data-track-id` 属性：

```html
<button data-track-id="submit-order">提交订单</button>
```

SDK 会自动采集这个 ID，方便后续分析。

## 数据维度

系统会自动采集以下维度：

| 维度 | 说明 |
|------|------|
| 用户标识 | 自动生成或手动设置 |
| 用户角色 | 手动设置 |
| 设备类型 | desktop / mobile / tablet |
| 浏览器 | Chrome / Firefox / Safari 等 |
| 操作系统 | Windows / macOS / iOS / Android 等 |
| 屏幕分辨率 | 如 1920x1080 |
| 页面路径 | 如 /dashboard |
| 点击坐标 | 相对于视口的 x, y |
| 目标元素 | tag / id / class / xpath / text |
| 滚动位置 | 页面滚动 x, y |
| 时间戳 | 点击发生时间 |

## API 接口

### POST /api/track

接收点击事件上报。

### GET /api/heatmap

查询热力图数据。

参数：
- `appId` - 应用 ID
- `page` - 页面路径
- `start` - 开始时间戳
- `end` - 结束时间戳
- `userRole` - 用户角色筛选
- `deviceType` - 设备类型筛选

### GET /api/stats

查询统计概览。

参数：
- `appId` - 应用 ID
- `start` - 开始时间戳
- `end` - 结束时间戳

### GET /api/pages

获取页面列表。

参数：
- `appId` - 应用 ID

## 数据量估算

假设日活 5 万用户，每人平均点击 20 次：

| 采样率 | 日事件量 | 月事件量 | 存储估算 |
|--------|----------|----------|----------|
| 100% | 100 万 | 3000 万 | ~500MB |
| 20% | 20 万 | 600 万 | ~100MB |
| 10% | 10 万 | 300 万 | ~50MB |

建议生产环境根据实际需求设置采样率：

```typescript
init({
  // ...
  sampleRate: 0.2,  // 20% 采样
})
```

## 构建生产版本

```bash
# 构建 SDK
pnpm build:sdk

# 构建管理后台
pnpm build:admin

# 输出位置
# SDK: packages/sdk/dist/
# Admin: packages/admin/dist/
```

## 部署建议

### 数据服务

```bash
cd packages/server
pnpm install --production
NODE_ENV=production pnpm start
```

建议使用 PM2 等进程管理工具：

```bash
pm2 start "pnpm start" --name vdata-server
```

### 管理后台

构建后可部署到任何静态托管服务：

```bash
cd packages/admin
pnpm build
# 上传 dist/ 目录到 CDN 或静态服务器
```

## 隐私合规

- 默认不采集用户敏感信息
- 用户 ID 为随机生成，不关联个人身份
- 可通过 `filter` 函数过滤敏感页面或元素
- 建议在隐私政策中告知用户数据采集行为

## License

MIT