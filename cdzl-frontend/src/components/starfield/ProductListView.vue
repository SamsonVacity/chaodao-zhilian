<!--
  产品列表视图
  以卡片形式展示所有产品，点击可查看详情
-->
<template>
  <Transition name="list-fade">
    <div v-if="visible" class="list-view">
      <div class="list-grid">
        <div
          v-for="product in products"
          :key="product.id"
          class="service-card"
          @click="$emit('select', product)"
        >
          <div class="card-glow" :style="{ background: `linear-gradient(135deg, ${product.color}20, transparent)` }"></div>
          <div class="card-icon" :style="{ background: `linear-gradient(135deg, ${product.color}, ${product.color2})` }">
            {{ product.icon }}
          </div>
          <div class="card-info">
            <h3>{{ product.name }}</h3>
            <div class="card-subtitle">{{ product.subtitle }}</div>
            <div class="card-desc">{{ product.description }}</div>
            <div class="card-tags">
              <span v-for="tag in product.tags" :key="tag" class="card-tag" :style="{ borderColor: product.color + '40' }">{{ tag }}</span>
            </div>
          </div>
          <div class="card-arrow" :style="{ color: product.color }">→</div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import type { Product } from './types'

defineProps<{
  visible: boolean
  products: Product[]
}>()

defineEmits<{
  select: [product: Product]
}>()
</script>

<style lang="scss" scoped>
.list-view {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 80px 24px 24px;
  overflow-y: auto;
}

.list-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 20px;
  max-width: 1100px;
  width: 100%;
}

.service-card {
  position: relative;
  background: rgba(12, 12, 29, 0.75);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 18px;
  padding: 28px;
  display: flex;
  align-items: flex-start;
  gap: 20px;
  cursor: pointer;
  transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  overflow: hidden;

  &:hover {
    border-color: rgba(255, 255, 255, 0.12);
    transform: translateY(-4px);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.4);

    .card-glow { opacity: 1; }
    .card-arrow { opacity: 1; transform: translateX(0); }
  }

  .card-glow {
    position: absolute;
    inset: 0;
    opacity: 0;
    transition: opacity 0.4s ease;
    pointer-events: none;
  }

  .card-icon {
    flex-shrink: 0;
    width: 56px;
    height: 56px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 26px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  }

  .card-info {
    flex: 1;
    min-width: 0;

    h3 {
      font-size: 18px;
      font-weight: 600;
      color: #fff;
      margin: 0 0 4px;
      letter-spacing: 1px;
    }

    .card-subtitle {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
      margin-bottom: 10px;
      letter-spacing: 0.5px;
    }

    .card-desc {
      font-size: 13px;
      line-height: 1.7;
      color: rgba(255, 255, 255, 0.55);
      margin-bottom: 12px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .card-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .card-tag {
      padding: 3px 10px;
      border-radius: 12px;
      font-size: 11px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid;
      color: rgba(255, 255, 255, 0.5);
    }
  }

  .card-arrow {
    flex-shrink: 0;
    font-size: 20px;
    opacity: 0;
    transform: translateX(-8px);
    transition: all 0.3s ease;
    margin-top: 4px;
  }
}

.list-fade-enter-active {
  transition: opacity 0.4s ease;
  .list-grid { transition: transform 0.5s cubic-bezier(0.16, 1, 0.3, 1); }
}
.list-fade-leave-active {
  transition: opacity 0.3s ease;
  .list-grid { transition: transform 0.3s ease; }
}
.list-fade-enter-from {
  opacity: 0;
  .list-grid { transform: translateY(20px); }
}
.list-fade-leave-to {
  opacity: 0;
  .list-grid { transform: translateY(-10px); }
}

@media (max-width: 767px) {
  .list-view {
    padding: 70px 16px 16px;
  }

  .list-grid {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .service-card {
    padding: 20px;
    gap: 16px;

    .card-icon {
      width: 48px;
      height: 48px;
      font-size: 22px;
    }

    .card-info h3 { font-size: 16px; }
  }
}
</style>
