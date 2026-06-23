/**
 * PlotPilot Confluence（汇流点）API
 * 映射到后端 ConfluenceController: /novels/:novelId/confluence
 */
import { get, post, patch, del } from '../plot-client'

export interface ConfluencePoint {
  id: string
  novel_id: string
  title: string
  description?: string
  storyline_ids?: string[]
  target_chapter: number
  actual_chapter?: number
  status: 'planned' | 'approaching' | 'resolved' | 'cancelled'
  resolution_notes?: string
  created_at: string
  updated_at: string
}

export interface ResolveConfluenceDto {
  actualChapter: number
  resolutionNotes?: string
}

export const confluenceApi = {
  /** 列出所有汇流点 */
  list: (novelId: string) =>
    get<ConfluencePoint[]>(`/novels/${novelId}/confluence`),

  /** 创建汇流点 */
  create: (novelId: string, data: Partial<ConfluencePoint>) =>
    post<ConfluencePoint>(`/novels/${novelId}/confluence`, data),

  /** 获取单个汇流点 */
  get: (novelId: string, confluenceId: string) =>
    get<ConfluencePoint>(`/novels/${novelId}/confluence/${confluenceId}`),

  /** 更新汇流点 */
  update: (novelId: string, confluenceId: string, data: Partial<ConfluencePoint>) =>
    patch<ConfluencePoint>(`/novels/${novelId}/confluence/${confluenceId}`, data),

  /** 删除汇流点 */
  delete: (novelId: string, confluenceId: string) =>
    del(`/novels/${novelId}/confluence/${confluenceId}`),

  /** 标记为已解决 */
  resolve: (novelId: string, confluenceId: string, data: ResolveConfluenceDto) =>
    post<ConfluencePoint>(`/novels/${novelId}/confluence/${confluenceId}/resolve`, data),
}
