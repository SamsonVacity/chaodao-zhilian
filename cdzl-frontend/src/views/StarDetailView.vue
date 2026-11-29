<!--
  星辰详情页
  【2026-11-29】原先这里只有 <router-view />，但 /star/:starId 从未定义子路由，
  所以点任何一颗星辰都是「星空背景 + 标题 + 一片空白」。首页 7 张服务卡片
  全部落到这里 → 表现为「白页」。现改为直接渲染概览：简介 / 能力标签 / 入口按钮。
-->
<template>
  <div class="star-detail">
    <!-- 星空背景 Canvas -->
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <!-- 顶部导航栏 -->
    <header class="star-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回星际</span>
      </button>

      <div class="star-title-area" v-if="starInfo">
        <span class="star-emoji">{{ starInfo.icon }}</span>
        <h1 class="star-name">{{ starInfo.name }}</h1>
        <span class="star-subtitle">{{ starInfo.subtitle }}</span>
      </div>

      <div class="spacer"></div>
    </header>

    <!-- 主体内容区 -->
    <div class="star-body">
      <main class="star-content">
        <!-- 有子路由时才用 router-view（目前没有，保留兼容） -->
        <router-view v-if="hasChildRoute" />

        <!-- 概览 -->
        <section
          v-else-if="starInfo"
          class="overview"
          :style="{ '--accent': starInfo.color, '--accent2': starInfo.color2 }"
        >
          <div class="overview-card">
            <div class="hero">
              <div class="hero-icon">
                <span>{{ starInfo.icon }}</span>
              </div>
              <div class="hero-text">
                <h2>{{ starInfo.name }}</h2>
                <p class="hero-sub">{{ starInfo.subtitle }}</p>
              </div>
              <span class="status-pill" :class="entryUrl ? 'on' : 'soon'">
                {{ entryUrl ? '已上线' : '内测中' }}
              </span>
            </div>

            <p class="desc">{{ description }}</p>

            <div class="tags" v-if="tags.length">
              <span v-for="t in tags" :key="t" class="tag">{{ t }}</span>
            </div>

            <div class="actions">
              <button v-if="entryUrl" class="btn primary" @click="openEntry">
                立即进入 <span class="arrow">→</span>
              </button>
              <button v-else class="btn primary disabled" disabled>即将开放</button>
              <button class="btn ghost" @click="goBack">返回星际</button>
            </div>

            <p class="note" v-if="!entryUrl">
              这颗星辰仍在锻造中，尚未对外开放。想提前体验请联系管理员。
            </p>
            <p class="note" v-else>
              将在新标签页打开 · {{ hostOf(entryUrl) }}
            </p>
          </div>
        </section>

        <!-- 加载中 -->
        <section v-else-if="productsLoading" class="overview">
          <div class="loading-text">正在定位星辰…</div>
        </section>

        <!-- 找不到 -->
        <section v-else class="overview">
          <div class="overview-card">
            <h2 class="notfound-title">未找到这颗星辰</h2>
            <p class="desc">它可能已经漂移到别的星系，或者链接拼错了。</p>
            <div class="actions">
              <button class="btn primary" @click="goBack">返回星际</button>
            </div>
          </div>
        </section>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { getStarfieldServices } from '@/api/admin'
import { defaultProducts } from '@/components/starfield/products'

interface StarInfo {
  id: string
  name: string
  subtitle: string
  icon: string
  color: string
  color2: string
  description: string
  url: string
}

/**
 * 真实可用入口。
 * 优先用这里（内容确定性高于后台配置），其次才用 services.url。
 * 注意：services.url 里历史遗留的 https://www.cdzl.cloud/<id> 是占位地址，
 * SPA 里没有对应路由，点进去就是白页，必须识别并忽略。
 */
const ENTRY_MAP: Record<string, string> = {
  'cloud-forge': 'https://cdzl.cloud/cloudweave/',
  'webssh': 'https://cdzl.cloud/webssh/ssh/host/localhost',
  'drama-workshop': '/drama/progress',
  'moshu': 'https://plotpilot.cdzl.cloud/',
  'plotpilot': 'https://plotpilot.cdzl.cloud/',
}

const router = useRouter()
const route = useRoute()

const products = ref<StarInfo[]>([])
const productsLoading = ref(true)

const starId = computed(() => route.params.starId as string)
const starInfo = computed(() => products.value.find(p => p.id === starId.value) || null)
const hasChildRoute = computed(() => route.matched.length > 1)

const fallback = computed(() => defaultProducts.find(p => p.id === starId.value))

const description = computed(
  () => starInfo.value?.description?.trim() || fallback.value?.description || '这颗星辰还没有写简介。'
)

const tags = computed(() => fallback.value?.tags || [])

