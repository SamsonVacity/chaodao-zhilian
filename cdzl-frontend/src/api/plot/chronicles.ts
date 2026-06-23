/**
 * PlotPilot Chronicles（编年史）API
 * 映射到后端 ChroniclesController: /novels/:novelId/chronicles
 */
import { get, post, patch, del } from '../plot-client'

export interface ChronicleEvent {
  id: string
  novel_id: string
  chapter_number?: number
  event_type: string
  title: string
  description?: string
  importance: number
  characters_involved?: string[]
  location?: string
  tags?: string[]
  created_at: string
  updated_at: string
}

export interface ChronicleSnapshot {
  id: string
  novel_id: string
  chapter_number?: number
  snapshot_type: string
  data_json: Record<string, any>
  created_at: string
  updated_at: string
}

export interface ChronicleTimeline {
  helixA: ChronicleEvent[]  // Plot & World events
  helixB: ChronicleEvent[]  // Character events
  snapshots: ChronicleSnapshot[]
  chapterIndex: Record<number, { title: string; eventCount: number }>
}

export const chroniclesApi = {
  /** 列出编年事件 */
  listEvents: (novelId: string, params?: { chapter_number?: number; event_type?: string }) =>
    get<ChronicleEvent[]>(`/novels/${novelId}/chronicles/events`, params),

  /** 创建事件 */
  createEvent: (novelId: string, data: Partial<ChronicleEvent>) =>
    post<ChronicleEvent>(`/novels/${novelId}/chronicles/events`, data),

  /** 获取单个事件 */
  getEvent: (novelId: string, eventId: string) =>
    get<ChronicleEvent>(`/novels/${novelId}/chronicles/events/${eventId}`),

  /** 更新事件 */
  updateEvent: (novelId: string, eventId: string, data: Partial<ChronicleEvent>) =>
    patch<ChronicleEvent>(`/novels/${novelId}/chronicles/events/${eventId}`, data),

  /** 删除事件 */
  deleteEvent: (novelId: string, eventId: string) =>
    del(`/novels/${novelId}/chronicles/events/${eventId}`),

  /** 获取双螺旋时间线 */
  getTimeline: (novelId: string) =>
    get<ChronicleTimeline>(`/novels/${novelId}/chronicles/timeline`),

  /** 列出快照 */
  listSnapshots: (novelId: string) =>
    get<ChronicleSnapshot[]>(`/novels/${novelId}/chronicles/snapshots`),

  /** 创建快照 */
  createSnapshot: (novelId: string, data: Partial<ChronicleSnapshot>) =>
    post<ChronicleSnapshot>(`/novels/${novelId}/chronicles/snapshots`, data),
}
