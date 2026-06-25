import { apiClient } from './config'
import { runtimePerformance } from '@/config/performance'

// ========================================
// 类型定义
// ========================================

export type LLMProtocol = 'openai' | 'anthropic' | 'gemini'

export interface LLMProfile {
  id: string
  name: string
  preset_key: string
  protocol: LLMProtocol
  base_url: string
  api_key: string
  model: string
  temperature: number
  max_tokens: number
  timeout_seconds: number
  extra_headers: Record<string, string>
  extra_query: Record<string, unknown>
  extra_body: Record<string, unknown>
  notes: string
  use_legacy_chat_completions: boolean
}

export interface LLMControlConfig {
  version: number
  active_profile_id: string | null
  endpoint_mode?: 'unified' | 'independent'
  profiles: LLMProfile[]
}

export interface LLMRuntimeSummary {
  source: 'profile' | 'mock'
  active_profile_id: string | null
  active_profile_name: string | null
  protocol: LLMProtocol | null
  model: string | null
  base_url: string | null
  using_mock: boolean
  reason: string | null
}

export interface LLMControlPanelData {
  config: LLMControlConfig
  presets: LLMPreset[]
  runtime: LLMRuntimeSummary
}

export interface LLMPreset {
  key: string
  label: string
  protocol: LLMProtocol
  default_base_url: string
  default_model: string
  description: string
  tags: string[]
}

export interface LLMTestResult {
  ok: boolean
  provider_label: string
  model: string
  latency_ms: number
  preview: string
  error: string | null
}

export interface ModelItem {
  id: string
  name: string
  owned_by: string
}

export interface ModelListResponse {
  success: boolean
  items: ModelItem[]
  count: number
}

export interface FetchModelsPayload {
  protocol: string
  base_url: string
  api_key: string
  timeout_ms?: number
}

// ========================================
// API 方法
// ========================================

export const llmControlApi = {
  /** 获取 LLM 控制面板数据 */
  getPanel: () =>
    apiClient.get<LLMControlPanelData>('/llm-control') as Promise<LLMControlPanelData>,

  /** 保存 LLM 控制配置 */
  saveConfig: (config: LLMControlConfig) =>
    apiClient.put<LLMControlPanelData>('/llm-control', config) as Promise<LLMControlPanelData>,

  /** 测试 LLM 配置连接 */
  testProfile: (profile: LLMProfile) =>
    apiClient.post<LLMTestResult>('/llm-control/test', profile, {
      timeout: runtimePerformance.network.longTaskTimeoutMs,
    }) as Promise<LLMTestResult>,

  /** 拉取模型列表 */
  fetchModels: (payload: FetchModelsPayload) =>
    apiClient.post<ModelListResponse>('/llm-control/models', payload, {
      timeout: runtimePerformance.network.shortTaskTimeoutMs,
    }) as Promise<ModelListResponse>,
}
