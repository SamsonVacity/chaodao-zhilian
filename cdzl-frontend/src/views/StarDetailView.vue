<!--
  星辰详情页
  布局容器，包含子路由：概览 (StarOverview) 和 LumenX 子项目
-->
<template>
  <div class="star-detail">
    <!-- 星空背景 Canvas -->
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    
    <!-- 顶部导航栏 -->
    <header class="star-header">
      <button class="back-btn" @click="goBack" :style="{ '--glow-color': starInfo?.color }">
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
      <!-- 左侧子项目导航 -->
      <aside class="star-sidebar" v-if="subProjects.length > 0">
        <div class="sidebar-title">子项目</div>
        <nav class="sub-nav">
          <router-link
            v-for="sub in subProjects"
            :key="sub.path"
            :to="`/star/${starId}${sub.path}`"
            class="sub-nav-item"
            :class="{ active: isActive(sub.path) }"
            :style="{ '--accent': starInfo?.color }"
          >
            <span class="sub-icon">{{ sub.icon }}</span>
            <span class="sub-name">{{ sub.name }}</span>
            <span class="sub-arrow">→</span>
          </router-link>
        </nav>
      </aside>
      
      <!-- 右侧内容区 -->
      <main class="star-content">
        <router-view />
      </main>
    </div>
  </div>
</template>

<!--
  星辰详情页
  包含子路由：概览 (StarOverview) 和 LumenX 子项目
-->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'

interface StarInfo {
  id: string
  name: string
  subtitle: string
  icon: string
  color: string
  color2: string
  description: string
  tags: string[]
}

interface SubProject {
  name: string
  path: string
  icon: string
  description: string
}

const products: StarInfo[] = [
  { id: 'quantum-core', name: '量子内核', subtitle: 'Quantum Core Engine', icon: '⚛️', color: '#60a5fa', color2: '#3b82f6', description: '下一代分布式计算引擎，基于量子启发算法实现毫秒级任务调度。', tags: ['分布式', '高并发', '自愈', '量子算法'] },
  { id: 'neural-mesh', name: '神经网格', subtitle: 'Neural Mesh Network', icon: '🧠', color: '#a78bfa', color2: '#7c3aed', description: '去中心化 AI 推理网络。', tags: ['边缘计算', '隐私计算', 'AI推理'] },
  { id: 'data-river', name: '数据长河', subtitle: 'Data River Pipeline', icon: '🌊', color: '#2dd4bf', color2: '#14b8a6', description: '实时数据流处理平台。', tags: ['实时流', 'TB/s', '自动化'] },
  { id: 'trust-chain', name: '信任链', subtitle: 'Trust Chain Protocol', icon: '🔗', color: '#f472b6', color2: '#ec4899', description: '企业级零信任安全架构。', tags: ['零信任', '区块链', '可审计'] },
  { id: 'cloud-forge', name: '云锻造', subtitle: 'Cloud Forge Platform', icon: '🔥', color: '#fb923c', color2: '#f97316', description: '一键部署全球基础设施。', tags: ['一键部署', '90秒上线', '多云'] },
  { id: 'mirror-world', name: '镜像世界', subtitle: 'Mirror World Digital Twin', icon: '🪞', color: '#818cf8', color2: '#6366f1', description: '企业数字孪生平台。', tags: ['数字孪生', '实时监控'] },
  { id: 'voice-soul', name: '声魂', subtitle: 'Voice Soul TTS/STT', icon: '🎵', color: '#fbbf24', color2: '#f59e0b', description: '超高拟真语音合成与识别引擎。', tags: ['TTS', 'STT', '50+语言'] },
  { id: 'vision-gate', name: '视觉之门', subtitle: 'Vision Gate CV Platform', icon: '👁️', color: '#34d399', color2: '#10b981', description: '计算机视觉全流程平台。', tags: ['计算机视觉', '目标检测'] },
  { id: 'code-genie', name: '码灵', subtitle: 'Code Genie AI Assistant', icon: '✨', color: '#c084fc', color2: '#a855f7', description: 'AI 原生开发助手。', tags: ['AI编程', '代码生成'] },
  { id: 'flow-market', name: '流市场', subtitle: 'Flow Market Data Exchange', icon: '📊', color: '#f87171', color2: '#ef4444', description: '数据资产交易市场。', tags: ['数据交易', '隐私计算'] },
  { id: 'plotpilot', name: '墨枢', subtitle: 'PlotPilot Narrative Engine', icon: '📖', color: '#f59e0b', color2: '#d97706', description: '开源叙事引擎内核——持久记忆、知识图谱、自动推进流水线。长篇 AI 创作的基础设施基石，让故事自己生长。', tags: ['叙事引擎', '知识图谱', 'AI创作', '开源'] },
  { id: 'webssh', name: '远程终端', subtitle: 'WebSSH Terminal', icon: '🖥️', color: '#22c55e', color2: '#16a34a', description: '浏览器内 SSH 终端——连接服务器、执行命令、管理部署，无需安装客户端。', tags: ['SSH', '终端', '远程管理', '运维'] },
  { id: 'drama-workshop', name: '短剧工坊', subtitle: 'Drama Workshop', icon: '🎬', color: '#ef4444', color2: '#dc2626', description: 'AI 短剧漫剧创作工坊——从剧本到分镜到视频，一站式自动化生产。', tags: ['AI短剧', '分镜生成', '视频制作', '自动化'] }
]

