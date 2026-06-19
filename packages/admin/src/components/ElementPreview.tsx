import { Button, Input } from '@vinson/vdesign'

interface ElementPreviewProps {
  tag: string
  className: string | null
  text: string | null
  iconName: string | null
}

// 图标 SVG 组件（简化版，只渲染占位）
function MiniIcon({ name }: { name: string }) {
  // 从图标名称提取简短显示
  const shortName = name.replace(/^icon-/, '').split('-')[0]
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      className="inline-block"
      style={{ fill: 'currentColor' }}
    >
      {/* 简化图标占位 - 显示一个方块代表图标 */}
      <rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor" opacity="0.3" />
      <text x="8" y="10" textAnchor="middle" fontSize="6" fill="currentColor">
        {shortName.slice(0, 2)}
      </text>
    </svg>
  )
}

/**
 * 解析 className 提取组件变体信息
 */
function parseClassName(className: string | null) {
  if (!className) return { variant: 'outline', size: 'base' }

  const classes = className.split(' ')

  let variant = 'outline'
  let size = 'base'

  for (const cls of classes) {
    // v-button-primary → primary
    if (cls.includes('primary')) variant = 'primary'
    if (cls.includes('outline')) variant = 'outline'
    if (cls.includes('ghost')) variant = 'ghost'
    if (cls.includes('destructive')) variant = 'destructive'

    // v-button-sm → sm
    if (cls.endsWith('-sm') || cls === 'sm') size = 'sm'
    if (cls.endsWith('-base') || cls === 'base') size = 'base'
    if (cls.endsWith('-lg') || cls === 'lg') size = 'lg'
  }

  return { variant, size }
}

/**
 * 渲染元素的真实样式预览
 */
export function ElementPreview({ tag, className, text, iconName }: ElementPreviewProps) {
  // 根据元素类型渲染不同预览
  const { variant, size } = parseClassName(className)

  // Button 类型
  if (tag === 'button' || className?.includes('button')) {
    return (
      <div className="scale-75 origin-left">
        <Button variant={variant as any} size={size as any} noShift>
          {iconName && <MiniIcon name={iconName} />}
          {text && <span className="ml-1">{text.slice(0, 8)}</span>}
          {!text && !iconName && 'Button'}
        </Button>
      </div>
    )
  }

  // Input 类型
  if (tag === 'input' || className?.includes('input')) {
    return (
      <div className="scale-75 origin-left">
        <Input
          size={size as any}
          value={text || ''}
          placeholder={text || 'Input'}
          readOnly
          className="w-24"
        />
      </div>
    )
  }

  // Select 类型
  if (className?.includes('select')) {
    return (
      <div className="scale-75 origin-left">
        <div className="h-6 px-2 border border-neutral-2 rounded-md bg-white-100 text-xs text-text-secondary inline-flex items-center">
          {text || 'Select'}
          <span className="ml-1 text-text-tertiary">▼</span>
        </div>
      </div>
    )
  }

  // 图标
  if (tag === 'svg' || iconName) {
    return (
      <div className="inline-flex items-center justify-center w-6 h-6 rounded bg-neutral-1">
        <MiniIcon name={iconName || 'icon'} />
      </div>
    )
  }

  // 其他元素 - 显示简化版
  return (
    <div className="scale-75 origin-left">
      <div className="h-6 px-2 border border-neutral-2 rounded bg-neutral-1 text-xs text-text-secondary inline-flex items-center">
        {text?.slice(0, 10) || tag}
      </div>
    </div>
  )
}