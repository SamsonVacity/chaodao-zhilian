/**
 * 产品状态管理
 * 管理产品列表、搜索过滤、默认产品数据
 * API 不可用时自动降级为本地默认数据
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { getProducts, type Product, type ProductStatus } from '@/api/products'

export const useProductStore = defineStore('product', () => {
  const products = ref<Product[]>([])
  const currentProduct = ref<Product | null>(null)
  const searchQuery = ref('')
  const loading = ref(false)
  const apiConnected = ref(false)

  // 默认产品数据（API未连接时使用）
  const defaultProducts: Product[] = [
    {
      id: '1',
      name: '数据中心',
      icon: 'DataBoard',
      description: '数据中心监控系统',
      status: 'active' as ProductStatus,
      userId: '1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: '2',
      name: 'AI 助手',
      icon: 'ChatDotRound',
      description: '智能对话助手',
      status: 'active' as ProductStatus,
      userId: '1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: '3',
      name: '文档中心',
      icon: 'Document',
      description: '企业文档管理',
      status: 'active' as ProductStatus,
      userId: '1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: '4',
      name: '外部链接',
      icon: 'Link',
      description: '常用外部资源',
      status: 'active' as ProductStatus,
      userId: '1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ]

  const filteredProducts = computed(() => {
    if (!searchQuery.value) return products.value.length > 0 ? products.value : defaultProducts
    
    const query = searchQuery.value.toLowerCase()
    return products.value.filter(p => {
      return p.name.toLowerCase().includes(query) || 
             p.description.toLowerCase().includes(query)
    })
  })

  const fetchProducts = async () => {
    loading.value = true
    try {
      const response = await getProducts() as any
      if (response.data && response.data.length > 0) {
        products.value = response.data
        apiConnected.value = true
      } else {
        products.value = defaultProducts
        apiConnected.value = false
      }
    } catch (error) {
      console.warn('Failed to fetch products, using default data:', error)
      products.value = defaultProducts
      apiConnected.value = false
    } finally {
      loading.value = false
    }
  }

  const selectProduct = (product: Product) => {
    currentProduct.value = product
  }

  const setSearchQuery = (query: string) => {
    searchQuery.value = query
  }

  return {
    products,
    currentProduct,
    searchQuery,
    filteredProducts,
    loading,
    apiConnected,
    fetchProducts,
    selectProduct,
    setSearchQuery
  }
})
