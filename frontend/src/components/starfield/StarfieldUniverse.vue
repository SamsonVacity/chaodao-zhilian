<!--
  星辰宇宙主组件

  视觉层次（从底到顶）：
    1. CSS 渐变底色（深空黑 + 星云色彩）
    2. CSS conic-gradient 星云旋转层（180s 一圈）
    3. CSS linear-gradient 流光扫过层（12s 周期）
    4. Canvas 背景星（80 颗，闪烁效果）
    5. Canvas 轨道环（3 条椭圆轨道）
    6. Canvas 吸积盘粒子（30 颗，旋转）
    7. Canvas 星尘（15 颗，漂浮）
    8. Canvas 流星（随机出现）
    9. Canvas 产品星辰（10 颗，沿轨道旋转，可点击）
    10. HTML 中心标题 + 底部提示

  交互：鼠标悬停星辰高亮，点击打开产品详情弹窗
-->
<template>
  <div class="starfield-universe">
    <canvas
      ref="canvasRef"
      class="stars-canvas"
      @mousemove="handleMouseMove"
      @mouseleave="handleMouseLeave"
      @click="handleClick"
      @touchstart.prevent="handleTouchStart"
      @touchmove.prevent="handleTouchMove"
      @touchend="handleTouchEnd"
    ></canvas>
    
    <!-- 中心标题 -->
    <div class="center-title">
      <h1>超导智联</h1>
      <div class="sub">CHOUDAO ZHILIAN</div>
    </div>
    
    <!-- 底部提示 -->
    <div class="hint">— 点击星辰探索产品 —</div>
    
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
import { useRouter } from 'vue-router'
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

const products: Product[] = [
  { id: 'quantum-core', name: '量子内核', subtitle: 'Quantum Core Engine', icon: '⚛️', color: '#60a5fa', color2: '#3b82f6', size: 3.5, description: '下一代分布式计算引擎，基于量子启发算法实现毫秒级任务调度。支持百万级并发，智能负载均衡，故障自愈。', tags: ['分布式', '高并发', '自愈', '量子算法'] },
  { id: 'cloudweave', name: '云织梦', subtitle: 'AI Novel Pipeline', icon: '✍️', color: '#6366f1', color2: '#818cf8', size: 3.2, description: '多 Agent 群体智能协作的 AI 小说流水生产线——构思、人物、大纲、写作、审阅、润色、汇编，七阶段全自动推进。', tags: ['AI写作', '多Agent', '小说创作', '流水线'] },
  { id: 'data-river', name: '数据长河', subtitle: 'Data River Pipeline', icon: '🌊', color: '#2dd4bf', color2: '#14b8a6', size: 2.8, description: '实时数据流处理平台，支持 TB/s 级吞吐。内置 200+ 数据连接器，从源头到洞察全程自动化。', tags: ['实时流', 'TB/s', '自动化', '数据连接器'] },
  { id: 'trust-chain', name: '信任链', subtitle: 'Trust Chain Protocol', icon: '🔗', color: '#f472b6', color2: '#ec4899', size: 2.5, description: '企业级零信任安全架构，基于区块链的可验证凭证系统。每次访问、每次调用，全程可审计。', tags: ['零信任', '区块链', '可审计', '安全'] },
  { id: 'cloud-forge', name: '云锻造', subtitle: 'Cloud Forge Platform', icon: '🔥', color: '#fb923c', color2: '#f97316', size: 3.0, description: '一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。', tags: ['一键部署', '90秒上线', '多云', '自动扩缩'] },
  { id: 'mirror-world', name: '镜像世界', subtitle: 'Mirror World Digital Twin', icon: '🪞', color: '#818cf8', color2: '#6366f1', size: 2.7, description: '企业数字孪生平台，1:1 映射物理世界。实时监控、模拟预测、智能决策，让每个选择都有据可依。', tags: ['数字孪生', '实时监控', '模拟预测', '智能决策'] },
  { id: 'voice-soul', name: '声魂', subtitle: 'Voice Soul TTS/STT', icon: '🎵', color: '#fbbf24', color2: '#f59e0b', size: 2.3, description: '超高拟真语音合成与识别引擎。支持 50+ 语言、情感表达、方言适配。让机器开口说话，让声音变为指令。', tags: ['TTS', 'STT', '50+语言', '情感语音'] },
  { id: 'vision-gate', name: '视觉之门', subtitle: 'Vision Gate CV Platform', icon: '👁️', color: '#34d399', color2: '#10b981', size: 2.6, description: '计算机视觉全流程平台。从标注、训练到部署，一站式搞定。支持目标检测、语义分割、姿态估计。', tags: ['计算机视觉', '目标检测', '端到端', '自动标注'] },
  { id: 'code-genie', name: '码灵', subtitle: 'Code Genie AI Assistant', icon: '✨', color: '#c084fc', color2: '#a855f7', size: 3.3, description: 'AI 原生开发助手。理解需求、生成代码、自动测试、持续优化。不是补全，是真正的编程伙伴。', tags: ['AI编程', '代码生成', '自动测试', '需求理解'] },
  { id: 'flow-market', name: '流市场', subtitle: 'Flow Market Data Exchange', icon: '📊', color: '#f87171', color2: '#ef4444', size: 2.4, description: '数据资产交易市场。企业间安全交换数据、模型、算力。隐私计算保障数据可用不可见，智能合约自动结算。', tags: ['数据交易', '隐私计算', '智能合约', '资产化'] }
]

