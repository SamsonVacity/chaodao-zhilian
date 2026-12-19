<!--
  首页 v3 — 超导智联统一工作台
  2026-12-19 全面改版：
  - 两栏英雄式布局：左 Hero（问候+摘要+CTA）/ 右 Bento 应用网格
  - Bento Grid：大小不均，视觉层次分明
  - 命令面板（Ctrl+K）统一搜索入口
  - 应用详情 Sheet（右侧滑出）代替居中弹窗
  - 系统脉搏动态数字
  - 字体：Inter + Noto Sans SC（已在 index.html 加载）
  - 单一紫→青渐变主轴，不再多色竞争
-->
<template>
  <div class="hv" :data-theme="theme">

    <!-- ===== 顶栏 ===== -->
    <header class="hv-bar" :inert="overlayOpen">
      <div class="hv-bar-inner">
        <!-- 品牌 -->
        <a class="hv-brand" href="/" aria-label="超导智联首页" @click.prevent="scrollTop">
          <span class="hv-brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>
              <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(28 12 12)"/>
              <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(-52 12 12)"/>
            </svg>
          </span>
          <span class="hv-brand-name">超导智联</span>
        </a>

        <!-- 导航 -->
        <nav class="hv-nav" aria-label="主导航">
          <router-link class="hv-nav-item" to="/drama">短剧工坊</router-link>
          <router-link v-if="isAdmin" class="hv-nav-item" to="/admin/center">控制台</router-link>
        </nav>

        <span class="hv-bar-flex"></span>

        <!-- 搜索触发（统一命令面板，不再有独立输入框） -->
        <button class="hv-search-trigger" type="button" @click="openPalette()" aria-label="搜索（Ctrl+K）">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>
          <span>搜索应用或项目</span>
          <kbd aria-hidden="true">⌃K</kbd>
        </button>

        <!-- 通知 -->
        <NotificationBell v-if="isLoggedIn" :theme="theme" />

        <!-- 明暗切换 -->
        <button class="hv-icon-btn" type="button" :aria-label="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'" @click="toggleTheme">
          <svg v-if="theme === 'dark'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
          <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
        </button>

        <!-- 用户 -->
        <el-dropdown v-if="isLoggedIn" trigger="click" @command="handleUserCommand"
          :popper-class="theme === 'light' ? 'hv-user-menu hv-user-menu-light' : 'hv-user-menu'">
          <button class="hv-user-pill" type="button">
            <span class="hv-avatar" aria-hidden="true">{{ avatarChar }}</span>
            <span class="hv-uname">{{ displayName }}</span>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="isAdmin" command="ai-assistant">
                <el-icon><MagicStick/></el-icon>Hermes
              </el-dropdown-item>
              <el-dropdown-item command="profile"><el-icon><User/></el-icon>个人中心</el-dropdown-item>
              <el-dropdown-item v-if="isAdmin" command="settings"><el-icon><Setting/></el-icon>管理后台</el-dropdown-item>
              <el-dropdown-item divided command="logout"><el-icon><SwitchButton/></el-icon>退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <router-link v-else class="hv-login-btn" to="/login">登录</router-link>
      </div>
    </header>

    <!-- ===== 主内容 ===== -->
    <main class="hv-main" :inert="overlayOpen">

      <!-- ——— 两栏英雄区 ——— -->
      <section class="hv-hero-wrap" aria-label="工作台概览">

        <!-- 左：Hero -->
        <div class="hv-hero">
          <div class="hv-hero-eyebrow">
            <span class="hv-pulse-dot" aria-hidden="true"></span>
            <span>超导智联 · 统一工作台</span>
          </div>
          <h1 class="hv-hero-title">
            {{ greeting }}，<span class="hv-hi" :title="displayName">{{ displayName }}</span>
          </h1>
          <p class="hv-hero-meta">
            <span>{{ dateText }}</span>
            <span class="hv-dot" aria-hidden="true"></span>
            <span>{{ projectSummaryText }}</span>
          </p>

          <!-- 最近项目 -->
          <div class="hv-recents" aria-label="最近项目">
            <template v-if="isLoggedIn && projectsLoading">
              <div v-for="n in 2" :key="n" class="hv-recent-sk" aria-hidden="true">
                <span class="sk sk-ico"></span>
                <span class="sk sk-line" style="width: 55%"></span>
                <span class="sk sk-line" style="width: 30%"></span>
              </div>
            </template>
            <div v-else-if="isLoggedIn && projectsFailed" class="hv-recent-empty" role="status">
              <span>未能读取最近项目，请检查网络后重试。</span>
              <button type="button" @click="loadProjects">重新加载项目</button>
            </div>
            <template v-else-if="isLoggedIn && filteredProjects.length">
              <button
                v-for="p in filteredProjects"
                :key="p.id"
                class="hv-recent-row"
                type="button"
                :aria-label="`打开：${p.title || '未命名项目'}`"
                @click="openProject(p)"
              >
                <span class="hv-recent-ico" aria-hidden="true" v-html="dramaIcon"></span>
                <span class="hv-recent-info">
                  <b>{{ p.title || '未命名项目' }}</b>
                  <small>{{ projStep(p) }}  ·  {{ timeAgo(p.updated) }}</small>
                </span>
                <div class="hv-recent-prog" role="progressbar" :aria-valuenow="projPercent(p)">
                  <i :style="{ width: projPercent(p) + '%' }"></i>
                </div>
                <svg class="hv-recent-go" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>
              </button>
            </template>
            <div v-else-if="isLoggedIn" class="hv-recent-empty">
              <span>暂无项目</span>
              <button type="button" @click="router.push('/drama')">前往短剧工坊 →</button>
            </div>
            <div v-else class="hv-recent-empty">
              <span>登录后查看你的项目</span>
              <router-link to="/login" class="hv-recent-login">登录账号</router-link>
            </div>
          </div>

          <!-- CTA -->
          <div class="hv-hero-actions">
            <button class="hv-cta" type="button" @click="onPrimaryAction">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>
              {{ !isLoggedIn ? '登录后开始创作' : projectsFailed || projectsLoading ? '进入短剧工坊' : primaryProject ? '继续创作' : '开始创作' }}
            </button>
            <button v-if="isLoggedIn" class="hv-cta-ghost" type="button" @click="router.push('/drama?view=overview')">
              全部项目
            </button>
          </div>

          <!-- 脉搏统计 -->
          <div class="hv-pulse-stats">
            <div class="hv-stat-item">
              <span class="hv-stat-num">{{ animatedAvailable }}</span>
              <span class="hv-stat-label">可用入口</span>
            </div>
            <div class="hv-stat-divider" aria-hidden="true"></div>
            <div class="hv-stat-item">
              <span class="hv-stat-num">{{ apps.length }}</span>
              <span class="hv-stat-label">全部应用</span>
            </div>
            <div class="hv-stat-divider" aria-hidden="true"></div>
            <div class="hv-stat-item">
              <span class="hv-stat-num">{{ !isLoggedIn || projectsFailed || projectsLoading ? '—' : projects.length }}</span>
              <span class="hv-stat-label">我的项目</span>
            </div>
          </div>
        </div>

        <!-- 右：Bento 应用网格 -->
        <div class="hv-bento" role="list" aria-label="全部应用">
          <template v-if="bentoApps.length">
            <button
              v-for="(a, i) in bentoApps"
              :key="a.id"
              class="hv-bcard"
              :class="[`hv-bcard-${bentoSize(i)}`, { 'hv-bcard-off': !a.available }]"
              role="listitem"
              type="button"
              :style="{ '--c': a.color, '--g': gradOf(a), '--delay': `${i * 45}ms` }"
              :aria-label="`${a.name}，${a.available ? '可使用' : '筹备中'}`"
              @click="onCardClick(a)"
            >
              <div class="hv-bcard-bg" aria-hidden="true"></div>
              <span class="hv-bcard-ico" aria-hidden="true" v-html="appIcon(a.id)"></span>
              <div class="hv-bcard-body">
                <h3>{{ a.name }}</h3>
                <p>{{ a.description }}</p>
              </div>
              <div class="hv-bcard-foot">
                <span class="hv-bcard-status" :class="{ off: !a.available }">
                  <i aria-hidden="true"></i>
                  {{ a.available ? '可使用' : '筹备中' }}
                </span>
                <span class="hv-bcard-tags">
                  <span v-for="t in a.tags.slice(0, 2)" :key="t">{{ t }}</span>
                </span>
              </div>
            </button>
          </template>
          <div v-else class="hv-bento-empty">
            暂无匹配的应用
          </div>
        </div>

      </section>
    </main>

    <!-- ===== 命令面板 ===== -->
    <Transition name="hv-fade">
      <div v-if="paletteOpen" class="hv-scrim" @click="closePalette"></div>
    </Transition>
    <Transition name="hv-pop">
      <div v-if="paletteOpen" ref="paletteDialog" class="hv-palette" role="dialog" aria-modal="true" aria-label="搜索与快速跳转" @keydown.tab="cycleFocus">
        <div class="hv-pal-input">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>
          <input
            ref="paletteInputEl"
            v-model="paletteQuery"
            type="text"
            placeholder="搜索应用、项目或操作…"
            aria-label="搜索"
            autocomplete="off"
            @keydown="onPaletteKey"
          />
          <button class="hv-pal-close" type="button" aria-label="关闭" @click="closePalette">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div class="hv-pal-list" role="listbox">
          <template v-if="paletteFlat.length">
            <template v-for="grp in paletteGroups" :key="grp.label">
              <div class="hv-pal-grp">{{ grp.label }}</div>
              <button
                v-for="it in grp.items"
                :key="it.key"
                class="hv-pal-item"
                type="button"
                role="option"
                :aria-selected="it.idx === paletteIdx"
                @mouseenter="paletteIdx = it.idx ?? 0"
                @click="runPalette(it)"
              >
                <span class="hv-pal-ico" :style="{ background: it.grad }" v-html="it.icon"></span>
                <span class="hv-pal-txt">
                  <b>{{ it.name }}</b>
                  <small>{{ it.sub }}</small>
                </span>
                <svg class="hv-pal-arr" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>
              </button>
            </template>
          </template>
          <div v-else class="hv-pal-empty">
            {{ paletteQuery.trim() ? `没有找到「${paletteQuery.trim()}」相关结果` : '输入关键词搜索应用或项目' }}
          </div>
        </div>
        <div class="hv-pal-hint">
          <span><kbd>↑↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 打开</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </div>
      </div>
    </Transition>

    <!-- ===== 应用详情 Sheet ===== -->
    <Transition name="hv-sheet">
      <div v-if="sheetApp" ref="sheetDialog" class="hv-sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" @keydown.tab="cycleFocus">
        <div class="hv-sheet-hd" :style="{ '--c': sheetApp.color, '--g': gradOf(sheetApp) }">
          <span class="hv-sheet-ico" v-html="appIcon(sheetApp.id)"></span>
          <div>
            <h3 id="sheetTitle">{{ sheetApp.name }}</h3>
            <p>{{ sheetApp.subtitle }}</p>
          </div>
          <button class="hv-sheet-x" type="button" aria-label="关闭" @click="closeSheet">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div class="hv-sheet-bd">
          <p class="hv-sheet-desc">{{ sheetApp.description }}</p>
          <div class="hv-sheet-tags">
            <span v-for="t in sheetApp.tags" :key="t">{{ t }}</span>
          </div>
          <div class="hv-sheet-meta">
            <div><small>状态</small><b :class="sheetApp.available ? 'ok' : 'off'">{{ sheetApp.available ? '可使用' : '筹备中' }}</b></div>
            <div><small>类型</small><b>{{ sheetEntryType(sheetApp) }}</b></div>
            <div><small>权限</small><b>{{ sheetAccessLevel(sheetApp) }}</b></div>
          </div>
        </div>
        <div class="hv-sheet-ft">
          <button class="hv-btn-ghost" type="button" @click="closeSheet">关闭</button>
          <button class="hv-btn-primary" type="button" :disabled="!sheetCanOpen" @click="openApp(sheetApp!)">
            {{ sheetActionLabel(sheetApp) }}
          </button>
        </div>
      </div>
    </Transition>
    <Transition name="hv-fade">
      <div v-if="sheetApp" class="hv-scrim" @click="closeSheet"></div>
    </Transition>

    <!-- ===== Toast ===== -->
    <Transition name="hv-toast-anim">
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

