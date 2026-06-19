/**
 * 元素命名算法
 * 从原始点击数据中提取可读的元素名称
 */

interface RawElement {
  tag: string
  className: string | null
  text: string | null
  trackId: string | null
  iconName: string | null
}

interface NamedElement {
  elementId: string      // 用于聚合的唯一标识
  displayName: string    // 用于展示的可读名称
  group: string          // 元素分组（如 Button、Input）
}

// 组件类型映射（从 className 或 tag 识别）
const COMPONENT_MAP: Record<string, string> = {
  'v-button': 'Button',
  'btn': 'Button',
  'v-input': 'Input',
  'v-select': 'Select',
  'select-trigger': 'Select',
  'select-content': 'Select',
  'select-item': 'Select Item',
  'v-card': 'Card',
  'card': 'Card',
  'v-nav': 'Navigation',
  'nav-item': 'Navigation',
  'v-dialog': 'Dialog',
  'dialog': 'Dialog',
  'v-cell': 'Cell',
  'cell': 'Cell',
  'v-table': 'Table',
  'table': 'Table',
  'v-checkbox': 'Checkbox',
  'checkbox': 'Checkbox',
  'v-radio': 'Radio',
  'radio': 'Radio',
  'v-switch': 'Switch',
  'switch': 'Switch',
  'v-pagination': 'Pagination',
  'pagination': 'Pagination',
  'v-popover': 'Popover',
  'popover': 'Popover',
}

// Tailwind 类到变体的映射
const TAILWIND_VARIANT_MAP: Record<string, string> = {
  'bg-brand-5': 'Primary',
  'bg-brand-6': 'Primary',
  'bg-brand-4': 'Primary',
  'bg-brand-3': 'Primary',
  'text-white-90': 'Primary',
  'text-white-100': 'Primary',
  'border-neutral-2': 'Outline',
  'bg-white-100': 'Outline',
  'bg-transparent': 'Ghost',
  'bg-black-5': 'Ghost',
  'text-brand-5': 'Link',
  'bg-error-1': 'Destructive',
  'bg-error-2': 'Destructive',
  'text-error-5': 'Destructive',
  'bg-neutral-1': 'Disabled',
  'text-black-25': 'Disabled',
  'rounded-md': 'Sm',
  'rounded-lg': 'Base',
  'rounded-xl': 'Lg',
  'h-6': 'Sm',
  'h-8': 'Base',
  'h-10': 'Lg',
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase()
}

// 从 className 中提取组件类型和变体（支持 Tailwind 类）
function extractComponentInfo(className: string | null, tag: string): { component: string, variant: string } {
  if (!className) {
    return { component: capitalize(tag), variant: '' }
  }

  const classes = className.split(' ').filter(c => c.length > 0)

  let component = capitalize(tag)
  let variant = ''
  let variantHints: string[] = []

  for (const cls of classes) {
    // 检查是否匹配已知组件类型
    if (COMPONENT_MAP[cls]) {
      component = COMPONENT_MAP[cls]
    }

    // 检查 Tailwind 类映射的变体
    if (TAILWIND_VARIANT_MAP[cls]) {
      variantHints.push(TAILWIND_VARIANT_MAP[cls])
    }

    // 动态识别 v-xxx-yyy 格式
    const vMatch = cls.match(/^v-(\w+)-(\w+)$/)
    if (vMatch) {
      component = capitalize(vMatch[1])
      variant = capitalize(vMatch[2])
    }

    // v-button → component=Button
    const simpleVMatch = cls.match(/^v-(\w+)$/)
    if (simpleVMatch && !vMatch) {
      component = capitalize(simpleVMatch[1])
    }
  }

  // 如果没有从 v- 前缀识别到变体，使用 Tailwind 类推断
  if (!variant && variantHints.length > 0) {
    // 优先使用 Primary/Outline/Ghost 等主要变体
    const priorityVariants = ['Primary', 'Outline', 'Ghost', 'Destructive', 'Link']
    for (const v of priorityVariants) {
      if (variantHints.includes(v)) {
        variant = v
        break
      }
    }
    // 如果没找到主要变体，使用第一个
    if (!variant) {
      variant = variantHints[0]
    }
  }

  return { component, variant }
}

/**
 * 清理 text 内容
 */
function cleanText(text: string | null): string {
  if (!text) return ''
  // 去除多余空格、换行，限制长度
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30)
}

/**
 * 从图标名称提取可读名称
 * icon-arrow-left → Arrow Left
 * icon-chevron-down → Chevron Down
 * icon-vcell-logo → Vcell Logo
 */
function extractIconName(iconName: string | null): string {
  if (!iconName) return ''

  // 移除 icon- 前缀
  const name = iconName.replace(/^icon-/, '')

  // 将连字符分隔转为空格分隔并大写
  return name
    .split('-')
    .map(word => capitalize(word))
    .join(' ')
}

/**
 * 生成元素名称
 * 格式: {text/iconName} {component} {variant}
 */
export function generateElementName(raw: RawElement): NamedElement {
  // 如果有 trackId，直接使用
  if (raw.trackId) {
    return {
      elementId: raw.trackId,
      displayName: raw.trackId,
      group: 'Custom',
    }
  }

  const { component, variant } = extractComponentInfo(raw.className, raw.tag)
  const cleanTextStr = cleanText(raw.text)
  const iconDisplayName = extractIconName(raw.iconName)

  // 组合展示名称: text/iconName + component + variant
  // 优先级: iconName > text
  let displayName = ''
  const primaryLabel = iconDisplayName || cleanTextStr

  if (primaryLabel) {
    displayName = `${primaryLabel} ${component}`
    if (variant) displayName += ` ${variant}`
  } else {
    displayName = component
    if (variant) displayName += ` ${variant}`
  }

  // 生成 elementId（用于聚合）
  // 格式: tag.component.variant 或 tag.component
  let elementId = `${raw.tag}.${component.toLowerCase()}`
  if (variant) {
    elementId += `.${variant.toLowerCase()}`
  }
  // 如果有 iconName 或 text，加入 hash（用于区分同类型不同元素的）
  if (iconDisplayName) {
    elementId += `.${hashText(iconDisplayName)}`
  } else if (cleanTextStr) {
    elementId += `.${hashText(cleanTextStr)}`
  }

  return {
    elementId,
    displayName,
    group: component,
  }
}

/**
 * 简单的文本 hash（用于生成简短标识）
 */
function hashText(text: string): string {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(36).slice(0, 4)
}

/**
 * 批量处理元素命名（用于统计聚合）
 */
export function processElementBatch(events: Array<{
  target_tag: string | null
  target_class: string | null
  target_text: string | null
  target_track_id: string | null
  target_icon_name: string | null
}>): Map<string, { displayName: string, group: string, count: number }> {
  const elementMap = new Map<string, { displayName: string, group: string, count: number }>()

  for (const event of events) {
    const named = generateElementName({
      tag: event.target_tag || 'unknown',
      className: event.target_class,
      text: event.target_text,
      trackId: event.target_track_id,
      iconName: event.target_icon_name,
    })

    const existing = elementMap.get(named.elementId)
    if (existing) {
      existing.count++
    } else {
      elementMap.set(named.elementId, {
        displayName: named.displayName,
        group: named.group,
        count: 1,
      })
    }
  }

  return elementMap
}