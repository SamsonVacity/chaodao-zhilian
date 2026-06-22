/**
 * PlotPilot 章节 API
 * 映射到后端 ChaptersController: /novels/:novelId/chapters
 */
import { get, post, put, del } from './plot-client'

export interface Chapter {
  id: string
  novelId: string
  chapterNumber: number
  title: string
  content?: string
  status?: string
  wordCount?: number
  outline?: string
  createdAt: string
  updatedAt: string
}

export interface ChapterCreate {
  title: string
  chapterNumber?: number
  content?: string
  outline?: string
}

export interface ChapterUpdate {
  title?: string
  content?: string
  status?: string
  outline?: string
}

export interface ChapterReview {
  score: number
  feedback: string
  suggestions: string[]
}

export const chapterApi = {
  list: (novelId: string) => get<Chapter[]>(`/novels/${novelId}/chapters`),
  get: (novelId: string, chapterId: string) =>
    get<Chapter>(`/novels/${novelId}/chapters/${chapterId}`),
  create: (novelId: string, data: ChapterCreate) =>
    post<Chapter>(`/novels/${novelId}/chapters`, data),
  update: (novelId: string, chapterId: string, data: ChapterUpdate) =>
    put<Chapter>(`/novels/${novelId}/chapters/${chapterId}`, data),
  delete: (novelId: string, chapterId: string) =>
    del(`/novels/${novelId}/chapters/${chapterId}`),
  review: (novelId: string, chapterId: string) =>
    get<ChapterReview>(`/novels/${novelId}/chapters/${chapterId}/review`),
}