/* ===== 身份 ===== */
const isLoggedIn = computed(() => authStore.isLoggedIn)
const isAdmin = computed(() => authStore.user?.role === 'admin')
const user = computed(() => authStore.user)
const displayName = computed(() => user.value?.nickname || user.value?.username || '访客')
const avatarChar = computed(() => (displayName.value || '访').slice(0, 1))

/* ===== 主题 ===== */
type Theme = 'dark' | 'light'
const theme = ref<Theme>('dark')
try {
  const s = localStorage.getItem('cdzl-home-theme')
  if (s === 'light' || s === 'dark') theme.value = s
} catch { /* ignore */ }
const toggleTheme = () => {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem('cdzl-home-theme', theme.value) } catch { /* ignore */ }
}

/* ===== 问候 / 日期 ===== */
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})
const dateText = (() => {
  const d = new Date()
  const week = ['周日','周一','周二','周三','周四','周五','周六'][d.getDay()]
  return `${d.getMonth() + 1}月${d.getDate()}日 · ${week}`
})()

/* ===== 应用列表 ===== */
const apps = ref<HomeService[]>(defaultServices)
const availableCount = computed(() => apps.value.filter(s => s.available).length)
const refreshApps = async () => {
  const list = await loadHomeServices()
  if (list?.length) apps.value = list
}

/* ===== 动画计数器 ===== */
const animatedAvailable = ref(0)
let countTimer: ReturnType<typeof setInterval> | undefined
watch(availableCount, (target) => {
  if (countTimer) clearInterval(countTimer)
  const start = animatedAvailable.value
  const diff = target - start
  if (diff === 0) return
  let step = 0
  const steps = 20
  countTimer = setInterval(() => {
    step++
    animatedAvailable.value = Math.round(start + diff * (step / steps))
    if (step >= steps) { clearInterval(countTimer); animatedAvailable.value = target }
  }, 30)
}, { immediate: true })

