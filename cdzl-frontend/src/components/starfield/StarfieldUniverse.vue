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
    
    <!-- 无障碍导航（屏幕阅读器） -->
    <nav class="sr-only" aria-label="产品导航">
      <ul>
        <li v-for="product in products" :key="product.id">
          <a href="#" @click.prevent="openProductById(product.id)">{{ product.name }} - {{ product.subtitle }}</a>
        </li>
      </ul>
    </nav>
    
    <!-- 中心标题 -->
    <div class="center-title">
      <h1>超导智联</h1>
      <div class="sub">CHOUDAO ZHILIAN</div>
    </div>
    
    <!-- 底部提示 -->
    <div class="hint" v-show="!showListView">— 点击星辰探索产品 —</div>
    
    <!-- 视图切换按钮 -->
    <button class="view-toggle" @click="toggleView" :title="showListView ? '星辰视图' : '列表视图'">
      <span class="toggle-icon" :class="{ rotated: showListView }">{{ showListView ? '✦' : '☰' }}</span>
    </button>

    <!-- 列表视图 -->
    <Transition name="list-fade">
      <div v-if="showListView" class="list-view">
        <div class="list-grid">
          <div
            v-for="product in products"
            :key="product.id"
            class="service-card"
            @click="openProductById(product.id)"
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

    <!-- 产品弹窗 -->
    <Transition name="modal">
      <div v-if="showModal" class="modal-overlay" @click.self="closeModal">
        <div class="modal" :style="{ '--glow': currentProduct?.color }">
          <button class="close-btn" @click="closeModal">×</button>
          <div class="star-icon" :style="{ background: `linear-gradient(135deg, ${currentProduct?.color}, ${currentProduct?.color2})` }">
            {{ currentProduct?.icon }}
          </div>
          <h2>{{ currentProduct?.name }}</h2>
          <div class="subtitle">{{ currentProduct?.subtitle }}</div>
          <div class="desc">{{ currentProduct?.description }}</div>
          <div class="tags">
            <span v-for="tag in currentProduct?.tags" :key="tag" class="tag">{{ tag }}</span>
          </div>
          <button 
            class="action-btn" 
            :style="{ background: `linear-gradient(135deg, ${currentProduct?.color}, ${currentProduct?.color2})` }"
            @click="handleProductAction"
          >
            {{ isLoggedIn ? '探 索 此 星' : '请 先 登 录' }}
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { getStarfieldServices } from '@/api/admin'
import { useRouter } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'

interface Product {
  id: string
  name: string
  subtitle: string
  icon: string
  color: string
  color2: string
  size: number
  description: string
  tags: string[]
}

// 硬编码的默认服务列表（API 获取失败时的降级方案）
const defaultProducts: Product[] = [
  { id: 'cloud-forge', name: '云锻造', subtitle: 'Cloud Forge Platform', icon: '🔥', color: '#7C3AED', color2: '#6D28D9', size: 3.0, description: '一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。', tags: ['一键部署', '90秒上线', '多云', '自动扩缩'] },
  { id: 'mirror-world', name: '镜像世界', subtitle: 'Mirror World Digital Twin', icon: '🪞', color: '#06B6D4', color2: '#0891B2', size: 2.7, description: '企业数字孪生平台，1:1 映射物理世界。实时监控、模拟预测、智能决策，让每个选择都有据可依。', tags: ['数字孪生', '实时监控', '模拟预测', '智能决策'] },
  { id: 'voice-soul', name: '声魂', subtitle: 'Voice Soul TTS/STT', icon: '🎵', color: '#F59E0B', color2: '#D97706', size: 2.3, description: '超高拟真语音合成与识别引擎。支持 50+ 语言、情感表达、方言适配。让机器开口说话，让声音变为指令。', tags: ['TTS', 'STT', '50+语言', '情感语音'] },
  { id: 'code-genie', name: '码灵', subtitle: 'Code Genie AI Assistant', icon: '✨', color: '#7C3AED', color2: '#A855F7', size: 3.3, description: 'AI 原生开发助手。理解需求、生成代码、自动测试、持续优化。不是补全，是真正的编程伙伴。', tags: ['AI编程', '代码生成', '自动测试', '需求理解'] },
  { id: 'flow-market', name: '流市场', subtitle: 'Flow Market Data Exchange', icon: '📊', color: '#F59E0B', color2: '#EF4444', size: 2.4, description: '数据资产交易市场。企业间安全交换数据、模型、算力。隐私计算保障数据可用不可见，智能合约自动结算。', tags: ['数据交易', '隐私计算', '智能合约', '资产化'] },
  { id: 'plotpilot', name: '墨枢', subtitle: 'PlotPilot Narrative Engine', icon: '📖', color: '#06B6D4', color2: '#0EA5E9', size: 3.2, description: '开源叙事引擎内核——持久记忆、知识图谱、自动推进流水线。长篇 AI 创作的基础设施基石，让故事自己生长。', tags: ['叙事引擎', '知识图谱', 'AI创作', '开源'] },
  { id: 'webssh', name: '远程终端', subtitle: 'WebSSH Terminal', icon: '🖥️', color: '#7C3AED', color2: '#6366F1', size: 2.8, description: '浏览器内 SSH 终端——连接服务器、执行命令、管理部署，无需安装客户端。', tags: ['SSH', '终端', '远程管理', '运维'] },
  { id: 'drama-workshop', name: '短剧工坊', subtitle: 'Drama Workshop', icon: '🎬', color: '#F59E0B', color2: '#DC2626', size: 2.9, description: 'AI 短剧漫剧创作工坊——从剧本到分镜到视频，一站式自动化生产。', tags: ['AI短剧', '分镜生成', '视频制作', '自动化'] }
]

// 从 API 获取的服务列表（动态）
let products = defaultProducts

