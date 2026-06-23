/**
 * PlotPilot Voice（文风金库）API
 * 映射到后端 VoiceController: /novels/:novelId/voice
 */
import { get, post, del } from '../plot-client'

export interface VoiceSample {
  id: string
  novel_id: string
  title: string
  content: string
  source_type: string
  author?: string
  tags?: string[]
  word_count?: number
  created_at: string
}

export interface VoiceFingerprint {
  id: string
  novel_id: string
  avg_sentence_length: number
  vocab_diversity: number
  dialogue_ratio: number
  avg_paragraph_length: number
  adverb_frequency: number
  passive_voice_ratio: number
  sentiment_variance: number
  fingerprinter_version?: string
  sample_ids?: string[]
  created_at: string
}

export interface StyleDrift {
  id: string
  novel_id: string
  chapter_number: number
  fingerprint_id?: string
  drift_score: number
  dimensions: Record<string, number>
  highlights?: string[]
  created_at: string
}

export const voiceApi = {
  /** 列出文风样本 */
  listSamples: (novelId: string) =>
    get<VoiceSample[]>(`/novels/${novelId}/voice/samples`),

  /** 创建文风样本 */
  createSample: (novelId: string, data: Partial<VoiceSample>) =>
    post<VoiceSample>(`/novels/${novelId}/voice/samples`, data),

  /** 删除文风样本 */
  deleteSample: (novelId: string, sampleId: string) =>
    del(`/novels/${novelId}/voice/samples/${sampleId}`),

  /** 获取最新指纹 */
  getFingerprint: (novelId: string) =>
    get<VoiceFingerprint>(`/novels/${novelId}/voice/fingerprint`),

  /** 生成指纹 */
  generateFingerprint: (novelId: string, data?: { fingerprinterVersion?: string; sampleIds?: string[] }) =>
    post<VoiceFingerprint>(`/novels/${novelId}/voice/fingerprint`, data),

  /** 评分风格漂移 */
  scoreDrift: (novelId: string, data: { chapterNumber: number; content?: string; fingerprintId?: string }) =>
    post<StyleDrift>(`/novels/${novelId}/voice/drift/score`, data),

  /** 获取漂移报告列表 */
  getDriftReport: (novelId: string) =>
    get<StyleDrift[]>(`/novels/${novelId}/voice/drift`),
}
