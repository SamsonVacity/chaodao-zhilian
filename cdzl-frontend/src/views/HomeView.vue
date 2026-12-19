<!--
  首页 v2 — 超导智联统一工作台
  2026-12-17 改版：从「星辰宇宙导航」换成「工作台式首页」——
  继续工作（短剧项目实时进度）+ 全部应用网格（后台服务配置）+ 全局搜索 / Ctrl+K 命令面板。
  星空降级为低对比背景装饰；旧首页（StarfieldUniverse / HomeContent）已移除。
-->
<template>
  <div class="home-v2" :data-theme="theme">
    <!-- 背景光晕（纯 CSS 装饰）；星野由 App.vue 的 GlobalStarfieldBg 统一渲染，本页不再自建画布，避免两套 RAF 重复绘制 -->
    <div class="hv-backdrop" aria-hidden="true"></div>

    <!-- ================= 顶栏 ================= -->
    <header class="hv-topbar">
      <div class="hv-topbar-inner">
        <a class="hv-brand" href="/" aria-label="超导智联首页" @click.prevent="scrollTop">
          <span class="hv-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
              <ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(28 12 12)" />
              <ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-52 12 12)" />
            </svg>
          </span>
          <span class="hv-brand-text">
            <span class="hv-brand-name">超导智联</span>
            <span class="hv-brand-en">SUPERCONDUCTOR</span>
          </span>
        </a>

        <nav class="hv-topnav" aria-label="主导航">
          <!-- 一屏布局下不再保留页内锚点（内容已在同屏可见），只留真正跨页面的入口 -->
          <router-link class="hv-nav-link" to="/drama">短剧工坊</router-link>
          <router-link v-if="isAdmin" class="hv-nav-link" to="/admin/center">控制台</router-link>
        </nav>

        <span class="hv-topbar-spacer"></span>

        <div class="hv-search" role="search">
          <span class="hv-search-icon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
          </span>
          <input
            v-model="searchQuery"
            type="search"
            placeholder="搜索应用、项目或操作…"
            aria-label="搜索应用、项目或操作"
            autocomplete="off"
            @keydown.enter="onSearchEnter"
          />
          <span class="hv-kbd" aria-hidden="true">Ctrl K</span>
        </div>
        <button class="hv-icon-btn hv-mobile-search" type="button" aria-label="搜索与快速跳转" @click="openPalette()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
        </button>

        <!-- 通知铃铛（真实任务动态，仅登录后显示） -->
        <NotificationBell v-if="isLoggedIn" :theme="theme" />

        <button
          class="hv-icon-btn"
          type="button"
          :aria-label="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
          :title="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'dark'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
        </button>

        <el-dropdown
          v-if="isLoggedIn"
          trigger="click"
          @command="handleUserCommand"
          :popper-class="theme === 'light' ? 'hv-user-menu hv-user-menu-light' : 'hv-user-menu'"
        >
          <button class="hv-user-btn" type="button" :aria-label="`账号菜单：${displayName}`" :title="displayName">
            <span class="hv-avatar" aria-hidden="true">{{ avatarChar }}</span>
            <span class="hv-uname">{{ displayName }}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <!-- 顺序：Hermes → 个人中心 → 管理后台（与原首页一致） -->
              <el-dropdown-item v-if="isAdmin" command="ai-assistant">
                <el-icon><MagicStick /></el-icon>
                Hermes
              </el-dropdown-item>
              <el-dropdown-item command="profile">
                <el-icon><User /></el-icon>
                个人中心
              </el-dropdown-item>
              <el-dropdown-item command="settings">
                <el-icon><Setting /></el-icon>
                管理后台
              </el-dropdown-item>
              <el-dropdown-item divided command="logout">
                <el-icon><SwitchButton /></el-icon>
                退出登录
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <router-link v-else class="hv-login-btn" to="/login">登录</router-link>
      </div>
    </header>

    <!-- ================= 主内容 ================= -->
    <main id="top" class="hv-page">
      <div class="hv-page-body">
      <!-- Hero -->
      <section class="hv-hero hv-reveal" aria-labelledby="hvHeroTitle">
        <div class="hv-hero-copy">
          <div class="hv-hero-kicker"><i aria-hidden="true"></i> 超导智联 · 创作与智能工作台</div>
          <h1 id="hvHeroTitle">{{ greeting }}，<span class="hi">{{ displayName }}</span></h1>
          <p class="hv-hero-sub">
            <span>{{ dateText }}</span>
            <span class="sep" aria-hidden="true"></span>
            <span>{{ projectSummaryText }}</span>
          </p>
        </div>
        <div class="hv-hero-aside">
          <div class="hv-hero-availability" aria-label="已开放的应用入口数量">
            <span class="hv-hero-live-dot" aria-hidden="true"></span>
            <span><b>{{ availableAppsCount }}</b><small>个已开放入口</small></span>
          </div>
          <!-- 只保留唯一的主操作；原「浏览全部应用」与「应用」锚点/同屏卡片重复，已移除 -->
          <button class="hv-btn hv-btn-primary hv-hero-cta" type="button" @click="onPrimaryAction">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
            {{ !isLoggedIn ? '登录后开始创作' : primaryProject ? '继续创作' : '开始创作' }}
          </button>
        </div>
      </section>

      <!-- 主区：继续工作（横向条带）+ 全部应用（4×2 网格），桌面端铺满整宽、一屏可见 -->
      <div class="hv-main">
        <!-- 继续工作 -->
        <section v-if="showRecentSection" id="recent" class="hv-section hv-reveal" style="--d: 90ms" aria-labelledby="hvRecentTitle">
          <div class="hv-section-head">
            <h2 id="hvRecentTitle">
              继续工作
              <span v-if="isLoggedIn && !projectsLoading" class="hv-count">{{ filteredProjects.length }}</span>
            </h2>
            <button v-if="isLoggedIn" class="hv-more" type="button" @click="router.push('/drama?view=overview')">
              全部项目
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </button>
          </div>

          <div class="hv-recent-grid">
            <!-- 加载骨架 -->
            <template v-if="isLoggedIn && projectsLoading">
              <div v-for="n in 2" :key="n" class="hv-recent-card hv-skeleton" aria-hidden="true">
                <span class="sk sk-ico" style="grid-area: ico"></span>
                <div class="hv-recent-meta" style="grid-area: meta"><span class="sk sk-line w40"></span><span class="sk sk-line w70"></span></div>
                <span class="sk sk-line" style="grid-area: time; width: 52px"></span>
                <div class="hv-recent-stat" style="grid-area: stat">
                  <span class="sk sk-line w40"></span>
                  <span class="sk sk-bar" style="flex: 1"></span>
                </div>
              </div>
            </template>

            <!-- 已登录：最近短剧项目 -->
            <template v-else-if="isLoggedIn && filteredProjects.length">
              <button
                v-for="p in filteredProjects"
                :key="p.id"
                class="hv-recent-card"
                type="button"
                :aria-label="`打开项目：${p.title || '未命名项目'}`"
                @click="openProject(p)"
              >
                <span class="hv-recent-ico" style="grid-area: ico; background: linear-gradient(135deg, #f59e0b, #dc2626)" aria-hidden="true" v-html="dramaIcon"></span>
                <div class="hv-recent-meta" style="grid-area: meta">
                  <div class="title">{{ p.title || '未命名项目' }}</div>
                  <div class="app">短剧工坊 · 导演风格：{{ p.brief?.director_style || '按题材自动' }}</div>
                </div>
                <span class="time" style="grid-area: time">{{ timeAgo(p.updated) }}</span>
                <span class="go" style="grid-area: go" aria-hidden="true" v-html="arrowIcon"></span>
                <div class="hv-recent-stat" style="grid-area: stat">
                  <span class="step">{{ projStep(p) }}</span>
                  <div class="hv-progress" role="progressbar" aria-label="项目阶段进度" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="projPercent(p)">
                    <i :style="{ width: projPercent(p) + '%' }"></i>
                  </div>
                  <span class="pct">{{ projPercent(p) }}%</span>
                </div>
              </button>
            </template>

            <!-- 已登录但没有项目 -->
            <div v-else-if="isLoggedIn" class="hv-recent-empty">
              <b>还没有短剧项目</b>
              <p>从一句话故事开始，新建项目后这里会显示最近进度。</p>
              <button class="hv-btn hv-btn-primary" type="button" @click="router.push('/drama')">打开短剧工坊</button>
            </div>

            <!-- 未登录 -->
            <div v-else class="hv-recent-empty">
              <b>登录后查看进行中的项目</b>
              <p>登录账号后，这里会同步你在短剧工坊里的最近进度。</p>
              <router-link class="hv-btn hv-btn-primary" to="/login">去登录</router-link>
            </div>
          </div>
        </section>

        <!-- 全部应用 -->
        <section id="apps" class="hv-section hv-apps-col hv-reveal" style="--d: 150ms" aria-labelledby="hvAppsTitle">
          <div class="hv-section-head">
            <h2 id="hvAppsTitle">全部应用 <span class="hv-count">{{ appCount }}</span></h2>
          </div>

          <div class="hv-apps-grid" role="list">
            <template v-if="filteredApps.length">
              <button
                v-for="(a, i) in filteredApps"
                :key="a.id"
                class="hv-app-card"
                role="listitem"
                type="button"
                :style="{ '--tint': a.color, '--tint-grad': gradOf(a), animationDelay: `${i * 35}ms` }"
                :aria-label="`${a.name}，${a.available ? '可直接使用' : '筹备中'}，${appCardActionLabel(a)}。${a.description}`"
                @click="onAppCardClick(a)"
              >
                <span class="hv-ico" v-html="appIcon(a.id)"></span>
                <div class="hv-app-title">
                  <h3>{{ a.name }}</h3>
                </div>
                <p>{{ a.description }}</p>
                <div class="hv-app-tags">
                  <span v-for="t in a.tags.slice(0, 3)" :key="t" class="hv-tag">{{ t }}</span>
                </div>
                <span class="hv-app-foot">
                  <span class="live" :class="{ off: !a.available }"><i></i>{{ a.available ? '可使用' : '筹备中' }}</span>
                  <span class="hv-app-action">{{ appCardActionLabel(a) }} <span aria-hidden="true" v-html="arrowIcon"></span></span>
                </span>
              </button>
            </template>
            <div v-else class="hv-empty">
              没有找到与「<b>{{ searchQuery.trim() }}</b>」相关的应用<br />
              <button type="button" @click="searchQuery = ''">清空搜索</button>
            </div>
          </div>
        </section>
      </div>
      </div>

      <!-- 页脚 -->
      <footer class="hv-foot hv-reveal" style="--d: 240ms">
        <span>超导智联 · 统一智能工作台</span>
      </footer>
    </main>

    <!-- ================= 命令面板 ================= -->
    <Transition name="hv-fade">
      <div v-if="paletteOpen" class="hv-scrim" @click="closePalette"></div>
    </Transition>
    <Transition name="hv-pop">
      <div v-if="paletteOpen" class="hv-palette" role="dialog" aria-modal="true" aria-label="搜索与快速跳转">
        <div class="hv-palette-input">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
          <input
            ref="paletteInputEl"
            v-model="paletteQuery"
            type="text"
            placeholder="搜索应用、项目或操作…"
            aria-label="搜索应用、项目或操作"
            autocomplete="off"
            @keydown="onPaletteKeydown"
          />
          <button class="hv-palette-close" type="button" aria-label="关闭搜索" @click="closePalette">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
          <span class="hv-kbd hv-kbd-static" aria-hidden="true">Esc</span>
        </div>
        <div class="hv-palette-list" role="listbox" aria-label="搜索结果">
          <template v-if="paletteFlat.length">
            <template v-for="grp in paletteGroups" :key="grp.label">
              <div class="hv-palette-group">{{ grp.label }}</div>
              <button
                v-for="it in grp.items"
                :key="it.key"
                class="hv-palette-item"
                type="button"
                role="option"
                :aria-selected="it.idx === paletteIndex"
                @mouseenter="paletteIndex = it.idx ?? 0"
                @click="runPaletteItem(it)"
              >
                <span class="pico" :style="{ background: it.grad }" v-html="it.iconHtml"></span>
                <span class="ptxt">
                  <b>{{ it.name }}</b>
                  <small>{{ it.sub }}</small>
                </span>
              </button>
            </template>
          </template>
          <div v-else class="hv-palette-empty">
            没有找到「{{ paletteQuery.trim() }}」相关结果，试试「短剧」「模型」或「终端」
          </div>
        </div>
        <div class="hv-palette-foot">
          <span><kbd>↑</kbd> <kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 打开</span>
          <span><kbd>Esc</kbd> 关闭</span>
          <span class="right"><kbd>Ctrl</kbd> <kbd>K</kbd> 随时唤起</span>
        </div>
      </div>
    </Transition>

    <!-- ================= 应用详情 ================= -->
    <Transition name="hv-fade">
      <div v-if="detailApp" class="hv-scrim" @click="closeDetail"></div>
    </Transition>
    <Transition name="hv-pop">
      <div v-if="detailApp" class="hv-detail" role="dialog" aria-modal="true" aria-labelledby="hvDetailTitle">
        <div class="hv-detail-hd" :style="{ '--tint': detailApp.color, '--tint-grad': gradOf(detailApp) }">
          <span class="hv-ico hv-ico-lg" v-html="appIcon(detailApp.id)"></span>
          <div>
            <h3 id="hvDetailTitle">{{ detailApp.name }}</h3>
            <div class="en">{{ detailApp.subtitle }}</div>
          </div>
          <button class="hv-detail-close" type="button" aria-label="关闭详情" @click="closeDetail">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <div class="hv-detail-bd">
          <p>{{ detailApp.description }}</p>
          <div v-if="detailApp.tags.length" class="hv-app-tags">
            <span v-for="t in detailApp.tags" :key="t" class="hv-tag">{{ t }}</span>
          </div>
          <div class="hv-detail-meta">
            <div>
              <small>入口状态</small>
              <b :class="detailApp.available ? 'ok' : 'off'">{{ detailApp.available ? '可使用' : '筹备中' }}</b>
            </div>
            <div><small>入口类型</small><b>{{ detailEntryLabel(detailApp) }}</b></div>
            <div><small>访问权限</small><b>{{ detailAccessLabel(detailApp) }}</b></div>
          </div>
          <div class="hv-detail-foot">
            <button class="hv-btn hv-btn-ghost" type="button" @click="closeDetail">关闭</button>
            <button
              class="hv-btn hv-btn-primary"
              type="button"
              :disabled="!detailCanOpen"
              @click="openApp(detailApp)"
            >
              {{ detailActionLabel(detailApp) }}
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ================= Toast ================= -->
    <Transition name="hv-fade">
      <div v-if="toast.show" class="hv-toast" role="status" aria-live="polite">
        <i aria-hidden="true"></i><span>{{ toast.text }}</span>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { MagicStick, Setting, SwitchButton, User } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import NotificationBell from '@/components/NotificationBell.vue'
