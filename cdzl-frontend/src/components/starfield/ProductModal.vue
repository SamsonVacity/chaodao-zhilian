<!--
  产品详情弹窗
  点击星辰后展示产品信息，可跳转到产品页面
-->
<template>
  <Transition name="modal">
    <div v-if="visible" class="modal-overlay" @click.self="$emit('close')">
      <div class="modal">
        <button class="close-btn" @click="$emit('close')">×</button>
        <div class="star-icon" :style="{ background: `linear-gradient(135deg, ${product.color}, ${product.color2})` }">
          {{ product.icon }}
        </div>
        <h2>{{ product.name }}</h2>
        <div class="subtitle">{{ product.subtitle }}</div>
        <div class="desc">{{ product.description }}</div>
        <div class="tags">
          <span v-for="tag in product.tags" :key="tag" class="tag">{{ tag }}</span>
        </div>
        <button
          class="action-btn"
          :style="{ background: `linear-gradient(135deg, ${product.color}, ${product.color2})` }"
          @click="$emit('action', product)"
        >
          {{ isLoggedIn ? '探 索 此 星' : '请 先 登 录' }}
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import type { Product } from './types'

defineProps<{
  visible: boolean
  product: Product
  isLoggedIn: boolean
}>()

defineEmits<{
  close: []
  action: [product: Product]
}>()
</script>

<style lang="scss" scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100;
  background: rgba(0,0,0,0.85);
  backdrop-filter: blur(20px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal {
  background: rgba(8,8,20,0.92);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 20px;
  padding: 48px;
  max-width: 520px;
  width: 90%;
  position: relative;
  box-shadow: 0 0 80px rgba(124, 58, 237, 0.12);

  .close-btn {
    position: absolute;
    top: 16px;
    right: 20px;
    background: none;
    border: none;
    color: rgba(255,255,255,0.4);
    font-size: 24px;
    cursor: pointer;
    transition: color 0.2s;
    &:hover { color: #fff; }
  }

  .star-icon {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    margin: 0 auto 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 28px;
  }

  h2 {
    font-size: 24px;
    font-weight: 500;
    text-align: center;
    margin-bottom: 8px;
    letter-spacing: 2px;
  }

  .subtitle {
    text-align: center;
    color: rgba(255,255,255,0.5);
    font-size: 13px;
    margin-bottom: 24px;
    letter-spacing: 1px;
  }

  .desc {
    font-size: 15px;
    line-height: 1.8;
    color: rgba(255,255,255,0.7);
    margin-bottom: 24px;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 24px;
    .tag {
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.1);
      color: rgba(255,255,255,0.6);
    }
  }

  .action-btn {
    display: block;
    width: 100%;
    padding: 14px;
    border: none;
    border-radius: 12px;
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    letter-spacing: 2px;
    color: #fff;
    transition: transform 0.2s, box-shadow 0.2s;
    &:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 20px rgba(124, 58, 237, 0.3);
    }
  }
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.4s ease;
  .modal { transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1); }
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
  .modal { transform: scale(0.9) translateY(20px); }
}

.modal-enter-to,
.modal-leave-from {
  opacity: 1;
  .modal { transform: scale(1) translateY(0); }
}

@media (max-width: 767px) {
  .modal {
    padding: 32px 24px;
    max-width: 92vw;
    .star-icon { width: 48px; height: 48px; font-size: 22px; }
    h2 { font-size: 20px; }
    .desc { font-size: 14px; }
  }
}
</style>