const router = useRouter()
const authStore = useAuthStore()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const showModal = ref(false)
const currentProduct = ref<Product | null>(null)
const isLoggedIn = computed(() => authStore.isLoggedIn)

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

// 银河效果参数
const cx = 0 // 中心 x，会在 init 中设置
const cy = 0 // 中心 y，会在 init 中设置
const accretionRadius = 200

interface BgStar {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  phase: number
  inBand: boolean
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
  // 梯度缓存（避免每帧重建）
  _glowGrad: CanvasGradient | null
  _coreGrad: CanvasGradient | null
  _lastGradX: number
  _lastGradY: number
  _lastGradS: number
  // 尾焰：上一帧位置（用于计算运动方向）
  prevX: number
  prevY: number
  tailInited: boolean
  // 尾焰星尘粒子（预生成，固定值）
  tailParticles: Array<{ offset: number; lateral: number; size: number; alpha: number }>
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
}

interface ShootingStar {
  x: number
  y: number
  vx: number
  vy: number
  length: number
  alpha: number
  life: number
}

const bgStars: BgStar[] = []
const productStars: ProductStar[] = []
const accetionParticles: AccretionParticle[] = []
const stardusts: Stardust[] = []
const shootingStars: ShootingStar[] = []

const initCanvas = () => {
  const canvas = canvasRef.value
  if (!canvas) return
  ctx = canvas.getContext('2d')
  if (!ctx) return
  
  W = canvas.width = window.innerWidth
  H = canvas.height = window.innerHeight
  
  // 背景星（减少数量）
  bgStars.length = 0
  for (let i = 0; i < 80; i++) {
    bgStars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.2 + 0.3,
      alpha: Math.random() * 0.4 + 0.2,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2,
      inBand: false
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
      prevX: 0,
      prevY: 0,
      tailInited: false,
      tailParticles: Array.from({ length: 6 }, () => ({
        offset: 0.15 + Math.random() * 0.75,
        lateral: (Math.random() - 0.5) * 0.8,
        size: 1 + Math.random() * 2,
        alpha: 0.2 + Math.random() * 0.4,
      })),
    })
  })
}

const initEffectsCanvas = () => {
  // 吸积盘粒子
  accetionParticles.length = 0
  for (let i = 0; i < 60; i++) {
    accetionParticles.push({
      angle: Math.random() * Math.PI * 2,
      dist: 0.3 + Math.random() * 0.7,
      size: Math.random() * 2 + 1,
      alpha: Math.random() * 0.5 + 0.3,
      hue: 20 + Math.random() * 30,
      speed: 0.0001 + Math.random() * 0.0002
    })
  }
  
  // 星尘（减少数量）
  stardusts.length = 0
  for (let i = 0; i < 15; i++) {
    stardusts.push(createStardust())
  }

  // 创建离屏背景 canvas（预渲染静态元素）
  bgOffscreen = document.createElement('canvas')
  bgOffscreen.width = W
  bgOffscreen.height = H
  bgOffCtx = bgOffscreen.getContext('2d')
  renderBackground()
}

