/**
 * PlotPilot 小说 API
 * 映射到后端 NovelsController
 */
import { get, post, put, patch, del } from './plot-client'

export interface Novel {
  id: string
  title: string
  slug: string
  synopsis?: string
  stage?: string
  genre?: string
  targetWords?: number
  currentWords?: number
  totalChapters?: number
  completedChapters?: number
  createdAt: string
  updatedAt: string
}

export interface NovelCreate {
  title: string
  synopsis?: string
  genre?: string
  targetWords?: number
}

export interface NovelUpdate {
  title?: string
  synopsis?: string
  stage?: string
  genre?: string
  targetWords?: number
}

export interface NovelStats {
  totalNovels: number
  totalChapters: number
  totalWords: number
  stages: Record<string, number>
}

export const novelApi = {
  list: () => get<Novel[]>('/novels'),
  get: (id: string) => get<Novel>(`/novels/${id}`),
  create: (data: NovelCreate) => post<Novel>('/novels', data),
  update: (id: string, data: NovelUpdate) => patch<Novel>(`/novels/${id}`, data),
  delete: (id: string) => del(`/novels/${id}`),
  stats: () => get<NovelStats>('/novels/stats'),
  stageList: () => get<string[]>('/novels/stages'),
}
