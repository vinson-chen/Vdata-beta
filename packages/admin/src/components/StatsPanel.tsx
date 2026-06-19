import { useState, useEffect } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from 'recharts'
import { api, type Stats } from '../api'
import { formatNumber, getDateRange } from '../utils'

interface StatsPanelProps {
  appId: string
  dateRange: number
}

const COLORS = ['#0888FF', '#07BB85', '#FFBD34', '#EC4B4B', '#8b5cf6', '#ec4899']

export function StatsPanel({ appId, dateRange }: StatsPanelProps) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadStats = async () => {
      setLoading(true)
      setError(null)
      try {
        const { start, end } = getDateRange(dateRange)
        const data = await api.getStats({ appId, start, end })
        setStats(data)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        setLoading(false)
      }
    }

    loadStats()
  }, [appId, dateRange])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-white-100 rounded-lg border border-border">
        <div className="text-text-tertiary">加载中...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64 bg-white-100 rounded-lg border border-border">
        <div className="text-error-5">{error}</div>
      </div>
    )
  }

  if (!stats) {
    return (
      <div className="flex items-center justify-center h-64 bg-white-100 rounded-lg border border-border">
        <div className="text-text-tertiary">暂无数据</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 概览卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 bg-white-100 rounded-lg border border-border">
          <div className="text-xs text-text-tertiary mb-1">总点击量</div>
          <div className="text-2xl font-semibold text-brand-5">
            {formatNumber(stats.totalClicks)}
          </div>
        </div>
        <div className="p-4 bg-white-100 rounded-lg border border-border">
          <div className="text-xs text-text-tertiary mb-1">独立用户</div>
          <div className="text-2xl font-semibold text-success-5">
            {formatNumber(stats.uniqueUsers)}
          </div>
        </div>
        <div className="p-4 bg-white-100 rounded-lg border border-border">
          <div className="text-xs text-text-tertiary mb-1">页面数</div>
          <div className="text-2xl font-semibold text-warning-5">
            {stats.pages.length}
          </div>
        </div>
        <div className="p-4 bg-white-100 rounded-lg border border-border">
          <div className="text-xs text-text-tertiary mb-1">平均点击/用户</div>
          <div className="text-2xl font-semibold text-text">
            {stats.uniqueUsers > 0
              ? (stats.totalClicks / stats.uniqueUsers).toFixed(1)
              : '0'}
          </div>
        </div>
      </div>

      {/* 趋势图 */}
      {stats.dailyTrend.length > 0 && (
        <div className="p-4 bg-white-100 rounded-lg border border-border">
          <h3 className="text-sm font-medium text-text mb-4">点击趋势</h3>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={stats.dailyTrend.slice().reverse()}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--neutral-2)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} />
              <Tooltip />
              <Legend />
              <Line
                type="monotone"
                dataKey="clicks"
                name="点击量"
                stroke="#0888FF"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="users"
                name="用户数"
                stroke="#07BB85"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top 页面 */}
        {stats.topPages.length > 0 && (
          <div className="p-4 bg-white-100 rounded-lg border border-border">
            <h3 className="text-sm font-medium text-text mb-4">热门页面 Top 10</h3>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={stats.topPages} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="var(--neutral-2)" />
                <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} />
                <YAxis type="category" dataKey="page" tick={{ fontSize: 10, fill: 'var(--text-secondary)' }} width={80} />
                <Tooltip />
                <Bar dataKey="clicks" name="点击量" fill="#0888FF" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* 设备分布 */}
        {stats.byDevice.length > 0 && (
          <div className="p-4 bg-white-100 rounded-lg border border-border">
            <h3 className="text-sm font-medium text-text mb-4">设备分布</h3>
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={stats.byDevice}
                  dataKey="count"
                  nameKey="device_type"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={({ device_type, percent }) =>
                    `${device_type} ${(percent * 100).toFixed(0)}%`
                  }
                >
                  {stats.byDevice.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* 角色分布 */}
        {stats.byRole.length > 0 && (
          <div className="p-4 bg-white-100 rounded-lg border border-border">
            <h3 className="text-sm font-medium text-text mb-4">用户角色分布</h3>
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={stats.byRole}
                  dataKey="count"
                  nameKey="user_role"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={({ user_role, percent }) =>
                    `${user_role || '未知'} ${(percent * 100).toFixed(0)}%`
                  }
                >
                  {stats.byRole.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  )
}