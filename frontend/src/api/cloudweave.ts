/**
 * 云织梦 API
 * 封装所有云织梦后端请求
 */
import adminRequest from './admin'

// === 项目管理 ===
export interface Project {
  id: string
  name: string
  description?: string
  coverUrl?: string
  genre?: string
  targetWords?: number
  wordCount: number
  chapterCount: number
  status: 'draft' | 'writing' | 'completed' | 'archived'
  lastEditedAt: string
  createdAt: string
  updatedAt: string
}

export interface CreateProjectDto {
  name: string
  description?: string
  genre?: string
  coverUrl?: string
  targetWords?: number
}

export interface UpdateProjectDto {
  name?: string
  description?: string
  genre?: string
  coverUrl?: string
  status?: Project['status']
}

export const getProjects = () =>
  adminRequest.get<Project[]>('/cloudweave/projects')

export const getProject = (id: string) =>
  adminRequest.get<Project>(`/cloudweave/projects/${id}`)

export const createProject = (data: CreateProjectDto) =>
  adminRequest.post<Project>('/cloudweave/projects', data)

export const updateProject = (id: string, data: UpdateProjectDto) =>
  adminRequest.put<Project>(`/cloudweave/projects/${id}`, data)

export const deleteProject = (id: string) =>
  adminRequest.delete(`/cloudweave/projects/${id}`)

// === 大纲 ===
export interface OutlineNode {
  id: string
  projectId: string
  parentId: string | null
  title: string
  content?: string
  sortOrder: number
  status: 'draft' | 'outline' | 'writing' | 'review' | 'done'
  children?: OutlineNode[]
  createdAt: string
  updatedAt: string
}

export const getOutline = (projectId: string) =>
  adminRequest.get<OutlineNode[]>(`/cloudweave/projects/${projectId}/outline`)

export const createOutlineNode = (projectId: string, data: Partial<OutlineNode>) =>
  adminRequest.post<OutlineNode>(`/cloudweave/projects/${projectId}/outline`, data)

export const updateOutlineNode = (projectId: string, nodeId: string, data: Partial<OutlineNode>) =>
  adminRequest.put<OutlineNode>(`/cloudweave/projects/${projectId}/outline/${nodeId}`, data)

export const deleteOutlineNode = (projectId: string, nodeId: string) =>
  adminRequest.delete(`/cloudweave/projects/${projectId}/outline/${nodeId}`)

// === 章节内容 ===
export interface Chapter {
  id: string
  projectId: string
  outlineNodeId: string
  title: string
  content: string
  wordCount: number
  status: 'draft' | 'ai_generated' | 'reviewed' | 'final'
  createdAt: string
  updatedAt: string
}

export const getChapter = (projectId: string, chapterId: string) =>
  adminRequest.get<Chapter>(`/cloudweave/projects/${projectId}/chapters/${chapterId}`)

export const saveChapter = (projectId: string, chapterId: string, content: string) =>
  adminRequest.put<Chapter>(`/cloudweave/projects/${projectId}/chapters/${chapterId}`, { content })

// === 世界观 ===
export interface Character {
  id: string
  projectId: string
  name: string
  alias?: string
  avatar?: string
  gender?: string
  age?: string
  description: string
  personality?: string
  background?: string
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface CharacterRelation {
  id: string
  projectId: string
  fromId: string
  toId: string
  relation: string
  description?: string
}

export const getCharacters = (projectId: string) =>
  adminRequest.get<Character[]>(`/cloudweave/projects/${projectId}/characters`)

export const createCharacter = (projectId: string, data: Partial<Character>) =>
  adminRequest.post<Character>(`/cloudweave/projects/${projectId}/characters`, data)

export const updateCharacter = (projectId: string, charId: string, data: Partial<Character>) =>
  adminRequest.put<Character>(`/cloudweave/projects/${projectId}/characters/${charId}`, data)

export const deleteCharacter = (projectId: string, charId: string) =>
  adminRequest.delete(`/cloudweave/projects/${projectId}/characters/${charId}`)

export const getRelations = (projectId: string) =>
  adminRequest.get<CharacterRelation[]>(`/cloudweave/projects/${projectId}/relations`)

export const createRelation = (projectId: string, data: Partial<CharacterRelation>) =>
  adminRequest.post<CharacterRelation>(`/cloudweave/projects/${projectId}/relations`, data)

export const deleteRelation = (projectId: string, relationId: string) =>
  adminRequest.delete(`/cloudweave/projects/${projectId}/relations/${relationId}`)

// === AI Agent ===
export interface AgentTask {
  id: string
  projectId: string
  agentType: 'outliner' | 'writer' | 'reviewer' | 'polisher'
  status: 'pending' | 'running' | 'completed' | 'failed'
  input: string
  output?: string
  targetNodeId?: string
  createdAt: string
  completedAt?: string
}

export const getAgentTasks = (projectId: string) =>
  adminRequest.get<AgentTask[]>(`/cloudweave/projects/${projectId}/agents/tasks`)

export const createAgentTask = (projectId: string, data: Partial<AgentTask>) =>
  adminRequest.post<AgentTask>(`/cloudweave/projects/${projectId}/agents/tasks`, data)

export const getAgentTaskStatus = (projectId: string, taskId: string) =>
  adminRequest.get<AgentTask>(`/cloudweave/projects/${projectId}/agents/tasks/${taskId}`)

// === 导出 ===
export type ExportFormat = 'epub' | 'pdf' | 'txt' | 'qidian' | 'tomato' | 'jjwxc'

export interface ExportJob {
  id: string
  projectId: string
  format: ExportFormat
  status: 'pending' | 'processing' | 'completed' | 'failed'
  downloadUrl?: string
  createdAt: string
}

export const createExportJob = (projectId: string, format: ExportFormat) =>
  adminRequest.post<ExportJob>(`/cloudweave/projects/${projectId}/export`, { format })

export const getExportJobs = (projectId: string) =>
  adminRequest.get<ExportJob[]>(`/cloudweave/projects/${projectId}/export`)
