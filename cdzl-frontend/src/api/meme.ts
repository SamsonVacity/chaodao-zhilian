/**
 * 表情工坊 API。
 *
 * 前端只跟 cdzl-backend 打交道；渲染 sidecar 是内部服务，不暴露给浏览器。
 * request 的响应拦截器已经把 AxiosResponse 解成 data，这里统一做一次类型收口。
 */
import request, { get, post } from './request'

export interface MemeTemplate {
  key: string
  name: string
  description: string
  tags: string[]
  type: 'static' | 'gif'
  textSlots: number
  minTexts: number
  maxTexts: number
  defaultTexts: string[]
  minImages: number
  maxImages: number
  previewUrl: string
}

export interface MemeAsset {
  id: string
  fileName: string
  url: string
  mimeType: string
  sizeBytes: number
}

export type MemeJobStatus = 'queued' | 'processing' | 'succeeded' | 'failed'

export interface MemeGeneration {
  id: string
  templateKey: string
  status: MemeJobStatus
  texts: string[]
  assetIds: string[]
  options: Record<string, unknown>
  resultUrl: string | null
  mimeType: string | null
  sizeBytes: number | null
  frames: number | null
  error: string | null
  createdAt: string
}

export interface CreateMemePayload {
  templateKey: string
  texts: string[]
  assetIds?: string[]
  options?: Record<string, unknown>
}

export async function listMemeTemplates(): Promise<MemeTemplate[]> {
  const res = await get<MemeTemplate[]>('/memes/templates')
  return (res as unknown as MemeTemplate[]) || []
}

export async function uploadMemeAsset(file: File): Promise<MemeAsset> {
  const form = new FormData()
  form.append('file', file)
  const res = await request.post('/memes/assets', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  })
  return res as unknown as MemeAsset
}

export async function createMemeGeneration(payload: CreateMemePayload): Promise<MemeGeneration> {
  const res = await post<MemeGeneration>('/memes/generations', payload)
  return res as unknown as MemeGeneration
}

export async function getMemeGeneration(id: string): Promise<MemeGeneration> {
  const res = await get<MemeGeneration>(`/memes/generations/${encodeURIComponent(id)}`)
  return res as unknown as MemeGeneration
}

export async function listMemeGenerations(limit = 20): Promise<MemeGeneration[]> {
  const res = await get<MemeGeneration[]>('/memes/generations', { limit })
  return (res as unknown as MemeGeneration[]) || []
}

export async function makeMemeCaption(scene: string, count = 1, tone = '沙雕'): Promise<string[]> {
  const res = await post<string[]>('/memes/caption', { scene, count, tone })
  return (res as unknown as string[]) || []
}