import { defaultServices, loadHomeServices, type HomeService } from '@/constants/services'
import { listDramaProjects, type DramaProjectSummary } from '@/api/drama'

const router = useRouter()
const authStore = useAuthStore()

/* ================= 身份 & 主题 ================= */
const isLoggedIn = computed(() => authStore.isLoggedIn)
const isAdmin = computed(() => authStore.user?.role === 'admin')
const user = computed(() => authStore.user)
const displayName = computed(() => user.value?.nickname || user.value?.username || '访客')
const avatarChar = computed(() => (displayName.value || '访').slice(0, 1))

type Theme = 'dark' | 'light'
const theme = ref<Theme>('dark')
try {
  const saved = localStorage.getItem('cdzl-home-theme')
  if (saved === 'light' || saved === 'dark') theme.value = saved
} catch {
  /* localStorage 不可用时忽略 */
}
const applyTheme = (t: Theme) => {
  theme.value = t
  try { localStorage.setItem('cdzl-home-theme', t) } catch { /* ignore */ }
}
const toggleTheme = () => applyTheme(theme.value === 'dark' ? 'light' : 'dark')

/* ================= 问候 & 日期 ================= */
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})
const dateText = (() => {
  const d = new Date()
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${week}`
})()

/* ================= 应用列表 ================= */
const apps = ref<HomeService[]>(defaultServices)
const availableAppsCount = computed(() => apps.value.filter((s) => s.available).length)
const refreshApps = async () => {
  const list = await loadHomeServices()
  if (list && list.length) apps.value = list
}

/* ================= 线性 SVG 图标 ================= */
const SVG_OPEN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
const SVG_OPEN_SM = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
const ICON_PATHS: Record<string, string> = {
  'drama-workshop': '<path d="M4 6h16v12H4z"/><path d="m4 6 2-2h12l2 2"/><path d="m8 10 3 2-3 2M14 14h3"/>',
  moshu: '<path d="M20 4c-6 0-11 4-11 10 0 2 1 4 2 6 6 0 9-6 9-16z"/><path d="M4 20c2-4 6-7 10-8"/>',
  'code-genie': '<path d="m8 8-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14"/>',
  'cloud-forge': '<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  'mirror-world': '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M10 7h4M10 11h4M10 15h4"/>',
  'voice-soul': '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
  'flow-market': '<path d="M4 18 9 11l4 3 7-9"/><path d="M15 5h5v5"/>',
  'meme-studio': '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 14c1.5 1.6 6.5 1.6 8 0"/><path d="M8.5 9.5h.01M15.5 9.5h.01"/>',
  webssh: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="m7 9 3 2-3 2M12 14h4"/>',
}
const FALLBACK_ICON = '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'
const appIcon = (id: string) => `${SVG_OPEN}${ICON_PATHS[id] || FALLBACK_ICON}</svg>`
const dramaIcon = `${SVG_OPEN_SM}${ICON_PATHS['drama-workshop']}</svg>`
const arrowIcon = `${SVG_OPEN_SM}<path d="M7 17 17 7M9 7h8v8"/>`
const gradOf = (s: HomeService) => `linear-gradient(135deg, ${s.color || '#8b5cf6'}, ${s.color2 || s.color || '#6d28d9'})`

/* ================= 搜索过滤 ================= */
const searchQuery = ref('')
const kw = computed(() => searchQuery.value.trim().toLowerCase())
const matches = (s: HomeService, k: string) =>
  !k || [s.id, s.name, s.subtitle, s.description, s.available ? '可用 可直接使用' : '筹备中 规划中', ...s.tags].some((t) => (t || '').toLowerCase().includes(k))
const filteredApps = computed(() => apps.value.filter((s) => matches(s, kw.value)))
const appCount = computed(() => filteredApps.value.length)
const onSearchEnter = () => openPalette(searchQuery.value.trim())

/* ================= 最近项目（短剧工坊） ================= */
const projects = ref<DramaProjectSummary[]>([])
const projectsLoading = ref(false)
const loadProjects = async () => {
  if (!authStore.isLoggedIn) {
    projects.value = []
    projectsLoading.value = false
    return
  }
  projectsLoading.value = true
  try {
    const res = await listDramaProjects()
    const list = (res?.projects || []).slice()
    list.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')))
    projects.value = list
  } catch {
    projects.value = []
  } finally {
    projectsLoading.value = false
  }
}
watch(isLoggedIn, (logged) => {
  if (logged) loadProjects()
  else {
    projects.value = []
    projectsLoading.value = false
  }
})

const recentProjects = computed(() => projects.value.slice(0, 3))
const filteredProjects = computed(() => {
  const k = kw.value
  const source = k ? projects.value : recentProjects.value
  return source.filter((p) => !k || String(p.title || '').toLowerCase().includes(k)).slice(0, 3)
})
const showRecentSection = computed(() => !kw.value || filteredProjects.value.length > 0)
const primaryProject = computed(() => projects.value[0] || null)
const projectSummaryText = computed(() => {
  if (!isLoggedIn.value) return '登录后同步你的项目'
  if (projectsLoading.value) return '正在同步项目…'
  return projects.value.length ? `${projects.value.length} 个短剧项目` : '暂无短剧项目'
})
const projStep = (p: DramaProjectSummary) => {
  const total = p.progress?.total || 0
  const passed = p.progress?.passed || 0
  const eps = p.episodes?.length || p.progress?.episodes || 0
  if (!total) return eps ? `${eps} 集` : '尚未开始'
  return `${eps} 集 · 已完成 ${passed}/${total} 阶段`
}
const projPercent = (p: DramaProjectSummary) => {
  const total = p.progress?.total || 0
  const passed = p.progress?.passed || 0
  return total ? Math.round((passed / total) * 100) : 0
}
const timeAgo = (iso?: string) => {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const diff = Date.now() - t
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} 天前`
  return new Date(t).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

const openProject = (p: DramaProjectSummary) => {
  router.push(`/drama/${encodeURIComponent(p.id)}`)
}
const onPrimaryAction = () => {
  if (!isLoggedIn.value) {
    router.push('/login')
    return
  }
  const p = primaryProject.value
  if (p) router.push(`/drama/${encodeURIComponent(p.id)}`)
  else router.push('/drama')
}

/* ================= 导航滚动 ================= */
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const scrollTop = () => {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

/* ================= Toast ================= */
const toast = ref({ show: false, text: '' })
let toastTimer: ReturnType<typeof setTimeout> | undefined
const showToast = (text: string) => {
  toast.value = { show: true, text }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value.show = false }, 2200)
}

/* ================= 详情弹窗 ================= */
const detailApp = ref<HomeService | null>(null)
const openDetail = (s: HomeService) => {
  detailApp.value = s
}
const closeDetail = () => { detailApp.value = null }
const appCardActionLabel = (s: HomeService) => {
  if (!s.available) return '查看详情'
  if (s.id === 'webssh' && !isAdmin.value) return '查看权限'
  return '打开应用'
}
const detailCanOpen = computed(() => {
  if (!detailApp.value?.available) return false
  return detailApp.value.id !== 'webssh' || isAdmin.value
})
const detailActionLabel = (s: HomeService) => {
  if (!s.available) return '暂未开放'
  if (s.id === 'webssh' && !isAdmin.value) return '仅管理员可用'
  return '打开应用'
}
const onAppCardClick = (s: HomeService) => {
  if (s.available && (s.id !== 'webssh' || isAdmin.value)) {
    openApp(s)
    return
  }
  openDetail(s)
}
const detailEntryLabel = (s: HomeService) => {
  if (s.id === 'drama-workshop' || s.id === 'webssh' || s.id === 'meme-studio') return '站内应用'
  if (s.id === 'moshu') return '外部链接'
  if (s.url) return '外部链接'
  return '详情页'
}
const detailAccessLabel = (s: HomeService) => {
  if (s.id === 'webssh') return isAdmin.value ? '管理员' : '需管理员'
  if (s.id === 'drama-workshop' || s.id === 'meme-studio') return '需登录'
  return '公开'
}
const openApp = (s: HomeService) => {
  // 占位应用（没有实际页面/入口）不假装能打开，明确告知未上线
  if (!s.available) {
    showToast(`「${s.name}」尚未上线`)
    return
  }
  detailApp.value = null
  if (s.id === 'drama-workshop') { router.push('/drama'); return }
  if (s.id === 'meme-studio') { router.push('/meme'); return }
  if (s.id === 'webssh') { router.push('/admin/terminal'); return }
  if (s.id === 'moshu') {
    showToast(`正在新标签页打开「${s.name}」…`)
    window.open('https://plotpilot.cdzl.cloud/', '_blank', 'noopener')
    return
  }
  if (s.url) {
    showToast(`正在新标签页打开「${s.name}」…`)
    window.open(s.url, '_blank', 'noopener')
    return
  }
  router.push(`/star/${encodeURIComponent(s.id)}`)
}

/* ================= 命令面板 ================= */
interface PaletteItem {
  kind: 'quick' | 'app' | 'project'
  key: string
  name: string
  sub: string
  iconHtml: string
  grad: string
  app?: HomeService
  project?: DramaProjectSummary
  run?: () => void
  idx?: number
}
interface PaletteGroup { label: string; items: PaletteItem[] }

const paletteOpen = ref(false)
const paletteQuery = ref('')
const paletteIndex = ref(0)
const paletteInputEl = ref<HTMLInputElement | null>(null)

const go = (path: string) => {
  paletteOpen.value = false
  router.push(path)
}
const quickActions = computed<PaletteItem[]>(() => {
  // 只保留应用卡片 / 顶部导航 / 账号菜单里没有的快捷操作，避免同一功能多入口
  const list: PaletteItem[] = []
  if (isAdmin.value) {
    list.push({
      kind: 'quick', key: 'q-models', name: '模型网关', sub: '模型、渠道与密钥管理',
      iconHtml: '◈', grad: 'linear-gradient(135deg,#22d3ee,#0891b2)',
      run: () => go('/admin/models'),
    })
  }
  list.push({
    kind: 'quick', key: 'q-theme', name: '切换明暗主题', sub: theme.value === 'dark' ? '当前：深色' : '当前：浅色',
    iconHtml: '◐', grad: 'linear-gradient(135deg,#a1a1aa,#71717a)',
    run: () => toggleTheme(),
  })
  return list
})
const paletteGroups = computed<PaletteGroup[]>(() => {
  const k = paletteQuery.value.trim().toLowerCase()
  const q = quickActions.value.filter((x) => !k || `${x.name} ${x.sub}`.toLowerCase().includes(k))
  const a: PaletteItem[] = apps.value.filter((s) => matches(s, k)).map((s) => ({
    kind: 'app', key: `a-${s.id}`, name: s.name, sub: s.subtitle,
    iconHtml: appIcon(s.id), grad: gradOf(s), app: s,
  }))
  // 项目分组：登录后把最近项目也纳入搜索，兑现「搜索项目」的文案承诺
  const pr: PaletteItem[] = isLoggedIn.value
    ? projects.value
        .filter((p) => !k || String(p.title || '').toLowerCase().includes(k))
        .slice(0, 6)
        .map((p) => ({
          kind: 'project', key: `p-${p.id}`, name: p.title || '未命名项目',
          sub: `短剧项目 · ${projStep(p)}`, iconHtml: '▶',
          grad: 'linear-gradient(135deg,#f59e0b,#dc2626)', project: p,
        }))
    : []
  let idx = 0
  const qItems = q.map((x) => ({ ...x, idx: idx++ }))
  const prItems = pr.map((x) => ({ ...x, idx: idx++ }))
  const aItems = a.map((x) => ({ ...x, idx: idx++ }))
  const groups: PaletteGroup[] = []
  if (qItems.length) groups.push({ label: '快捷操作', items: qItems })
  if (prItems.length) groups.push({ label: '项目', items: prItems })
  if (aItems.length) groups.push({ label: '应用', items: aItems })
  return groups
})
const paletteFlat = computed(() => paletteGroups.value.flatMap((g) => g.items))

watch(paletteQuery, () => { paletteIndex.value = 0 })

const openPalette = (query = '') => {
  paletteOpen.value = true
  paletteQuery.value = query
  paletteIndex.value = 0
  nextTick(() => paletteInputEl.value?.focus())
}
const closePalette = () => { paletteOpen.value = false }
const movePalette = (delta: number) => {
  const len = paletteFlat.value.length
  if (!len) return
  paletteIndex.value = (paletteIndex.value + delta + len) % len
  nextTick(() => {
    const el = document.querySelector('.hv-palette-item[aria-selected="true"]') as HTMLElement | null
    el?.scrollIntoView({ block: 'nearest' })
  })
}
const runPaletteItem = (it?: PaletteItem) => {
  if (!it) return
  closePalette()
  if (it.kind === 'quick') {
    it.run?.()
    return
  }
  if (it.kind === 'project' && it.project) {
    openProject(it.project)
    return
  }
  if (it.app) openDetail(it.app)
}
const onPaletteKeydown = (e: KeyboardEvent) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); movePalette(1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); movePalette(-1) }
  else if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(paletteFlat.value[paletteIndex.value]) }
  else if (e.key === 'Escape') { e.preventDefault(); closePalette() }
}

