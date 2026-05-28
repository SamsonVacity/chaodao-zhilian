/**
 * 产品相关 API
 * 包含产品的 CRUD 操作、状态管理、分页查询
 */
import { get, post, put, patch, del } from './request'

// 产品状态枚举
export enum ProductStatus {
  Active = 'active',
  Inactive = 'inactive',
  Archived = 'archived'
}

// 产品类型
export interface Product {
  id: string
  name: string
  icon: string
  description: string
  url?: string
  externalLink?: string
  status: ProductStatus
  categoryId?: string
  userId: string
  createdAt: string
  updatedAt: string
}

// 查询产品参数
export interface QueryProductParams {
  keyword?: string
  categoryId?: string
  status?: ProductStatus
  page?: number
  limit?: number
}

// 分页结果
export interface PaginatedResult<T> {
  data: T[]
  total: number
  page: number
  limit: number
  totalPages: number
}

// 获取产品列表
export const getProducts = (params?: QueryProductParams) => {
  return get<PaginatedResult<Product>>('/products', params)
}

// 获取单个产品
export const getProduct = (id: string) => {
  return get<Product>(`/products/${id}`)
}

// 创建产品
export const createProduct = (data: Partial<Product>) => {
  return post<Product>('/products', data)
}

// 更新产品
export const updateProduct = (id: string, data: Partial<Product>) => {
  return put<Product>(`/products/${id}`, data)
}

// 更新产品状态
export const updateProductStatus = (id: string, status: ProductStatus) => {
  return patch(`/products/${id}/status`, { status })
}

// 删除产品
export const deleteProduct = (id: string) => {
  return del(`/products/${id}`)
}
