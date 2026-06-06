<!--
  星辰概览页
  展示星辰的基本信息和功能入口
-->
<template>
  <div class="star-overview">
    <!-- 星辰信息卡片 -->
    <div class="star-hero" v-if="starInfo">
      <div class="hero-glow" :style="{ background: `radial-gradient(circle, ${starInfo.color}20 0%, transparent 70%)` }"></div>
      <span class="hero-icon">{{ starInfo.icon }}</span>
      <h2 class="hero-name">{{ starInfo.name }}</h2>
      <p class="hero-desc">{{ starInfo.description }}</p>
      <div class="hero-tags">
        <span v-for="tag in starInfo.tags" :key="tag" class="hero-tag">{{ tag }}</span>
      </div>
    </div>
    
    <!-- 子项目区域 -->
    <section class="sub-projects-section">
      <h3 class="section-title">
        <span class="title-line"></span>
        已挂载子项目
        <span class="title-count">{{ subProjects.length }}</span>
      </h3>
      
      <div class="sub-project-grid" v-if="subProjects.length > 0">
        <router-link
          v-for="sub in subProjects"
          :key="sub.path"
          :to="`/star/${starId}${sub.path}`"
          class="sub-card glass-card"
          :style="{ '--card-accent': starInfo?.color }"
        >
          <div class="card-icon-wrap">
            <span class="card-icon">{{ sub.icon }}</span>
          </div>
          <div class="card-info">
            <h4 class="card-name">{{ sub.name }}</h4>
            <p class="card-desc">{{ sub.description }}</p>
          </div>
          <div class="card-arrow">→</div>
        </router-link>
      </div>
      
      <div class="empty-state" v-else>
        <span class="empty-icon">🛰️</span>
        <p class="empty-text">该星辰暂无子项目</p>
        <p class="empty-hint">子项目正在开发中，敬请期待</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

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
  { id: 'quantum-core', name: '量子内核', subtitle: 'Quantum Core Engine', icon: '⚛️', color: '#60a5fa', color2: '#3b82f6', description: '下一代分布式计算引擎，基于量子启发算法实现毫秒级任务调度。支持百万级并发，智能负载均衡，故障自愈。', tags: ['分布式', '高并发', '自愈', '量子算法'] },
  { id: 'neural-mesh', name: '神经网格', subtitle: 'Neural Mesh Network', icon: '🧠', color: '#a78bfa', color2: '#7c3aed', description: '去中心化 AI 推理网络，将模型拆分到边缘节点协同计算。降低 80% 推理延迟，隐私数据永不离开本地。', tags: ['边缘计算', '隐私计算', 'AI推理', '去中心化'] },
  { id: 'data-river', name: '数据长河', subtitle: 'Data River Pipeline', icon: '🌊', color: '#2dd4bf', color2: '#14b8a6', description: '实时数据流处理平台，支持 TB/s 级吞吐。内置 200+ 数据连接器，从源头到洞察全程自动化。', tags: ['实时流', 'TB/s', '自动化', '数据连接器'] },
  { id: 'trust-chain', name: '信任链', subtitle: 'Trust Chain Protocol', icon: '🔗', color: '#f472b6', color2: '#ec4899', description: '企业级零信任安全架构，基于区块链的可验证凭证系统。每次访问、每次调用，全程可审计。', tags: ['零信任', '区块链', '可审计', '安全'] },
  { id: 'cloud-forge', name: '云锻造', subtitle: 'Cloud Forge Platform', icon: '🔥', color: '#fb923c', color2: '#f97316', description: '一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。', tags: ['一键部署', '90秒上线', '多云', '自动扩缩'] },
  { id: 'mirror-world', name: '镜像世界', subtitle: 'Mirror World Digital Twin', icon: '🪞', color: '#818cf8', color2: '#6366f1', description: '企业数字孪生平台，1:1 映射物理世界。实时监控、模拟预测、智能决策，让每个选择都有据可依。', tags: ['数字孪生', '实时监控', '模拟预测', '智能决策'] },
  { id: 'voice-soul', name: '声魂', subtitle: 'Voice Soul TTS/STT', icon: '🎵', color: '#fbbf24', color2: '#f59e0b', description: '超高拟真语音合成与识别引擎。支持 50+ 语言、情感表达、方言适配。', tags: ['TTS', 'STT', '50+语言', '情感语音'] },
  { id: 'vision-gate', name: '视觉之门', subtitle: 'Vision Gate CV Platform', icon: '👁️', color: '#34d399', color2: '#10b981', description: '计算机视觉全流程平台。从标注、训练到部署，一站式搞定。', tags: ['计算机视觉', '目标检测', '端到端'] },
  { id: 'code-genie', name: '码灵', subtitle: 'Code Genie AI Assistant', icon: '✨', color: '#c084fc', color2: '#a855f7', description: 'AI 原生开发助手。理解需求、生成代码、自动测试、持续优化。不是补全，是真正的编程伙伴。', tags: ['AI编程', '代码生成', '自动测试'] },
  { id: 'flow-market', name: '流市场', subtitle: 'Flow Market Data Exchange', icon: '📊', color: '#f87171', color2: '#ef4444', description: '数据资产交易市场。企业间安全交换数据、模型、算力。', tags: ['数据交易', '隐私计算', '智能合约'] },
  { id: 'plotpilot', name: '墨枢', subtitle: 'PlotPilot Narrative Engine', icon: '📖', color: '#f59e0b', color2: '#d97706', description: '开源叙事引擎内核——持久记忆、知识图谱、自动推进流水线。长篇 AI 创作的基础设施基石，让故事自己生长。', tags: ['叙事引擎', '知识图谱', 'AI创作', '开源'] },
  { id: 'webssh', name: '远程终端', subtitle: 'WebSSH Terminal', icon: '🖥️', color: '#22c55e', color2: '#16a34a', description: '浏览器内 SSH 终端——连接服务器、执行命令、管理部署，无需安装客户端。', tags: ['SSH', '终端', '远程管理', '运维'] },
  { id: 'drama-workshop', name: '短剧工坊', subtitle: 'Drama Workshop', icon: '🎬', color: '#ef4444', color2: '#dc2626', description: 'AI 短剧漫剧创作工坊——从剧本到分镜到视频，一站式自动化生产。', tags: ['AI短剧', '分镜生成', '视频制作', '自动化'] }
]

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