async function loadStarfieldServices() {
  try {
    const res = await getStarfieldServices() as any
    const services = Array.isArray(res) ? res : (res?.data || [])
    if (services.length > 0) {
      products = services.map((s: any, i: number) => ({
        id: s.id || s.name,
        name: s.displayName || s.name,
        subtitle: s.starSubtitle || s.name,
        icon: s.starIcon || '✨',
        color: s.starColor || '#60a5fa',
        color2: s.starColor2 || '#3b82f6',
        size: 2.5 + (i % 3) * 0.4,
        description: s.description || '',
        tags: [],
      }))
    }
  } catch {
    console.warn('[Starfield] 获取服务列表失败，使用默认数据')
  }
}

const router = useRouter()
const authStore = useAuthStore()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const showModal = ref(false)
const showListView = ref(false)
const currentProduct = ref<Product | null>(null)
const isLoggedIn = computed(() => authStore.isLoggedIn)
const isCanvasReady = ref(false)

const toggleView = () => {
  showListView.value = !showListView.value
}

let ctx: CanvasRenderingContext2D | null = null
let bgOffscreen: HTMLCanvasElement | null = null
let bgOffCtx: CanvasRenderingContext2D | null = null
let W = 0
let H = 0
let animFrame: number | null = null
let lastTime = 0
let mouseX = -999
let mouseY = -999
let needsHoverCheck = false

// ====== 鼠标涟漪系统 ======
interface Ripple {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  color: string
}
const ripples: Ripple[] = []

// ====== 光爆系统 ======
interface LightBurst {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  color: string
  startTime: number
}
const lightBursts: LightBurst[] = []

// ====== 尾迹历史系统 ======
const TAIL_HISTORY_LENGTH = 8

interface TrailPoint {
  x: number
  y: number
}

interface StarTrail {
  points: TrailPoint[]
}

let starTrails: StarTrail[] = []

// offscreenCanvas 池，避免每帧在主 canvas 上执行 ctx.filter = 'blur()'
let _blurOffscreens: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] | null = null
function getBlurOffscreen(width: number, height: number) {
  if (!_blurOffscreens || _blurOffscreens[0].canvas.width !== width || _blurOffscreens[0].canvas.height !== height) {
    _blurOffscreens = Array.from({ length: 3 }, () => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      return { canvas, ctx: canvas.getContext('2d')! }
    })
  }
  return _blurOffscreens
}

function updateStarTrail(starObj: ProductStar, starIndex: number) {
  if (!starTrails[starIndex]) starTrails[starIndex] = { points: [] }
  const trail = starTrails[starIndex]
  trail.points.push({ x: starObj.x, y: starObj.y })
  if (trail.points.length > TAIL_HISTORY_LENGTH) trail.points.shift()
}

function drawStarTrails(c: CanvasRenderingContext2D) {
  const layers = [
    { widthMul: 4, alphaMul: 0.02, blur: 10 },
    { widthMul: 2, alphaMul: 0.04, blur: 4 },
    { widthMul: 1, alphaMul: 0.08, blur: 0 },
  ]

  // 获取 offscreenCanvas（尺寸与主 canvas 一致）
  const offscreens = getBlurOffscreen(c.canvas.width, c.canvas.height)

  for (let si = 0; si < starTrails.length; si++) {
    const trail = starTrails[si]
    if (!trail || trail.points.length < 3) continue
    const product = products[si]
    const pts = trail.points
    const len = pts.length

    c.save()
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li]

      // 构建路径
      const buildPath = (ctx: CanvasRenderingContext2D) => {
        ctx.beginPath()
        ctx.moveTo(pts[0].x, pts[0].y)
        for (let i = 1; i < len - 1; i++) {
          const xc = (pts[i].x + pts[i + 1].x) / 2
          const yc = (pts[i].y + pts[i + 1].y) / 2
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc)
        }
        ctx.lineTo(pts[len - 1].x, pts[len - 1].y)
      }

      // 渐变
      const grad = c.createLinearGradient(pts[0].x, pts[0].y, pts[len - 1].x, pts[len - 1].y)
      grad.addColorStop(0, 'transparent')
      grad.addColorStop(0.3, product.color2 + Math.round(layer.alphaMul * 80).toString(16).padStart(2, '0'))
      grad.addColorStop(0.7, product.color + Math.round(layer.alphaMul * 160).toString(16).padStart(2, '0'))
      grad.addColorStop(1, product.color + Math.round(layer.alphaMul * 255).toString(16).padStart(2, '0'))

      if (layer.blur > 0) {
        // 模糊图层：绘制到 offscreenCanvas，再 drawImage 回主 canvas
        const off = offscreens[li] // li 0/1/2 对应 blur 20/10/4
        off.ctx.clearRect(0, 0, c.canvas.width, c.canvas.height)
        off.ctx.filter = `blur(${layer.blur}px)`
        off.ctx.strokeStyle = grad
        off.ctx.lineWidth = layer.widthMul
        off.ctx.lineCap = 'round'
        off.ctx.lineJoin = 'round'
        buildPath(off.ctx)
        off.ctx.stroke()
        off.ctx.filter = 'none'
        c.drawImage(off.canvas, 0, 0)
      } else {
        // 无模糊图层：直接绘制
        c.strokeStyle = grad
        c.lineWidth = layer.widthMul
        c.lineCap = 'round'
        c.lineJoin = 'round'
        buildPath(c)
        c.stroke()
      }
    }
    c.restore()

    // 白色细线内核高光
    c.beginPath()
    c.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < len - 1; i++) {
      const xc = (pts[i].x + pts[i + 1].x) / 2
      const yc = (pts[i].y + pts[i + 1].y) / 2
      c.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc)
    }
    c.lineTo(pts[len - 1].x, pts[len - 1].y)
    const innerGrad = c.createLinearGradient(pts[0].x, pts[0].y, pts[len - 1].x, pts[len - 1].y)
    innerGrad.addColorStop(0, 'transparent')
    innerGrad.addColorStop(0.5, 'rgba(255,255,255,0.02)')
    innerGrad.addColorStop(1, 'rgba(255,255,255,0.06)')
    c.strokeStyle = innerGrad
    c.lineWidth = 0.8
    c.stroke()
  }
}

// ====== 粒子尾焰系统 ======
const MAX_TAIL_PARTICLES_PER_STAR = 120

