/**
 * PlotPilot Chapter Element（章节元素关联）API
 * 映射到后端 ChapterElementController: /novels/:novelId/chapters/:chapterNumber/elements
 */
import { get, post, patch, del } from '../plot-client'

export type ElementType = 'prop' | 'character' | 'location' | 'foreshadow' | 'conflict'
export type ElementStatus = 'active' | 'resolved' | 'pending'

export interface ChapterElement {
  id: string
  novel_id: string
  chapter_number: number
  element_type: ElementType
  element_id: string
  element_name: string
  description?: string
  status: ElementStatus
  notes?: string
  created_at: string
  updated_at: string
}

export const chapterElementApi = {
  /** 列出章节所有元素关联 */
  list: (novelId: string, chapterNumber: number, params?: { type?: ElementType }) =>
    get<ChapterElement[]>(`/novels/${novelId}/chapters/${chapterNumber}/elements`, params),

  /** 创建元素关联 */
  create: (novelId: string, chapterNumber: number, data: Partial<ChapterElement>) =>
    post<ChapterElement>(`/novels/${novelId}/chapters/${chapterNumber}/elements`, data),

  /** 更新元素关联 */
  update: (novelId: string, chapterNumber: number, elementId: string, data: Partial<ChapterElement>) =>
    patch<ChapterElement>(`/novels/${novelId}/chapters/${chapterNumber}/elements/${elementId}`, data),

  /** 删除元素关联 */
  delete: (novelId: string, chapterNumber: number, elementId: string) =>
    del(`/novels/${novelId}/chapters/${chapterNumber}/elements/${elementId}`),
}
