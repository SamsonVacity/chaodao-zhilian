import { apiClient } from '../api/plot-client'

export interface KnowledgeTriple {
  id: string
  subject: string
  predicate: string
  object: string
  chapter_id: number | null
  note: string
  entity_type?: 'character' | 'location'
  importance?: 'primary' | 'secondary' | 'minor' | 'core' | 'important' | 'normal'
  location_type?: 'city' | 'region' | 'building' | 'faction' | 'realm'
  description?: string
  first_appearance?: number
  related_chapters?: number[]
  tags?: string[]
  attributes?: Record<string, any>
}

export interface StoryKnowledge {
  version: number
  premise_lock: string
  facts: KnowledgeTriple[]
}

export const knowledgeApi = {
  getKnowledge: (novelId: string) =>
    apiClient.get(`/novels/${novelId}/knowledge`) as Promise<StoryKnowledge>,

  updateKnowledge: (novelId: string, data: StoryKnowledge) =>
    apiClient.put(`/novels/${novelId}/knowledge`, data) as Promise<StoryKnowledge>,

  generateKnowledge: (novelId: string) =>
    apiClient.post<{ success: boolean; message: string; facts_count: number; premise_lock: string }>(
      `/novels/${novelId}/knowledge/generate`,
      {},
    ) as unknown as Promise<{ success: boolean; message: string; facts_count: number; premise_lock: string }>,
}
