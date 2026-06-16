<!--
  星辰宇宙主组件

  视觉层次（从底到顶）：
    1. CSS 渐变底色（深空黑 + 星云色彩）
    2. Canvas 背景星（150 颗，3层视差，闪烁，鼠标视差响应）
    3. Canvas 星座连线（近距星之间）
    4. Canvas 轨道环（3 条椭圆轨道）
    5. Canvas 吸积盘粒子（120 颗，多色旋转）
    6. Canvas 星尘（30 颗，彩色漂浮）
    7. Canvas 流星 + 彗星（增强版：渐变尾迹、头部光晕、30%概率彗星）
    8. Canvas 鼠标涟漪
    9. Canvas 彗星尾迹 + 粒子尾焰（10 颗）
    10. Canvas 产品星辰（10 颗，沿轨道旋转，呼吸脉冲光效，可点击）
    11. Canvas 光爆效果（hover 时）
    12. HTML 中心标题 shimmer + 底部提示

  交互：
    - 鼠标视差：不同深度的星层以不同速度响应鼠标移动
    - 星辰呼吸脉冲：持续的 glow pulse + 十字光芒
    - 鼠标悬停星辰：高亮 + 光爆
    - 点击星辰：打开产品详情弹窗
-->
<template>
  <div class="starfield-universe">
    <canvas
      ref="canvasRef"
      class="stars-canvas"
      :class="{ 'is-loaded': isCanvasReady }"
      @mousemove="handleMouseMove"
      @mouseleave="handleMouseLeave"
      @click="handleClick"
      @touchstart.prevent="handleTouchStart"
      @touchmove.prevent="handleTouchMove"
      @touchend="handleTouchEnd"
    ></canvas>

    <nav class="sr-only" aria-label="产品导航">
      <ul>
        <li v-for="product in products" :key="product.id">
          <a href="#" @click.prevent="openProductById(product.id)">{{ product.name }} - {{ product.subtitle }}</a>
        </li>
      </ul>
    </nav>

    <div class="center-title">
      <h1>超导智联</h1>
      <div class="sub">CHOUDAO ZHILIAN</div>
    </div>

    <div class="hint" v-show="!showListView">— 点击星辰探索产品 —</div>

    <button class="view-toggle" @click="showListView = !showListView" :title="showListView ? '星辰视图' : '列表视图'">
      <span class="toggle-icon" :class="{ rotated: showListView }">{{ showListView ? '✦' : '☰' }}</span>
    </button>

    <ProductListView
      :visible="showListView"
      :products="products"
      @select="handleListSelect"
    />

    <ProductModal
      :visible="showModal"
      :product="currentProduct"
      :is-logged-in="isLoggedIn"
      @close="showModal = false"
      @action="handleProductAction"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import type { Product } from './types'
import { defaultProducts, loadStarfieldServices } from './products'
import { useStarfieldCanvas } from './useStarfieldCanvas'
import { useParticles } from './useParticles'
import ProductModal from './ProductModal.vue'
import ProductListView from './ProductListView.vue'

const router = useRouter()
const authStore = useAuthStore()
const isLoggedIn = computed(() => authStore.isLoggedIn)

const products = ref<Product[]>(defaultProducts)
const showModal = ref(false)
const showListView = ref(false)
const currentProduct = ref<Product>(defaultProducts[0])

const {
  canvasRef,
  isCanvasReady,
  state,
  productStars,
  initCanvas,
  startAnimation,
  stopAnimation,
  findClickedStar,
} = useStarfieldCanvas()

const {
  reset: resetParticles,
  initEffects,
  updateStarTrail,
  emitTailParticles,
  drawStarTrails,
  updateAndDrawTails,
  drawEffects,
  addRipple,
} = useParticles()

function openProductById(id: string) {
  const product = products.value.find(p => p.id === id)
  if (product) {
    currentProduct.value = product
    showModal.value = true
  }
}

function handleListSelect(product: Product) {
  currentProduct.value = product
  showModal.value = true
}

function handleProductAction(product: Product) {
  if (!isLoggedIn.value) {
    const target = product.id === 'cloudweave' ? '/cloudweave' : `/star/${product.id}`
    localStorage.setItem('loginRedirect', target)
    router.push({ path: '/login', query: { redirect: target } })
    return
  }
  showModal.value = false
  if (product.id === 'cloudweave') {
    window.location.href = '/cloudweave/'
  } else if (product.id === 'plotpilot') {
    window.open('https://cdzl.cloud/plotpilot/', '_blank')
  } else if (product.id === 'webssh') {
    window.open('https://cdzl.cloud/webssh/ssh/host/localhost', '_blank')
  } else if (product.id === 'drama-workshop') {
    window.open('https://cdzl.cloud/drama/', '_blank')
  } else {
    router.push(`/star/${product.id}`)
  }
}

const handleMouseMove = (e: MouseEvent) => {
  state.mouseX = e.clientX
  state.mouseY = e.clientY
  state.needsHoverCheck = true
  addRipple(e.clientX, e.clientY)
}

const handleMouseLeave = () => {
  state.mouseX = -999
  state.mouseY = -999
  state.needsHoverCheck = true
}

const handleClick = (e: MouseEvent) => {
  const idx = findClickedStar(e.clientX, e.clientY)
  if (idx !== -1) {
    currentProduct.value = products.value[idx]
    showModal.value = true
  }
}

let touchStartX = 0
let touchStartY = 0
let touchHandled = false

const handleTouchStart = (e: TouchEvent) => {
  if (e.touches.length === 1) {
    touchStartX = e.touches[0].clientX
    touchStartY = e.touches[0].clientY
    touchHandled = false
  }
}

