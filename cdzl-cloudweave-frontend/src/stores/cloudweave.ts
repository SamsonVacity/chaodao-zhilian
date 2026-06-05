/**
 * 云织梦状态管理
 * 管理项目、大纲、编辑器、世界观、Agent 状态
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import {
  getProjects, getProject, createProject, updateProject, deleteProject,
  getOutline, createOutlineNode, updateOutlineNode, deleteOutlineNode,
  getChapter, saveChapter,
  getCharacters, createCharacter, updateCharacter, deleteCharacter,
  getRelations, createRelation, deleteRelation,
  getAgentTasks, createAgentTask,
  startPipeline, getPipelineStatus, pausePipeline, resumePipeline,
  getAgentConfig, saveAgentConfig as apiSaveAgentConfig, getAvailableModels,
  createPipelineSSE,
  type Project, type OutlineNode, type Chapter,
  type Character, type CharacterRelation, type AgentTask,
  type PipelineStatus, type PipelineProgressEvent, type StartPipelineParams,
  type AgentModelConfig, type AvailableModel,
} from '@/api/cloudweave'

export const useCloudWeaveStore = defineStore('cloudweave', () => {
  // === 项目列表 ===
  const projects = ref<Project[]>([])
  const loadingProjects = ref(false)
  const projectsError = ref<string | null>(null)

  const projectsCacheTime = ref(0);
  const PROJECTS_CACHE_MS = 30_000; // 30秒缓存

  const fetchProjects = async (force = false) => {
    if (!force && Date.now() - projectsCacheTime.value < PROJECTS_CACHE_MS && projects.value.length > 0) return;
    loadingProjects.value = true
    try {
      projectsError.value = null
      const res: any = await getProjects()
      projects.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    } catch (e: any) { projects.value = []; projectsError.value = e?.message || '加载失败' }
    projectsCacheTime.value = Date.now();
    loadingProjects.value = false
  }

  // === 当前项目 ===
  const currentProject = ref<Project | null>(null)
  const loadingProject = ref(false)

  const fetchProject = async (id: string) => {
    loadingProject.value = true
    try {
      const res: any = await getProject(id)
      currentProject.value = res?.data || res || null
    } catch { currentProject.value = null }
    loadingProject.value = false
  }

  const addProject = async (data: { title: string; description?: string; genre?: string; targetWords?: number }) => {
    const res: any = await createProject(data)
    const proj = res?.data || res
    projects.value.unshift(proj)
    return proj
  }

  const removeProject = async (id: string) => {
    await deleteProject(id)
    projects.value = projects.value.filter(p => p.id !== id)
  }

  // === 大纲树 ===
  const outline = ref<OutlineNode[]>([])
  const loadingOutline = ref(false)
  const activeNodeId = ref<string | null>(null)

  const outlineCacheKey = ref('');
  const outlineCacheTime = ref(0);

  const fetchOutline = async (projectId: string, force = false) => {
    if (!force && outlineCacheKey.value === projectId && Date.now() - outlineCacheTime.value < 30_000) return;
    loadingOutline.value = true
    try {
      const res: any = await getOutline(projectId)
      outline.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    } catch { outline.value = [] }
    outlineCacheKey.value = projectId;
    outlineCacheTime.value = Date.now();
    loadingOutline.value = false
  }

  const addOutlineNode = async (projectId: string, data: Partial<OutlineNode>) => {
    const res: any = await createOutlineNode(projectId, data)
    const node = res?.data || res
    // 插入到大纲树
    if (node.parentId) {
      const parent = findNode(outline.value, node.parentId)
      if (parent) {
        if (!parent.children) parent.children = []
        parent.children.push(node)
      }
    } else {
      outline.value.push(node)
    }
    return node
  }

  const updateNode = async (projectId: string, nodeId: string, data: Partial<OutlineNode>) => {
    const res: any = await updateOutlineNode(projectId, nodeId, data)
    const updated = res?.data || res
    const node = findNode(outline.value, nodeId)
    if (node) Object.assign(node, updated)
    return updated
  }

  const removeNode = async (projectId: string, nodeId: string) => {
    await deleteOutlineNode(projectId, nodeId)
    removeNodeFromTree(outline.value, nodeId)
  }

  // === 章节内容 ===
  const currentChapter = ref<Chapter | null>(null)
  const loadingChapter = ref(false)

  const fetchChapter = async (projectId: string, chapterId: string) => {
    loadingChapter.value = true
    try {
      const res: any = await getChapter(projectId, chapterId)
      currentChapter.value = res?.data || res || null
    } catch { currentChapter.value = null }
    loadingChapter.value = false
  }

  const saveCurrentChapter = async (projectId: string, chapterId: string, content: string) => {
    const res: any = await saveChapter(projectId, chapterId, content)
    currentChapter.value = res?.data || res
    return currentChapter.value
  }

  // === 世界观 ===
  const characters = ref<Character[]>([])
  const relations = ref<CharacterRelation[]>([])
  const loadingWorld = ref(false)

  const fetchCharacters = async (projectId: string) => {
    loadingWorld.value = true
    try {
      const res: any = await getCharacters(projectId)
      characters.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    } catch { characters.value = [] }
    loadingWorld.value = false
  }

  const addCharacter = async (projectId: string, data: Partial<Character>) => {
    const res: any = await createCharacter(projectId, data)
    const char = res?.data || res
    characters.value.push(char)
    return char
  }

  const editCharacter = async (projectId: string, charId: string, data: Partial<Character>) => {
    const res: any = await updateCharacter(projectId, charId, data)
    const updated = res?.data || res
    const idx = characters.value.findIndex(c => c.id === charId)
    if (idx !== -1) characters.value[idx] = updated
    return updated
  }

  const removeCharacter = async (projectId: string, charId: string) => {
    await deleteCharacter(projectId, charId)
    characters.value = characters.value.filter(c => c.id !== charId)
  }

  const fetchRelations = async (projectId: string) => {
    try {
      const res: any = await getRelations(projectId)
      relations.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    } catch { relations.value = [] }
  }

  const addRelation = async (projectId: string, data: Partial<CharacterRelation>) => {
    const res: any = await createRelation(projectId, data)
    const rel = res?.data || res
    relations.value.push(rel)
    return rel
  }

  const removeRelation = async (projectId: string, relationId: string) => {
    await deleteRelation(projectId, relationId)
    relations.value = relations.value.filter(r => r.id !== relationId)
  }

  // === Agent 状态 ===
  const agentTasks = ref<AgentTask[]>([])
  const loadingAgents = ref(false)

  // === P0: Agent 产出区 + 输入区状态 ===
  const currentAgent = ref<string>('')  // 当前选中的 Agent 类型
  const agentOutput = ref<{ type: string; content: string; loading: boolean }>({ type: '', content: '', loading: false })
  const outlineEditState = ref(false)  // 大纲编辑模式开关

  const setAgentOutput = (type: string, content: string) => {
    agentOutput.value = { type, content, loading: false }
  }
  const clearAgentOutput = () => {
    agentOutput.value = { type: '', content: '', loading: false }
  }
  const setAgentLoading = (loading: boolean) => {
    agentOutput.value.loading = loading
  }

  // === Agent 模型配置 ===
  const agentConfig = ref<AgentModelConfig>({})
  const availableModels = ref<AvailableModel[]>([])
  const loadingAgentConfig = ref(false)

  const fetchAgentConfig = async (projectId: string) => {
    loadingAgentConfig.value = true
    try {
      const res: any = await getAgentConfig(projectId)
      agentConfig.value = res?.data || res || {}
    } catch { agentConfig.value = {} }
    loadingAgentConfig.value = false
  }

  const saveAgentConfigAction = async (projectId: string, config: AgentModelConfig) => {
    const res: any = await apiSaveAgentConfig(projectId, config)
    agentConfig.value = res?.data || res || config
    return agentConfig.value
  }

  const fetchAvailableModels = async () => {
    try {
      const res: any = await getAvailableModels()
      availableModels.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    } catch { availableModels.value = [] }
  }

  // === Pipeline 流水线状态 ===
  const pipelineStatus = ref<PipelineStatus | null>(null)
  const pipelineSSE = ref<EventSource | null>(null)
  const pipelineSseRetries = ref(0)
  const PIPELINE_SSE_MAX_RETRIES = 3

  const fetchAgentTasks = async (projectId: string) => {
    loadingAgents.value = true
    try {
      const res: any = await getAgentTasks(projectId)
      agentTasks.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    } catch { agentTasks.value = [] }
    loadingAgents.value = false
  }

  const submitAgentTask = async (projectId: string, data: Partial<AgentTask>) => {
    const res: any = await createAgentTask(projectId, data)
    const task = res?.data || res
    agentTasks.value.unshift(task)
    return task
  }

  // === 工具函数 ===
  function findNode(nodes: OutlineNode[], id: string): OutlineNode | null {
    for (const n of nodes) {
      if (n.id === id) return n
      if (n.children) {
        const found = findNode(n.children, id)
        if (found) return found
      }
    }
    return null
  }

  function removeNodeFromTree(nodes: OutlineNode[], id: string): boolean {
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].id === id) {
        nodes.splice(i, 1)
        return true
      }
      if (nodes[i].children && removeNodeFromTree(nodes[i].children!, id)) return true
    }
    return false
  }

  // === 计算属性 ===
  const totalWordCount = computed(() =>
    projects.value.reduce((sum, p) => sum + (p.wordCount || 0), 0)
  )

  // === Pipeline 操作 ===

  const fetchPipelineStatus = async (projectId: string) => {
    try {
      const res: any = await getPipelineStatus(projectId)
      const data = res?.data || res
      pipelineStatus.value = data
      if (data?.status === 'completed' || data?.status === 'failed') {
        stopSSE()
      }
    } catch { pipelineStatus.value = null }
  }

  /** 将 SSE 事件同步到 pipelineStatus */
  const applySSEEvent = (event: PipelineProgressEvent) => {
    if (!pipelineStatus.value) return
    const { stage, event: eventType, progress, message, error } = event

    // 更新各阶段状态
    if (pipelineStatus.value.stages) {
      for (const s of pipelineStatus.value.stages) {
        if (s.id === stage) {
          if (eventType === 'stage-start') s.status = 'running'
          else if (eventType === 'stage-complete') s.status = 'completed'
          else if (eventType === 'failed') s.status = 'failed'
        }
      }
    }

    // 更新整体状态
    if (eventType === 'completed') {
      pipelineStatus.value.status = 'completed'
      stopSSE()
    } else if (eventType === 'failed') {
      pipelineStatus.value.status = 'failed'
      stopSSE()
    } else if (eventType === 'stage-start') {
      pipelineStatus.value.status = 'running'
      pipelineStatus.value.currentStage = stage
    }
  }

  const launchPipeline = async (projectId: string, params?: StartPipelineParams) => {
    // 自动注入项目存储的 Agent 模型配置
    let mergedParams = { ...params }
    if (!mergedParams.agentModels) {
      try {
        const cfg: any = await getAgentConfig(projectId)
        const config = cfg?.data || cfg
        if (config && Object.keys(config).length > 0) {
          mergedParams.agentModels = config
        }
      } catch { /* 忽略，后端也有 fallback */ }
    }
    const res: any = await startPipeline(projectId, mergedParams)
    pipelineStatus.value = res?.data || res
    startSSE(projectId)
    return pipelineStatus.value
  }

  const pauseCurrentPipeline = async (projectId: string) => {
    await pausePipeline(projectId)
    await fetchPipelineStatus(projectId)
  }

  const resumeCurrentPipeline = async (projectId: string) => {
    await resumePipeline(projectId)
    await fetchPipelineStatus(projectId)
    startSSE(projectId)
    return pipelineStatus.value
  }

  /** SSE 实时推送（自动重连，最多 3 次） */
  const startSSE = (projectId: string) => {
    stopSSE()
    pipelineSseRetries.value = 0

    const connect = () => {
      pipelineSSE.value = createPipelineSSE(
        projectId,
        (event) => {
          pipelineSseRetries.value = 0 // 收到事件时重置重连计数
          applySSEEvent(event)
        },
        () => {
          // 连接错误：非终态时尝试重连
          if (pipelineStatus.value?.status === 'running' && pipelineSseRetries.value < PIPELINE_SSE_MAX_RETRIES) {
            pipelineSseRetries.value++
            setTimeout(connect, 2000 * pipelineSseRetries.value)
          }
        },
      )
    }
    connect()
  }

  const stopSSE = () => {
    if (pipelineSSE.value) {
      pipelineSSE.value.close()
      pipelineSSE.value = null
    }
  }

  return {
    // 项目
    projects, loadingProjects, projectsError, currentProject, loadingProject,
    fetchProjects, fetchProject, addProject, removeProject,
    // 大纲
    outline, loadingOutline, activeNodeId,
    fetchOutline, addOutlineNode, updateNode, removeNode,
    // 章节
    currentChapter, loadingChapter,
    fetchChapter, saveCurrentChapter,
    // 世界观
    characters, relations, loadingWorld,
    fetchCharacters, addCharacter, editCharacter, removeCharacter,
    fetchRelations, addRelation, removeRelation,
    // Agent
    agentTasks, loadingAgents,
    fetchAgentTasks, submitAgentTask,
    // P0: Agent 操作区
    currentAgent, agentOutput, outlineEditState,
    setAgentOutput, clearAgentOutput, setAgentLoading,
    // Agent 模型配置
    agentConfig, availableModels, loadingAgentConfig,
    fetchAgentConfig, saveAgentConfigAction, fetchAvailableModels,
    // Pipeline
    pipelineStatus, pipelineSSE,
    fetchPipelineStatus, launchPipeline, pauseCurrentPipeline, resumeCurrentPipeline,
    startSSE, stopSSE,
    // 计算
    totalWordCount,
  }
})
