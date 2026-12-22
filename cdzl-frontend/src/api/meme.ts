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

/** 主后端统一返回 {code,message,data}；拦截器解出了响应体，这里再取出业务数据。 */
function payload<T>(res: unknown): T {
  if (res && typeof res === 'object' && 'code' in res && 'data' in res) {
    return (res as { data: T }).data
  }
  return res as T
}

export async function listMemeTemplates(): Promise<MemeTemplate[]> {
  const res = await get<unknown>('/memes/templates')
  return payload<MemeTemplate[]>(res) || []
}

export async function uploadMemeAsset(file: File): Promise<MemeAsset> {
  const form = new FormData()
  form.append('file', file)
  const res = await request.post('/memes/assets', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  })
  return payload<MemeAsset>(res)
}

export async function createMemeGeneration(body: CreateMemePayload): Promise<MemeGeneration> {
  const res = await post<unknown>('/memes/generations', body)
  return payload<MemeGeneration>(res)
}

export async function getMemeGeneration(id: string): Promise<MemeGeneration> {
  const res = await get<unknown>(`/memes/generations/${encodeURIComponent(id)}`)
  return payload<MemeGeneration>(res)
}

export async function listMemeGenerations(limit = 20): Promise<MemeGeneration[]> {
  const res = await get<unknown>('/memes/generations', { limit })
  return payload<MemeGeneration[]>(res) || []
}

export async function makeMemeCaption(scene: string, count = 1, tone = '沙雕'): Promise<string[]> {
  const res = await post<unknown>('/memes/caption', { scene, count, tone })
  return payload<string[]>(res) || []
}
