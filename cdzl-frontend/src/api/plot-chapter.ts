/**
 * PlotPilot 章节 API
 * 映射到后端 ChaptersController: /novels/:novelId/chapters
 */
import { get, post, put, patch } from './plot-client'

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

export interface ChapterDraft {
  id: string
  novel_id: string
  chapter_number: number
  content: string
  draft_name?: string
  word_count?: number
  created_at: string
}

export interface ChapterStructure {
  chapter: Chapter
  micro_beats?: MicroBeat[]
  word_count: number
  tension_score?: number
}

export interface MicroBeat {
  id?: string
  beat_type: string
  description: string
  characters?: string[]
  tension?: number
  position?: number
}

export interface AiReviewResult {
  score: number
  feedback: string
  suggestions: string[]
  dimensions?: Record<string, number>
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
    post<void>(`/novels/${novelId}/chapters/${chapterId}`, {}),
  review: (novelId: string, chapterId: string) =>
    get<ChapterReview>(`/novels/${novelId}/chapters/${chapterId}/review`),

  /** 获取原始文本 */
  getRaw: (novelId: string, chapterNumber: number) =>
    get<{ content: string }>(`/novels/${novelId}/chapters/${chapterNumber}/raw`),

  /** 确保章节存在（不存在则创建） */
  ensure: (novelId: string, chapterNumber: number, data?: ChapterCreate) =>
    post<Chapter>(`/novels/${novelId}/chapters/${chapterNumber}/ensure`, data || {}),

  /** Upsert 微节拍 */
  upsertMicroBeats: (novelId: string, chapterNumber: number, beats: MicroBeat[]) =>
    put<MicroBeat[]>(`/novels/${novelId}/chapters/${chapterNumber}/micro-beats`, { beats }),

  /** 更新章节提示 */
  setHint: (novelId: string, chapterNumber: number, hint: string) =>
    patch<{ hint: string }>(`/novels/${novelId}/chapters/${chapterNumber}/hint`, { hint }),

  /** 获取章节结构分析 */
  getStructure: (novelId: string, chapterNumber: number) =>
    get<ChapterStructure>(`/novels/${novelId}/chapters/${chapterNumber}/structure`),

  /** 保存草稿 */
  saveDraft: (novelId: string, chapterNumber: number, data: { content: string; draftName?: string }) =>
    post<ChapterDraft>(`/novels/${novelId}/chapters/${chapterNumber}/drafts`, data),

  /** 列出草稿 */
  listDrafts: (novelId: string, chapterNumber: number) =>
    get<ChapterDraft[]>(`/novels/${novelId}/chapters/${chapterNumber}/drafts`),

  /** AI 评审章节 */
  reviewByAI: (novelId: string, chapterNumber: number, prompt?: string) =>
    post<AiReviewResult>(`/novels/${novelId}/chapters/${chapterNumber}/review-ai`, { prompt }),
}
