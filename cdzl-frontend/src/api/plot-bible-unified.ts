/**
 * 统一 Bible API（合并版，兼容原版 PlotPilot 调用约定）
 */
import { get, post, put } from './plot-client'

export interface CharacterDTO {
  id: string
  name: string
  role?: string
  description?: string
  traits?: string[]
  arc?: string
  relationships?: Array<string | { target: string; relation: string; description?: string }>
}

export interface LocationDTO {
  id: string
  name: string
  description?: string
  type?: string
  location_type?: string
}

export interface TimelineNoteDTO {
  id: string
  label?: string
  description?: string
}

export interface StyleNoteDTO {
  id: string
  category: string
  content: string
}

export interface BibleDTO {
  id: string
  novel_id?: string
  characters: CharacterDTO[]
  locations: LocationDTO[]
  world_settings: any[]
  timeline_notes: TimelineNoteDTO[]
  style_notes: StyleNoteDTO[]
}

export const bibleApi = {
  /** 获取 Bible（组合多接口） */
  getBible: async (novelId: string): Promise<BibleDTO> => {
    const [chars, locs, worldSets, timelines] = await Promise.allSettled([
      get<any[]>(`/bibles/characters/novel/${novelId}`).catch(() => []),
      get<any[]>(`/bibles/locations/novel/${novelId}`).catch(() => []),
      get<any[]>(`/bibles/world-settings/novel/${novelId}`).catch(() => []),
      get<any[]>(`/bibles/timelines/novel/${novelId}`).catch(() => []),
    ])

    const characters = chars.status === 'fulfilled' ? (chars.value || []) : []
    const locations = locs.status === 'fulfilled' ? (locs.value || []) : []
    const world_settings = worldSets.status === 'fulfilled' ? (worldSets.value || []) : []
    const timeline_notes = timelines.status === 'fulfilled' ? (timelines.value || []) : []

    const styleNotes = world_settings
      .filter((ws: any) => ws.category === 'style' || ws.name?.includes('文风'))
      .map((ws: any) => ({ id: ws.id || 'style-1', category: 'general', content: ws.description || '' }))

    return {
      id: `bible-${novelId}`,
      novel_id: novelId,
      characters: characters.map((c: any) => ({
        id: c.id, name: c.name, role: c.role,
        description: c.description, traits: c.traits || [], arc: c.arc,
        relationships: c.relationships || [],
      })),
      locations: locations.map((l: any) => ({
        id: l.id, name: l.name, description: l.description,
        type: l.type, location_type: l.type || 'general',
      })),
      world_settings: world_settings.filter((ws: any) => ws.category !== 'style' && !ws.name?.includes('文风')),
      timeline_notes: timelines.map((t: any) => ({
        id: t.id, label: t.name, description: t.description,
      })),
      style_notes: styleNotes,
    }
  },

  /** 创建 Bible（首调用，不需要传数据） */
  createBible: async (novelId: string, _name: string): Promise<any> => {
    // 后端自动创建，不需要显式 create
    return { id: `bible-${novelId}`, novel_id: novelId }
  },

  /** 更新 Bible */
  updateBible: async (novelId: string, data: any): Promise<any> => {
    const results: any[] = []
    // 更新角色
    if (Array.isArray(data.characters)) {
      for (const c of data.characters) {
        if (c.id) {
          results.push(put(`/bibles/characters/${c.id}`, {
            name: c.name, description: c.description,
            role: c.role, traits: c.traits, arc: c.arc,
            relationships: c.relationships,
          }).catch(() => null))
        } else if (c.name?.trim()) {
          results.push(post('/bibles/characters', {
            novelId, name: c.name.trim(),
            description: c.description, role: c.role,
            traits: c.traits, arc: c.arc,
            relationships: c.relationships,
          }).catch(() => null))
        }
      }
    }
    // 更新地点
    if (Array.isArray(data.locations)) {
      for (const l of data.locations) {
        if (l.id) {
          results.push(put(`/bibles/locations/${l.id}`, {
            name: l.name, description: l.description, type: l.location_type,
          }).catch(() => null))
        } else if (l.name?.trim()) {
          results.push(post('/bibles/locations', {
            novelId, name: l.name.trim(),
            description: l.description, type: l.location_type,
          }).catch(() => null))
        }
      }
    }
    // 更新文风（存为 world_setting）
    if (Array.isArray(data.style_notes) && data.style_notes.length > 0) {
      const sn = data.style_notes[0]
      if (sn.id) {
        results.push(put(`/bibles/world-settings/${sn.id}`, {
          category: 'style', name: '文风公约',
          description: sn.content,
        }).catch(() => null))
      } else {
        results.push(post('/bibles/world-settings', {
          novelId, category: 'style', name: '文风公约',
          description: sn.content,
        }).catch(() => null))
      }
    }
    await Promise.allSettled(results)
    return { success: true }
  },

  /** AI 生成 Bible */
  generateBible: async (novelId: string): Promise<{ message: string }> => {
    await post(`/novels/${novelId}/bible/generate`, {})
    return { message: 'Bible 生成已启动' }
  },
}