class TailParticle {
  alive = false
  x = 0
  y = 0
  vx = 0
  vy = 0
  life = 0
  maxLife = 0
  size = 0
  alpha = 0
  color = ''
  color2 = ''
  trail: TrailPoint[] = []

  spawn(x: number, y: number, vx: number, vy: number, color: string, color2: string, sizeBase: number) {
    this.alive = true
    this.x = x
    this.y = y
    this.vx = -vx * (0.3 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.8
    this.vy = -vy * (0.3 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.8
    this.life = 0
    this.maxLife = 40 + Math.random() * 50
    this.size = sizeBase * (0.3 + Math.random() * 0.5)
    this.alpha = 0.6 + Math.random() * 0.4
    this.color = color
    this.color2 = color2
    this.trail = [{ x, y }]
  }
}

let starTailParticles: TailParticle[][] = []

function emitTailParticles(starObj: ProductStar & { _prevX?: number; _prevY?: number }, starIndex: number) {
  let pool = starTailParticles[starIndex]
  if (!pool) {
    pool = []
    for (let i = 0; i < MAX_TAIL_PARTICLES_PER_STAR; i++) pool.push(new TailParticle())
    starTailParticles[starIndex] = pool
  }

  const vx = starObj._prevX !== undefined ? starObj.x - starObj._prevX : 0
  const vy = starObj._prevY !== undefined ? starObj.y - starObj._prevY : 0
  const speed = Math.sqrt(vx * vx + vy * vy)
  const emitCount = speed > 0.3 ? 3 + Math.floor(Math.random() * 2) : 1

  for (let i = 0; i < emitCount; i++) {
    for (const p of pool) {
      if (!p.alive) {
        const angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * 0.6
        const dist = starObj.size * (0.5 + Math.random() * 0.5)
        const px = starObj.x - Math.cos(angle) * dist * 0.3
        const py = starObj.y - Math.sin(angle) * dist * 0.3
        p.spawn(px, py, vx * 0.5, vy * 0.5, starObj.product.color, starObj.product.color2, starObj.size * 0.25)
        break
      }
    }
  }

  starObj._prevX = starObj.x
  starObj._prevY = starObj.y
}

function updateAndDrawTails(c: CanvasRenderingContext2D) {
  for (let si = 0; si < starTailParticles.length; si++) {
    const pool = starTailParticles[si]
    if (!pool) continue
    const product = products[si]

    for (const p of pool) {
      if (!p.alive) continue
      p.life++
      if (p.life > p.maxLife) { p.alive = false; continue }

      p.vx *= 0.96
      p.vy *= 0.96
      p.vy += 0.005
      p.x += p.vx
      p.y += p.vy

      p.trail.push({ x: p.x, y: p.y })
      if (p.trail.length > 3) p.trail.shift()

      const lifeRatio = p.life / p.maxLife
      const fade = lifeRatio < 0.15 ? lifeRatio / 0.15 : Math.max(0, 1 - (lifeRatio - 0.15) / 0.85)
      const alpha = p.alpha * fade
      if (alpha < 0.01) { p.alive = false; continue }

      // 粒子拖尾线
      if (p.trail.length >= 2) {
        c.beginPath()
        c.moveTo(p.trail[0].x, p.trail[0].y)
        for (let ti = 1; ti < p.trail.length; ti++) c.lineTo(p.trail[ti].x, p.trail[ti].y)
        const tGrad = c.createLinearGradient(p.trail[0].x, p.trail[0].y, p.trail[p.trail.length - 1].x, p.trail[p.trail.length - 1].y)
        tGrad.addColorStop(0, 'transparent')
        tGrad.addColorStop(1, product.color2 + Math.round(alpha * 180).toString(16).padStart(2, '0'))
        c.strokeStyle = tGrad
        c.lineWidth = p.size * 0.5 * fade
        c.stroke()
      }

      // 粒子光晕
      const r = p.size * (0.4 + 0.6 * fade)
      const glowR = r * 3
      const glow = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR)
      glow.addColorStop(0, product.color + Math.round(alpha * 100).toString(16).padStart(2, '0'))
      glow.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(p.x, p.y, glowR, 0, Math.PI * 2)
      c.fillStyle = glow
      c.fill()

      // 粒子白色内核
      c.beginPath()
      c.arc(p.x, p.y, r * 0.5, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${alpha * 0.7})`
      c.fill()
    }
  }
}

// ====== 银河效果 ======
interface BgStar {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  phase: number
  inBand: boolean
  layer: number // 0=far, 1=mid, 2=near
  baseX: number
  baseY: number
}

interface ProductStar {
  product: Product
  index: number
  orbitRadius: number
  orbitSpeed: number
  orbitOffset: number
  tilt: number
  size: number
  glowSize: number
  x: number
  y: number
  hovered: boolean
  orbitPausedAt: number | null
  pulsePhase: number
  // 梯度缓存
  _glowGrad: CanvasGradient | null
  _coreGrad: CanvasGradient | null
  _lastGradX: number
  _lastGradY: number
  _lastGradS: number
  // 粒子尾焰用
  _prevX?: number
  _prevY?: number
}

interface AccretionParticle {
  angle: number
  dist: number
  size: number
  alpha: number
  hue: number
  speed: number
}

interface Stardust {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  life: number
  maxLife: number
  hue?: number
}

interface ShootingStar {
  x: number
  y: number
  vx: number
  vy: number
  length: number
  alpha: number
  life: number
  color?: { r: number; g: number; b: number }
  isComet?: boolean
  trail?: { x: number; y: number }[]
}

const bgStars: BgStar[] = []
const productStars: ProductStar[] = []
const accetionParticles: AccretionParticle[] = []
const stardusts: Stardust[] = []
const shootingStars: ShootingStar[] = []

// 星座连线配置
const CONSTELLATION_MAX_DIST = 120
const CONSTELLATION_LINE_ALPHA = 0.06

const initCanvas = () => {
  const canvas = canvasRef.value
  if (!canvas) return
  ctx = canvas.getContext('2d')
  if (!ctx) return
  
  W = canvas.width = window.innerWidth
  H = canvas.height = window.innerHeight
  
  // 背景星（150颗，3层视差）
  bgStars.length = 0
  for (let i = 0; i < 150; i++) {
    const layer = i < 60 ? 0 : i < 120 ? 1 : 2 // 远/中/近
    const layerMul = layer === 0 ? 0.5 : layer === 1 ? 1.0 : 1.8
    bgStars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      baseX: Math.random() * W,
      baseY: Math.random() * H,
      r: (Math.random() * 0.8 + 0.2) * layerMul,
      alpha: (Math.random() * 0.3 + 0.15) * layerMul,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2,
      inBand: false,
      layer
    })
  }
  
  // 产品星辰
  productStars.length = 0
  products.forEach((product, index) => {
    const orbitRadius = Math.min(W, H) * 0.32 + (index % 3) * 30
    const orbitSpeed = 0.00015 + (index % 3) * 0.00003
    const tilt = index % 2 === 0 ? 1 : 0.85
    
    productStars.push({
      product,
      index,
      orbitRadius,
      orbitSpeed,
      orbitOffset: (index / products.length) * Math.PI * 2,
      tilt,
      size: product.size * 4 + 8,
      glowSize: product.size * 4 * 3,
      x: 0,
      y: 0,
      hovered: false,
      orbitPausedAt: null,
      pulsePhase: Math.random() * Math.PI * 2,
      _glowGrad: null,
      _coreGrad: null,
      _lastGradX: -1,
      _lastGradY: -1,
      _lastGradS: -1,
    })
  })

  // 重置尾迹和粒子
  starTrails = []
  starTailParticles = []
}

const initEffectsCanvas = () => {
  // 吸积盘粒子（120颗，多色）
  accetionParticles.length = 0
  const hues = [20, 30, 40, 200, 220, 240, 270, 280] // 橙金 + 蓝紫青
  for (let i = 0; i < 120; i++) {
    accetionParticles.push({
      angle: Math.random() * Math.PI * 2,
      dist: 0.2 + Math.random() * 0.8,
      size: Math.random() * 2.5 + 0.5,
      alpha: Math.random() * 0.5 + 0.2,
      hue: hues[Math.floor(Math.random() * hues.length)] + Math.random() * 20,
      speed: 0.00008 + Math.random() * 0.00025
    })
  }
  
  // 星尘（30颗，部分彩色）
  stardusts.length = 0
  for (let i = 0; i < 30; i++) {
    stardusts.push(createStardust())
  }

  // 离屏背景 canvas
  bgOffscreen = document.createElement('canvas')
  bgOffscreen.width = W
  bgOffscreen.height = H
  bgOffCtx = bgOffscreen.getContext('2d')
  renderBackground()
}

const createStardust = (): Stardust => {
  const isColored = Math.random() < 0.3 // 30% chance of colored
  return {
    x: Math.random() * W,
    y: Math.random() * H,
    vx: (Math.random() - 0.5) * 0.3,
    vy: (Math.random() - 0.5) * 0.3,
    size: Math.random() * 2.5 + 0.5,
    alpha: Math.random() * 0.4 + 0.15,
    life: 0,
    maxLife: 100 + Math.random() * 200,
    hue: isColored ? [200, 220, 260, 280, 320, 40][Math.floor(Math.random() * 6)] : undefined
  }
}

const renderBackground = () => {
  // 离屏 canvas 现在为空，所有元素在动画循环中带视差绘制
  if (!bgOffCtx) return
  bgOffCtx.clearRect(0, 0, W, H)
}

const drawEffects = (t: number, dt: number) => {
  if (!ctx) return
  const c = ctx
  const centerX = W / 2
  const centerY = H / 2
  const accR = Math.min(W, H) * 0.25
  
  // 黑洞中心光晕呼吸效果（增强版）
  const glowPulse = 1 + 0.2 * Math.sin(t * 0.001)
  const glowRadius = Math.min(W, H) * 0.2 * glowPulse
  const centerGlow = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, glowRadius)
  centerGlow.addColorStop(0, 'rgba(100, 60, 140, 0.2)')
  centerGlow.addColorStop(0.3, 'rgba(60, 40, 120, 0.12)')
  centerGlow.addColorStop(0.6, 'rgba(40, 20, 80, 0.06)')
  centerGlow.addColorStop(1, 'transparent')
  c.beginPath()
  c.arc(centerX, centerY, glowRadius, 0, Math.PI * 2)
  c.fillStyle = centerGlow
  c.fill()
  
  // 二次光晕（青紫色调）
  const glow2Radius = Math.min(W, H) * 0.3 * (1 + 0.1 * Math.sin(t * 0.0007 + 1))
  const centerGlow2 = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, glow2Radius)
  centerGlow2.addColorStop(0, 'rgba(80, 120, 200, 0.06)')
  centerGlow2.addColorStop(0.5, 'rgba(120, 80, 180, 0.03)')
  centerGlow2.addColorStop(1, 'transparent')
  c.beginPath()
  c.arc(centerX, centerY, glow2Radius, 0, Math.PI * 2)
  c.fillStyle = centerGlow2
  c.fill()
  
  // 吸积盘粒子旋转（多色）
  c.globalCompositeOperation = 'lighter'
  accetionParticles.forEach(p => {
    p.angle += p.speed * dt
    const px = centerX + Math.cos(p.angle) * accR * p.dist
    const py = centerY + Math.sin(p.angle) * accR * p.dist * 0.3
    c.globalAlpha = p.alpha
    c.fillStyle = `hsl(${p.hue}, 100%, 70%)`
    c.beginPath()
    c.arc(px, py, p.size, 0, Math.PI * 2)
    c.fill()
    
    // 大粒子加光晕
    if (p.size > 1.5) {
      const glowR = p.size * 4
      const glow = c.createRadialGradient(px, py, 0, px, py, glowR)
      glow.addColorStop(0, `hsla(${p.hue}, 100%, 70%, ${p.alpha * 0.3})`)
      glow.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(px, py, glowR, 0, Math.PI * 2)
      c.fillStyle = glow
      c.fill()
    }
  })
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  
  // 星尘漂浮（增强可见度）
  for (let i = stardusts.length - 1; i >= 0; i--) {
    const s = stardusts[i]
    s.x += s.vx
    s.y += s.vy
    s.life++
    if (s.life > s.maxLife || s.x < 0 || s.x > W || s.y < 0 || s.y > H) {
      stardusts[i] = createStardust()
      continue
    }
    const fadeIn = Math.min(s.life / 30, 1)
    const fadeOut = Math.max((s.maxLife - s.life) / 30, 0)
    const alpha = s.alpha * Math.min(fadeIn, fadeOut)
    
    // 光晕
    if (s.size > 1) {
      const gR = s.size * 4
      const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, gR)
      if (s.hue !== undefined) {
        g.addColorStop(0, `hsla(${s.hue}, 80%, 70%, ${alpha * 0.3})`)
      } else {
        g.addColorStop(0, `rgba(255, 255, 255, ${alpha * 0.3})`)
      }
      g.addColorStop(1, 'transparent')
      c.beginPath()
      c.arc(s.x, s.y, gR, 0, Math.PI * 2)
      c.fillStyle = g
      c.fill()
    }
    
    c.beginPath()
    c.arc(s.x, s.y, s.size, 0, Math.PI * 2)
    if (s.hue !== undefined) {
      c.fillStyle = `hsla(${s.hue}, 80%, 75%, ${alpha})`
    } else {
      c.fillStyle = `rgba(255, 255, 255, ${alpha})`
    }
    c.fill()
  }
  
  // 流星（增强版：彗星 + 快速流星）
  if (Math.random() < 0.008 && shootingStars.length < 5) {
    const isComet = Math.random() < 0.3 // 30% 概率出现彗星
    const colors = [
      { r: 255, g: 255, b: 255 },
      { r: 180, g: 200, b: 255 },
      { r: 255, g: 220, b: 180 },
      { r: 200, g: 180, b: 255 },
      { r: 180, g: 255, b: 240 },
      { r: 255, g: 180, b: 200 },
    ]
    const col = colors[Math.floor(Math.random() * colors.length)]
    const speed = isComet ? 1.5 + Math.random() * 2 : 4 + Math.random() * 6
    const angle = Math.PI * 0.15 + Math.random() * Math.PI * 0.25 // 从左上到右下
    shootingStars.push({
      x: Math.random() * W * 0.6,
      y: -20 + Math.random() * H * 0.2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: isComet ? 200 + Math.random() * 200 : 100 + Math.random() * 120,
      alpha: 1,
      life: 0,
      color: col,
      isComet,
      trail: []
    } as any)
  }
  
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const s = shootingStars[i] as any
    s.x += s.vx
    s.y += s.vy
    s.life++
    
    // 记录轨迹
    if (!s.trail) s.trail = []
    s.trail.push({ x: s.x, y: s.y })
    const maxTrail = s.isComet ? 60 : 25
    if (s.trail.length > maxTrail) s.trail.shift()
    
    s.alpha = Math.max(0, (s.isComet ? 0.85 : 0.9) - s.life * 0.008)
    if (s.y > H + 50 || s.x > W + 50 || s.alpha <= 0) {
      shootingStars.splice(i, 1)
      continue
    }
    
    const col = s.color || { r: 255, g: 255, b: 255 }
    
    // 绘制渐变尾迹
    if (s.trail.length >= 2) {
      for (let t = 1; t < s.trail.length; t++) {
        const progress = t / s.trail.length
        const alpha = s.alpha * progress * 0.6
        const width = (s.isComet ? 3.5 : 2) * progress
        c.beginPath()
        c.moveTo(s.trail[t - 1].x, s.trail[t - 1].y)
        c.lineTo(s.trail[t].x, s.trail[t].y)
        c.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${alpha})`
        c.lineWidth = width
        c.lineCap = 'round'
        c.stroke()
      }
      
      // 外层模糊尾迹
      if (s.isComet) {
        c.beginPath()
        c.moveTo(s.trail[0].x, s.trail[0].y)
        for (let t = 1; t < s.trail.length; t++) {
          c.lineTo(s.trail[t].x, s.trail[t].y)
        }
        const blurGrad = c.createLinearGradient(
          s.trail[0].x, s.trail[0].y,
          s.trail[s.trail.length - 1].x, s.trail[s.trail.length - 1].y
        )
        blurGrad.addColorStop(0, 'transparent')
        blurGrad.addColorStop(0.5, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.15})`)
        blurGrad.addColorStop(1, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.4})`)
        c.strokeStyle = blurGrad
        c.lineWidth = 12
        c.lineCap = 'round'
        c.stroke()
      }
    }
    
    // 流星头部光晕
    const headSize = s.isComet ? 14 : 8
    const headGlow = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, headSize * 2)
    headGlow.addColorStop(0, `rgba(255, 255, 255, ${s.alpha * 0.8})`)
    headGlow.addColorStop(0.2, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.6})`)
    headGlow.addColorStop(0.5, `rgba(${col.r}, ${col.g}, ${col.b}, ${s.alpha * 0.2})`)
    headGlow.addColorStop(1, 'transparent')
    c.beginPath()
    c.arc(s.x, s.y, headSize * 2, 0, Math.PI * 2)
    c.fillStyle = headGlow
    c.fill()
    
    // 白色内核
    c.beginPath()
    c.arc(s.x, s.y, s.isComet ? 3 : 1.5, 0, Math.PI * 2)
    c.fillStyle = `rgba(255, 255, 255, ${s.alpha})`
    c.fill()
  }
  
  // 鼠标涟漪
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]
    r.radius += 1.5
    r.alpha -= 0.015
    if (r.alpha <= 0 || r.radius >= r.maxRadius) {
      ripples.splice(i, 1)
      continue
    }
    c.beginPath()
    c.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
    c.strokeStyle = `rgba(255, 255, 255, ${r.alpha * 0.3})`
    c.lineWidth = 1
    c.stroke()
  }
  
  // 光爆效果
  for (let i = lightBursts.length - 1; i >= 0; i--) {
    const b = lightBursts[i]
    const elapsed = t - b.startTime
    const progress = elapsed / 600 // 600ms duration
    if (progress >= 1) {
      lightBursts.splice(i, 1)
      continue
    }
    const ease = 1 - Math.pow(1 - progress, 3)
    b.radius = b.maxRadius * ease
    b.alpha = (1 - progress) * 0.4
    
    // 外环
    c.beginPath()
    c.arc(b.x, b.y, b.radius, 0, Math.PI * 2)
    c.strokeStyle = b.color.replace(')', `, ${b.alpha})`).replace('rgb', 'rgba')
    c.lineWidth = 2 - progress * 1.5
    c.stroke()
    
    // 内部光晕
    const burstGlow = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.radius * 0.6)
    burstGlow.addColorStop(0, b.color.replace(')', `, ${b.alpha * 0.3})`).replace('rgb', 'rgba'))
    burstGlow.addColorStop(1, 'transparent')
    c.beginPath()
    c.arc(b.x, b.y, b.radius * 0.6, 0, Math.PI * 2)
    c.fillStyle = burstGlow
    c.fill()
    
    // 十字光芒
    const rayLen = b.radius * 0.8
    const rayAlpha = b.alpha * 0.5
    c.strokeStyle = `rgba(255, 255, 255, ${rayAlpha})`
    c.lineWidth = 1
    for (let a = 0; a < 4; a++) {
      const angle = (a * Math.PI) / 2 + progress * 0.5
      c.beginPath()
      c.moveTo(b.x + Math.cos(angle) * rayLen * 0.2, b.y + Math.sin(angle) * rayLen * 0.2)
      c.lineTo(b.x + Math.cos(angle) * rayLen, b.y + Math.sin(angle) * rayLen)
      c.stroke()
    }
  }
}

const drawProductStar = (star: ProductStar, t: number) => {
  if (!ctx) return
  const c = ctx
  const p = star.product
  
  // 呼吸脉冲：更明显的缩放 + 透明度变化
  const pulsePhase = Math.sin(t * 0.0015 + star.pulsePhase)
  const pulse = 1 + 0.18 * pulsePhase
  const glowPulse = 0.7 + 0.3 * Math.sin(t * 0.0012 + star.pulsePhase + 0.5) // 光晕独立脉冲
  const s = star.size * (star.hovered ? 1.3 : 1) * pulse
  
  // 外层脉冲光环（呼吸效果）
  const outerRingR = s * (2.5 + 0.5 * pulsePhase)
  c.beginPath()
  c.arc(star.x, star.y, outerRingR, 0, Math.PI * 2)
  const outerGrad = c.createRadialGradient(star.x, star.y, s * 1.5, star.x, star.y, outerRingR)
  outerGrad.addColorStop(0, 'transparent')
  outerGrad.addColorStop(0.5, p.color + Math.round(glowPulse * 25).toString(16).padStart(2, '0'))
  outerGrad.addColorStop(1, 'transparent')
  c.fillStyle = outerGrad
  c.fill()
  
  // 外层光晕（梯度缓存）
  const glowR = star.glowSize * (star.hovered ? 1.5 : 1) * (0.8 + 0.4 * glowPulse)
  if (!star._glowGrad || star._lastGradX !== star.x || star._lastGradY !== star.y || star._lastGradS !== glowR) {
    star._glowGrad = c.createRadialGradient(star.x, star.y, 0, star.x, star.y, glowR)
    star._glowGrad.addColorStop(0, p.color + '50')
    star._glowGrad.addColorStop(0.3, p.color + '20')
    star._glowGrad.addColorStop(0.6, p.color + '08')
    star._glowGrad.addColorStop(1, 'transparent')
    star._lastGradX = star.x
    star._lastGradY = star.y
    star._lastGradS = glowR
  }
  c.beginPath()
  c.arc(star.x, star.y, glowR, 0, Math.PI * 2)
  c.fillStyle = star._glowGrad
  c.fill()
  
  // 内核光球（梯度缓存）
  if (!star._coreGrad || star._lastGradX !== star.x || star._lastGradY !== star.y || star._lastGradS !== s) {
    star._coreGrad = c.createRadialGradient(star.x, star.y, 0, star.x, star.y, s)
    star._coreGrad.addColorStop(0, '#fff')
    star._coreGrad.addColorStop(0.15, '#fff')
    star._coreGrad.addColorStop(0.3, p.color)
    star._coreGrad.addColorStop(0.7, p.color2 + 'cc')
    star._coreGrad.addColorStop(1, p.color2 + '00')
  }
  c.beginPath()
  c.arc(star.x, star.y, s, 0, Math.PI * 2)
  c.fillStyle = star._coreGrad
  c.fill()
  
  // 十字光芒（增强科技感）
  const rayLen = s * (1.5 + 0.3 * pulsePhase)
  const rayAlpha = 0.15 + 0.1 * pulsePhase
  c.save()
  c.globalAlpha = rayAlpha
  c.strokeStyle = p.color
  c.lineWidth = 0.8
  for (let a = 0; a < 4; a++) {
    const angle = (a * Math.PI) / 2
    c.beginPath()
    c.moveTo(star.x + Math.cos(angle) * s * 0.3, star.y + Math.sin(angle) * s * 0.3)
    c.lineTo(star.x + Math.cos(angle) * rayLen, star.y + Math.sin(angle) * rayLen)
    c.stroke()
  }
  c.restore()
  
  // 图标
  c.font = `${s * 0.9}px serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(p.icon, star.x, star.y)
  
  // 名称（hover 时显示）
  if (star.hovered) {
    const glowCyan = '#67e8f9'
    c.font = 'bold 16px -apple-system, PingFang SC, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const nameText = p.name
    const nameX = star.x
    const nameY = star.y + s + 24

    c.shadowBlur = 8
    c.shadowColor = p.color
    c.strokeStyle = 'rgba(0,0,0,0.8)'
    c.lineWidth = 2.5
    c.strokeText(nameText, nameX, nameY)
    c.shadowBlur = 0
    c.fillStyle = '#ffffff'
    c.fillText(nameText, nameX, nameY)

    c.font = '500 13px -apple-system, PingFang SC, sans-serif'
    const subText = p.subtitle
    const subX = star.x
    const subY = star.y + s + 46

    c.shadowBlur = 6
    c.shadowColor = glowCyan
    c.strokeStyle = 'rgba(0,0,0,0.8)'
    c.lineWidth = 2
    c.strokeText(subText, subX, subY)
    c.shadowBlur = 0
    c.fillStyle = 'rgba(255,255,255,0.92)'
    c.fillText(subText, subX, subY)

    // 悬停光环
    c.beginPath()
    c.arc(star.x, star.y, s + 12, 0, Math.PI * 2)
    c.strokeStyle = p.color + '60'
    c.lineWidth = 1
    c.stroke()
    
    // 旋转虚线环
    const dashAngle = t * 0.001
    c.save()
    c.translate(star.x, star.y)
    c.rotate(dashAngle)
    c.setLineDash([8, 12])
    c.beginPath()
    c.arc(0, 0, s + 20, 0, Math.PI * 2)
    c.strokeStyle = p.color + '30'
    c.lineWidth = 1
    c.stroke()
    c.setLineDash([])
    c.restore()
    
    // 触发光爆
    const lastBurst = lightBursts.find(b => b.color === p.color)
    if (!lastBurst || t - lastBurst.startTime > 800) {
      lightBursts.push({
        x: star.x,
        y: star.y,
        radius: 0,
        maxRadius: s * 3,
        alpha: 0.5,
        color: `rgb(${parseInt(p.color.slice(1,3),16)}, ${parseInt(p.color.slice(3,5),16)}, ${parseInt(p.color.slice(5,7),16)})`,
        startTime: t
      })
    }
  }
}

