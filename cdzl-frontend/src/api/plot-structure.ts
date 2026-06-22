import { apiClient } from '../api/plot-client'

export type NodeType = 'part' | 'volume' | 'act' | 'chapter'

export interface StoryNode {
  id: string
  novel_id: string
  parent_id: string | null
  node_type: NodeType
  number: number
  title: string
  description?: string
  order_index: number
  chapter_start?: number
  chapter_end?: number
  chapter_count: number
  metadata: Record<string, any>
  created_at: string
  updated_at: string
  level: number
  icon: string
  display_name: string
  word_count?: number
  status?: string
  children?: StoryNode[]
}

export interface StoryTree {
  novel_id: string
  tree: StoryNode[] | { nodes: StoryNode[] }
}

export interface CreateNodeRequest {
  node_type: NodeType
  number: number
  title: string
  parent_id?: string
  description?: string
  order_index?: number
}

export interface UpdateNodeRequest {
  title?: string
  description?: string
  number?: number
}

export const structureApi = {
  getTree: (novelId: string) =>
    apiClient.get<StoryTree>(`/novels/${novelId}/structure`),

  createNode: (novelId: string, data: CreateNodeRequest) =>
    apiClient.post<{ success: boolean; node: StoryNode }>(`/novels/${novelId}/structure/nodes`, data),

  updateNode: (novelId: string, nodeId: string, data: UpdateNodeRequest) =>
    apiClient.put<{ success: boolean; node: StoryNode }>(`/novels/${novelId}/structure/nodes/${nodeId}`, data),

  deleteNode: (novelId: string, nodeId: string) =>
    apiClient.delete<{ success: boolean }>(`/novels/${novelId}/structure/nodes/${nodeId}`),
}
