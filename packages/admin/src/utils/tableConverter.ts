import type { ElementInfo } from '../api'
import type { TableData } from '@vinson/vdesign'

/**
 * 将 ElementInfo[] 转换为 DataTable 的 TableData 格式
 * 每个 CellData 显式标注 type，确保列类型规范完整传递
 */
export function convertElementsToTableData(elements: ElementInfo[]): TableData {
  return {
    columns: [
      { id: 'rank', type: 'number', title: '排名', width: 60 },
      { id: 'screenshot', type: 'attachment', title: '截图', width: 80 },
      { id: 'displayName', type: 'text', title: '元素名称', width: 200 },
      { id: 'group', type: 'text', title: '分组', width: 120 },
      { id: 'clicks', type: 'number', title: '点击次数', width: 100 },
      { id: 'users', type: 'number', title: '用户数', width: 80 },
    ],
    rows: elements.map((el, idx) => ({
      id: el.elementId,
      cells: [
        { id: `${el.elementId}-rank`, type: 'number', value: idx + 1 },
        { id: `${el.elementId}-screenshot`, type: 'attachment', value: '', attachmentFiles: createFileFromBase64(el.sampleScreenshot) },
        { id: `${el.elementId}-name`, type: 'text', value: el.displayName },
        { id: `${el.elementId}-group`, type: 'text', value: el.group },
        { id: `${el.elementId}-clicks`, type: 'number', value: el.clicks },
        { id: `${el.elementId}-users`, type: 'number', value: el.users },
      ],
    })),
  }
}

/**
 * 将 base64 字符串转换为 File 对象
 * 如果无截图，返回空数组
 */
function createFileFromBase64(base64?: string): File[] {
  if (!base64) return []

  try {
    const byteString = atob(base64)
    const mimeString = 'image/jpeg'

    const ab = new ArrayBuffer(byteString.length)
    const ia = new Uint8Array(ab)
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i)
    }

    const blob = new Blob([ab], { type: mimeString })
    const file = new File([blob], 'screenshot.jpg', { type: mimeString })

    return [file]
  } catch (e) {
    console.error('Failed to convert base64 to File:', e)
    return []
  }
}