const createStardust = (): Stardust => {
  return {
    x: Math.random() * W,
    y: Math.random() * H,
    vx: (Math.random() - 0.5) * 0.3,
    vy: (Math.random() - 0.5) * 0.3,
    size: Math.random() * 2 + 0.5,
    alpha: Math.random() * 0.3 + 0.1,
    life: 0,
    maxLife: 100 + Math.random() * 200
  }
}

const renderBackground = () => {
  if (!bgOffCtx) return
  const c = bgOffCtx
  c.clearRect(0, 0, W, H)
  
  // 预渲染背景星（静态的，只画一次）
  bgStars.forEach(star => {
    c.beginPath()
    c.arc(star.x, star.y, star.r, 0, Math.PI * 2)
    c.fillStyle = `rgba(255,255,255,${star.alpha})`
    c.fill()
  })
  
  // 预渲染轨道环
  const radii = [Math.min(W, H) * 0.32, Math.min(W, H) * 0.35, Math.min(W, H) * 0.38]
  radii.forEach((r, i) => {
    c.beginPath()
    c.ellipse(W / 2, H / 2, r, r, 0, 0, Math.PI * 2)
    c.strokeStyle = `rgba(255,255,255,${0.04 + 0.02 * i})`
    c.lineWidth = 0.5
    c.stroke()
  })
}

const drawEffects = (t: number, dt: number) => {
  if (!ctx) return
  const c = ctx
  const centerX = W / 2
  const centerY = H / 2
  const accR = Math.min(W, H) * 0.25
  
  // 黑洞中心光晕呼吸效果（不 clear，直接覆盖）
  const glowPulse = 1 + 0.15 * Math.sin(t * 0.001)
  const glowRadius = Math.min(W, H) * 0.15 * glowPulse
  const centerGlow = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, glowRadius)
  centerGlow.addColorStop(0, 'rgba(60, 40, 80, 0.15)')
  centerGlow.addColorStop(0.4, 'rgba(40, 20, 60, 0.08)')
  centerGlow.addColorStop(0.7, 'rgba(20, 10, 40, 0.04)')
  centerGlow.addColorStop(1, 'transparent')
  c.beginPath()
  c.arc(centerX, centerY, glowRadius, 0, Math.PI * 2)
  c.fillStyle = centerGlow
  c.fill()
  
  // 吸积盘粒子旋转（用lighter叠加替代渐变，大幅减少GPU开销）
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
  })
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  
  // 星尘漂浮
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
    
    c.beginPath()
    c.arc(s.x, s.y, s.size, 0, Math.PI * 2)
    c.fillStyle = `rgba(255, 255, 255, ${alpha})`
    c.fill()
  }
  
  // 流星（偶尔出现）
  if (Math.random() < 0.002 && shootingStars.length < 2) {
    shootingStars.push({
      x: Math.random() * W,
      y: 0,
      vx: 2 + Math.random() * 3,
      vy: 4 + Math.random() * 4,
      length: 50 + Math.random() * 100,
      alpha: 0.8,
      life: 0
    })
  }
  
  // 更新和绘制流星
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const s = shootingStars[i]
    s.x += s.vx
    s.y += s.vy
    s.life++
    s.alpha = Math.max(0, 0.8 - s.life * 0.02)
    
    if (s.y > H || s.alpha <= 0) {
      shootingStars.splice(i, 1)
      continue
    }
    
    const gradient = c.createLinearGradient(s.x, s.y, s.x - s.vx * 3, s.y - s.vy * 3)
    gradient.addColorStop(0, `rgba(255, 255, 255, ${s.alpha})`)
    gradient.addColorStop(1, 'transparent')
    
    c.beginPath()
    c.moveTo(s.x, s.y)
    c.lineTo(s.x - s.vx * 3, s.y - s.vy * 3)
    c.strokeStyle = gradient
    c.lineWidth = 2
    c.stroke()
  }
}

const drawBgStar = (star: BgStar, t: number) => {
  if (!ctx) return
  const a = star.alpha * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase))
  ctx.beginPath()
  ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
  ctx.fillStyle = `rgba(255,255,255,${a})`
  ctx.fill()
}

