/**
 * PlotPilot Worldline（世界线）API
 * 映射到后端 WorldlineController: /novels/:novelId/worldline
 */
import { get, post, patch } from '../plot-client'

export interface WorldlineCheckpoint {
  id: string
  novel_id: string
  branch_name: string
  name: string
  description?: string
  trigger_type?: string
  chapter_pointers?: Record<string, number>
  anchor_chapter?: number
  story_state?: Record<string, any>
  is_active: boolean
  created_at: string
}

export interface WorldlineBranch {
  id: string
  novel_id: string
  name: string
  head_id: string
  is_default: boolean
  storyline_id?: string
  created_at: string
}

export interface WorldlineGraph {
  nodes: WorldlineCheckpoint[]
  edges: { from: string; to: string }[]
  branches: WorldlineBranch[]
  head: Record<string, string>
}

export interface CreateBranchDto {
  name: string
  headId?: string
  storylineId?: string
}

export interface MergeDto {
  fromBranchId: string
  intoBranchId: string
  strategy?: string
  message?: string
}

export const worldlineApi = {
  /** 获取世界线 DAG 图 */
  getGraph: (novelId: string) =>
    get<WorldlineGraph>(`/novels/${novelId}/worldline/graph`),

  /** 列出所有活跃检查点 */
  listCheckpoints: (novelId: string) =>
    get<WorldlineCheckpoint[]>(`/novels/${novelId}/worldline/checkpoints`),

  /** 手动创建检查点 */
  createCheckpoint: (novelId: string, data: Partial<WorldlineCheckpoint>) =>
    post<WorldlineCheckpoint>(`/novels/${novelId}/worldline/checkpoints`, data),

  /** 获取检查点详情 */
  getCheckpoint: (novelId: string, checkpointId: string) =>
    get<WorldlineCheckpoint>(`/novels/${novelId}/worldline/checkpoints/${checkpointId}`),

  /** 创建分支 */
  createBranch: (novelId: string, data: CreateBranchDto) =>
    post<WorldlineBranch>(`/novels/${novelId}/worldline/branch`, data),

  /** 切换分支 HEAD */
  checkout: (novelId: string, checkpointId: string) =>
    post<WorldlineCheckpoint>(`/novels/${novelId}/worldline/checkout`, { checkpointId }),

  /** 合并分支 */
  merge: (novelId: string, data: MergeDto) =>
    post<WorldlineCheckpoint>(`/novels/${novelId}/worldline/merge`, data),

  /** 硬重置 */
  hardReset: (novelId: string, checkpointId: string) =>
    post<{ recoveryCheckpoint: WorldlineCheckpoint }>(`/novels/${novelId}/worldline/hard-reset`, { checkpointId }),
}