/* ================= 全局快捷键 ================= */
const onGlobalKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (paletteOpen.value) closePalette()
    else openPalette()
    return
  }
  if (e.key === 'Escape') {
    if (paletteOpen.value) closePalette()
    else if (detailApp.value) closeDetail()
  }
}

/* ================= 账号菜单（沿用原首页逻辑） ================= */
const AI_ASSISTANT_URL = 'https://agent.cdzl.cloud/'
const handleUserCommand = async (command: string) => {
  switch (command) {
    case 'logout':
      try {
        await ElMessageBox.confirm('确定要退出登录吗？', '提示', {
          confirmButtonText: '确定',
          cancelButtonText: '取消',
          type: 'warning',
        })
        authStore.logout()
        ElMessage.success('已退出登录')
      } catch {
        /* 取消退出 */
      }
      break
    case 'profile':
      router.push('/profile')
      break
    case 'settings':
      router.push('/admin/center')
      break
    case 'ai-assistant': {
      if (user.value?.role !== 'admin') {
        ElMessage.error('仅管理员可访问 AI 助手')
        return
      }
      window.open(AI_ASSISTANT_URL, '_blank', 'noopener')
      break
    }
  }
}

/* ================= 生命周期 ================= */
onMounted(() => {
  refreshApps()
  loadProjects()
  window.addEventListener('keydown', onGlobalKeydown)
})
onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
  window.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<style scoped>
