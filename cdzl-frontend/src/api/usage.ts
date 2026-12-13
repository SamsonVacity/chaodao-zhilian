/**
 * 用量归账：按「来源标签」看模型调用花在了哪个应用、哪个项目、哪一步上。
 *
 * 标签由调用方在请求头 X-CDZL-Tag 里给出，形如 <应用>:<项目>:<阶段>[:<分集>]，
 * 模型网关（cdzl-models）记进用量日志后，由 GET /models/logs/usage/by-tag 聚合返回。
 */
import request from './request'

/** 短剧工坊的阶段 id → 名称（与 sidecar 的 stages.py 一致；对不上时前端原样显示 id） */
export const DRAMA_STAGE_NAMES: Record<string, string> = {
  analyze: '原著分析',
  breakdown: '对标拆解',
  develop: '故事开发',
  write: '分集剧本',
  assets: '视觉设定',
  'image-prompts': '图片提示词',
  storyboard: '分镜与首帧',
  'video-prompts': '视频提示词',
  extract: '原著拆解',
}

export type UsageByTagGroup = 'project' | 'stage' | 'tag'

export interface UsageByTagItem {
  /** 项目标识（group=stage 时为空） */
  project: string
  /** 阶段 id（group=project 时为空） */
  stage: string
  requests: number
  okRequests: number
  errorRequests: number
  promptTokens: number
  completionTokens: number
  totalTokens: number
  cost: number
  lastUsed: string | null
}

export interface UsageByTagResponse {
  group: UsageByTagGroup
  total: number
  requests: number
  totalTokens: number
  cost: number
  items: UsageByTagItem[]
}

export interface UsageByTagParams {
  app: string
  group?: UsageByTagGroup
  project?: string
  startDate?: string
  endDate?: string
}

export async function getUsageByTag(params: UsageByTagParams): Promise<UsageByTagResponse> {
  const res = await request.get('/models/logs/usage/by-tag', { params })
  return res as unknown as UsageByTagResponse
}

/** 阶段显示名：认识的 id 翻成中文，不认识的原样返回 */
export function stageLabel(id: string): string {
  return DRAMA_STAGE_NAMES[id] || id || '（未知阶段）'
}
