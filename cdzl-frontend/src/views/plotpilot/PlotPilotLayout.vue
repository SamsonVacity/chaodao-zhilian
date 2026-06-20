<script setup lang="ts">
// PlotPilotLayout.vue — 墨枢统一导航壳
// 为所有子页面提供一致的顶栏导航（✦ 首页按钮 + 面包屑 + 快捷操作）
import { computed, h } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useThemeStore } from '@/plotpilot/stores/themeStore'
import { useFontSizeStore } from '@/plotpilot/stores/fontSizeStore'
import { useAppSettingsShellStore } from '@/plotpilot/stores/appSettingsShellStore'

const router = useRouter()
const route = useRoute()

// 初始化 plotpilot stores（主题、字体大小）
const themeStore = useThemeStore()
const fontSizeStore = useFontSizeStore()
const appSettingsShell = useAppSettingsShellStore()

// 导航回超导智联首页（星辰宇宙）
function goToSuperlinkHome() {
  router.push('/')
}

// 导航回墨枢首页
function goToPlotPilotHome() {
  router.push('/plotpilot')
}

// 面包屑：根据当前路由 name 推断位置
const breadcrumb = computed(() => {
  const crumbs: { label: string; path?: string }[] = [
    { label: '墨枢', path: '/plotpilot' },
  ]
  const name = route.name as string
  const params = route.params as Record<string, string>

  switch (name) {
    case 'PlotPilotHome':
      break // 就是首页
    case 'PlotPilotWorkbench':
      crumbs.push({ label: '工作台' })
      break
    case 'PlotPilotCast':
      crumbs.push({ label: '工作台', path: `/plotpilot/book/${params.slug}/workbench` })
      crumbs.push({ label: '角色管理' })
      break
    case 'PlotPilotChapter':
      crumbs.push({ label: '工作台', path: `/plotpilot/book/${params.slug}/workbench` })
      crumbs.push({ label: `第${params.id}章` })
      break
    case 'PlotPilotCharacterGraph':
      crumbs.push({ label: '工作台', path: `/plotpilot/book/${params.slug}/workbench` })
      crumbs.push({ label: '角色关系图' })
      break
    case 'PlotPilotLocationGraph':
      crumbs.push({ label: '工作台', path: `/plotpilot/book/${params.slug}/workbench` })
      crumbs.push({ label: '场景关系图' })
      break
    case 'PlotPilotScheduler':
      crumbs.push({ label: '调度模拟器' })
      break
    default:
      if (route.path.startsWith('/plotpilot/')) {
        crumbs.push({ label: route.path.replace('/plotpilot/', '') })
      }
  }
  return crumbs
})

// SVG 图标组件
const IconStar = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '18', height: '18' },
    h('path', {
      fill: 'currentColor',
      d: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
    }),
  )

const IconHome = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '16', height: '16' },
    h('path', {
      fill: 'currentColor',
      d: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    }),
  )

const IconSettings = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '20', height: '20' },
    h('path', {
      fill: 'currentColor',
      d: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
    }),
  )

const IconArrowLeft = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '16', height: '16' },
    h('path', {
      fill: 'currentColor',
      d: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    }),
  )
</script>

<template>
  <div class="plotpilot-root">
    <!-- 顶栏导航壳 — 所有子页面共享 -->
    <header class="shell-navbar">
      <div class="navbar-left">
        <!-- ✦ 品牌图标 → 回到墨枢首页 -->
        <button
          class="navbar-home-btn"
          aria-label="回到墨枢首页"
          title="回到墨枢首页"
          @click="goToPlotPilotHome"
        >
          <IconStar />
          <span class="navbar-brand">墨枢</span>
        </button>

        <!-- 面包屑导航 -->
        <nav class="navbar-breadcrumb" aria-label="面包屑导航">
          <template v-for="(crumb, idx) in breadcrumb" :key="idx">
            <span class="breadcrumb-sep" v-if="idx > 0">/</span>
            <a
              v-if="crumb.path"
              class="breadcrumb-link"
              href="javascript:void(0)"
              @click="router.push(crumb.path!)"
            >{{ crumb.label }}</a>
            <span v-else class="breadcrumb-current">{{ crumb.label }}</span>
          </template>
        </nav>
      </div>

      <div class="navbar-right">
        <!-- 返回超导智联首页（星辰宇宙） -->
        <button
          class="navbar-icon-btn"
          aria-label="返回超导智联首页"
          title="返回星辰宇宙"
          @click="goToSuperlinkHome"
        >
          <IconHome />
        </button>

        <!-- 设置按钮 -->
        <button
          class="navbar-icon-btn"
          aria-label="应用设置"
          title="外观与主题设置"
          @click="appSettingsShell.open()"
        >
          <IconSettings />
        </button>
      </div>
    </header>

    <!-- 子页面内容区 -->
    <main class="shell-content">
      <router-view />
    </main>
  </div>
</template>

<style>
/* ── 导航栏高度 CSS 变量（子页面可用 var(--plotpilot-nav-h) 配合 calc 使用） ── */
:root {
  --plotpilot-nav-h: 48px;
}

.plotpilot-root {
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--app-page-bg, #f0f2f8);
}

/* ── 顶栏 ──────────────────────────────────────── */
.shell-navbar {
  flex-shrink: 0;
  height: var(--plotpilot-nav-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  background: var(--app-surface, #fff);
  border-bottom: 1px solid var(--app-border, rgba(15, 23, 42, 0.08));
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  z-index: 200;
  user-select: none;
  position: relative;
}

.navbar-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

/* ✦ 品牌按钮 */
.navbar-home-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  color: var(--color-brand, #4f46e5);
  transition: background 0.18s ease;
  font-family: inherit;
}

.navbar-home-btn:hover {
  background: var(--color-brand-light, rgba(79, 70, 229, 0.08));
}

.navbar-home-btn:focus-visible {
  outline: 2px solid var(--color-brand, #4f46e5);
  outline-offset: 2px;
}

.navbar-brand {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-brand, #4f46e5);
}

/* 面包屑 */
.navbar-breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--app-text-muted, #94a3b8);
}

.breadcrumb-sep {
  opacity: 0.5;
}

.breadcrumb-link {
  color: var(--app-text-secondary, #64748b);
  text-decoration: none;
  transition: color 0.15s;
  padding: 2px 4px;
  border-radius: 4px;
}

.breadcrumb-link:hover {
  color: var(--color-brand, #4f46e5);
  background: var(--color-brand-light, rgba(79, 70, 229, 0.06));
}

.breadcrumb-current {
  color: var(--app-text-primary, #0f172a);
  font-weight: 500;
}

/* 右侧图标按钮 */
.navbar-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.navbar-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  color: var(--app-text-muted, #94a3b8);
  transition: all 0.18s ease;
  font-family: inherit;
}

.navbar-icon-btn:hover {
  background: var(--app-surface-subtle, rgba(248, 250, 252, 0.8));
  color: var(--app-text-primary, #0f172a);
}

.navbar-icon-btn:focus-visible {
  outline: 2px solid var(--color-brand, #4f46e5);
  outline-offset: 2px;
}

/* ── 内容区 ────────────────────────────────────── */
.shell-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  position: relative;
}
</style>