const entryUrl = computed(() => {
  const id = starId.value
  if (ENTRY_MAP[id]) return ENTRY_MAP[id]
  const u = (starInfo.value?.url || '').trim()
  if (!u) return ''
  // 占位地址：https://www.cdzl.cloud/<id>
  if (u.replace(/\/+$/, '').endsWith(`/www.cdzl.cloud/${id}`) || u.replace(/\/+$/, '').endsWith(`cdzl.cloud/${id}`)) {
    return ''
  }
  return u
})

const hostOf = (u: string) => {
  try {
    return new URL(u).host
  } catch {
    return u
  }
}

const openEntry = () => {
  if (!entryUrl.value) return
  window.open(entryUrl.value, '_blank', 'noopener')
}

const bgCanvas = ref<HTMLCanvasElement | null>(null)

let animFrame: number | null = null
let W = 0
let H = 0

interface BgStar {
  x: number; y: number; r: number; alpha: number; speed: number; phase: number
}

const bgStars: BgStar[] = []

const initBg = () => {
  const c = bgCanvas.value
  if (!c) return
  W = c.width = window.innerWidth
  H = c.height = window.innerHeight
  const ctx = c.getContext('2d')
  if (!ctx) return

  bgStars.length = 0
  for (let i = 0; i < 120; i++) {
    bgStars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.5 + 0.3,
      alpha: Math.random() * 0.5 + 0.2,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2
    })
  }
}