const route = useRoute()
const starId = computed(() => route.params.starId as string)
const starInfo = computed(() => products.find(p => p.id === starId.value) || null)
const subProjects = computed(() => subProjectMap[starId.value] || [])
</script>

<style lang="scss" scoped>
.star-overview {
  padding: 40px;
  max-width: 1000px;
  margin: 0 auto;
}

// ---- 星辰 Hero 区 ----
.star-hero {
  text-align: center;
  padding: 48px 24px;
  position: relative;
  margin-bottom: 48px;
  
  .hero-glow {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 300px;
    height: 300px;
    border-radius: 50%;
    pointer-events: none;
    animation: heroGlowPulse 4s ease-in-out infinite;
  }
  
  .hero-icon {
    font-size: 56px;
    display: block;
    margin-bottom: 16px;
    filter: drop-shadow(0 0 20px rgba(255, 255, 255, 0.2));
  }
  
  .hero-name {
    font-size: 32px;
    font-weight: 300;
    letter-spacing: 6px;
    color: #fff;
    margin-bottom: 16px;
  }
  
  .hero-desc {
    font-size: 15px;
    color: rgba(255, 255, 255, 0.55);
    line-height: 1.8;
    max-width: 520px;
    margin: 0 auto 20px;
  }
  
  .hero-tags {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    
    .hero-tag {
      padding: 4px 14px;
      border-radius: 20px;
      font-size: 12px;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.1);
      color: rgba(255, 255, 255, 0.5);
    }
  }
}

@keyframes heroGlowPulse {
  0%, 100% { opacity: 0.6; transform: translate(-50%, -50%) scale(1); }
  50% { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }
}

// ---- 子项目区域 ----
.sub-projects-section {
  .section-title {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 16px;
    font-weight: 400;
    color: rgba(255, 255, 255, 0.7);
    margin-bottom: 24px;
    letter-spacing: 2px;
    
    .title-line {
      display: inline-block;
      width: 24px;
      height: 1px;
      background: rgba(255, 255, 255, 0.2);
    }
    
    .title-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.08);
      font-size: 12px;
      color: rgba(255, 255, 255, 0.4);
    }
  }
}

// ---- 玻璃拟态卡片 ----
.sub-project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.glass-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(12px);
  text-decoration: none;
  transition: all 0.3s ease;
  cursor: pointer;
  
  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: var(--card-accent);
    transform: translateY(-4px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3),
                0 0 20px rgba(var(--card-accent-r, 251), var(--card-accent-g, 146), var(--card-accent-b, 60), 0.1);
    
    .card-arrow {
      opacity: 1;
      transform: translateX(0);
    }
  }
  
  .card-icon-wrap {
    width: 52px;
    height: 52px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    
    .card-icon {
      font-size: 24px;
    }
  }
  
  .card-info {
    flex: 1;
    min-width: 0;
    
    .card-name {
      font-size: 16px;
      font-weight: 500;
      color: #fff;
      margin-bottom: 4px;
    }
    
    .card-desc {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.4);
      line-height: 1.4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  
  .card-arrow {
    opacity: 0;
    transform: translateX(-8px);
    transition: all 0.3s ease;
    font-size: 18px;
    color: var(--card-accent);
  }
}

// ---- 空状态 ----
.empty-state {
  text-align: center;
  padding: 64px 24px;
  
  .empty-icon {
    font-size: 48px;
    display: block;
    margin-bottom: 16px;
    opacity: 0.5;
  }
  
  .empty-text {
    font-size: 16px;
    color: rgba(255, 255, 255, 0.5);
    margin-bottom: 8px;
  }
  
  .empty-hint {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.25);
  }
}

// ---- 响应式 ----
@media (max-width: 768px) {
  .star-overview {
    padding: 24px 16px;
  }
  
  .star-hero {
    padding: 32px 16px;
    
    .hero-name {
      font-size: 24px;
      letter-spacing: 4px;
    }
    
    .hero-icon {
      font-size: 40px;
    }
  }
  
  .sub-project-grid {
    grid-template-columns: 1fr;
  }
}
</style>
