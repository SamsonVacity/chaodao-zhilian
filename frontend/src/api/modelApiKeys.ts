/**
 * 模型 API Key 管理 API
 * 对接后端 /model-api-keys 接口
 */
import adminRequest from './admin'

export interface ModelApiKey {
  id: string
  providerName: string
  apiKey?: string
  baseUrl: string
  modelName?: string
  isActive: boolean
  expiresAt?: string
  remark: string
  priority: number
  lastVerifiedAt?: string
  verificationStatus: 'pending' | 'valid' | 'invalid' | 'error'
  createdAt: string
  updatedAt: string
}

export interface CreateModelApiKeyDto {
  providerName: string
  apiKey: string
  baseUrl?: string
  modelName?: string
  remark?: string
  priority?: number
  expiresAt?: string
}

export interface UpdateModelApiKeyDto {
  providerName?: string
  apiKey?: string
  baseUrl?: string
  modelName?: string
  remark?: string
  priority?: number
  expiresAt?: string
}

// 复用 adminRequest 的便捷方法（拦截器已解包 response.data）
const get = <T>(url: string, params?: any) => adminRequest.get<T>(url, { params }) as any as Promise<T>
const post = <T>(url: string, data?: any) => adminRequest.post<T>(url, data) as any as Promise<T>
const put = <T>(url: string, data?: any) => adminRequest.put<T>(url, data) as any as Promise<T>
const del = <T>(url: string) => adminRequest.delete<T>(url) as any as Promise<T>

export const getModelApiKeys = (params?: { providerName?: string; isActive?: string }) =>
  get<ModelApiKey[]>('/model-api-keys', params)

export const getModelApiKey = (id: string) =>
  get<ModelApiKey>(`/model-api-keys/${id}`)

export const createModelApiKey = (data: CreateModelApiKeyDto) =>
  post<ModelApiKey>('/model-api-keys', data)

export const updateModelApiKey = (id: string, data: UpdateModelApiKeyDto) =>
  put<ModelApiKey>(`/model-api-keys/${id}`, data)

export const deleteModelApiKey = (id: string) =>
  del(`/model-api-keys/${id}`)

export const toggleModelApiKey = (id: string, isActive: boolean) =>
  post(`/model-api-keys/${id}/toggle`, { isActive })

export const verifyModelApiKey = (id: string) =>
  post<{ success: boolean; latencyMs?: number; error?: string }>(`/model-api-keys/${id}/verify`)

export const verifyAllModelApiKeys = () =>
  post<{ total: number; valid: number; invalid: number; errors: number }>('/model-api-keys/verify-all')
