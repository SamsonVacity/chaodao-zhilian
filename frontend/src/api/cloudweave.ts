

// === AI 流式聊天（多轮对话 + 自动上下文） ===
export async function* chatStream(projectId: string, params: {
  prompt: string;
  history?: Array<{ role: string; content: string }>;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}): AsyncGenerator<string> {
  const token = localStorage.getItem('token');
  const response = await fetch('/cloudweave-api/ai/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': token ? 'Bearer ' + token : '',
    },
    body: JSON.stringify({
      prompt: params.prompt,
      history: params.history || [],
      model: params.model || 'deepseek-v4',
      maxTokens: params.maxTokens || 2000,
      temperature: params.temperature ?? 0.8,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error('AI 请求失败: ' + response.status);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('不支持流式读取');

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6).trim();
        if (data === '[DONE]') return;
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) throw new Error(parsed.error);
          if (parsed.content) yield parsed.content;
        } catch {
          // skip malformed chunks
        }
      }
    }
  }
}

/**
 * 云织梦 API
 * 封装所有云织梦后端请求
 * 独立后端：cloudweave-backend（端口 3200）
 * nginx 路由：/cloudweave-api/ → localhost:3200
 */
import axios from 'axios'

const cloudweaveRequest = axios.create({
  baseURL: '/cloudweave-api/api/v1',
  timeout: 180000, // 3分钟，兼容 AI 长生成
  headers: { 'Content-Type': 'application/json' },
})

// 请求拦截器 - 复用 auth token
cloudweaveRequest.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 响应拦截器
cloudweaveRequest.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message = error.response?.data?.message || error.message || '请求失败'
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('refreshToken')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(new Error(message))
  }
)

// === 项目管理 ===
export interface Project {
  id: string
  title: string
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
  title: string
  description?: string
  genre?: string
  coverUrl?: string
  targetWords?: number
}

export interface UpdateProjectDto {
  title?: string
  description?: string
  genre?: string
  coverUrl?: string
  status?: Project['status']
}

export const getProjects = () =>
  cloudweaveRequest.get<any>('/projects')

export const getProject = (id: string) =>
  cloudweaveRequest.get<any>(`/projects/${id}`)

export const createProject = (data: CreateProjectDto) =>
  cloudweaveRequest.post<any>('/projects', data)

export const updateProject = (id: string, data: UpdateProjectDto) =>
  cloudweaveRequest.put<any>(`/projects/${id}`, data)

export const deleteProject = (id: string) =>
  cloudweaveRequest.delete(`/projects/${id}`)

// === 大纲 ===
export interface OutlineNode {
  id: string
  projectId: string
  parentId: string | null
  title: string
  content?: string
  depth?: number
  sortOrder: number
  status: 'draft' | 'outline' | 'writing' | 'review' | 'done'
  children?: OutlineNode[]
  createdAt: string
  updatedAt: string
}

export const getOutline = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/outlines`)

export const createOutlineNode = (projectId: string, data: Partial<OutlineNode>) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/outlines`, data)

export const updateOutlineNode = (projectId: string, nodeId: string, data: Partial<OutlineNode>) =>
  cloudweaveRequest.put<any>(`/projects/${projectId}/outlines/${nodeId}`, data)

export const deleteOutlineNode = (projectId: string, nodeId: string) =>
  cloudweaveRequest.delete(`/projects/${projectId}/outlines/${nodeId}`)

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
  cloudweaveRequest.get<any>(`/projects/${projectId}/chapters/${chapterId}`)

export const saveChapter = (projectId: string, chapterId: string, content: string) =>
  cloudweaveRequest.put<any>(`/projects/${projectId}/chapters/${chapterId}`, { content })

export const getChapters = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/chapters`)

// === 世界观 ===
export interface Character {
  id: string
  projectId: string
  name: string
  alias?: string
  avatar?: string
  role?: string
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
  cloudweaveRequest.get<any>(`/projects/${projectId}/characters`)

export const createCharacter = (projectId: string, data: Partial<Character>) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/characters`, data)

export const updateCharacter = (projectId: string, charId: string, data: Partial<Character>) =>
  cloudweaveRequest.put<any>(`/projects/${projectId}/characters/${charId}`, data)

export const deleteCharacter = (projectId: string, charId: string) =>
  cloudweaveRequest.delete(`/projects/${projectId}/characters/${charId}`)

export const getRelations = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/relations`)

export const createRelation = (projectId: string, data: Partial<CharacterRelation>) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/relations`, data)