const handleTouchMove = (e: TouchEvent) => {
  if (e.touches.length === 1) {
    state.mouseX = e.touches[0].clientX
    state.mouseY = e.touches[0].clientY
    state.needsHoverCheck = true
  }
}

const handleTouchEnd = (e: TouchEvent) => {
  if (touchHandled) return
  const touch = e.changedTouches[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  if (Math.sqrt(dx * dx + dy * dy) < 10) {
    touchHandled = true
    const idx = findClickedStar(touch.clientX, touch.clientY)
    if (idx !== -1) {
      currentProduct.value = products.value[idx]
      showModal.value = true
      state.mouseX = -999
      state.mouseY = -999
      state.needsHoverCheck = true
    }
  }
}

const onFrame = (t: number, dt: number) => {
  const c = state.ctx
  if (!c) return
  drawEffects(c, t, dt, state.W, state.H)
}

const onAfterEffects = (t: number, _dt: number) => {
  const c = state.ctx
  if (!c) return

  for (const star of productStars) {
    emitTailParticles(star, star.index, products.value)
    updateStarTrail(star, star.index)
  }

  drawStarTrails(c, products.value)
  updateAndDrawTails(c, products.value)
}

const handleWindowResize = useDebounceFn(() => {
  initCanvas(products.value)
  initEffects(state.W, state.H)
}, 200)

onMounted(async () => {
  products.value = await loadStarfieldServices()
  initCanvas(products.value)
  initEffects(state.W, state.H)
  startAnimation(onFrame, onAfterEffects)
  window.addEventListener('resize', handleWindowResize)
  setTimeout(() => {
    isCanvasReady.value = true
  }, 100)
})

onUnmounted(() => {
  stopAnimation()
  window.removeEventListener('resize', handleWindowResize)
  resetParticles()
})
</script>

<style lang="scss" scoped>
.starfield-universe {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  overflow: hidden;

  background:
    radial-gradient(ellipse 80% 60% at 20% 80%, rgba(99, 102, 241, 0.18) 0%, transparent 60%),
    radial-gradient(ellipse 60% 80% at 80% 20%, rgba(129, 140, 248, 0.14) 0%, transparent 50%),
    radial-gradient(ellipse 100% 100% at 50% 50%, rgba(96, 165, 250, 0.1) 0%, transparent 70%),
    radial-gradient(circle at 30% 70%, rgba(167, 139, 250, 0.1) 0%, transparent 40%),
    radial-gradient(circle at 70% 30%, rgba(244, 114, 182, 0.06) 0%, transparent 35%),
    linear-gradient(180deg, #050510 0%, #080818 40%, #0a0a24 70%, #060612 100%);
}

.stars-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  opacity: 0;
  transition: opacity 1.2s ease-out;

  &.is-loaded {
    opacity: 1;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.center-title {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 10;
  text-align: center;
  pointer-events: none;

  h1 {
    font-size: 72px;
    font-weight: 200;
    letter-spacing: 20px;
    background: linear-gradient(
      90deg,
      #7C3AED 0%,
      #8B5CF6 20%,
      #06B6D4 40%,
      #22D3EE 60%,
      #7C3AED 80%,
      #8B5CF6 100%
    );
    background-size: 200% 100%;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    filter: drop-shadow(0 0 60px rgba(124, 58, 237, 0.4));
    animation: titlePulse 4s ease-in-out infinite, titleShimmer 8s linear infinite;
  }

  .sub {
    margin-top: 16px;
    font-size: 14px;
    font-weight: 300;
    letter-spacing: 12px;
    color: rgba(255,255,255,0.35);
  }
}

@keyframes titlePulse {
  0%, 100% { filter: drop-shadow(0 0 60px rgba(124, 58, 237, 0.4)); }
  50% { filter: drop-shadow(0 0 100px rgba(124, 58, 237, 0.55)) drop-shadow(0 0 200px rgba(6, 182, 212, 0.2)); }
}

@keyframes titleShimmer {
  0% { background-position: 200% center; }
  100% { background-position: -200% center; }
}

.hint {
  position: fixed;
  bottom: 40px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
  font-size: 18px;
  font-weight: 500;
  background: linear-gradient(135deg, rgba(255,255,255,0.9), rgba(167,139,250,0.9), rgba(6,182,212,0.9));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  letter-spacing: 4px;
  animation: hintPulse 3s ease-in-out infinite;
  pointer-events: none;
  filter: drop-shadow(0 0 16px rgba(124, 58, 237, 0.4));
}

@keyframes hintPulse {
  0%, 100% { opacity: 0.25; }
  50% { opacity: 0.6; }
}

.view-toggle {
  position: fixed;
  top: 24px;
  right: 24px;
  z-index: 50;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(12, 12, 29, 0.7);
  backdrop-filter: blur(16px);
  color: rgba(255, 255, 255, 0.7);
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);

  &:hover {
    background: rgba(124, 58, 237, 0.2);
    border-color: rgba(124, 58, 237, 0.4);
    box-shadow: 0 4px 30px rgba(124, 58, 237, 0.3);
    transform: scale(1.05);
  }

  .toggle-icon {
    display: inline-block;
    transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    &.rotated { transform: rotate(90deg); }
  }
}

@media (max-width: 767px) {
  .center-title h1 { font-size: 36px; letter-spacing: 10px; }
  .center-title .sub { font-size: 12px; letter-spacing: 6px; }
  .hint { font-size: 14px; letter-spacing: 2px; bottom: 28px; }
  .view-toggle {
    top: 16px;
    right: 16px;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    font-size: 18px;
  }
}

@media (min-width: 768px) and (max-width: 1023px) {
  .center-title h1 { font-size: 52px; letter-spacing: 14px; }
}
</style>
