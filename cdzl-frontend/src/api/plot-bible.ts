/**
 * PlotPilot Bible（世界观）API
 * 映射到后端 BibleController: /bibles/...
 */
import { get, post, put, del } from './plot-client'

// --- 角色 ---
export interface BibleCharacter {
  id: string
  novelId: string
  name: string
  role?: string
  description?: string
  traits?: string[]
  arc?: string
  createdAt: string
  updatedAt: string
}

export const bibleCharacterApi = {
  listByNovel: (novelId: string) => get<BibleCharacter[]>(`/bibles/characters/novel/${novelId}`),
  get: (id: string) => get<BibleCharacter>(`/bibles/characters/${id}`),
  create: (data: Partial<BibleCharacter>) => post<BibleCharacter>('/bibles/characters', data),
  update: (id: string, data: Partial<BibleCharacter>) => put<BibleCharacter>(`/bibles/characters/${id}`, data),
  delete: (id: string) => del(`/bibles/characters/${id}`),
}

// --- 关系 ---
export interface BibleRelation {
  id: string
  novelId: string
  sourceId: string
  targetId: string
  type: string
  description?: string
}

export const bibleRelationApi = {
  listByNovel: (novelId: string) => get<BibleRelation[]>(`/bibles/relations/novel/${novelId}`),
  create: (data: Partial<BibleRelation>) => post<BibleRelation>('/bibles/relations', data),
  update: (id: string, data: Partial<BibleRelation>) => put<BibleRelation>(`/bibles/relations/${id}`, data),
  delete: (id: string) => del(`/bibles/relations/${id}`),
}

// --- 世界观设定 ---
export interface BibleWorldSetting {
  id: string
  novelId: string
  category: string
  name: string
  description?: string
}

export const bibleWorldSettingApi = {
  listByNovel: (novelId: string) => get<BibleWorldSetting[]>(`/bibles/world-settings/novel/${novelId}`),
  create: (data: Partial<BibleWorldSetting>) => post<BibleWorldSetting>('/bibles/world-settings', data),
  update: (id: string, data: Partial<BibleWorldSetting>) => put<BibleWorldSetting>(`/bibles/world-settings/${id}`, data),
  delete: (id: string) => del(`/bibles/world-settings/${id}`),
}

// --- 地点 ---
export interface BibleLocation {
  id: string
  novelId: string
  name: string
  type?: string
  description?: string
}

export const bibleLocationApi = {
  listByNovel: (novelId: string) => get<BibleLocation[]>(`/bibles/locations/novel/${novelId}`),
  create: (data: Partial<BibleLocation>) => post<BibleLocation>('/bibles/locations', data),
  update: (id: string, data: Partial<BibleLocation>) => put<BibleLocation>(`/bibles/locations/${id}`, data),
  delete: (id: string) => del(`/bibles/locations/${id}`),
}

// --- 时间线 ---
export interface BibleTimeline {
  id: string
  novelId: string
  name: string
  description?: string
  orderIndex?: number
}

export const bibleTimelineApi = {
  listByNovel: (novelId: string) => get<BibleTimeline[]>(`/bibles/timelines/novel/${novelId}`),
  create: (data: Partial<BibleTimeline>) => post<BibleTimeline>('/bibles/timelines', data),
  update: (id: string, data: Partial<BibleTimeline>) => put<BibleTimeline>(`/bibles/timelines/${id}`, data),
  delete: (id: string) => del(`/bibles/timelines/${id}`),
}
