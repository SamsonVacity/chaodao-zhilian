import { apiClient } from '../api/plot-client'

export interface MacroPlanRequest {
  target_chapters: number
  structure: { parts: number; volumes_per_part: number; acts_per_volume: number }
}

export interface MacroPlanProgress {
  status: 'idle' | 'running' | 'completed' | 'failed'
  current: number
  total: number
  percent: number
  message: string
}

export interface MacroPlanGenerateResponse {
  success: boolean
  task_started: boolean
  novel_id: string
}

export const planningApi = {
  generateMacro: (novelId: string, data: MacroPlanRequest) =>
    apiClient.post<MacroPlanGenerateResponse>(`/planning/novels/${novelId}/macro/generate`, data) as unknown as Promise<MacroPlanGenerateResponse>,

  getMacroProgress: (novelId: string) =>
    apiClient.get<{ success: boolean; data: MacroPlanProgress }>(`/planning/novels/${novelId}/macro/progress`) as unknown as Promise<{ success: boolean; data: MacroPlanProgress }>,
}
