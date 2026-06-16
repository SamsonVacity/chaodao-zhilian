<!--
  产品详情页
  展示单个产品的详细信息（描述、状态、链接等）
-->
<template>
  <div class="product-detail-view">
    <div class="detail-container" v-if="product">
      <div class="product-header">
        <el-icon :size="64" class="product-icon"><component :is="product.icon" /></el-icon>
        <div class="product-info">
          <h1>{{ product.name }}</h1>
          <p>{{ product.description }}</p>
        </div>
        <el-button @click="$router.back()" class="back-btn">
          <el-icon class="mr-5"><ArrowLeft /></el-icon>
          返回
        </el-button>
      </div>
      
      <el-divider />
      
      <div class="product-body">
        <el-empty description="该产品详情页面正在开发中..." />
      </div>
    </div>
    
    <div v-else class="not-found">
      <el-icon :size="80"><Warning /></el-icon>
      <h2>产品不存在</h2>
      <el-button type="primary" @click="$router.push('/')">返回首页</el-button>
    </div>
  </div>
</template>

<!--
  产品详情页
  展示单个产品的详细信息
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowLeft, Warning } from '@element-plus/icons-vue'
import { useProductStore } from '@/stores/product'

const route = useRoute()
const productStore = useProductStore()

const product = computed(() => {
  const id = route.params.id as string
  const findProduct = (list: any[]): any => {
    for (const item of list) {
      if (item.id === id) return item
      if (item.children) {
        const found = findProduct(item.children)
        if (found) return found
      }
    }
    return null
  }
  return findProduct(productStore.products)
})
</script>

<style lang="scss" scoped>
.product-detail-view {
  min-height: 100vh;
  padding: 40px;
  background: var(--bg-color);
}

.detail-container {
  max-width: 1000px;
  margin: 0 auto;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 16px;
  padding: 40px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.product-header {
  display: flex;
  align-items: center;
  gap: 24px;
  
  .product-icon {
    color: var(--primary-color);
  }
  
  .product-info {
    flex: 1;
    
    h1 {
      font-size: 28px;
      color: rgba(255, 255, 255, 0.85);
      margin-bottom: 8px;
    }
    
    p {
      color: rgba(255, 255, 255, 0.55);
    }
  }
  
  .back-btn {
    padding: 12px 24px;
  }
}

.product-body {
  padding: 40px 0;
}

.not-found {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  color: rgba(255, 255, 255, 0.55);
  
  .el-icon {
    margin-bottom: 20px;
    opacity: 0.5;
  }
  
  h2 {
    margin-bottom: 20px;
    color: rgba(255, 255, 255, 0.85);
  }
}

.mr-5 {
  margin-right: 8px;
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .product-detail-view {
    padding: 16px;
  }

  .detail-container {
    padding: 24px;
    border-radius: 12px;
  }

  .product-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;

    .product-icon {
      font-size: 48px;
    }

    .product-info h1 {
      font-size: 22px;
    }

    .back-btn {
      width: 100%;
    }
  }
}
</style>
