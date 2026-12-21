import type { RenderCatalog, RenderRecord } from './render-links'

/** Reject a stale, partial or misrouted catalog before creating any media links. */
export function parseRenderCatalog(raw: unknown, projectId: string, episode: string): RenderCatalog {
  const data = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw
  if (!data || typeof data !== 'object' || !('items' in data) || !Array.isArray(data.items) ||
      !('unavailable' in data) || typeof data.unavailable !== 'number' ||
      !Number.isSafeInteger(data.unavailable) || data.unavailable < 0) {
    throw new Error('成片清单格式异常，请刷新后重试')
  }
  const items: RenderRecord[] = []
  const seen = new Set<string>()
  for (const row of data.items) {
    if (!row || row.projectId !== projectId || row.episode !== episode ||
        typeof row.taskId !== 'string' || !/^[a-f0-9]{12}4[a-f0-9]{3}[89ab][a-f0-9]{15}$/.test(row.taskId) ||
        typeof row.name !== 'string' || !/^clip-[0-9]{2,}[-_a-zA-Z0-9]*\.(mp4|webm|mov)$/i.test(row.name)) {
      throw new Error('成片记录与当前项目或分集不匹配，请刷新后重试')
    }
    const key = `${row.taskId}/${row.name}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push({ projectId, episode, taskId: row.taskId, name: row.name })
  }
  return { items, unavailable: data.unavailable }
}