// 子项目配置：每个星辰可以挂载的子项目
const subProjectMap: Record<string, SubProject[]> = {
  'cloud-forge': [
    { name: '云锻造', path: '/lumenx', icon: '🔥', description: 'AI 驱动的漫画视频化生产流水线' }
  ],
  'quantum-core': [
    { name: '分布式调度', path: '/scheduler', icon: '⚡', description: '量子启发式任务调度器' }
  ],
  'code-genie': [
    { name: '智能编程', path: '/copilot', icon: '💡', description: 'AI 原生编程伴侣' }
  ]
}

const router = useRouter()
const route = useRoute()

const starId = computed(() => route.params.starId as string)
const starInfo = computed(() => products.find(p => p.id === starId.value) || null)
const subProjects = computed(() => subProjectMap[starId.value] || [])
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
  
  // 黑洞中心光晕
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

const isActive = (path: string) => {
  return route.path.endsWith(path)
}

const handleResize = () => {
  initBg()
}

onMounted(() => {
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
      border-color: var(--glow-color);
      box-shadow: 0 0 20px rgba(var(--glow-r, 96), var(--glow-g, 165), var(--glow-b, 250), 0.2),
                  inset 0 0 20px rgba(var(--glow-r, 96), var(--glow-g, 165), var(--glow-b, 250), 0.05);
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
    
    .star-emoji {
      font-size: 32px;
      filter: drop-shadow(0 0 8px rgba(255, 255, 255, 0.3));
    }
    
    .star-name {
      font-size: 22px;
      font-weight: 500;
      letter-spacing: 2px;
      color: #fff;
    }
    
    .star-subtitle {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
      letter-spacing: 1px;
      margin-left: 4px;
    }
  }
  
  .spacer {
    width: 120px; // 与返回按钮对称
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

// ---- 左侧导航 ----
.star-sidebar {
  width: 240px;
  padding: 24px 16px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(10, 10, 26, 0.5);
  backdrop-filter: blur(12px);
  overflow-y: auto;
  flex-shrink: 0;
  
  .sidebar-title {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 3px;
    color: rgba(255, 255, 255, 0.3);
    margin-bottom: 16px;
    padding: 0 8px;
  }
  
  .sub-nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  
  .sub-nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 12px;
    border-radius: 10px;
    color: rgba(255, 255, 255, 0.6);
    text-decoration: none;
    transition: all 0.25s ease;
    border: 1px solid transparent;
    position: relative;
    
    .sub-icon {
      font-size: 18px;
    }
    
    .sub-name {
      flex: 1;
      font-size: 14px;
      font-weight: 400;
    }
    
    .sub-arrow {
      opacity: 0;
      transform: translateX(-8px);
      transition: all 0.25s ease;
      font-size: 12px;
    }
    
    &:hover {
      background: rgba(255, 255, 255, 0.06);
      color: #fff;
      
      .sub-arrow {
        opacity: 0.6;
        transform: translateX(0);
      }
    }
    
    &.active {
      background: rgba(255, 255, 255, 0.08);
      border-color: var(--accent);
      color: #fff;
      box-shadow: 0 0 16px rgba(var(--accent-r, 251), var(--accent-g, 146), var(--accent-b, 60), 0.12);
      
      .sub-arrow {
        opacity: 1;
        transform: translateX(0);
        color: var(--accent);
      }
    }
  }
}

// ---- 右侧内容区 ----
.star-content {
  flex: 1;
  overflow-y: auto;
  padding: 0;
  position: relative;
  
  // 自定义滚动条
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
  
  .star-body {
    flex-direction: column;
  }
  
  .star-sidebar {
    width: 100%;
    padding: 12px 16px;
    border-right: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    
    .sub-nav {
      flex-direction: row;
      flex-wrap: wrap;
      gap: 8px;
    }
    
    .sub-nav-item {
      flex: 0 0 auto;
      padding: 8px 14px;
    }
  }
}
</style>