const drawOrbitRings = (t: number) => {
  if (!ctx) return
  const c = ctx
  const radii = [Math.min(W, H) * 0.32, Math.min(W, H) * 0.35, Math.min(W, H) * 0.38]
  radii.forEach((r, i) => {
    const alpha = 0.04 + 0.02 * Math.sin(t * 0.0005 + i)
    c.beginPath()
    c.ellipse(W / 2, H / 2, r, r, 0, 0, Math.PI * 2)
    c.strokeStyle = `rgba(255,255,255,${alpha})`
    c.lineWidth = 0.5
    c.stroke()
  })
}

const drawProductStar = (star: ProductStar, t: number) => {
  if (!ctx) return
  const c = ctx
  const p = star.product
  const pulse = 1 + 0.12 * Math.sin(t * 0.002 + star.pulsePhase)
  const s = star.size * (star.hovered ? 1.3 : 1) * pulse
  
  // 外层光晕（梯度缓存，避免每帧重建）
  const glowR = star.glowSize * (star.hovered ? 1.5 : 1)
  if (!star._glowGrad || star._lastGradX !== star.x || star._lastGradY !== star.y || star._lastGradS !== glowR) {
    star._glowGrad = c.createRadialGradient(star.x, star.y, 0, star.x, star.y, glowR)
    star._glowGrad.addColorStop(0, p.color + '40')
    star._glowGrad.addColorStop(0.4, p.color + '15')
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
    star._coreGrad.addColorStop(0.2, p.color)
    star._coreGrad.addColorStop(0.7, p.color2 + 'cc')
    star._coreGrad.addColorStop(1, p.color2 + '00')
  }
  c.beginPath()
  c.arc(star.x, star.y, s, 0, Math.PI * 2)
  c.fillStyle = star._coreGrad
  c.fill()
  
  // 图标
  c.font = `${s * 0.9}px serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(p.icon, star.x, star.y)

  // ---- 尾焰（彗星风格：主光带 + 星尘粒子 + 尖端高光）----
  const orbitAngle = t * star.orbitSpeed + star.orbitOffset
  const moveDx = -Math.sin(orbitAngle)
  const moveDy = Math.cos(orbitAngle) * star.tilt
  const moveLen = Math.sqrt(moveDx * moveDx + moveDy * moveDy)
  if (moveLen > 0) {
    const tailNx = -moveDx / moveLen
    const tailNy = -moveDy / moveLen
    const tailLen = 50 + s * 3

    const x0 = star.x
    const y0 = star.y
    const x1 = x0 + tailNx * tailLen
    const y1 = y0 + tailNy * tailLen

    const perpX = -tailNy
    const perpY = tailNx
    const baseW = s * 0.5

    c.globalCompositeOperation = 'lighter'

    // 1. 主拖尾光带（锥形，根部宽 s*0.5，尖端聚拢）
    const tailGrad = c.createLinearGradient(x0, y0, x1, y1)
    tailGrad.addColorStop(0, p.color + 'aa')
    tailGrad.addColorStop(0.15, p.color + '77')
    tailGrad.addColorStop(0.4, p.color + '33')
    tailGrad.addColorStop(0.75, p.color + '11')
    tailGrad.addColorStop(1, p.color + '00')

    c.beginPath()
    c.moveTo(x0 + perpX * baseW, y0 + perpY * baseW)
    c.quadraticCurveTo(
      (x0 + x1) / 2 + perpX * baseW * 0.3,
      (y0 + y1) / 2 + perpY * baseW * 0.3,
      x1, y1
    )
    c.quadraticCurveTo(
      (x0 + x1) / 2 - perpX * baseW * 0.3,
      (y0 + y1) / 2 - perpY * baseW * 0.3,
      x0 - perpX * baseW, y0 - perpY * baseW
    )
    c.closePath()
    c.fillStyle = tailGrad
    c.fill()

    // 2. 星尘粒子（沿尾焰路径随机散布）
    for (const particle of star.tailParticles) {
      const px = x0 + tailNx * tailLen * particle.offset + perpX * baseW * particle.lateral
      const py = y0 + tailNy * tailLen * particle.offset + perpY * baseW * particle.lateral
      const pAlpha = particle.alpha * (1 - particle.offset * 0.6)
      const hex = Math.round(pAlpha * 255).toString(16).padStart(2, '0')

      c.beginPath()
      c.arc(px, py, particle.size, 0, Math.PI * 2)
      c.fillStyle = p.color + hex
      c.fill()
    }

    // 3. 尖端高光（尾焰末端亮点）
    const tipR = 3 + s * 0.15
    const tipGrad = c.createRadialGradient(x1, y1, 0, x1, y1, tipR)
    tipGrad.addColorStop(0, p.color + '66')
    tipGrad.addColorStop(0.5, p.color + '22')
    tipGrad.addColorStop(1, p.color + '00')
    c.beginPath()
    c.arc(x1, y1, tipR, 0, Math.PI * 2)
    c.fillStyle = tipGrad
    c.fill()

    c.globalCompositeOperation = 'source-over'
  }

  // 名称（hover 时显示）—— 简化绘制路径：stroke + fill 两步完成
  if (star.hovered) {
    const glowCyan = '#67e8f9'

    // ---- 中文名称 ----
    c.font = 'bold 16px -apple-system, PingFang SC, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const nameText = p.name
    const nameX = star.x
    const nameY = star.y + s + 24

    // 单次外发光 + 描边 + 填充（strokeText 已包含描边，fillText 后叠加发光感）
    c.shadowBlur = 8
    c.shadowColor = p.color
    c.strokeStyle = 'rgba(0,0,0,0.8)'
    c.lineWidth = 2.5
    c.strokeText(nameText, nameX, nameY)
    c.shadowBlur = 0
    c.fillStyle = '#ffffff'
    c.fillText(nameText, nameX, nameY)

    // ---- 英文副标题 ----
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

    c.beginPath()
    c.arc(star.x, star.y, s + 12, 0, Math.PI * 2)
    c.strokeStyle = p.color + '60'
    c.lineWidth = 1
    c.stroke()
  }
}

const animate = (t: number) => {
  if (!ctx) return
  const c = ctx
  
  // dt 计算（毫秒）
  const dt = lastTime ? t - lastTime : 16.67
  lastTime = t
  // 限制 dt 上限（避免标签页切回时跳帧）
  const dtCap = Math.min(dt, 50)
  
  // ---- throttled hover 检测（每帧只处理一次）----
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
  
  // ---- 1. 贴上预渲染的离屏背景（图一次静态元素）----
  if (bgOffscreen) {
    c.drawImage(bgOffscreen, 0, 0)
  }
  
  // ---- 2. 银河特效（粒子 + 星尘 + 流星）----
  drawEffects(t, dtCap)
  
  // ---- 3. 产品星辰（带 dt 动画）----
  productStars.forEach(star => {
    if (star.hovered) {
      if (star.orbitPausedAt === null) {
        star.orbitPausedAt = t * star.orbitSpeed + star.orbitOffset
      }
      drawProductStar(star, t)
      star.prevX = star.x
      star.prevY = star.y
      star.tailInited = true
      return
    }
    
    if (star.orbitPausedAt !== null) {
      star.orbitOffset = star.orbitPausedAt - t * star.orbitSpeed
      star.orbitPausedAt = null
    }
    
    const angle = t * star.orbitSpeed + star.orbitOffset
    star.x = W / 2 + Math.cos(angle) * star.orbitRadius
    star.y = H / 2 + Math.sin(angle) * star.orbitRadius * star.tilt
    
    drawProductStar(star, t)
    // 记录当前位置，供下一帧计算尾焰方向
    star.prevX = star.x
    star.prevY = star.y
    star.tailInited = true
  })
  
  animFrame = requestAnimationFrame(animate)
}

const handleMouseMove = (e: MouseEvent) => {
  mouseX = e.clientX
  mouseY = e.clientY
  needsHoverCheck = true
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

// 触控支持：touchstart 记录手指位置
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
// touchmove 更新位置用于 hover 检测
const handleTouchMove = (e: TouchEvent) => {
  if (e.touches.length === 1) {
    mouseX = e.touches[0].clientX
    mouseY = e.touches[0].clientY
    needsHoverCheck = true
  }
}
// touchend 检测是否为 tap（非滑动），触发点击
const handleTouchEnd = (e: TouchEvent) => {
  if (touchHandled) return
  const touch = e.changedTouches[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  // 移动距离 < 10px 视为 tap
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

const closeModal = () => {
  showModal.value = false
}

const handleProductAction = () => {
  if (!isLoggedIn.value) {
    // 记住目标页面，登录后跳回
    const target = currentProduct.value?.id === 'cloudweave' ? '/cloudweave' : `/star/${currentProduct.value?.id}`
    // 双重保存：query param + localStorage（防止 query 丢失）
    localStorage.setItem('loginRedirect', target)
    router.push({ path: '/login', query: { redirect: target } })
    return
  }
  if (!currentProduct.value) return
  
  // 关闭 modal，导航到对应页面
  showModal.value = false
  if (currentProduct.value.id === 'cloudweave') {
    router.push('/cloudweave')
  } else {
    router.push(`/star/${currentProduct.value.id}`)
  }
}

const handleResize = () => {
  initCanvas()
  initEffectsCanvas()
}

onMounted(() => {
  initCanvas()
  initEffectsCanvas()
  animate(0)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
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

  /* CSS 星云渐变背景 — 深空电影感 */
  background:
    radial-gradient(ellipse 80% 60% at 20% 80%, rgba(99, 102, 241, 0.12) 0%, transparent 60%),
    radial-gradient(ellipse 60% 80% at 80% 20%, rgba(129, 140, 248, 0.08) 0%, transparent 50%),
    radial-gradient(ellipse 100% 100% at 50% 50%, rgba(96, 165, 250, 0.06) 0%, transparent 70%),
    radial-gradient(circle at 30% 70%, rgba(167, 139, 250, 0.05) 0%, transparent 40%),
    radial-gradient(circle at 70% 30%, rgba(244, 114, 182, 0.03) 0%, transparent 35%),
    linear-gradient(180deg, #06060f 0%, #0a0a1a 40%, #0d0d2b 70%, #080818 100%);

  /* 星云旋转层 — 已禁用 */
  &::before {
    display: none;
  }

  /* 流光扫过层 — 已禁用 */
  &::after {
    display: none;
  }
}

@keyframes nebulaRotate {
  to { transform: rotate(360deg); }
}

@keyframes lightSweep {
  0%, 100% { transform: translateX(-120%); }
  50% { transform: translateX(120%); }
}

.stars-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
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
    background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 40%, #f472b6 70%, #fbbf24 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    filter: drop-shadow(0 0 60px rgba(96,165,250,0.4));
    animation: titlePulse 4s ease-in-out infinite;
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
  0%, 100% {
    filter: drop-shadow(0 0 60px rgba(96,165,250,0.4));
  }
  50% {
    filter: drop-shadow(0 0 100px rgba(167,139,250,0.6));
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .center-title h1 {
    font-size: 36px;
    letter-spacing: 10px;
  }
  .center-title .sub {
    font-size: 12px;
    letter-spacing: 6px;
  }
  .hint {
    font-size: 14px;
    letter-spacing: 2px;
    bottom: 28px;
  }
  .modal {
    padding: 32px 24px;
    max-width: 92vw;
    .star-icon { width: 48px; height: 48px; font-size: 22px; }
    h2 { font-size: 20px; }
    .desc { font-size: 14px; }
  }
}
@media (min-width: 768px) and (max-width: 1023px) {
  .center-title h1 {
    font-size: 52px;
    letter-spacing: 14px;
  }
}

.hint {
  position: fixed;
  bottom: 40px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
  font-size: 18px;
  font-weight: 500;
  background: linear-gradient(135deg, rgba(255,255,255,0.9), rgba(167,139,250,0.9), rgba(96,165,250,0.9));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  letter-spacing: 4px;
  animation: hintPulse 3s ease-in-out infinite;
  pointer-events: none;
  filter: drop-shadow(0 0 16px rgba(99,102,241,0.4));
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
  background: rgba(20,20,40,0.9);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 20px;
  padding: 48px;
  max-width: 520px;
  width: 90%;
  position: relative;
  box-shadow: 0 0 80px rgba(96,165,250,0.15);
  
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
    
    &:hover {
      color: #fff;
    }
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
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.12);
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
    transition: transform 0.2s;
    
    &:hover {
      transform: translateY(-2px);
    }
  }
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.4s ease;
  
  .modal {
    transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  }
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
  
  .modal {
    transform: scale(0.9) translateY(20px);
  }
}

.modal-enter-to,
.modal-leave-from {
  opacity: 1;
  
  .modal {
    transform: scale(1) translateY(0);
  }
}
</style>
