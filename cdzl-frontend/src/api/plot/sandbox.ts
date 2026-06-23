/**
 * PlotPilot Sandbox（沙盒对话）API
 * 映射到后端 SandboxController: /novels/:novelId/sandbox
 */
import { get, post, patch } from '../plot-client'

export interface DialogueEntry {
  id: string
  speaker: string
  text: string
  chapter_number: number
  character_id?: string
  created_at: string
}

export interface CharacterAnchor {
  character_id: string
  verbal_tics?: string[]
  catchphrases?: string[]
  speech_patterns?: string[]
  emotional_triggers?: Record<string, string>
  psychological_state?: string
  updated_at?: string
}

export interface GenerateDialogueRequest {
  character_id: string
  context?: string
  interlocutor_id?: string
  chapter_number?: number
  scene?: string
  tone?: string
}

export interface GenerateDialogueResponse {
  dialogue: string
  speaker: string
  metadata?: Record<string, any>
}

export const sandboxApi = {
  /** 获取对话白名单 */
  getDialogueWhitelist: (novelId: string, params?: { chapter_number?: number; speaker?: string }) =>
    get<DialogueEntry[]>(`/novels/${novelId}/sandbox/dialogue-whitelist`, params),

  /** 获取角色心理锚点 */
  getCharacterAnchor: (novelId: string, characterId: string) =>
    get<CharacterAnchor>(`/novels/${novelId}/sandbox/character/${characterId}/anchor`),

  /** 保存角色心理锚点 */
  saveCharacterAnchor: (novelId: string, characterId: string, data: Partial<CharacterAnchor>) =>
    patch<CharacterAnchor>(`/novels/${novelId}/sandbox/character/${characterId}/anchor`, data),

  /** AI 生成对话 */
  generateDialogue: (novelId: string, data: GenerateDialogueRequest) =>
    post<GenerateDialogueResponse>(`/novels/${novelId}/sandbox/generate-dialogue`, data),
}
