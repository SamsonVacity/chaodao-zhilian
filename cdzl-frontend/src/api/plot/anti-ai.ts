/**
 * PlotPilot Anti-AI（反AI检测）API
 * 映射到后端 AntiAiController: /novels/:novelId/anti-ai
 */
import { get, post, patch, del } from '../plot-client'

export interface AntiAiRule {
  id: string
  novel_id?: string
  name: string
  category: string
  severity: 'low' | 'medium' | 'high' | 'critical'
  regex: string
  description?: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface WhitelistEntry {
  id: string
  novel_id: string
  scope: 'chapter' | 'character' | 'scene' | 'global'
  scope_value?: string
  rule_id?: string
  text: string
  reason?: string
  created_at: string
}

export interface ScanResult {
  id: string
  rule_id: string
  rule_name: string
  severity: string
  matched_text: string
  position: number
  status: 'pending' | 'resolved' | 'whitelisted'
}

export interface ScanResponse {
  scan_id: string
  total_matches: number
  by_severity: Record<string, number>
  results: ScanResult[]
}

export interface AntiAiStats {
  by_chapter: Array<{
    chapter_number: number
    total: number
    pending: number
    resolved: number
    whitelisted: number
    severities: Record<string, number>
  }>
  total: Record<string, number>
}

export const antiAiApi = {
  /** 列出所有规则 */
  listRules: (novelId: string) =>
    get<AntiAiRule[]>(`/novels/${novelId}/anti-ai/rules`),

  /** 创建规则 */
  createRule: (novelId: string, data: Partial<AntiAiRule>) =>
    post<AntiAiRule>(`/novels/${novelId}/anti-ai/rules`, data),

  /** 更新规则 */
  updateRule: (novelId: string, ruleId: string, data: Partial<AntiAiRule>) =>
    patch<AntiAiRule>(`/novels/${novelId}/anti-ai/rules/${ruleId}`, data),

  /** 删除规则 */
  deleteRule: (novelId: string, ruleId: string) =>
    del(`/novels/${novelId}/anti-ai/rules/${ruleId}`),

  /** 白名单列表 */
  listWhitelist: (novelId: string) =>
    get<WhitelistEntry[]>(`/novels/${novelId}/anti-ai/whitelist`),

  /** 添加白名单 */
  addWhitelist: (novelId: string, data: Partial<WhitelistEntry>) =>
    post<WhitelistEntry>(`/novels/${novelId}/anti-ai/whitelist`, data),

  /** 删除白名单 */
  deleteWhitelist: (novelId: string, entryId: string) =>
    del(`/novels/${novelId}/anti-ai/whitelist/${entryId}`),

  /** 扫描文本 */
  scan: (novelId: string, data: { content: string; chapterNumber?: number }) =>
    post<ScanResponse>(`/novels/${novelId}/anti-ai/scan`, data),

  /** 获取统计 */
  getStatistics: (novelId: string) =>
    get<AntiAiStats>(`/novels/${novelId}/anti-ai/statistics`),
}