.home-v2 {
  --hv-bg: #060812;
  --hv-surface-solid: #101527;
  --hv-surface: rgba(255, 255, 255, 0.038);
  --hv-surface-2: rgba(255, 255, 255, 0.065);
  --hv-border: rgba(255, 255, 255, 0.085);
  --hv-border-strong: rgba(255, 255, 255, 0.16);
  --hv-t1: #f2f4fb;
  --hv-t2: #a9b1c9;
  --hv-t3: #717b96;
  --hv-accent: #9b7bf7;
  --hv-accent-2: #22d3ee;
  --hv-ok: #34d399;
  --hv-hero-glow-a: rgba(124, 58, 237, 0.22);
  --hv-hero-glow-b: rgba(34, 211, 238, 0.14);
  --hv-shadow-1: 0 1px 2px rgba(0, 0, 0, 0.3), 0 12px 32px -18px rgba(0, 0, 0, 0.7);
  --hv-shadow-2: 0 2px 6px rgba(0, 0, 0, 0.35), 0 26px 54px -24px rgba(0, 0, 0, 0.85);
  --hv-topbar-bg: rgba(6, 8, 18, 0.66);
  --hv-card-bg: rgba(255, 255, 255, 0.032);
  --hv-card-bg-hover: rgba(255, 255, 255, 0.062);
  --hv-scrim: rgba(3, 5, 12, 0.68);
  --hv-ring: 0 0 0 2px var(--hv-bg), 0 0 0 4px var(--hv-accent);
  --hv-font: "Inter", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif;
  --hv-mono: ui-monospace, "SFMono-Regular", "JetBrains Mono", Consolas, monospace;
  --hv-ease: cubic-bezier(0.16, 1, 0.3, 1);

  --hv-max: 1640px;
  position: relative;
  min-height: 100vh;
  background: var(--hv-bg);
  color: var(--hv-t1);
  font-family: var(--hv-font);
  line-height: 1.6;
  overflow-x: hidden;
  transition: background 0.24s ease, color 0.24s ease;
}

