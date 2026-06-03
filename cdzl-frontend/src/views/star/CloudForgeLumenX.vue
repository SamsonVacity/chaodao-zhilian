<!--
  CloudForge LumenX 子项目页
  云锻造平台的 LumenX 功能模块
-->
<template>
  <div class="lumenx-page">
    <!-- 子项目 Hero -->
    <div class="lumenx-hero">
      <div class="hero-badge">云锻造 子项目</div>
      <span class="hero-icon">🔥</span>
      <h2 class="hero-title">云锻造</h2>
      <p class="hero-subtitle">Cloud Forge — AI 驱动的漫画视频化生产流水线</p>
      <p class="hero-desc">
        一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。
      </p>
      
      <div class="hero-actions">
        <button class="action-primary" @click="openCloudForge">
          <span>🚀</span> 启动云锻造
        </button>
        <button class="action-secondary" @click="openInNewTab">
          <span>↗</span> 在新窗口打开
        </button>
      </div>
    </div>
    
    <!-- iframe 区域 -->
    <div class="iframe-section" v-if="showIframe">
      <div class="iframe-toolbar">
        <span class="toolbar-dot green"></span>
        <span class="toolbar-dot yellow"></span>
        <span class="toolbar-dot red"></span>
        <span class="toolbar-url">localhost:8001 — 云锻造</span>
        <button class="toolbar-close" @click="showIframe = false">×</button>
      </div>
      <div class="iframe-wrapper">
        <iframe 
          ref="iframeRef"
          src="http://localhost:8001" 
          frameborder="0"
          class="lumenx-iframe"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          @load="onIframeLoad"
          @error="onIframeError"
        ></iframe>
      </div>
    </div>
    
    <!-- 加载/错误状态 -->
    <div class="iframe-placeholder" v-else>
      <div class="placeholder-content">
        <span class="placeholder-icon">🔥</span>
        <p class="placeholder-text">点击上方按钮启动云锻造</p>
        <p class="placeholder-hint">云锻造平台将在下方嵌入显示</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'

const showIframe = ref(false)
const iframeRef = ref<HTMLIFrameElement | null>(null)
const iframeLoaded = ref(false)
const iframeError = ref(false)

const openCloudForge = () => {
  showIframe.value = true
  iframeLoaded.value = false
  iframeError.value = false
}

const openInNewTab = () => {
  window.open('http://localhost:8001', '_blank')
}

const onIframeLoad = () => {
  iframeLoaded.value = true
  iframeError.value = false
}

const onIframeError = () => {
  iframeError.value = true
}

// 自动检测 云锻造 是否可达
onMounted(async () => {
  try {
    const resp = await fetch('http://localhost:8001', { mode: 'no-cors' })
    // no-cors 模式下无法读取状态，但至少不会抛异常
    // 如果需要更精确检测，可以尝试带 cors 的 fetch
  } catch {
    // 云锻造 未启动，保持默认不显示 iframe
  }
})
</script>

<style lang="scss" scoped>
.lumenx-page {
  padding: 40px;
  max-width: 1200px;
  margin: 0 auto;
}

// ---- Hero 区 ----
.lumenx-hero {
  text-align: center;
  padding: 40px 24px;
  margin-bottom: 32px;
  position: relative;
  
  .hero-badge {
    display: inline-block;
    padding: 4px 14px;
    border-radius: 20px;
    font-size: 11px;
    letter-spacing: 1px;
    background: rgba(251, 146, 60, 0.12);
    border: 1px solid rgba(251, 146, 60, 0.25);
    color: #fb923c;
    margin-bottom: 20px;
  }
  
  .hero-icon {
    font-size: 48px;
    display: block;
    margin-bottom: 12px;
  }
  
  .hero-title {
    font-size: 28px;
    font-weight: 400;
    letter-spacing: 4px;
    color: #fff;
    margin-bottom: 8px;
  }
  
  .hero-subtitle {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.45);
    margin-bottom: 16px;
    letter-spacing: 1px;
  }
  
  .hero-desc {
    font-size: 15px;
    color: rgba(255, 255, 255, 0.55);
    max-width: 480px;
    margin: 0 auto 28px;
    line-height: 1.7;
  }
  
  .hero-actions {
    display: flex;
    justify-content: center;
    gap: 16px;
    flex-wrap: wrap;
  }
}

.action-primary,
.action-secondary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 28px;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
  letter-spacing: 1px;
  border: none;
  
  span {
    font-size: 16px;
  }
}

.action-primary {
  background: linear-gradient(135deg, #fb923c, #f97316);
  color: #fff;
  box-shadow: 0 4px 20px rgba(251, 146, 60, 0.25);
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 28px rgba(251, 146, 60, 0.4);
  }
}

.action-secondary {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.7);
  
  &:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.2);
    color: #fff;
  }
}

// ---- iframe 区域 ----
.iframe-section {
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.3);
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.4);
}

.iframe-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: rgba(255, 255, 255, 0.04);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  
  .toolbar-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    
    &.green { background: #34d399; }
    &.yellow { background: #fbbf24; }
    &.red { background: #f87171; }
  }
  
  .toolbar-url {
    flex: 1;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.25);
    margin-left: 8px;
  }
  
  .toolbar-close {
    background: none;
    border: none;
    color: rgba(255, 255, 255, 0.3);
    font-size: 18px;
    cursor: pointer;
    padding: 0 4px;
    
    &:hover {
      color: #f87171;
    }
  }
}

.iframe-wrapper {
  position: relative;
  width: 100%;
  height: 600px;
  
  .lumenx-iframe {
    width: 100%;
    height: 100%;
    background: #fff; // iframe 加载前的占位背景
  }
}

// ---- 占位区 ----
.iframe-placeholder {
  border-radius: 16px;
  border: 1px dashed rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.02);
  padding: 64px 24px;
  text-align: center;
  
  .placeholder-content {
    .placeholder-icon {
      font-size: 48px;
      display: block;
      margin-bottom: 16px;
      opacity: 0.5;
    }
    
    .placeholder-text {
      font-size: 16px;
      color: rgba(255, 255, 255, 0.4);
      margin-bottom: 8px;
    }
    
    .placeholder-hint {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.2);
    }
  }
}

// ---- 响应式 ----
@media (max-width: 768px) {
  .lumenx-page {
    padding: 24px 16px;
  }
  
  .iframe-wrapper {
    height: 400px;
  }
  
  .hero-actions {
    flex-direction: column;
    align-items: center;
  }
}
</style>