const animate = (t: number) => {
  if (!ctx) return
  const c = ctx
  
  const dt = lastTime ? t - lastTime : 16.67
  lastTime = t
  const dtCap = Math.min(dt, 50)
  
  // ---- throttled hover 检测 ----
  if (needsHoverCheck) {
    needsHoverCheck = false
    for (const star of productStars) {
      star.hovered = false
    }
    let found = false
    for (const star of productStars) {
      const dx = mouseX - star.x
      const dy = mouseY - star.y
      if (dx * dx + dy * dy < (star.size * 1.5) * (star.size * 1.5)) {
        star.hovered = true
        found = true
        break
      }
    }
    if (canvasRef.value) {
      canvasRef.value.style.cursor = found ? 'pointer' : 'default'
    }
  }
  
  // ---- 清空主画布 ----
  c.clearRect(0, 0, W, H)
  
  // ---- 1. 预渲染的离屏背景（带视差偏移） ----
  if (bgOffscreen) {
    // 鼠标视差：不同层的星以不同速度偏移
    const parallaxX = (mouseX - W / 2) / W
    const parallaxY = (mouseY - H / 2) / H
    
    // 远景层偏移最小
    const farOffsetX = parallaxX * -8
    const farOffsetY = parallaxY * -8
    // 中景层偏移中等
    const midOffsetX = parallaxX * -16
    const midOffsetY = parallaxY * -16
    // 近景层偏移最大
    const nearOffsetX = parallaxX * -30
    const nearOffsetY = parallaxY * -30
    
    // 绘制远景星（层 0）
    for (const star of bgStars) {
      if (star.layer !== 0) continue
      const sx = star.baseX + farOffsetX
      const sy = star.baseY + farOffsetY
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      c.beginPath()
      c.arc(sx, sy, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
      c.fill()
    }
    
    // 绘制中景星（层 1）+ 轨道环
    for (const star of bgStars) {
      if (star.layer !== 1) continue
      const sx = star.baseX + midOffsetX
      const sy = star.baseY + midOffsetY
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      c.beginPath()
      c.arc(sx, sy, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
      c.fill()
    }
    
    // 绘制轨道环（视差偏移）
    const centerX = W / 2 + midOffsetX * 0.5
    const centerY = H / 2 + midOffsetY * 0.5
    const radii = [Math.min(W, H) * 0.32, Math.min(W, H) * 0.35, Math.min(W, H) * 0.38]
    radii.forEach((r, i) => {
      c.beginPath()
      c.ellipse(centerX, centerY, r, r, 0, 0, Math.PI * 2)
      c.strokeStyle = `rgba(255,255,255,${0.04 + 0.02 * i})`
      c.lineWidth = 0.5
      c.stroke()
    })
    
    // 绘制星座连线（视差偏移）
    const nearStars = bgStars.filter(s => s.layer >= 1)
    c.lineWidth = 0.3
    for (let i = 0; i < nearStars.length; i++) {
      for (let j = i + 1; j < nearStars.length; j++) {
        const si = nearStars[i]
        const sj = nearStars[j]
        const sxi = si.baseX + (si.layer === 1 ? midOffsetX : nearOffsetX)
        const syi = si.baseY + (si.layer === 1 ? midOffsetY : nearOffsetY)
        const sxj = sj.baseX + (sj.layer === 1 ? midOffsetX : nearOffsetX)
        const syj = sj.baseY + (sj.layer === 1 ? midOffsetY : nearOffsetY)
        const dx = sxi - sxj
        const dy = syi - syj
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist < CONSTELLATION_MAX_DIST) {
          const alpha = (1 - dist / CONSTELLATION_MAX_DIST) * CONSTELLATION_LINE_ALPHA
          c.strokeStyle = `rgba(255, 255, 255, ${alpha})`
          c.beginPath()
          c.moveTo(sxi, syi)
          c.lineTo(sxj, syj)
          c.stroke()
        }
      }
    }
    
    // 绘制近景星（层 2）
    for (const star of bgStars) {
      if (star.layer !== 2) continue
      const sx = star.baseX + nearOffsetX
      const sy = star.baseY + nearOffsetY
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      c.beginPath()
      c.arc(sx, sy, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${star.alpha * twinkle})`
      c.fill()
      
      // 近景星加微光晕
      if (star.r > 0.8) {
        const glowR = star.r * 4
        const glow = c.createRadialGradient(sx, sy, 0, sx, sy, glowR)
        glow.addColorStop(0, `rgba(200, 220, 255, ${star.alpha * twinkle * 0.2})`)
        glow.addColorStop(1, 'transparent')
        c.beginPath()
        c.arc(sx, sy, glowR, 0, Math.PI * 2)
        c.fillStyle = glow
        c.fill()
      }
    }
  }
  
  // ---- 2. 银河特效 ----
  drawEffects(t, dtCap)
  
  // ---- 2.5 背景星闪烁（动态层）----
  for (const star of bgStars) {
    if (star.layer >= 1) {
      const twinkle = 0.5 + 0.5 * Math.sin(t * star.speed * 10 + star.phase)
      const a = star.alpha * twinkle
      c.beginPath()
      c.arc(star.x, star.y, star.r, 0, Math.PI * 2)
      c.fillStyle = `rgba(255,255,255,${a})`
      c.fill()
    }
  }
  
  // ---- 3. 先更新所有星辰位置 + 采集尾迹 ----
  for (const star of productStars) {
    if (star.hovered) {
      if (star.orbitPausedAt === null) {
        star.orbitPausedAt = t * star.orbitSpeed + star.orbitOffset
      }
    } else {
      if (star.orbitPausedAt !== null) {
        star.orbitOffset = star.orbitPausedAt - t * star.orbitSpeed
        star.orbitPausedAt = null
      }
      const angle = t * star.orbitSpeed + star.orbitOffset
      star.x = W / 2 + Math.cos(angle) * star.orbitRadius
      star.y = H / 2 + Math.sin(angle) * star.orbitRadius * star.tilt
    }
    emitTailParticles(star, star.index)
    updateStarTrail(star, star.index)
  }
  
  // ---- 4. 绘制彗星主尾线 ----
  drawStarTrails(c)
  
  // ---- 5. 绘制粒子尾焰 ----
  updateAndDrawTails(c)
  
  // ---- 6. 最后绘制星辰本体（覆盖在尾焰上方）----
  for (const star of productStars) {
    drawProductStar(star, t)
  }
  
  animFrame = requestAnimationFrame(animate)
}

const handleMouseMove = (e: MouseEvent) => {
  mouseX = e.clientX
  mouseY = e.clientY
  needsHoverCheck = true
  
  // 鼠标涟漪（节流）
  if (ripples.length < 5 && Math.random() < 0.15) {
    ripples.push({
      x: e.clientX,
      y: e.clientY,
      radius: 0,
      maxRadius: 30 + Math.random() * 20,
      alpha: 0.4,
      color: 'white'
    })
  }
}

const handleMouseLeave = () => {
  mouseX = -999
  mouseY = -999
  needsHoverCheck = true
}

const handleClick = (e: MouseEvent) => {
  for (let i = 0; i < productStars.length; i++) {
    const star = productStars[i]
    const dx = e.clientX - star.x
    const dy = e.clientY - star.y
    if (Math.sqrt(dx * dx + dy * dy) < star.size * 1.5) {
      openModal(i)
      break
    }
  }
}

// 触控支持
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
    mouseX = e.touches[0].clientX
    mouseY = e.touches[0].clientY
    needsHoverCheck = true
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
    for (let i = 0; i < productStars.length; i++) {
      const star = productStars[i]
      const sx = touch.clientX - star.x
      const sy = touch.clientY - star.y
      if (Math.sqrt(sx * sx + sy * sy) < star.size * 1.8) {
        openModal(i)
        mouseX = -999
        mouseY = -999
        needsHoverCheck = true
        break
      }
    }
  }
}

const openModal = (index: number) => {
  currentProduct.value = products[index]
  showModal.value = true
}

const openProductById = (id: string) => {
  const index = products.findIndex(p => p.id === id)
  if (index !== -1) {
    openModal(index)
  }
}

const closeModal = () => {
  showModal.value = false
}

const handleProductAction = () => {
  if (!isLoggedIn.value) {
    const target = currentProduct.value?.id === 'cloudweave' ? '/cloudweave' : `/star/${currentProduct.value?.id}`
    localStorage.setItem('loginRedirect', target)
    router.push({ path: '/login', query: { redirect: target } })
    return
  }
  if (!currentProduct.value) return
  showModal.value = false
  if (currentProduct.value.id === 'cloudweave') {
    window.location.href = '/cloudweave/'
  } else if (currentProduct.value.id === 'plotpilot') {
    window.open('https://cdzl.cloud/plotpilot/', '_blank')
  } else if (currentProduct.value.id === 'webssh') {
    window.open('https://cdzl.cloud/webssh/ssh/host/localhost', '_blank')
  } else if (currentProduct.value.id === 'drama-workshop') {
    window.open('https://cdzl.cloud/drama/', '_blank')
  } else {
    router.push(`/star/${currentProduct.value.id}`)
  }
}

const handleResize = useDebounceFn(() => {
  initCanvas()
  initEffectsCanvas()
}, 200)

onMounted(async () => {
  await loadStarfieldServices()
  initCanvas()
  initEffectsCanvas()
  animate(0)
  window.addEventListener('resize', handleResize)
  setTimeout(() => {
    isCanvasReady.value = true
  }, 100)
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
  starTrails = []
  starTailParticles = []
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

@media (max-width: 767px) {
  .center-title h1 { font-size: 36px; letter-spacing: 10px; }
  .center-title .sub { font-size: 12px; letter-spacing: 6px; }
  .hint { font-size: 14px; letter-spacing: 2px; bottom: 28px; }
  .modal {
    padding: 32px 24px;
    max-width: 92vw;
    .star-icon { width: 48px; height: 48px; font-size: 22px; }
    h2 { font-size: 20px; }
    .desc { font-size: 14px; }
  }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .center-title h1 { font-size: 52px; letter-spacing: 14px; }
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

/* ===== 视图切换按钮 ===== */
.view-toggle {
  position: fixed;
  top: 24px;
  left: 32px;
  z-index: 1001;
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

/* ===== 列表视图 ===== */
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

/* ===== 列表视图过渡动画 ===== */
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

/* ===== 移动端适配 ===== */
@media (max-width: 767px) {
  .view-toggle {
    top: 16px;
    left: 16px;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    font-size: 18px;
  }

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