.home-v2[data-theme="light"] {
  --hv-bg: #f4f6fb;
  --hv-surface-solid: #ffffff;
  --hv-surface: #ffffff;
  --hv-surface-2: #f2f5fb;
  --hv-border: rgba(15, 23, 42, 0.09);
  --hv-border-strong: rgba(15, 23, 42, 0.18);
  --hv-t1: #0f172a;
  --hv-t2: #475569;
  --hv-t3: #8a94a8;
  --hv-accent: #6d28d9;
  --hv-accent-2: #0891b2;
  --hv-hero-glow-a: rgba(124, 58, 237, 0.13);
  --hv-hero-glow-b: rgba(8, 145, 178, 0.1);
  --hv-shadow-1: 0 1px 2px rgba(15, 23, 42, 0.05), 0 10px 26px -16px rgba(15, 23, 42, 0.22);
  --hv-shadow-2: 0 2px 6px rgba(15, 23, 42, 0.06), 0 24px 48px -22px rgba(15, 23, 42, 0.28);
  --hv-topbar-bg: rgba(244, 246, 251, 0.78);
  --hv-card-bg: #ffffff;
  --hv-card-bg-hover: #ffffff;
  --hv-scrim: rgba(15, 23, 42, 0.42);
  --hv-ring: 0 0 0 2px var(--hv-bg), 0 0 0 4px var(--hv-accent);
}

.home-v2 *,
.home-v2 *::before,
.home-v2 *::after { box-sizing: border-box; }

.home-v2 :focus-visible {
  outline: none;
  box-shadow: var(--hv-ring);
  border-radius: 8px;
}

/* ---------- 背景层 ---------- */
.hv-backdrop {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}
.hv-backdrop::before,
.hv-backdrop::after {
  content: "";
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
}
.hv-backdrop::before {
  width: 760px;
  height: 760px;
  top: -300px;
  left: 50%;
  transform: translateX(-68%);
  background: radial-gradient(circle, var(--hv-hero-glow-a) 0%, transparent 68%);
}
.hv-backdrop::after {
  width: 640px;
  height: 640px;
  top: -180px;
  right: -180px;
  background: radial-gradient(circle, var(--hv-hero-glow-b) 0%, transparent 70%);
}

/* ---------- 顶栏 ---------- */
.hv-topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--hv-topbar-bg);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  border-bottom: 1px solid var(--hv-border);
}
.hv-topbar-inner {
  max-width: var(--hv-max);
  margin: 0 auto;
  height: 60px;
  padding: 0 clamp(16px, 2.4vw, 44px);
  display: flex;
  align-items: center;
  gap: 14px;
}
.hv-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: none;
  border-radius: 12px;
  padding: 4px 6px 4px 4px;
  color: inherit;
  text-decoration: none;
}
.hv-brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  flex: none;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #8b5cf6 0%, #22d3ee 100%);
  box-shadow: 0 6px 18px -8px rgba(124, 58, 237, 0.85);
  color: #fff;
}
.hv-brand-text { display: flex; flex-direction: column; line-height: 1.15; }
.hv-brand-name { font-size: 15px; font-weight: 700; letter-spacing: 0.02em; }
.hv-brand-en { font-size: 9px; letter-spacing: 0.18em; color: var(--hv-t3); font-weight: 600; }

.hv-topnav { display: flex; align-items: center; gap: 2px; margin-left: 6px; }
.hv-nav-link {
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 13px;
  color: var(--hv-t2);
  text-decoration: none;
  transition: color 0.14s, background 0.14s;
  white-space: nowrap;
  cursor: pointer;
}
.hv-nav-link:hover { color: var(--hv-t1); background: var(--hv-surface-2); }
.hv-nav-link[aria-current="page"] { color: var(--hv-t1); background: var(--hv-surface-2); font-weight: 600; }

.hv-topbar-spacer { flex: 1; }

.hv-search { position: relative; width: min(360px, 34vw); flex: 0 1 360px; }
.hv-search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--hv-t3);
  pointer-events: none;
  display: grid;
}
.hv-search input {
  width: 100%;
  height: 38px;
  padding: 0 58px 0 36px;
  border-radius: 999px;
  border: 1px solid var(--hv-border);
  background: var(--hv-surface);
  color: var(--hv-t1);
  font-family: inherit;
  font-size: 13px;
  transition: border-color 0.14s, background 0.14s, box-shadow 0.14s;
}
.hv-search input::placeholder { color: var(--hv-t3); }
.hv-search input:hover { border-color: var(--hv-border-strong); }
.hv-search input:focus {
  outline: none;
  border-color: var(--hv-accent);
  background: var(--hv-surface-2);
  box-shadow: 0 0 0 3px rgba(155, 123, 247, 0.18);
}
.hv-kbd {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 24px;
  padding: 0 7px;
  border-radius: 7px;
  border: 1px solid var(--hv-border);
  background: var(--hv-surface-2);
  color: var(--hv-t3);
  font-family: var(--hv-mono);
  font-size: 11px;
  pointer-events: none;
}
.hv-kbd-static { position: static; transform: none; }

.hv-icon-btn {
  position: relative;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  background: transparent;
  color: var(--hv-t2);
  cursor: pointer;
  transition: background 0.14s, color 0.14s, border-color 0.14s;
}
.hv-icon-btn:hover { background: var(--hv-surface-2); color: var(--hv-t1); border-color: var(--hv-border); }
.hv-mobile-search { display: none; }

