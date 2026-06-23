/**
 * 墨枢 PlotPilot — 手稿索引 / 实体词库 / 道具 API
 */
import { get, post, patch, del } from '../plot-client'

export interface EntityLexiconItem {
  id: string
  kind: 'character' | 'location' | 'prop'
  name: string
  description?: string
  aliases?: string[]
  first_chapter?: number
}

export interface EntityLexicon {
  characters: EntityLexiconItem[]
  locations: EntityLexiconItem[]
  props: EntityLexiconItem[]
}

export interface ChapterEntityMention {
  novel_id: string
  chapter_number: number
  entity_kind: string
  entity_id: string
  entity_name: string
  mention_count: number
  positions: number[]
}

export interface PropItem {
  id: string
  novel_id: string
  name: string
  description?: string
  aliases?: string[]
  holder_character_id?: string
  first_chapter?: number
  is_key: boolean
  created_at: string
  updated_at: string
}

export const manuscriptApi = {
  // --- 手稿索引 (兼容旧接口) ---
  list: (novelId: string, params?: any) =>
    get<any[]>(`/novels/${novelId}/manuscript`, params),
  search: (novelId: string, query: string, filters?: any) =>
    get<any[]>(`/novels/${novelId}/manuscript/search`, { q: query, ...filters }),
  reindex: (novelId: string) =>
    post<any>(`/novels/${novelId}/manuscript/reindex`),

  // --- 实体词库 ---
  getEntityLexicon: (novelId: string) =>
    get<EntityLexicon>(`/novels/${novelId}/manuscript/entity-lexicon`),

  // --- 章节实体提及 ---
  getChapterEntityMentions: (novelId: string, chapterNumber: number) =>
    get<ChapterEntityMention[]>(`/novels/${novelId}/chapters/${chapterNumber}/entity-mentions`),

  reindexChapterMentions: (novelId: string, chapterNumber: number, content?: string) =>
    post<ChapterEntityMention[]>(`/novels/${novelId}/chapters/${chapterNumber}/entity-mentions/reindex`, { content }),

  // --- 道具管理 ---
  listProps: (novelId: string) =>
    get<PropItem[]>(`/novels/${novelId}/manuscript/props`),

  createProp: (novelId: string, data: Partial<PropItem>) =>
    post<PropItem>(`/novels/${novelId}/manuscript/props`, data),

  updateProp: (novelId: string, propId: string, data: Partial<PropItem>) =>
    patch<PropItem>(`/novels/${novelId}/manuscript/props/${propId}`, data),

  deleteProp: (novelId: string, propId: string) =>
    del(`/novels/${novelId}/manuscript/props/${propId}`),
}

/** 兼容旧代码的导出名 */
export const plotManuscriptApi = manuscriptApi
