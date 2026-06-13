<!--
  GlowCard - 发光边框卡片组件
  宇宙科技风通用卡片，支持多种发光颜色
-->
<template>
  <div
    class="glow-card"
    :class="[`glow-card--${glowColor}`, { 'glow-card--hoverable': hoverable }]"
    :style="customStyle"
  >
    <div class="glow-card__inner">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  glowColor?: 'violet' | 'cyan' | 'amber' | 'mixed'
  hoverable?: boolean
  padding?: string
  borderRadius?: string
}

const props = withDefaults(defineProps<Props>(), {
  glowColor: 'violet',
  hoverable: true,
  padding: '20px',
  borderRadius: '14px',
})

const customStyle = computed(() => ({
  '--card-padding': props.padding,
  '--card-radius': props.borderRadius,
}))
</script>

<style lang="scss" scoped>
.glow-card {
  --card-padding: 20px;
  --card-radius: 14px;
  --glow-color: rgba(124, 58, 237, 0.15);
  --glow-color-strong: rgba(124, 58, 237, 0.3);
  --glow-border: rgba(124, 58, 237, 0.12);

  background: rgba(12, 12, 29, 0.6);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: var(--card-radius);
  transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  overflow: hidden;

  // 微光边框效果
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--card-radius);
    padding: 1px;
    background: linear-gradient(
      135deg,
      transparent 0%,
      var(--glow-border) 50%,
      transparent 100%
    );
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask-composite: exclude;
    -webkit-mask-composite: xor;
    opacity: 0;
    transition: opacity 0.35s ease;
    pointer-events: none;
  }

  &__inner {
    padding: var(--card-padding);
    position: relative;
    z-index: 1;
  }

  // 发光颜色变体
  &--violet {
    --glow-color: rgba(124, 58, 237, 0.15);
    --glow-color-strong: rgba(124, 58, 237, 0.3);
    --glow-border: rgba(124, 58, 237, 0.12);
  }

  &--cyan {
    --glow-color: rgba(6, 182, 212, 0.12);
    --glow-color-strong: rgba(6, 182, 212, 0.25);
    --glow-border: rgba(6, 182, 212, 0.1);
  }

  &--amber {
    --glow-color: rgba(245, 158, 11, 0.12);
    --glow-color-strong: rgba(245, 158, 11, 0.25);
    --glow-border: rgba(245, 158, 11, 0.1);
  }

  &--mixed {
    --glow-color: rgba(124, 58, 237, 0.1);
    --glow-color-strong: rgba(6, 182, 212, 0.2);
    --glow-border: rgba(124, 58, 237, 0.08);
  }

  // Hover 效果
  &--hoverable:hover {
    border-color: var(--glow-border);
    box-shadow: 0 4px 32px rgba(0, 0, 0, 0.3), 0 0 24px var(--glow-color);
    transform: translateY(-2px);

    &::before {
      opacity: 1;
    }
  }
}
</style>