const drawBg = (t: number) => {
  const c = bgCanvas.value
  if (!c) return
  const ctx = c.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, W, H)

  // 中心光晕
  const cx = W / 2
  const cy = H / 2
  const pulse = 1 + 0.1 * Math.sin(t * 0.0005)
  const glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(60, 40, 80, 0.12)')
  glow.addColorStop(0.5, 'rgba(30, 15, 50, 0.06)')
  glow.addColorStop(1, 'transparent')
  ctx.beginPath()
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2)
  ctx.fillStyle = glow
  ctx.fill()

  // 星星闪烁
  bgStars.forEach(s => {
    const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255,255,255,${a})`
    ctx.fill()
  })
}

const animate = (t: number) => {
  drawBg(t)
  animFrame = requestAnimationFrame(animate)
}

const goBack = () => {
  router.push('/')
}

const handleResize = () => {
  initBg()
}

const fetchStarData = async () => {
  try {
    const res = await getStarfieldServices() as any
    const services = Array.isArray(res) ? res : []
    if (services.length > 0) {
      products.value = services.map((s: any) => ({
        id: s.name,
        name: s.displayName || s.name,
        subtitle: s.starSubtitle || s.name,
        icon: s.starIcon || '✨',
        color: s.starColor || '#60a5fa',
        color2: s.starColor2 || '#3b82f6',
        description: s.description || '',
        url: s.url || '',
      }))
    } else {
      products.value = defaultProducts.map(p => ({
        id: p.id,
        name: p.name,
        subtitle: p.subtitle,
        icon: p.icon,
        color: p.color,
        color2: p.color2,
        description: p.description,
        url: '',
      }))
    }
  } catch (err) {
    console.warn('[StarDetail] 获取服务数据失败，降级为内置数据', err)
    products.value = defaultProducts.map(p => ({
      id: p.id,
      name: p.name,
      subtitle: p.subtitle,
      icon: p.icon,
      color: p.color,
      color2: p.color2,
      description: p.description,
      url: '',
    }))
  } finally {
    productsLoading.value = false
  }
}

onMounted(() => {
  fetchStarData()
  initBg()
  animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.star-detail {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #0a0a1a;
  display: flex;
  flex-direction: column;
}

.bg-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
  pointer-events: none;
}

// ---- 顶部导航 ----
.star-header {
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  padding: 20px 32px;
  gap: 20px;
  background: rgba(10, 10, 26, 0.7);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);

  .back-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 12px;
    padding: 10px 20px;
    color: rgba(255, 255, 255, 0.8);
    cursor: pointer;
    font-size: 14px;
    transition: all 0.3s ease;
    white-space: nowrap;

    &:hover {
      background: rgba(255, 255, 255, 0.1);
      border-color: var(--accent, #60a5fa);
      color: #fff;

      .back-arrow {
        transform: translateX(-4px);
      }
    }

    .back-arrow {
      font-size: 18px;
      transition: transform 0.3s ease;
    }
  }

  .star-title-area {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1;
    min-width: 0;

    .star-emoji {
      font-size: 32px;
      filter: drop-shadow(0 0 8px rgba(255, 255, 255, 0.3));
    }

    .star-name {
      font-size: 22px;
      font-weight: 500;
      letter-spacing: 2px;
      color: #fff;
      white-space: nowrap;
    }

    .star-subtitle {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
      letter-spacing: 1px;
      margin-left: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .spacer {
    width: 120px;
  }
}

// ---- 主体布局 ----
.star-body {
  position: relative;
  z-index: 10;
  display: flex;
  flex: 1;
  overflow: hidden;
}

.star-content {
  flex: 1;
  overflow-y: auto;
  padding: 0;

  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 2px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
}

// ---- 概览 ----
.overview {
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  box-sizing: border-box;
}

.overview-card {
  width: 100%;
  max-width: 760px;
  padding: 40px 44px 36px;
  border-radius: 24px;
  background: rgba(18, 18, 38, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(20px);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
  position: relative;
  overflow: hidden;

  &::before {
    content: '';
    position: absolute;
    top: -60%;
    left: 50%;
    width: 520px;
    height: 520px;
    transform: translateX(-50%);
    background: radial-gradient(circle, var(--accent, #60a5fa) 0%, transparent 62%);
    opacity: 0.12;
    pointer-events: none;
  }
}

.hero {
  display: flex;
  align-items: center;
  gap: 20px;
  position: relative;

  .hero-icon {
    width: 76px;
    height: 76px;
    flex: 0 0 76px;
    border-radius: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 38px;
    background: linear-gradient(145deg, var(--accent, #60a5fa), var(--accent2, #3b82f6));
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  }

  .hero-text {
    flex: 1;
    min-width: 0;

    h2 {
      margin: 0 0 6px;
      font-size: 30px;
      letter-spacing: 3px;
      color: #fff;
      font-weight: 500;
    }

    .hero-sub {
      margin: 0;
      font-size: 12px;
      letter-spacing: 2px;
      text-transform: uppercase;
      color: var(--accent, #60a5fa);
      opacity: 0.85;
    }
  }

  .status-pill {
    flex: 0 0 auto;
    padding: 6px 14px;
    border-radius: 999px;
    font-size: 12px;
    letter-spacing: 1px;

    &.on {
      color: #34d399;
      background: rgba(52, 211, 153, 0.12);
      border: 1px solid rgba(52, 211, 153, 0.35);
    }

    &.soon {
      color: #fbbf24;
      background: rgba(251, 191, 36, 0.1);
      border: 1px solid rgba(251, 191, 36, 0.3);
    }
  }
}

.desc {
  position: relative;
  margin: 28px 0 0;
  font-size: 15px;
  line-height: 1.9;
  color: rgba(255, 255, 255, 0.7);
}

.tags {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 24px;
}

.tag {
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.09);
}

.actions {
  position: relative;
  display: flex;
  gap: 14px;
  margin-top: 32px;
  flex-wrap: wrap;
}

.btn {
  border-radius: 12px;
  padding: 12px 26px;
  font-size: 14px;
  letter-spacing: 1px;
  cursor: pointer;
  transition: all 0.25s ease;
  border: 1px solid transparent;

  &.primary {
    color: #0a0a1a;
    background: linear-gradient(135deg, var(--accent, #60a5fa), var(--accent2, #3b82f6));
    font-weight: 600;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);

    &:hover {
      transform: translateY(-2px);
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
    }

    &.disabled {
      cursor: not-allowed;
      opacity: 0.45;
      transform: none;
      box-shadow: none;
      color: #fff;
    }

    .arrow {
      margin-left: 4px;
    }
  }

  &.ghost {
    color: rgba(255, 255, 255, 0.7);
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(255, 255, 255, 0.12);

    &:hover {
      background: rgba(255, 255, 255, 0.09);
      color: #fff;
    }
  }
}

.note {
  position: relative;
  margin: 22px 0 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

.notfound-title {
  margin: 0;
  font-size: 24px;
  color: #fff;
  font-weight: 500;
  letter-spacing: 2px;
}

.loading-text {
  color: rgba(255, 255, 255, 0.45);
  font-size: 14px;
  letter-spacing: 2px;
}

// ---- 响应式 ----
@media (max-width: 768px) {
  .star-header {
    padding: 14px 16px;
    gap: 12px;

    .back-btn {
      padding: 8px 14px;
      font-size: 13px;

      .back-text {
        display: none;
      }
    }

    .star-title-area {
      .star-name {
        font-size: 18px;
      }
      .star-subtitle {
        display: none;
      }
      .star-emoji {
        font-size: 24px;
      }
    }

    .spacer {
      width: auto;
      display: none;
    }
  }

  .overview {
    padding: 24px 14px;
  }

  .overview-card {
    padding: 28px 22px 24px;
    border-radius: 18px;
  }

  .hero {
    gap: 14px;
    flex-wrap: wrap;

    .hero-icon {
      width: 60px;
      height: 60px;
      flex: 0 0 60px;
      font-size: 30px;
      border-radius: 18px;
    }

    .hero-text h2 {
      font-size: 22px;
      letter-spacing: 2px;
    }
  }

  .desc {
    font-size: 14px;
  }
}
</style>