.hv-user-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 3px 12px 3px 3px;
  border-radius: 999px;
  border: 1px solid var(--hv-border);
  background: var(--hv-surface);
  color: var(--hv-t1);
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s;
  font-family: inherit;
}
.hv-user-btn:hover { border-color: var(--hv-border-strong); background: var(--hv-surface-2); }
.hv-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #8b5cf6, #22d3ee);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}
.hv-uname { font-size: 13px; font-weight: 600; max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.hv-login-btn {
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 16px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  text-decoration: none;
  background: linear-gradient(135deg, #7c3aed, #5b6cf0 55%, #0891b2);
  box-shadow: 0 10px 24px -12px rgba(124, 58, 237, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  transition: transform 0.14s var(--hv-ease), box-shadow 0.14s;
  white-space: nowrap;
}
.hv-login-btn:hover { transform: translateY(-1px); }

/* ---------- 页面容器 ---------- */
.hv-page {
  position: relative;
  z-index: 1;
  max-width: var(--hv-max);
  margin: 0 auto;
  padding: 0 clamp(16px, 2.4vw, 44px) clamp(12px, 2vh, 20px);
  /* 一屏布局：内容自顶向下排布，页脚贴底，视口内无需滚动；
     60px 顶栏 + 1px 底边线 = 61px，减 61 避免整页多出 1px 触发滚动条 */
  min-height: calc(100vh - 61px);
  display: flex;
  flex-direction: column;
}
.hv-page-body { display: flex; flex-direction: column; gap: clamp(16px, 2.2vh, 24px); padding-bottom: 14px; }

/* ---------- Hero ---------- */
.hv-hero {
  position: relative;
  overflow: hidden;
  padding: clamp(20px, 3vh, 30px) clamp(20px, 3vw, 34px);
  border: 1px solid var(--hv-border);
  border-radius: 22px;
  background:
    radial-gradient(480px 210px at 4% 0%, var(--hv-hero-glow-a), transparent 72%),
    radial-gradient(340px 190px at 96% 0%, var(--hv-hero-glow-b), transparent 72%),
    var(--hv-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}
.hv-hero::after {
  content: "";
  position: absolute;
  top: -118px;
  right: 17%;
  width: 250px;
  height: 250px;
  border: 1px solid rgba(155, 123, 247, 0.16);
  border-radius: 50%;
  box-shadow: 0 0 0 24px rgba(155, 123, 247, 0.025), 0 0 0 48px rgba(34, 211, 238, 0.018);
  pointer-events: none;
}
.hv-hero-copy,
.hv-hero-aside { position: relative; z-index: 1; }
.hv-hero-copy { min-width: 0; }
.hv-hero-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--hv-t3);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.hv-hero-kicker i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--hv-accent-2);
  box-shadow: 0 0 10px rgba(34, 211, 238, 0.75);
}
.hv-hero h1 {
  margin: 0;
  font-size: clamp(24px, 2.6vw, 32px);
  font-weight: 750;
  letter-spacing: 0.01em;
  line-height: 1.2;
}
.hv-hero h1 .hi {
  background: linear-gradient(135deg, #8b5cf6 0%, #22d3ee 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.hv-hero-sub {
  margin: 6px 0 0;
  font-size: 13.5px;
  color: var(--hv-t2);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.hv-hero-sub .sep { width: 3px; height: 3px; border-radius: 50%; background: var(--hv-t3); }
.hv-hero-aside { display: flex; align-items: center; gap: 12px; flex: none; }
.hv-hero-availability {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 7px 13px;
  border: 1px solid var(--hv-border);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.035);
}
.hv-hero-live-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--hv-ok);
  box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.12);
}
.hv-hero-availability b { display: block; color: var(--hv-t1); font-size: 16px; line-height: 1.2; }
.hv-hero-availability small { display: block; color: var(--hv-t3); font-size: 10px; line-height: 1.25; white-space: nowrap; }
.hv-hero-cta { min-height: 46px; padding: 0 18px; }