/* ===== Bento 布局（大-小-小-大-小-小-大-小 循环）===== */
// 同一组内保留后台配置的顺序，需管理员权限的入口不排在普通用户常用工具之前。
const appRank = (s: HomeService) => !s.available ? 2 : s.id === 'webssh' && !isAdmin.value ? 1 : 0
const bentoApps = computed(() => [...apps.value].sort((a, b) => appRank(a) - appRank(b)))
const bentoSize = (i: number): 'lg' | 'sm' => {
  // pattern: lg sm sm lg sm sm lg sm
  const pattern = [0, 3, 6]
  return pattern.includes(i % 8) ? 'lg' : 'sm'
}

/* ===== 图标 ===== */
const SVG = (w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
const ICONS: Record<string, string> = {
  'drama-workshop': '<path d="M4 6h16v12H4z"/><path d="m4 6 2-2h12l2 2"/><path d="m8 10 3 2-3 2M14 14h3"/>',
  'moshu': '<path d="M20 4c-6 0-11 4-11 10 0 2 1 4 2 6 6 0 9-6 9-16z"/><path d="M4 20c2-4 6-7 10-8"/>',
  'code-genie': '<path d="m8 8-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14"/>',
  'cloud-forge': '<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  'mirror-world': '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M10 7h4M10 11h4M10 15h4"/>',
  'voice-soul': '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
  'flow-market': '<path d="M4 18 9 11l4 3 7-9"/><path d="M15 5h5v5"/>',
  'meme-studio': '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 14c1.5 1.6 6.5 1.6 8 0"/><path d="M8.5 9.5h.01M15.5 9.5h.01"/>',
  'webssh': '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="m7 9 3 2-3 2M12 14h4"/>',
}
const FALLBACK = '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/>'
const appIcon = (id: string) => `${SVG(22)}${ICONS[id] || FALLBACK}</svg>`
const dramaIcon = `${SVG(15)}${ICONS['drama-workshop']}</svg>`
const gradOf = (s: HomeService) => `linear-gradient(135deg, ${s.color || '#8b5cf6'}, ${s.color2 || s.color || '#6d28d9'})`

/* ===== 最近项目 ===== */
const projects = ref<DramaProjectSummary[]>([])
const projectsLoading = ref(false)
const projectsFailed = ref(false)
let projectRequest = 0
const loadProjects = async () => {
  const request = ++projectRequest
  projectsFailed.value = false
  if (!authStore.isLoggedIn) { projects.value = []; projectsLoading.value = false; return }
  projectsLoading.value = true
  try {
    const res = await listDramaProjects()
    if (request !== projectRequest) return
    if (!Array.isArray(res?.projects)) throw new Error('项目列表格式错误')
    const list = res.projects.slice()
    list.sort((a: DramaProjectSummary, b: DramaProjectSummary) => String(b.updated || '').localeCompare(String(a.updated || '')))
    projects.value = list
  } catch {
    if (request !== projectRequest) return
    projects.value = []
    projectsFailed.value = true
  } finally {
    if (request === projectRequest) projectsLoading.value = false
  }
}
watch(isLoggedIn, () => { void loadProjects() })
const filteredProjects = computed(() => projects.value.slice(0, 3))
const primaryProject = computed(() => projects.value[0] || null)
const projectSummaryText = computed(() => {
  if (!isLoggedIn.value) return '登录后同步项目'
  if (projectsLoading.value) return '同步中…'
  if (projectsFailed.value) return '项目同步失败'
  return projects.value.length ? `${projects.value.length} 个项目` : '暂无项目'
})
const projStep = (p: DramaProjectSummary) => {
  const eps = p.episodes?.length || p.progress?.episodes || 0
  const total = p.progress?.total || 0
  const passed = p.progress?.passed || 0
  if (!total) return eps ? `${eps} 集` : '待开始'
  return `${eps}集 · ${passed}/${total} 阶段`
}
const projPercent = (p: DramaProjectSummary) => {
  const t = p.progress?.total || 0, ps = p.progress?.passed || 0
  return t ? Math.round((ps / t) * 100) : 0
}
const timeAgo = (iso?: string) => {
  if (!iso) return ''
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m}分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}小时前`
  const d = Math.floor(h / 24)
  return d < 7 ? `${d}天前` : new Date(iso).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

const openProject = (p: DramaProjectSummary) => router.push(`/drama/${encodeURIComponent(p.id)}`)
const onPrimaryAction = () => {
  if (!isLoggedIn.value) { router.push('/login'); return }
  const p = primaryProject.value
  if (p) router.push(`/drama/${encodeURIComponent(p.id)}`)
  else router.push('/drama')
}

/* ===== 应用卡点击 ===== */
const sheetApp = ref<HomeService | null>(null)
const closeSheet = () => { sheetApp.value = null }
const sheetCanOpen = computed(() => {
  if (!sheetApp.value?.available) return false
  return sheetApp.value.id !== 'webssh' || isAdmin.value
})
const sheetEntryType = (s: HomeService) => {
  if (['drama-workshop','webssh','meme-studio'].includes(s.id)) return '站内应用'
  return s.url ? '外部链接' : '详情页'
}
const sheetAccessLevel = (s: HomeService) => {
  if (s.id === 'webssh') return isAdmin.value ? '管理员' : '需管理员'
  if (['drama-workshop','meme-studio'].includes(s.id)) return '需登录'
  return '公开'
}
const sheetActionLabel = (s: HomeService) => {
  if (!s.available) return '暂未开放'
  if (s.id === 'webssh' && !isAdmin.value) return '仅管理员可用'
  return '打开应用'
}
const onCardClick = (s: HomeService) => {
  if (s.available && (s.id !== 'webssh' || isAdmin.value)) { openApp(s); return }
  sheetApp.value = s
}
const openApp = (s: HomeService) => {
  if (!s.available) { showToast(`「${s.name}」尚未上线`); return }
  sheetApp.value = null
  if (s.id === 'drama-workshop') { router.push('/drama'); return }
  if (s.id === 'meme-studio') { router.push('/meme'); return }
  if (s.id === 'webssh') { router.push('/admin/terminal'); return }
  if (s.id === 'moshu') { showToast(`正在打开「${s.name}」…`); window.open('https://plotpilot.cdzl.cloud/', '_blank', 'noopener'); return }
  if (s.url) { showToast(`正在打开「${s.name}」…`); window.open(s.url, '_blank', 'noopener'); return }
  router.push(`/star/${encodeURIComponent(s.id)}`)
}

/* ===== 命令面板 ===== */
interface PalItem {
  kind: 'quick' | 'app' | 'project'
  key: string; name: string; sub: string
  icon: string; grad: string
  app?: HomeService; project?: DramaProjectSummary
  run?: () => void; idx?: number
}
interface PalGroup { label: string; items: PalItem[] }

const paletteOpen = ref(false)
const paletteQuery = ref('')
const paletteIdx = ref(0)
const paletteInputEl = ref<HTMLInputElement | null>(null)
const paletteDialog = ref<HTMLElement | null>(null)
const sheetDialog = ref<HTMLElement | null>(null)
const overlayOpen = computed(() => paletteOpen.value || !!sheetApp.value)
let opener: HTMLElement | null = null

watch([paletteOpen, sheetApp], async () => {
  if (overlayOpen.value && !opener) {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  await nextTick()
  if (paletteOpen.value) paletteInputEl.value?.focus()
  else if (sheetApp.value) sheetDialog.value?.querySelector<HTMLElement>('.hv-sheet-x')?.focus()
  else {
    if (opener?.isConnected) opener.focus({ preventScroll: true })
    opener = null
  }
})

function cycleFocus(event: KeyboardEvent) {
  const dialog = paletteOpen.value ? paletteDialog.value : sheetDialog.value
  const controls = dialog?.querySelectorAll<HTMLElement>('input:enabled, button:enabled')
  if (!controls?.length) return
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  }
}

const matches = (s: HomeService, k: string) =>
  !k || [s.id, s.name, s.subtitle, s.description, ...s.tags].some(t => (t || '').toLowerCase().includes(k))
const go = (path: string) => { paletteOpen.value = false; router.push(path) }

const quickActions = computed<PalItem[]>(() => {
  const list: PalItem[] = []
  if (isAdmin.value) {
    list.push({ kind: 'quick', key: 'q-models', name: '模型网关', sub: '渠道与密钥管理',
      icon: '◈', grad: 'linear-gradient(135deg,#22d3ee,#0891b2)', run: () => go('/admin/models') })
  }
  list.push({ kind: 'quick', key: 'q-theme', name: '切换明暗主题', sub: theme.value === 'dark' ? '当前：深色' : '当前：浅色',
    icon: '◐', grad: 'linear-gradient(135deg,#a1a1aa,#52525b)', run: () => toggleTheme() })
  return list
})

const paletteGroups = computed<PalGroup[]>(() => {
  const k = paletteQuery.value.trim().toLowerCase()
  const q = quickActions.value.filter(x => !k || `${x.name} ${x.sub}`.toLowerCase().includes(k))
  const a: PalItem[] = bentoApps.value.filter(s => matches(s, k)).map(s => ({
    kind: 'app', key: `a-${s.id}`, name: s.name, sub: s.subtitle,
    icon: appIcon(s.id), grad: gradOf(s), app: s,
  }))
  const pr: PalItem[] = isLoggedIn.value
    ? projects.value.filter(p => !k || String(p.title || '').toLowerCase().includes(k)).slice(0, 5)
      .map(p => ({ kind: 'project', key: `p-${p.id}`, name: p.title || '未命名项目',
        sub: `短剧项目 · ${projStep(p)}`, icon: dramaIcon,
        grad: 'linear-gradient(135deg,#f59e0b,#dc2626)', project: p }))
    : []
  let idx = 0
  const groups: PalGroup[] = []
  if (q.length) groups.push({ label: '快捷操作', items: q.map(x => ({ ...x, idx: idx++ })) })
  if (pr.length) groups.push({ label: '我的项目', items: pr.map(x => ({ ...x, idx: idx++ })) })
  if (a.length) groups.push({ label: '应用', items: a.map(x => ({ ...x, idx: idx++ })) })
  return groups
})
const paletteFlat = computed(() => paletteGroups.value.flatMap(g => g.items))
watch(paletteQuery, () => { paletteIdx.value = 0 })

const openPalette = (q = '') => {
  if (sheetApp.value) return
  paletteOpen.value = true; paletteQuery.value = q; paletteIdx.value = 0
}
const closePalette = () => { paletteOpen.value = false }
const movePalette = (d: number) => {
  const len = paletteFlat.value.length
  if (!len) return
  paletteIdx.value = (paletteIdx.value + d + len) % len
  nextTick(() => {
    const el = document.querySelector('.hv-pal-item[aria-selected="true"]') as HTMLElement | null
    el?.scrollIntoView({ block: 'nearest' })
  })
}
const runPalette = (it?: PalItem) => {
  if (!it) return
  closePalette()
  if (it.kind === 'quick') { it.run?.(); return }
  if (it.kind === 'project' && it.project) { openProject(it.project); return }
  if (it.app) onCardClick(it.app)
}
const onPaletteKey = (e: KeyboardEvent) => {
  if (e.isComposing) return
  if (e.key === 'ArrowDown') { e.preventDefault(); movePalette(1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); movePalette(-1) }
  else if (e.key === 'Enter') { e.preventDefault(); runPalette(paletteFlat.value[paletteIdx.value]) }
  else if (e.key === 'Escape') { e.preventDefault(); closePalette() }
}

/* ===== 账号菜单 ===== */
const handleUserCommand = async (cmd: string) => {
  switch (cmd) {
    case 'logout':
      try {
        await ElMessageBox.confirm('确定要退出登录吗？', '提示', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
        authStore.logout(); ElMessage.success('已退出登录')
      } catch { /* 取消 */ }
      break
    case 'profile': router.push('/profile'); break
    case 'settings': router.push('/admin/center'); break
    case 'ai-assistant':
      if (user.value?.role !== 'admin') { ElMessage.error('仅管理员可访问 AI 助手'); return }
      window.open('https://agent.cdzl.cloud/', '_blank', 'noopener'); break
  }
}

/* ===== Toast ===== */
const toast = ref({ show: false, text: '' })
let toastTimer: ReturnType<typeof setTimeout> | undefined
const showToast = (text: string) => {
  toast.value = { show: true, text }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value.show = false }, 2200)
}

/* ===== 全局快捷键 ===== */
const onKey = (e: KeyboardEvent) => {
  if (e.isComposing || e.defaultPrevented) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    paletteOpen.value ? closePalette() : openPalette()
    return
  }
  if (e.key === 'Escape') {
    if (paletteOpen.value) closePalette()
    else if (sheetApp.value) closeSheet()
  }
}

/* ===== 滚回顶部 ===== */
const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' })

/* ===== 生命周期 ===== */
onMounted(() => {
  refreshApps()
  loadProjects()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  projectRequest++
  if (toastTimer) clearTimeout(toastTimer)
  if (countTimer) clearInterval(countTimer)
  window.removeEventListener('keydown', onKey)
})
</script>

<style scoped>
/* =========================================================
   设计令牌
   ========================================================= */
.hv {
  /* 颜色 */
  --c-bg:         #060812;
  --c-surf:       rgba(255,255,255,0.038);
  --c-surf2:      rgba(255,255,255,0.07);
  --c-surf-solid: #101527;
  --c-border:     rgba(255,255,255,0.08);
  --c-border-hi:  rgba(255,255,255,0.16);
  --c-t1: #f1f4fb;
  --c-t2: #a8b1c8;
  --c-t3: #68738f;
  --c-accent:  #9b7bf7;
  --c-accent2: #22d3ee;
  --c-ok:   #34d399;
  --c-scrim: rgba(3,5,12,0.72);
  --c-bar:   rgba(6,8,18,0.72);
  --c-card:  rgba(255,255,255,0.03);
  --c-card-h:rgba(255,255,255,0.065);

  /* 字体 */
  --font: "Inter", "Noto Sans SC", "PingFang SC", system-ui, -apple-system, sans-serif;
  --mono: ui-monospace, "JetBrains Mono", Consolas, monospace;

  /* 曲线 */
  --ease: cubic-bezier(0.16,1,0.3,1);

  /* 阴影 */
  --sh1: 0 1px 3px rgba(0,0,0,.35), 0 12px 32px -18px rgba(0,0,0,.7);
  --sh2: 0 2px 6px rgba(0,0,0,.4),  0 24px 52px -22px rgba(0,0,0,.85);

  /* 布局 */
  --max: 1700px;

  position: relative;
  min-height: 100vh;
  background: var(--c-bg);
  color: var(--c-t1);
  font-family: var(--font);
  line-height: 1.6;
  overflow-x: hidden;
  transition: background .24s, color .24s;
}

/* ——— 浅色主题 ——— */
.hv[data-theme="light"] {
  --c-bg:        #f3f5fb;
  --c-surf:      #ffffff;
  --c-surf2:     #eef1f8;
  --c-surf-solid:#ffffff;
  --c-border:    rgba(15,23,42,0.09);
  --c-border-hi: rgba(15,23,42,0.18);
  --c-t1: #0f172a;
  --c-t2: #475569;
  --c-t3: #8a93a8;
  --c-accent:  #6d28d9;
  --c-accent2: #0891b2;
  --c-ok:   #059669;
  --c-scrim: rgba(15,23,42,0.42);
  --c-bar:   rgba(243,245,251,0.84);
  --c-card:  #ffffff;
  --c-card-h:#f8faff;
}

.hv *, .hv *::before, .hv *::after { box-sizing: border-box; }
.hv :focus-visible { outline: none; box-shadow: 0 0 0 2px var(--c-bg), 0 0 0 4px var(--c-accent); border-radius: 8px; }

/* =========================================================
   顶栏
   ========================================================= */
.hv-bar {
  position: sticky; top: 0; z-index: 40;
  background: var(--c-bar);
  backdrop-filter: blur(20px) saturate(150%);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
  border-bottom: 1px solid var(--c-border);
}
.hv-bar-inner {
  max-width: var(--max);
  margin: 0 auto;
  height: 58px;
  padding: 0 clamp(16px, 2.4vw, 48px);
  display: flex; align-items: center; gap: 12px;
}

/* 品牌 */
.hv-brand {
  display: inline-flex; align-items: center; gap: 9px;
  flex: none; border-radius: 12px; padding: 4px 8px 4px 4px;
  color: inherit; text-decoration: none;
  transition: background .15s;
}
.hv-brand:hover { background: var(--c-surf2); }
.hv-brand-mark {
  width: 32px; height: 32px; border-radius: 10px; flex: none;
  display: grid; place-items: center;
  background: linear-gradient(135deg, #8b5cf6 0%, #22d3ee 100%);
  box-shadow: 0 6px 18px -8px rgba(124,58,237,.9);
  color: #fff;
}
.hv-brand-name { font-size: 14px; font-weight: 700; letter-spacing: .025em; }

/* 导航 */
.hv-nav { display: flex; align-items: center; gap: 2px; margin-left: 4px; }
.hv-nav-item {
  padding: 6px 11px; border-radius: 999px;
  font-size: 13px; color: var(--c-t2);
  text-decoration: none;
  transition: color .14s, background .14s;
}
.hv-nav-item:hover { color: var(--c-t1); background: var(--c-surf2); }
.hv-nav-item[aria-current="page"] { color: var(--c-t1); background: var(--c-surf2); font-weight: 600; }

.hv-bar-flex { flex: 1; }

/* 搜索触发 */
.hv-search-trigger {
  display: inline-flex; align-items: center; gap: 8px;
  height: 36px; padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surf);
  color: var(--c-t3);
  font-family: inherit; font-size: 13px;
  cursor: pointer;
  transition: border-color .14s, background .14s, color .14s, box-shadow .14s;
  white-space: nowrap; max-width: min(320px, 28vw);
}
.hv-search-trigger span { flex: 1; text-align: left; color: var(--c-t3); }
.hv-search-trigger:hover { border-color: var(--c-accent); color: var(--c-t2); background: var(--c-surf2); box-shadow: 0 0 0 3px rgba(155,123,247,.1); }
.hv-search-trigger kbd {
  font-family: var(--mono); font-size: 10px;
  padding: 1px 5px; border-radius: 6px;
  border: 1px solid var(--c-border); background: var(--c-surf2);
  color: var(--c-t3); pointer-events: none;
}

/* 图标按钮 */
.hv-icon-btn {
  flex: none; width: 36px; height: 36px; border-radius: 10px;
  display: grid; place-items: center;
  border: 1px solid transparent; background: transparent;
  color: var(--c-t2); cursor: pointer;
  transition: background .14s, color .14s, border-color .14s;
}
.hv-icon-btn:hover { background: var(--c-surf2); color: var(--c-t1); border-color: var(--c-border); }

/* 用户 pill */
.hv-user-pill {
  display: inline-flex; align-items: center; gap: 7px;
  height: 38px; padding: 3px 11px 3px 3px;
  border-radius: 999px; border: 1px solid var(--c-border);
  background: var(--c-surf); color: var(--c-t1);
  cursor: pointer; font-family: inherit;
  transition: border-color .14s, background .14s;
}
.hv-user-pill:hover { border-color: var(--c-border-hi); background: var(--c-surf2); }
.hv-avatar {
  width: 30px; height: 30px; border-radius: 50%;
  display: grid; place-items: center;
  background: linear-gradient(135deg, #8b5cf6, #22d3ee);
  color: #fff; font-size: 12px; font-weight: 700;
}
.hv-uname { font-size: 13px; font-weight: 600; max-width: 90px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 登录按钮 */
.hv-login-btn {
  display: inline-flex; align-items: center;
  height: 36px; padding: 0 16px; border-radius: 999px;
  font-size: 13px; font-weight: 600; color: #fff;
  text-decoration: none;
  background: linear-gradient(135deg, #7c3aed, #5b6cf0 55%, #0891b2);
  box-shadow: 0 8px 22px -10px rgba(124,58,237,.9), inset 0 1px 0 rgba(255,255,255,.22);
  transition: transform .14s var(--ease), box-shadow .14s;
}
.hv-login-btn:hover { transform: translateY(-1px); }

/* =========================================================
   主内容
   ========================================================= */
.hv-main {
  position: relative; z-index: 1;
  max-width: var(--max); margin: 0 auto;
  padding: clamp(24px,3vh,40px) clamp(16px,2.4vw,48px) clamp(24px,3vh,48px);
  min-height: calc(100vh - 59px);
  display: flex; flex-direction: column;
}

/* =========================================================
   Hero 两栏
   ========================================================= */
.hv-hero-wrap {
  display: grid;
  grid-template-columns: minmax(320px,420px) 1fr;
  gap: clamp(20px,2.5vw,36px);
  align-items: start;
  flex: 1;
}

/* ——— 左：Hero ——— */
.hv-hero {
  min-width: 0;
  display: flex; flex-direction: column; gap: clamp(16px,2.2vh,22px);
  position: sticky; top: calc(58px + clamp(20px,3vh,36px));
}

.hv-hero-eyebrow {
  display: inline-flex; align-items: center; gap: 8px;
  font-size: 11px; font-weight: 700; letter-spacing: .1em;
  text-transform: uppercase; color: var(--c-t3);
}
.hv-pulse-dot {
  width: 7px; height: 7px; border-radius: 50%; flex: none;
  background: var(--c-accent2);
  box-shadow: 0 0 0 0 rgba(34,211,238,.5);
  animation: hvPulse 2.4s ease infinite;
}
@keyframes hvPulse {
  0%   { box-shadow: 0 0 0 0 rgba(34,211,238,.5); }
  60%  { box-shadow: 0 0 0 7px rgba(34,211,238,0); }
  100% { box-shadow: 0 0 0 0 rgba(34,211,238,0); }
}

.hv-hero-title {
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  margin: 0;
  font-size: clamp(28px,3.2vw,42px);
  font-weight: 800; letter-spacing: -.02em; line-height: 1.15;
}
.hv-hi {
  background: linear-gradient(135deg, #9b7bf7 0%, #22d3ee 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}

.hv-hero-meta {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  font-size: 13px; color: var(--c-t2); margin: 0;
}
.hv-dot { width: 3px; height: 3px; border-radius: 50%; background: var(--c-t3); flex: none; }

/* 最近项目 */
.hv-recents { display: flex; flex-direction: column; gap: 6px; }
.hv-recent-row {
  display: grid;
  grid-template-columns: 32px 1fr auto 20px;
  grid-template-rows: auto 10px;
  column-gap: 10px; row-gap: 6px;
  align-items: center;
  padding: 11px 13px;
  border-radius: 14px; border: 1px solid var(--c-border);
  background: var(--c-card);
  text-align: left; font-family: inherit; color: var(--c-t1);
  cursor: pointer;
  transition: transform .22s var(--ease), background .14s, border-color .14s, box-shadow .22s;
}
.hv-recent-row:hover {
  transform: translateX(3px);
  background: var(--c-card-h); border-color: var(--c-border-hi);
  box-shadow: var(--sh1);
}
.hv-recent-ico {
  grid-column: 1; grid-row: 1;
  width: 32px; height: 32px; border-radius: 9px;
  display: grid; place-items: center;
  background: linear-gradient(135deg, #f59e0b, #dc2626);
  color: #fff; flex: none;
}
.hv-recent-info { grid-column: 2; grid-row: 1; min-width: 0; }
.hv-recent-info b { display: block; font-size: 13.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hv-recent-info small { display: block; font-size: 11px; color: var(--c-t3); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hv-recent-prog {
  grid-column: 1 / -1; grid-row: 2;
  height: 3px; border-radius: 999px; background: var(--c-surf2); overflow: hidden;
}
.hv-recent-prog > i { display: block; height: 100%; background: linear-gradient(90deg,#8b5cf6,#22d3ee); border-radius: inherit; }
.hv-recent-go { grid-column: 4; grid-row: 1; color: var(--c-t3); transition: color .14s, transform .14s; }
.hv-recent-row:hover .hv-recent-go { color: var(--c-accent); transform: translate(2px,-2px); }

/* 骨架 */
.hv-recent-sk {
  display: flex; align-items: center; gap: 10px;
  padding: 11px 13px; border-radius: 14px; border: 1px solid var(--c-border);
}
.sk { display: block; border-radius: 6px; background: linear-gradient(90deg, var(--c-surf) 25%, var(--c-surf2) 50%, var(--c-surf) 75%); background-size: 400% 100%; animation: hvShimmer 1.5s ease infinite; }
.sk-ico { width: 32px; height: 32px; border-radius: 9px; flex: none; }
.sk-line { height: 10px; }
@keyframes hvShimmer { 0% { background-position:100% 50%; } 100% { background-position:0 50%; } }

/* 空态 */
.hv-recent-empty {
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
  padding: 16px; border-radius: 14px;
  border: 1px dashed var(--c-border-hi); color: var(--c-t3); font-size: 13px;
}
.hv-recent-empty button, .hv-recent-login {
  font-size: 12px; font-family: inherit; color: var(--c-accent);
  background: none; border: none; cursor: pointer; padding: 0; text-decoration: none;
  transition: opacity .14s;
}
.hv-recent-empty button:hover, .hv-recent-login:hover { opacity: .75; }

/* CTA 按钮 */
.hv-hero-actions { display: flex; align-items: center; gap: 10px; }
.hv-cta {
  display: inline-flex; align-items: center; gap: 8px;
  height: 44px; padding: 0 20px; border-radius: 999px;
  font-family: inherit; font-size: 14px; font-weight: 650;
  color: #fff; border: none; cursor: pointer;
  background: linear-gradient(135deg, #7c3aed, #5b6cf0 55%, #0891b2);
  box-shadow: 0 10px 28px -12px rgba(124,58,237,.95), inset 0 1px 0 rgba(255,255,255,.22);
  transition: transform .14s var(--ease), box-shadow .14s;
}
.hv-cta:hover { transform: translateY(-1px); box-shadow: 0 14px 36px -12px rgba(124,58,237,1), inset 0 1px 0 rgba(255,255,255,.28); }
.hv-cta:active { transform: translateY(0); }

.hv-cta-ghost {
  display: inline-flex; align-items: center;
  height: 44px; padding: 0 16px; border-radius: 999px;
  font-family: inherit; font-size: 13px; font-weight: 600;
  color: var(--c-t2); border: 1px solid var(--c-border); background: var(--c-surf);
  cursor: pointer; transition: color .14s, border-color .14s, background .14s;
}
.hv-cta-ghost:hover { color: var(--c-t1); border-color: var(--c-border-hi); background: var(--c-surf2); }

/* 脉搏统计 */
.hv-pulse-stats {
  display: flex; align-items: center; gap: 0;
  border: 1px solid var(--c-border); border-radius: 16px;
  background: var(--c-surf); overflow: hidden;
}
.hv-stat-item {
  flex: 1; display: flex; flex-direction: column; align-items: center;
  padding: 12px 10px; gap: 2px;
}
.hv-stat-num {
  font-size: 22px; font-weight: 800; line-height: 1;
  font-variant-numeric: tabular-nums;
  background: linear-gradient(135deg, #9b7bf7, #22d3ee);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
.hv-stat-label { font-size: 11px; color: var(--c-t3); white-space: nowrap; }
.hv-stat-divider { width: 1px; height: 32px; background: var(--c-border); flex: none; }

/* =========================================================
   Bento 应用网格
   ========================================================= */
.hv-bento {
  min-width: 0;
  display: grid;
  /* 自动适配：大卡 2 格宽，小卡 1 格；基础列宽 ~180px，自动填满容器 */
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  grid-auto-rows: auto;
  gap: 12px;
}

.hv-bcard {
  position: relative; overflow: hidden;
  text-align: left; border: 1px solid var(--c-border);
  background: var(--c-card);
  display: flex; flex-direction: column; gap: 10px;
  padding: 18px 16px 14px;
  border-radius: 18px;
  font-family: inherit; color: var(--c-t1);
  cursor: pointer;
  animation: hvRise .5s var(--ease) both;
  animation-delay: var(--delay, 0ms);
  transition: transform .24s var(--ease), border-color .14s, background .14s, box-shadow .24s;
}

/* 大卡占 2 列 */
.hv-bcard-lg { grid-column: span 2; }

.hv-bcard-off { opacity: .75; }

/* 彩色光晕背景 */
.hv-bcard-bg {
  position: absolute; inset: 0; pointer-events: none;
  opacity: 0; transition: opacity .28s;
  background: radial-gradient(ellipse 120px 100px at 100% 0%, var(--c, #8b5cf6), transparent 70%);
}
.hv-bcard:hover { transform: translateY(-3px) scale(1.012); border-color: var(--c-border-hi); background: var(--c-card-h); box-shadow: var(--sh2); }
.hv-bcard:hover .hv-bcard-bg { opacity: .18; }

.hv-bcard-ico {
  width: 48px; height: 48px; border-radius: 14px; flex: none;
  display: grid; place-items: center;
  background: var(--g, linear-gradient(135deg,#8b5cf6,#6d28d9));
  color: #fff;
  box-shadow: 0 10px 24px -12px var(--c, #8b5cf6), inset 0 1px 0 rgba(255,255,255,.25);
  transition: transform .24s var(--ease), box-shadow .24s;
}
.hv-bcard:hover .hv-bcard-ico {
  transform: scale(1.08) translateY(-2px);
  box-shadow: 0 16px 32px -12px var(--c, #8b5cf6), inset 0 1px 0 rgba(255,255,255,.3);
}

.hv-bcard-body { flex: 1; min-width: 0; }
.hv-bcard-body h3 {
  margin: 0 0 5px; font-size: 15px; font-weight: 700;
  letter-spacing: .01em; line-height: 1.3;
}
.hv-bcard-body p {
  margin: 0; font-size: 12px; line-height: 1.65; color: var(--c-t2);
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}

/* 大卡允许更多文字 */
.hv-bcard-lg .hv-bcard-body p { -webkit-line-clamp: 4; }

.hv-bcard-foot {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px; min-width: 0; flex-wrap: wrap;
}
.hv-bcard-status {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 10.5px; font-weight: 600; color: var(--c-ok); white-space: nowrap;
}
.hv-bcard-status i {
  width: 6px; height: 6px; border-radius: 50%; background: var(--c-ok);
  box-shadow: 0 0 0 3px rgba(52,211,153,.18); flex: none;
}
.hv-bcard-status.off { color: var(--c-t3); }
.hv-bcard-status.off i { background: var(--c-t3); box-shadow: none; opacity: .7; }

.hv-bcard-tags { display: flex; gap: 4px; overflow: hidden; flex: 0 1 auto; min-width: 0; }
.hv-bcard-tags span {
  font-size: 10px; padding: 1.5px 7px; border-radius: 999px;
  border: 1px solid var(--c-border); background: var(--c-surf2);
  color: var(--c-t2); white-space: nowrap; flex: none;
}

/* 空态 */
.hv-bento-empty {
  grid-column: 1 / -1; padding: 48px; text-align: center;
  border: 1px dashed var(--c-border-hi); border-radius: 18px;
  color: var(--c-t3); font-size: 13px;
}

/* =========================================================
   命令面板
   ========================================================= */
.hv-scrim {
  position: fixed; inset: 0; z-index: 60;
  background: var(--c-scrim); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
}
.hv-palette {
  position: fixed; z-index: 61;
  top: 13vh; left: 50%; transform: translateX(-50%);
  width: min(640px, calc(100vw - 32px));
  border-radius: 22px; border: 1px solid var(--c-border-hi);
  background: var(--c-surf-solid);
  box-shadow: var(--sh2); overflow: hidden;
}
.hv-pal-input {
  display: flex; align-items: center; gap: 10px;
  padding: 14px 18px; border-bottom: 1px solid var(--c-border); color: var(--c-t3);
}
.hv-pal-input input {
  flex: 1; border: none; outline: none; background: transparent;
  font-family: inherit; font-size: 15px; color: var(--c-t1); min-width: 0;
}
.hv-pal-input input::placeholder { color: var(--c-t3); }
.hv-pal-close {
  flex: none; width: 28px; height: 28px; border-radius: 8px;
  display: grid; place-items: center; border: none; background: transparent;
  color: var(--c-t3); cursor: pointer;
}
.hv-pal-close:hover { background: var(--c-surf2); color: var(--c-t1); }
.hv-pal-list { max-height: min(54vh,420px); overflow-y: auto; padding: 8px; }
.hv-pal-grp { font-size: 10.5px; letter-spacing: .08em; color: var(--c-t3); padding: 8px 10px 4px; text-transform: uppercase; }
.hv-pal-item {
  display: flex; align-items: center; gap: 10px;
  width: 100%; padding: 9px 10px; border-radius: 12px;
  border: none; background: transparent; text-align: left;
  color: var(--c-t1); font-family: inherit; font-size: 13px; cursor: pointer;
}
.hv-pal-item[aria-selected="true"], .hv-pal-item:hover { background: var(--c-surf2); }
.hv-pal-ico {
  width: 32px; height: 32px; border-radius: 10px; flex: none;
  display: grid; place-items: center; color: #fff; font-size: 15px;
}
.hv-pal-txt { flex: 1; min-width: 0; }
.hv-pal-txt b { display: block; font-size: 13px; font-weight: 600; }
.hv-pal-txt small { display: block; font-size: 11px; color: var(--c-t3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hv-pal-arr { color: var(--c-t3); flex: none; }
.hv-pal-item[aria-selected="true"] .hv-pal-arr, .hv-pal-item:hover .hv-pal-arr { color: var(--c-accent); }
.hv-pal-empty { padding: 28px 12px; text-align: center; color: var(--c-t3); font-size: 13px; }
.hv-pal-hint {
  display: flex; align-items: center; gap: 14px;
  padding: 10px 18px; border-top: 1px solid var(--c-border);
  font-size: 11px; color: var(--c-t3);
}
.hv-pal-hint kbd {
  font-family: var(--mono); font-size: 10px; padding: 1px 5px;
  border-radius: 5px; border: 1px solid var(--c-border); background: var(--c-surf2); color: var(--c-t2);
}

/* =========================================================
   应用详情 Sheet（右侧滑出）
   ========================================================= */
.hv-sheet {
  position: fixed; z-index: 61;
  top: 0; right: 0; bottom: 0;
  width: min(420px, 90vw);
  display: flex; flex-direction: column;
  background: var(--c-surf-solid);
  border-left: 1px solid var(--c-border-hi);
  box-shadow: -8px 0 48px rgba(0,0,0,.35);
  overflow: hidden;
}
.hv-sheet-hd {
  position: relative; padding: 28px 24px 20px;
  display: flex; gap: 14px; align-items: flex-start;
  background:
    radial-gradient(400px 160px at 100% 0%, rgba(155,123,247,.18), transparent 70%),
    radial-gradient(300px 140px at 0% 100%, rgba(34,211,238,.1), transparent 70%);
  border-bottom: 1px solid var(--c-border);
}
.hv-sheet-ico {
  width: 54px; height: 54px; border-radius: 15px; flex: none;
  display: grid; place-items: center; color: #fff;
  background: var(--g, linear-gradient(135deg,#8b5cf6,#6d28d9));
  box-shadow: 0 12px 28px -12px var(--c,#8b5cf6), inset 0 1px 0 rgba(255,255,255,.28);
}
.hv-sheet-hd h3 { margin: 0 0 4px; font-size: 18px; font-weight: 700; }
.hv-sheet-hd p { margin: 0; font-size: 11.5px; color: var(--c-t3); }
.hv-sheet-x {
  position: absolute; top: 16px; right: 16px;
  width: 32px; height: 32px; border-radius: 10px;
  display: grid; place-items: center; border: 1px solid transparent;
  background: transparent; color: var(--c-t2); cursor: pointer;
}
.hv-sheet-x:hover { background: var(--c-surf2); color: var(--c-t1); }
.hv-sheet-bd { flex: 1; overflow-y: auto; padding: 20px 24px; display: flex; flex-direction: column; gap: 16px; }
.hv-sheet-desc { margin: 0; font-size: 13.5px; line-height: 1.75; color: var(--c-t2); }
.hv-sheet-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.hv-sheet-tags span {
  font-size: 11px; padding: 2px 10px; border-radius: 999px;
  border: 1px solid var(--c-border); background: var(--c-surf2); color: var(--c-t2);
}
.hv-sheet-meta {
  display: grid; grid-template-columns: repeat(3,1fr); gap: 8px;
}
.hv-sheet-meta div {
  border: 1px solid var(--c-border); border-radius: 12px;
  background: var(--c-surf); padding: 10px 12px;
}
.hv-sheet-meta small { display: block; font-size: 10.5px; color: var(--c-t3); margin-bottom: 3px; }
.hv-sheet-meta b { font-size: 13px; font-weight: 600; }
.hv-sheet-meta b.ok { color: var(--c-ok); }
.hv-sheet-meta b.off { color: var(--c-t3); }
.hv-sheet-ft {
  padding: 16px 24px; border-top: 1px solid var(--c-border);
  display: flex; justify-content: flex-end; gap: 8px;
}

/* 通用按钮 */
.hv-btn-primary {
  display: inline-flex; align-items: center; justify-content: center;
  height: 40px; padding: 0 20px; border-radius: 999px;
  font-family: inherit; font-size: 13px; font-weight: 650;
  color: #fff; border: none; cursor: pointer;
  background: linear-gradient(135deg, #7c3aed, #5b6cf0 55%, #0891b2);
  box-shadow: 0 8px 22px -10px rgba(124,58,237,.9);
  transition: transform .14s var(--ease), box-shadow .14s;
}
.hv-btn-primary:hover { transform: translateY(-1px); box-shadow: 0 12px 28px -10px rgba(124,58,237,1); }
.hv-btn-primary:disabled { opacity: .45; cursor: not-allowed; transform: none; }
.hv-btn-ghost {
  display: inline-flex; align-items: center; justify-content: center;
  height: 40px; padding: 0 16px; border-radius: 999px;
  font-family: inherit; font-size: 13px; font-weight: 600;
  color: var(--c-t1); background: var(--c-surf);
  border: 1px solid var(--c-border); cursor: pointer;
  transition: background .14s, border-color .14s;
}
.hv-btn-ghost:hover { background: var(--c-surf2); border-color: var(--c-border-hi); }

/* =========================================================
   Toast
   ========================================================= */
.hv-toast {
  position: fixed; z-index: 80;
  left: 50%; bottom: 28px; transform: translateX(-50%);
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 18px; border-radius: 999px;
  background: var(--c-surf-solid); border: 1px solid var(--c-border-hi);
  box-shadow: var(--sh2); font-size: 12.5px; color: var(--c-t1);
  white-space: nowrap; max-width: calc(100vw - 32px);
  overflow: hidden; text-overflow: ellipsis;
}
.hv-toast i { width: 7px; height: 7px; border-radius: 50%; background: var(--c-accent2); flex: none; }

/* =========================================================
   过渡动画
   ========================================================= */
.hv-fade-enter-active, .hv-fade-leave-active { transition: opacity .22s ease; }
.hv-fade-enter-from, .hv-fade-leave-to { opacity: 0; }

.hv-pop-enter-active { transition: opacity .24s var(--ease), transform .24s var(--ease); }
.hv-pop-leave-active { transition: opacity .16s ease, transform .16s ease; }
.hv-pop-enter-from, .hv-pop-leave-to { opacity: 0; transform: translateX(-50%) translateY(-10px) scale(0.982); }

/* Sheet 右滑 */
.hv-sheet-enter-active { transition: transform .3s var(--ease); }
.hv-sheet-leave-active { transition: transform .2s ease; }
.hv-sheet-enter-from, .hv-sheet-leave-to { transform: translateX(100%); }

/* Toast */
.hv-toast-anim-enter-active { transition: opacity .22s var(--ease), transform .22s var(--ease); }
.hv-toast-anim-leave-active { transition: opacity .18s ease, transform .18s ease; }
.hv-toast-anim-enter-from, .hv-toast-anim-leave-to { opacity: 0; transform: translateX(-50%) translateY(12px); }

/* 入场 */
@keyframes hvRise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }

/* =========================================================
   响应式
   ========================================================= */
/* 平板竖屏：单栏 */
@media (max-width: 1024px) {
  .hv-hero-wrap { grid-template-columns: minmax(0, 1fr); }
  .hv-hero { position: static; }
  .hv-bcard-lg { grid-column: span 2; }
}
/* 窄屏：隐藏部分顶栏元素 */
@media (max-width: 860px) {
  .hv-nav { display: none; }
  .hv-search-trigger span { display: none; }
  .hv-search-trigger { width: 36px; height: 36px; padding: 0; border-radius: 10px; justify-content: center; gap: 0; }
  .hv-search-trigger kbd { display: none; }
}
/* 手机：1列网格 */
@media (max-width: 600px) {
  .hv-bar-inner { padding: 0 16px; gap: 8px; }
  .hv-main { padding: 16px 16px 32px; }
  .hv-brand-name { font-size: 13px; }
  .hv-uname { display: none; }
  .hv-user-pill { padding: 3px; gap: 4px; }
  .hv-bento { grid-template-columns: repeat(2, 1fr); }
  .hv-bcard-lg { grid-column: span 2; }
  .hv-sheet { width: 100%; }
  .hv-sheet-meta { grid-template-columns: 1fr; }
}
@media (max-width: 400px) {
  .hv-bento { grid-template-columns: 1fr; }
  .hv-bcard-lg { grid-column: span 1; }
}
/* 减少动效 */
@media (prefers-reduced-motion: reduce) {
  .hv *, .hv *::before, .hv *::after {
    animation-duration: .001ms !important;
    transition-duration: .001ms !important;
  }
}
</style>

<!-- 用户下拉菜单亮色覆盖（teleport 到 body，不能 scoped） -->
<style lang="scss">
.hv-user-menu-light.el-dropdown__popper {
  background: #ffffff !important;
  border: 1px solid rgba(15,23,42,.1) !important;
  box-shadow: 0 18px 42px -18px rgba(15,23,42,.28) !important;
  .el-popper__arrow::before { background: #ffffff !important; border-color: rgba(15,23,42,.1) !important; }
  .el-dropdown-menu { background: #ffffff !important; border: none !important; }
  .el-dropdown-menu__item { color: #334155 !important; }
  .el-dropdown-menu__item:hover { background: rgba(109,40,217,.08) !important; color: #5b21b6 !important; }
  .el-dropdown-menu__item--divided { border-top-color: rgba(15,23,42,.08) !important; }
}
</style>