export const deleteRelation = (projectId: string, relationId: string) =>
  cloudweaveRequest.delete(`/projects/${projectId}/relations/${relationId}`)

// === AI Agent ===
export interface AgentTask {
  id: string
  projectId: string
  agentType: 'concept' | 'character' | 'outliner' | 'writer' | 'reviewer' | 'polisher'
  status: 'pending' | 'running' | 'completed' | 'failed'
  input?: Record<string, any>
  output?: Record<string, any>
  targetNodeId?: string
  createdAt: string
  completedAt?: string
}

export const getAgentTasks = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/agents/tasks`)

export const createAgentTask = (projectId: string, data: Partial<AgentTask>) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/agents/tasks`, data)

export const getAgentTaskStatus = (projectId: string, taskId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/agents/tasks/${taskId}`)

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
  cloudweaveRequest.post<any>(`/projects/${projectId}/exports`, { format })

export const getExportJobs = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/exports`)

export const downloadExport = (projectId: string, exportId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/exports/${exportId}/download`, { responseType: 'blob' as any })

// === Pipeline 流水线 ===

export interface PipelineStage {
  id: string
  name: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'paused'
}

export interface PipelineStatus {
  projectId: string
  status: 'idle' | 'running' | 'paused' | 'completed' | 'failed'
  currentStage: string | null
  progress: Record<string, number>
  stages: PipelineStage[]
}

export interface StartPipelineParams {
  chapters?: number
  wordsPerChapter?: number
  model?: string
  startFrom?: string
  agentModels?: Record<string, string>
}

export const startPipeline = (projectId: string, params?: StartPipelineParams) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/pipeline/start`, params || {})

export const getPipelineStatus = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/pipeline/status`)

export const pausePipeline = (projectId: string) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/pipeline/pause`)

export const resumePipeline = (projectId: string) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/pipeline/resume`)

// === Agent 模型配置 ===
export interface AvailableModel {
  providerName: string
  modelName: string
  baseUrl?: string
  isActive?: boolean
}

export type AgentModelConfig = Record<string, string>

export const getAgentConfig = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/agent-config`)

export const saveAgentConfig = (projectId: string, config: AgentModelConfig) =>
  cloudweaveRequest.put<any>(`/projects/${projectId}/agent-config`, config)

export const getAvailableModels = () =>
  cloudweaveRequest.get<any>('/ai/available-models')
// === 单章操作 ===
export const regenerateChapter = (projectId: string, chapterId: string, params?: { model?: string; wordsPerChapter?: number }) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/chapters/${chapterId}/regenerate`, params || {})

export const getChapterHistory = (projectId: string, chapterId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/chapters/${chapterId}/history`)

export const restoreChapterVersion = (projectId: string, chapterId: string, versionIndex: number) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/chapters/${chapterId}/restore/${versionIndex}`)

// === AI 流式编辑 ===
export const polishChapterStream = (projectId: string, chapterId: string, data: { content: string; action: string }) =>
  cloudweaveRequest.post<any>(`/projects/${projectId}/chapters/${chapterId}/polish`, data)

// === 写作统计 ===
export const getWritingStats = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/stats`)

// === 角色列表 ===
export const getCharacters = (projectId: string) =>
  cloudweaveRequest.get<any>(`/projects/${projectId}/characters`)



// === SSE 流水线进度推送 ===
export interface PipelineProgressEvent {
  projectId: string
  stage: string
  stageName: string
  event: 'stage-start' | 'stage-progress' | 'stage-complete' | 'completed' | 'failed'
  progress: Record<string, number>
  totalChapters?: number
  completedChapters?: number
  message?: string
  error?: string
}

/** 创建 SSE 连接（浏览器 EventSource 不支持 header，token 通过 query 传递） */
export function createPipelineSSE(
  projectId: string,
  onEvent: (event: PipelineProgressEvent) => void,
  onError?: (err: Event) => void,
): EventSource {
  const token = localStorage.getItem('token') || ''
  const url = `/cloudweave-api/api/v1/projects/${projectId}/pipeline/stream?token=${encodeURIComponent(token)}`
  const es = new EventSource(url)

  es.onmessage = (msg) => {
    try {
      const data = JSON.parse(msg.data)
      // 忽略连接确认消息
      if (data.type === 'connected') return
      onEvent(data as PipelineProgressEvent)
    } catch { /* 忽略非 JSON */ }
  }

  es.onerror = (err) => {
    onError?.(err)
  }

  return es
}
