import { apiClient } from '../api/plot-client'

export interface KnowledgeTriple {
  id: string
  subject: string
  predicate: string
  object: string
  chapter_id: number | null
  note: string
  entity_type?: 'character' | 'location' | null
  importance?: 'primary' | 'secondary' | 'minor' | 'core' | 'important' | 'normal' | string | null
  location_type?: 'city' | 'region' | 'building' | 'faction' | 'realm' | string | null
  description?: string | null
  first_appearance?: number | null
  related_chapters?: number[]
  tags?: string[]
  attributes?: Record<string, any>
  source_type?: string | null
  subject_entity_id?: string | null
  object_entity_id?: string | null
  confidence?: number | null
}

export interface ChapterSummary {
  chapter_id: number
  title?: string
  status?: string
}

export interface StoryKnowledge {
  version: number
  premise_lock: string
  facts: KnowledgeTriple[]
  chapters?: ChapterSummary[]
}

export interface NarrativeStateFact {
  entity_name: string
  entity_type?: string
  current_state?: string
  chapter_id?: number
}

export const knowledgeApi = {
  getKnowledge: (novelId: string) =>
    apiClient.get(`/novels/${novelId}/knowledge`) as Promise<StoryKnowledge>,

  updateKnowledge: (novelId: string, data: Partial<StoryKnowledge>) =>
    apiClient.put(`/novels/${novelId}/knowledge`, data) as Promise<StoryKnowledge>,

  /** Alias compatible with original PlotPilot */
  putKnowledge: (novelId: string, data: Partial<StoryKnowledge>) =>
    apiClient.put(`/novels/${novelId}/knowledge`, data) as Promise<StoryKnowledge>,

  generateKnowledge: (novelId: string) =>
    apiClient.post<{ success: boolean; message: string; facts_count: number; premise_lock: string }>(
      `/novels/${novelId}/knowledge/generate`,
      {},
    ) as unknown as Promise<{ success: boolean; message: string; facts_count: number; premise_lock: string }>,

  /** Text search */
  searchKnowledge: (novelId: string, query: string) =>
    apiClient.get(`/novels/${novelId}/knowledge/search`, { params: { q: query } }) as Promise<{ results: KnowledgeTriple[] }>,

  /** Vector search */
  vectorSearch: (novelId: string, query: string) =>
    apiClient.get(`/novels/${novelId}/knowledge/vector-search`, { params: { q: query } }) as Promise<{ results: KnowledgeTriple[] }>,

  /** Narrative state facts by chapter */
  getNarrativeFacts: (novelId: string, chapterId?: number) =>
    apiClient.get(`/novels/${novelId}/knowledge/narrative-facts`, { params: chapterId ? { chapter_id: chapterId } : {} }) as Promise<{ facts: NarrativeStateFact[] }>,
}

/** Knowledge Graph API */
export const knowledgeGraphApi = {
  getTriplesGraph: (novelId: string) =>
    apiClient.get(`/novels/${novelId}/knowledge/graph`) as Promise<{ nodes: any[]; links: any[] }>,
}

export type { NarrativeStateFact }