.hv-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 0.14s var(--hv-ease), box-shadow 0.14s, background 0.14s, border-color 0.14s;
}
.hv-btn:active { transform: translateY(1px); }
.hv-btn-primary {
  color: #fff;
  background: linear-gradient(135deg, #7c3aed, #5b6cf0 55%, #0891b2);
  box-shadow: 0 10px 24px -12px rgba(124, 58, 237, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.22);
}
.hv-btn-primary:hover { box-shadow: 0 14px 30px -12px rgba(124, 58, 237, 1), inset 0 1px 0 rgba(255, 255, 255, 0.28); transform: translateY(-1px); }
.hv-btn-ghost {
  color: var(--hv-t1);
  background: var(--hv-surface);
  border-color: var(--hv-border);
}
.hv-btn-ghost:hover { background: var(--hv-surface-2); border-color: var(--hv-border-strong); }

/* ---------- 分区标题 / 主区（上下堆叠：继续工作条带 + 应用网格） ---------- */
.hv-main { display: flex; flex-direction: column; gap: clamp(16px, 2.2vh, 24px); }
.hv-section { margin-top: 0; scroll-margin-top: 76px; }
.hv-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.hv-section-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.01em;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.hv-count {
  font-size: 11px;
  font-weight: 600;
  color: var(--hv-t3);
  background: var(--hv-surface-2);
  border: 1px solid var(--hv-border);
  padding: 1px 8px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
.hv-more {
  font-size: 12px;
  color: var(--hv-t2);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 8px;
  background: none;
  border: none;
  cursor: pointer;
  font-family: inherit;
}
.hv-more:hover { color: var(--hv-accent); background: var(--hv-surface); }

/* ---------- 最近项目（横向条带：1 个项目时整行铺满，多项目自动分列） ---------- */
.hv-recent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 10px;
}
.hv-recent-card {
  position: relative;
  overflow: hidden;
  text-align: left;
  width: 100%;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--hv-border);
  background: var(--hv-card-bg);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  grid-template-areas:
    "ico meta time go"
    "stat stat stat stat";
  align-items: center;
  column-gap: 10px;
  row-gap: 9px;
  font-family: inherit;
  color: var(--hv-t1);
  cursor: pointer;
  transition: transform 0.24s var(--hv-ease), border-color 0.14s, background 0.14s, box-shadow 0.24s;
}
.hv-recent-card::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(360px 120px at 100% 0%, rgba(155, 123, 247, 0.12), transparent 70%);
  opacity: 0;
  transition: opacity 0.24s;
}
.hv-recent-card:hover {
  transform: translateY(-2px);
  border-color: var(--hv-border-strong);
  background: var(--hv-card-bg-hover);
  box-shadow: var(--hv-shadow-1);
}
.hv-recent-card:hover::after { opacity: 1; }
.hv-recent-ico {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  flex: none;
  display: grid;
  place-items: center;
  color: #fff;
}
.hv-recent-meta { min-width: 0; }
.hv-recent-meta .title {
  font-size: 14px;
  font-weight: 650;
  color: var(--hv-t1);
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hv-recent-meta .app {
  font-size: 11px;
  color: var(--hv-t3);
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hv-recent-card .time {
  color: var(--hv-t3);
  font-size: 11px;
  white-space: nowrap;
}
.hv-recent-card .go {
  display: grid;
  color: var(--hv-t3);
  transition: color 0.14s, transform 0.14s;
}
.hv-recent-card:hover .go { color: var(--hv-accent); transform: translateX(2px); }
.hv-recent-stat {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--hv-t2);
  min-width: 0;
}
.hv-recent-stat .step {
  flex: none;
  max-width: 46%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hv-recent-stat .pct {
  flex: none;
  width: 34px;
  text-align: right;
  color: var(--hv-t3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.hv-progress {
  flex: 1;
  min-width: 40px;
  height: 5px;
  border-radius: 999px;
  background: var(--hv-surface-2);
  overflow: hidden;
}
.hv-progress > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(135deg, #8b5cf6 0%, #22d3ee 100%);
}
.hv-recent-empty {
  border: 1px dashed var(--hv-border-strong);
  border-radius: 16px;
  background: var(--hv-surface);
  padding: 20px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
}
.hv-recent-empty b { font-size: 14px; }
.hv-recent-empty p { margin: 0 0 4px; font-size: 12.5px; color: var(--hv-t2); }

/* 骨架屏 */
.hv-skeleton { cursor: default; pointer-events: none; }
.hv-skeleton::after { display: none; }
.sk {
  display: block;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--hv-surface) 25%, var(--hv-surface-2) 37%, var(--hv-surface) 63%);
  background-size: 400% 100%;
  animation: hvShimmer 1.4s ease infinite;
}
.sk-ico { width: 32px; height: 32px; border-radius: 10px; flex: none; }
.sk-line { height: 11px; margin: 4px 0; }
.sk-bar { height: 5px; border-radius: 999px; margin: 2px 0; }
.w40 { width: 40%; }
.w50 { width: 50%; }
.w60 { width: 60%; }
.w70 { width: 70%; }
@keyframes hvShimmer {
  0% { background-position: 100% 50%; }
  100% { background-position: 0 50%; }
}

/* ---------- 应用网格（右侧主区，4 列 × 2 行恰好排满 8 个应用） ---------- */
.hv-apps-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.hv-app-card {
  position: relative;
  overflow: hidden;
  text-align: left;
  width: 100%;
  padding: 12px 13px;
  border-radius: 15px;
  border: 1px solid var(--hv-border);
  background: var(--hv-card-bg);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas:
    "ico title"
    "desc desc"
    "tags tags"
    "foot foot";
  align-items: center;
  align-content: space-between;
  column-gap: 9px;
  row-gap: 9px;
  min-height: clamp(150px, 22vh, 220px);
  font-family: inherit;
  color: var(--hv-t1);
  cursor: pointer;
  animation: hvRise 0.45s var(--hv-ease) both;
  transition: transform 0.24s var(--hv-ease), border-color 0.14s, background 0.14s, box-shadow 0.24s;
}
.hv-app-card::before {
  content: "";
  position: absolute;
  top: -70px;
  right: -70px;
  width: 150px;
  height: 150px;
  border-radius: 50%;
  background: var(--tint, #8b5cf6);
  filter: blur(48px);
  opacity: 0.14;
  transition: opacity 0.24s;
  pointer-events: none;
}
.hv-app-card:hover {
  transform: translateY(-2px);
  border-color: var(--hv-border-strong);
  background: var(--hv-card-bg-hover);
  box-shadow: var(--hv-shadow-1);
}
.hv-app-card:hover::before { opacity: 0.26; }
.hv-ico {
  grid-area: ico;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  flex: none;
  display: grid;
  place-items: center;
  color: #fff;
  background: var(--tint-grad, linear-gradient(135deg, #8b5cf6, #6d28d9));
  box-shadow: 0 8px 18px -10px var(--tint, #8b5cf6), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.hv-app-title { grid-area: title; min-width: 0; }
.hv-app-card h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 680;
  letter-spacing: 0.01em;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hv-app-card p {
  grid-area: desc;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--hv-t2);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.hv-app-tags {
  grid-area: tags;
  display: flex;
  gap: 5px;
  flex-wrap: nowrap;
  overflow: hidden;
  min-width: 0;
}
.hv-tag {
  font-size: 10.5px;
  color: var(--hv-t2);
  background: var(--hv-surface-2);
  border: 1px solid var(--hv-border);
  border-radius: 999px;
  padding: 1px 7px;
  white-space: nowrap;
  flex: none;
}
.hv-app-foot {
  grid-area: foot;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.hv-app-card .live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: var(--hv-ok);
  font-weight: 600;
  white-space: nowrap;
}
.hv-app-card .live i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--hv-ok);
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.16);
}
/* 筹备中的入口使用灰色状态，不与可直接打开的应用混淆 */
.hv-app-card .live.off {
  color: var(--hv-t3);
  font-weight: 500;
}
.hv-app-card .live.off i {
  background: var(--hv-t3);
  box-shadow: none;
  opacity: 0.75;
}
.hv-app-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--hv-accent);
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
  transition: gap 0.14s, color 0.14s;
}
.hv-app-action > span { display: grid; }
.hv-app-card:hover .hv-app-action,
.hv-app-card:focus-visible .hv-app-action { gap: 7px; color: var(--hv-accent-2); }
.hv-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.hv-empty {
  grid-column: 1 / -1;
  padding: 42px 20px;
  text-align: center;
  border: 1px dashed var(--hv-border-strong);
  border-radius: 16px;
  color: var(--hv-t2);
  font-size: 13px;
  background: var(--hv-surface);
}
.hv-empty b { color: var(--hv-t1); }
.hv-empty button {
  margin-top: 10px;
  border: 1px solid var(--hv-border);
  background: var(--hv-surface-2);
  color: var(--hv-t1);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}
.hv-empty button:hover { border-color: var(--hv-accent); color: var(--hv-accent); }

/* ---------- 页脚 ---------- */
.hv-foot {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--hv-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--hv-t3);
}

/* ---------- 遮罩 / 命令面板 / 详情 ---------- */
.hv-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: var(--hv-scrim);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
.hv-palette {
  position: fixed;
  z-index: 61;
  top: 14vh;
  left: 50%;
  transform: translateX(-50%);
  width: min(640px, calc(100vw - 32px));
  border-radius: 22px;
  border: 1px solid var(--hv-border-strong);
  background: var(--hv-surface-solid);
  box-shadow: var(--hv-shadow-2);
  overflow: hidden;
}
.hv-palette-input {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--hv-border);
  color: var(--hv-t3);
}
.hv-palette-input input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-family: inherit;
  font-size: 15px;
  color: var(--hv-t1);
  min-width: 0;
}
.hv-palette-input input::placeholder { color: var(--hv-t3); }
.hv-palette-close {
  flex: none;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--hv-t3);
  cursor: pointer;
}
.hv-palette-close:hover { background: var(--hv-surface-2); color: var(--hv-t1); }
.hv-palette-list { max-height: min(52vh, 420px); overflow-y: auto; padding: 8px; }
.hv-palette-group {
  font-size: 10.5px;
  letter-spacing: 0.08em;
  color: var(--hv-t3);
  padding: 8px 10px 4px;
  text-transform: uppercase;
}
.hv-palette-item {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 12px;
  border: none;
  background: transparent;
  text-align: left;
  color: var(--hv-t1);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
}
.hv-palette-item[aria-selected="true"],
.hv-palette-item:hover { background: var(--hv-surface-2); }
.hv-palette-item .pico {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  flex: none;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 14px;
  line-height: 1;
}
.hv-palette-item .ptxt { flex: 1; min-width: 0; }
.hv-palette-item .ptxt b { display: block; font-size: 13px; font-weight: 600; }
.hv-palette-item .ptxt small {
  display: block;
  font-size: 11px;
  color: var(--hv-t3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hv-palette-empty { padding: 26px 12px; text-align: center; color: var(--hv-t3); font-size: 12.5px; }
.hv-palette-foot {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 16px;
  border-top: 1px solid var(--hv-border);
  font-size: 11px;
  color: var(--hv-t3);
  flex-wrap: wrap;
}
.hv-palette-foot .right { margin-left: auto; }
.hv-palette-foot kbd {
  font-family: var(--hv-mono);
  font-size: 10px;
  border: 1px solid var(--hv-border);
  border-radius: 5px;
  padding: 1px 5px;
  background: var(--hv-surface-2);
  color: var(--hv-t2);
}

.hv-detail {
  position: fixed;
  z-index: 61;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(520px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  border-radius: 22px;
  border: 1px solid var(--hv-border-strong);
  background: var(--hv-surface-solid);
  box-shadow: var(--hv-shadow-2);
}
.hv-detail-hd {
  position: relative;
  padding: 24px 24px 18px;
  display: flex;
  gap: 14px;
  align-items: flex-start;
  background:
    radial-gradient(420px 160px at 0% 0%, rgba(155, 123, 247, 0.22), transparent 70%),
    radial-gradient(320px 140px at 100% 0%, rgba(34, 211, 238, 0.12), transparent 70%);
}
.hv-ico-lg {
  width: 52px;
  height: 52px;
  border-radius: 15px;
  display: grid;
  place-items: center;
  color: #fff;
  background: var(--tint-grad, linear-gradient(135deg, #8b5cf6, #6d28d9));
  box-shadow: 0 12px 26px -12px var(--tint, #8b5cf6), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}
.hv-detail-hd h3 { margin: 0 0 2px; font-size: 18px; font-weight: 700; }
.hv-detail-hd .en { font-size: 11.5px; color: var(--hv-t3); }
.hv-detail-close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--hv-t2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.hv-detail-close:hover { background: var(--hv-surface-2); color: var(--hv-t1); }
.hv-detail-bd { padding: 4px 24px 22px; }
.hv-detail-bd > p { margin: 0 0 14px; font-size: 13px; line-height: 1.75; color: var(--hv-t2); }
.hv-detail-bd .hv-app-tags { margin-bottom: 18px; }
.hv-detail-meta {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 20px;
}
.hv-detail-meta div {
  border: 1px solid var(--hv-border);
  border-radius: 12px;
  background: var(--hv-surface);
  padding: 10px 12px;
}
.hv-detail-meta small { display: block; font-size: 10.5px; color: var(--hv-t3); }
.hv-detail-meta b { font-size: 12.5px; font-weight: 600; }
.hv-detail-meta b.ok { color: var(--hv-ok); }
.hv-detail-meta b.off { color: var(--hv-t3); }
.hv-detail-foot { display: flex; justify-content: flex-end; gap: 8px; }

/* ---------- Toast ---------- */
.hv-toast {
  position: fixed;
  z-index: 80;
  left: 50%;
  bottom: 28px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 999px;
  background: var(--hv-surface-solid);
  border: 1px solid var(--hv-border-strong);
  box-shadow: var(--hv-shadow-2);
  font-size: 12.5px;
  color: var(--hv-t1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: calc(100vw - 32px);
}
.hv-toast i { width: 7px; height: 7px; border-radius: 50%; background: var(--hv-accent-2); flex: none; }

/* ---------- 过渡 & 入场 ---------- */
.hv-fade-enter-active,
.hv-fade-leave-active { transition: opacity 0.22s ease; }
.hv-fade-enter-from,
.hv-fade-leave-to { opacity: 0; }

.hv-pop-enter-active { transition: opacity 0.24s var(--hv-ease), transform 0.24s var(--hv-ease); }
.hv-pop-leave-active { transition: opacity 0.16s ease, transform 0.16s ease; }
.hv-pop-enter-from,
.hv-pop-leave-to { opacity: 0; transform: translateX(-50%) translateY(-8px) scale(0.985); }
.hv-detail.hv-pop-enter-from,
.hv-detail.hv-pop-leave-to { transform: translate(-50%, -48%) scale(0.985); }
.hv-toast.hv-pop-enter-from,
.hv-toast.hv-pop-leave-to { transform: translateX(-50%) translateY(12px); }

.hv-reveal { opacity: 0; transform: translateY(10px); animation: hvRise 0.55s var(--hv-ease) forwards; animation-delay: var(--d, 0ms); }
@keyframes hvRise { to { opacity: 1; transform: translateY(0); } }

/* ---------- 响应式 ---------- */
@media (max-width: 1080px) {
  .hv-topnav { display: none; }
  /* 注：此区间搜索框仍显示，移动端搜索按钮只在 ≤720 出现，避免两个搜索入口并存 */
}
@media (max-width: 900px) {
  .hv-hero { align-items: flex-start; flex-direction: column; gap: 16px; }
  .hv-hero-aside { width: 100%; justify-content: space-between; }
  /* 768~900 的平板竖屏：4 列会把标题/简介挤到截断，改 2 列保证可读 */
  .hv-apps-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hv-app-card { min-height: 0; }
}
@media (max-width: 720px) {
  .hv-topbar-inner { padding: 0 16px; gap: 10px; }
  .hv-page { padding: 0 16px 32px; }
  .hv-search { display: none; }
  .hv-mobile-search { display: grid; }
  .hv-hero { padding: 18px 16px; }
  .hv-hero-sub { gap: 10px; row-gap: 4px; }
  .hv-hero-sub .sep { display: none; }
  .hv-uname { display: none; }
  .hv-user-btn { padding: 3px; gap: 4px; }
  .hv-brand-en { display: none; }
  .hv-recent-grid { grid-template-columns: 1fr; }
  .hv-recent-stat .step { max-width: 62%; }
  .hv-apps-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .hv-app-card { padding: 11px 12px; }
  .hv-btn { height: 42px; }
  .hv-icon-btn { width: 42px; height: 42px; }
  .hv-detail-meta { grid-template-columns: 1fr; }
  .hv-palette-foot .right { display: none; }
}
@media (max-width: 460px) {
  .hv-apps-grid { grid-template-columns: 1fr; }
  .hv-hero-sub { font-size: 13px; }
}
/* 极窄屏（≤380）：顶栏只留 Logo 图标，避免搜索/通知/主题/头像一行放不下溢出 */
@media (max-width: 380px) {
  .hv-brand-text { display: none; }
  .hv-topbar-inner { gap: 6px; }
}
@media (prefers-reduced-motion: reduce) {
  .home-v2 *,
  .home-v2 *::before,
  .home-v2 *::after {
    animation-duration: 0.001ms !important;
    transition-duration: 0.001ms !important;
  }
  .hv-reveal { opacity: 1; transform: none; }
}
</style>

<!-- 用户下拉菜单（teleport 到 body，不能用 scoped；亮色主题单独覆盖全局暗色样式） -->
<style lang="scss">
.hv-user-menu-light.el-dropdown__popper {
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.1) !important;
  box-shadow: 0 18px 42px -18px rgba(15, 23, 42, 0.28) !important;
}
.hv-user-menu-light.el-dropdown__popper .el-popper__arrow::before {
  background: #ffffff !important;
  border-color: rgba(15, 23, 42, 0.1) !important;
}
.hv-user-menu-light.el-dropdown__popper .el-dropdown-menu {
  background: #ffffff !important;
  border: none !important;
}
.hv-user-menu-light.el-dropdown__popper .el-dropdown-menu__item {
  color: #334155 !important;
}
.hv-user-menu-light.el-dropdown__popper .el-dropdown-menu__item:hover {
  background: rgba(109, 40, 217, 0.08) !important;
  color: #5b21b6 !important;
}
.hv-user-menu-light.el-dropdown__popper .el-dropdown-menu__item--divided {
  border-top-color: rgba(15, 23, 42, 0.08) !important;
}
</style>
