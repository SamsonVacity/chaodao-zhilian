<!-- 超导智联 · 星环首页 -->
<template>
  <div class="hv" :class="{ 'auth-open': authIntent !== null, 'member-home': isLoggedIn }" :data-theme="theme">
    <HomeAuthPanel v-if="authIntent !== null" :theme="theme" :title="authTitles[authIntent]"
      @close="finishAuth(false)" @success="finishAuth(true)" />

    <!-- ===== 顶栏 ===== -->
    <header class="hv-bar" :inert="overlayOpen">
      <div class="hv-bar-inner">
        <!-- 品牌 -->
        <a class="hv-brand" href="/" aria-label="超导智联首页" @click.prevent="scrollTop">
          <span class="hv-brand-mark" aria-hidden="true">
            <span class="brand-satellite"></span>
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
          <a class="hv-nav-item" href="#studio-apps">应用空间</a>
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
        <NotificationBell v-if="isLoggedIn && user?.id" :key="user.id" :theme="theme" />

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
        <button v-else class="hv-login-btn" type="button" aria-haspopup="dialog" @click="beginAuth('home')">登录</button>
      </div>
    </header>

    <!-- ===== 主内容 ===== -->
    <main class="hv-main" :inert="overlayOpen">

      <!-- 品牌首屏 -->
      <section class="hv-hero-wrap" aria-label="工作台概览">

        <div class="horizon">
          <svg class="field" viewBox="0 0 960 490" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="flux" x1="0" y1="0" x2="1" y2=".8">
                <stop stop-color="#628bff" stop-opacity="0"/><stop offset=".32" stop-color="#837aff"/><stop offset=".53" stop-color="#eee7ff"/><stop offset=".76" stop-color="#50eaff"/><stop offset="1" stop-color="#3371fa" stop-opacity=".08"/>
              </linearGradient>
              <radialGradient id="planet" cx=".75" cy=".12" r=".94">
                <stop stop-color="#75dfff"/><stop offset=".32" stop-color="#4668d9"/><stop offset=".65" stop-color="#182957"/><stop offset="1" stop-color="#080f26"/>
              </radialGradient>
              <radialGradient id="aura"><stop stop-color="#90edff"/><stop offset=".14" stop-color="#6584ff" stop-opacity=".72"/><stop offset="1" stop-color="#455bff" stop-opacity="0"/></radialGradient>
              <g id="rings" transform="translate(516 244) rotate(-19)" stroke="url(#flux)">
                <ellipse v-for="i in 42" :key="i" :rx="247+i*4" :ry="56+i*1.52" :transform="`rotate(${(i-21)*.42})`" :opacity=".18+.38*Math.sin(i*.074)" stroke-width=".85"/>
                <ellipse rx="448" ry="148" opacity=".48" stroke-dasharray="2 7"/>
                <ellipse rx="386" ry="94" stroke-width="1.7"/>
              </g>
              <clipPath id="near"><path d="M0 425 960 94V490H0Z"/></clipPath>
            </defs>
            <circle cx="560" cy="195" r="300" fill="url(#aura)"/>
            <circle v-for="i in 105" :key="i" :cx="(i*i*23+31*i)%955" :cy="(i*139)%481" :r="i%8===0?1.4:.65" fill="#c2d7ff" :opacity=".18+(i%6)*.1"/>
            <use href="#rings"/>
            <circle cx="516" cy="244" r="153" fill="url(#planet)" stroke="url(#flux)" stroke-width="2"/>
            <use href="#rings" clip-path="url(#near)"/>
            <g transform="translate(516 244) rotate(-19)" class="orbit-light" stroke-linecap="round">
              <ellipse rx="386" ry="94" pathLength="1000" stroke="#9aefff" opacity=".26" stroke-width="7" stroke-dasharray="42 958"/>
              <ellipse rx="386" ry="94" pathLength="1000" stroke="#f3ffff" stroke-width="2.6" stroke-dasharray="42 958"/>
              <ellipse rx="448" ry="148" pathLength="1000" stroke="#b5abff" stroke-width="2" stroke-dasharray="22 978"/>
            </g>
            <g class="signal-stars" fill="#cceaff">
              <path v-for="(point,i) in ['218 203','726 92','301 401','803 268','428 44']" :key="point"
                :transform="`translate(${point})`" :style="{ animationDelay: `${-i * 1.35}s` }"
                d="M0-8 Q.7-.7 7 0 Q.7.7 0 8 Q-.7.7-7 0 Q-.7-.7 0-8"/>
            </g>
            <g transform="translate(603 118)"><circle r="72" fill="url(#aura)"/><path d="M-72 0 Q0 2 0 -32 Q0 0 72 0 Q0 0 0 32 Q0 0 -72 0" fill="white"/><circle r="3" fill="white"/></g>
          </svg>
          <div class="intro">
            <template v-if="!isLoggedIn">
              <span class="edition">CDZL　 /　 AI CREATIVE STUDIO</span>
              <h1 class="hv-hero-title" aria-label="超导智联">超导智联</h1>
              <p class="mission">让想象，成为作品。</p>
              <p>从文字到影像，从灵感到创作，探索 AI 的无限可能。</p>
            </template>
            <template v-else>
              <span class="edition">CDZL　 /　 我的工作台</span>
              <h1 class="welcome" :title="displayName">欢迎回来，{{ displayName }}</h1>
              <p v-if="!dramaReadable" role="status">短剧工坊 · {{ homeAccessLabel('drama-workshop') }}</p>
              <p v-else>{{ projectsLoading ? '正在同步项目…' : projectsFailed ? '项目同步失败' : projects.length ? `共 ${projects.length} 个短剧项目` : '从一个新故事开始吧。' }}</p>
            </template>
            <div class="launch">
              <button v-if="!isLoggedIn || (dramaReadable && primaryProject)" type="button" class="hv-cta" @click="isLoggedIn ? onPrimaryAction() : beginAuth('drama')">{{ !isLoggedIn ? '开始创作' : dramaWritable ? '继续创作' : '查看项目' }} <span aria-hidden="true">→</span></button>
              <router-link v-if="dramaWritable" class="new-project" :to="{ path: '/drama', query: { create: '1' } }">＋ 新建项目</router-link>
              <a v-else href="#studio-apps">浏览应用 ↓</a>
            </div>
          </div>
        </div>
        <section v-if="dramaReadable" class="resume">
          <div class="studio-heading"><h2>最近创作</h2><router-link to="/drama">全部项目 →</router-link></div>
          <!-- 最近项目 -->
          <div v-if="isLoggedIn" class="hv-recents" aria-label="最近项目">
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
          </div>

        </section>
        <section id="studio-apps">
          <div class="studio-heading">
            <h2>{{ isLoggedIn && !showAllApps ? '常用应用' : '应用空间' }}</h2>
            <button v-if="isLoggedIn" type="button" class="app-switch" :disabled="checkingGrants" @click="refreshGrants">刷新权限</button>
            <button v-if="isLoggedIn && quickApps.length < bentoApps.length" type="button" class="app-switch"
              :aria-expanded="showAllApps" @click="showAllApps = !showAllApps">
              {{ showAllApps ? '收起应用 ↑' : `全部应用 · ${bentoApps.length} ↓` }}
            </button>
            <span v-else>{{ bentoApps.length }} 款应用</span>
          </div>
          <div class="hv-bento" aria-label="全部应用">
          <template v-if="bentoApps.length">
            <button
              v-for="(a, i) in visibleApps"
              :key="a.id"
              class="hv-bcard"
              :class="[`hv-bcard-${a.id}`, { 'hv-bcard-off': !a.available }]"
              type="button"
              :style="{ '--c': a.color, '--g': gradOf(a), '--delay': `${i * 45}ms` }"
              :aria-label="`${a.name}，${cardStatus(a)}`"
              @click="onCardClick(a)"
            >
              <div class="hv-bcard-bg" aria-hidden="true"></div>
              <span class="hv-bcard-ico" aria-hidden="true" v-html="appIcon(a.id)"></span>
              <div class="hv-bcard-body">
                <h3>{{ a.name }}</h3>
                <p>{{ a.description }}</p>
              </div>
              <div class="hv-bcard-foot">
                <span class="hv-bcard-status" :class="{ off: !a.available || blockedApp(a.id) }">
                  <i aria-hidden="true"></i>
                  {{ cardStatus(a) }}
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
                :aria-disabled="it.app ? blockedApp(it.app.id) : undefined"
                :aria-selected="it.idx === paletteIdx"
                @mouseenter="paletteIdx = it.idx ?? 0"
                @click="runPalette(it)"
              >
                <span class="hv-pal-ico" :style="{ background: it.grad }" v-html="it.icon"></span>
                <span class="hv-pal-txt">
                  <b>{{ it.name }}</b>
                  <small>{{ (it.app && homeAccessLabel(it.app.id)) || it.sub }}</small>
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
            <div><small>状态</small><b :class="sheetApp.available && !blockedApp(sheetApp.id) ? 'ok' : 'off'">{{ cardStatus(sheetApp) }}</b></div>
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
import HomeAuthPanel from '@/components/HomeAuthPanel.vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { MagicStick, Setting, SwitchButton, User } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import NotificationBell from '@/components/NotificationBell.vue'
import { defaultServices, loadHomeServices, type HomeService } from '@/constants/services'
import { listDramaProjects, type DramaProjectSummary } from '@/api/drama'
import { accessLabel, canOpen, canCreate, createWorkshopAccessReader, type WorkshopAccess } from '@/api/workshop-access'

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
const themeKey = computed(() => isLoggedIn.value && user.value?.id
  ? `cdzl-home-theme:account:${encodeURIComponent(String(user.value.id))}`
  : 'cdzl-home-theme')
watch(themeKey, key => {
  theme.value = 'dark'
  try {
    if (localStorage.getItem(key) === 'light') theme.value = 'light'
  } catch { /* Storage may be unavailable in a private window. */ }
}, { immediate: true, flush: 'sync' })
const toggleTheme = () => {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem(themeKey.value, theme.value) } catch { /* ignore */ }
}

/* ===== 应用列表 ===== */
const apps = ref<HomeService[]>(defaultServices)
const refreshApps = async () => {
  const list = await loadHomeServices()
  if (list?.length) apps.value = list
}

// 同一组内保留后台配置的顺序，需管理员权限的入口不排在普通用户常用工具之前。
const grantReader = createWorkshopAccessReader()
const grants = ref<WorkshopAccess | null>(null)
const checkingGrants = ref(false)
const dramaReadable = computed(() => isLoggedIn.value && !!grants.value && canOpen(grants.value.drama))
const dramaWritable = computed(() => dramaReadable.value && canCreate(grants.value!.drama))
const workshopKey = (id: string) => id === 'drama-workshop' ? 'drama' : id === 'meme-studio' ? 'meme' : null
function homeAccessLabel(id: string) {
  const key = workshopKey(id)
  if (!key || !isLoggedIn.value) return ''
  return checkingGrants.value ? '核对权限中…' : accessLabel[grants.value?.[key] ?? 'unavailable']
}
function blockedApp(id: string) {
  const key = workshopKey(id)
  return !!key && isLoggedIn.value && !canOpen(grants.value?.[key] ?? 'unavailable')
}
const appRank = (s: HomeService) => !s.available ? 2 : (blockedApp(s.id) || (s.id === 'webssh' && !isAdmin.value)) ? 1 : 0
const cardStatus = (s: HomeService) => !s.available ? '筹备中' : homeAccessLabel(s.id) || (appRank(s) === 1 ? '仅管理员' : '打开应用 ↗')
const bentoApps = computed(() => [...apps.value].sort((a, b) => appRank(a) - appRank(b)))
const showAllApps = ref(false)
const quickApps = computed(() => bentoApps.value.filter(app => appRank(app) === 0).slice(0, 4))
const visibleApps = computed(() => isLoggedIn.value && !showAllApps.value && quickApps.value.length
  ? quickApps.value : bentoApps.value)
watch(isLoggedIn, () => { showAllApps.value = false })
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
  if (!dramaReadable.value) { projects.value = []; projectsLoading.value = false; return }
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
async function refreshGrants() {
  const id = isLoggedIn.value && user.value?.id ? String(user.value.id) : null
  grantReader.clear()
  grants.value = null
  checkingGrants.value = !!id
  projectRequest++
  projects.value = []
  projectsLoading.value = projectsFailed.value = false
  if (!id) return
  const result = await grantReader.read(id)
  if (!result || !isLoggedIn.value || String(user.value?.id) !== id) return
  grants.value = result
  checkingGrants.value = false
  if (dramaReadable.value) void loadProjects()
}
function recheckGrants() {
  if (document.visibilityState === 'visible' && isLoggedIn.value && !checkingGrants.value) void refreshGrants()
}
onMounted(() => {
  void refreshGrants()
  document.addEventListener('visibilitychange', recheckGrants)
  window.addEventListener('online', recheckGrants)
})
onBeforeUnmount(() => {
  grantReader.clear()
  window.removeEventListener('online', recheckGrants)
  document.removeEventListener('visibilitychange', recheckGrants)
})
// A direct account switch can leave isLoggedIn true. Drop the previous
// account's project list and invalidate in-flight requests before rendering.
watch(() => isLoggedIn.value ? user.value?.id : null, () => {
  projects.value = []
  showAllApps.value = false
  paletteOpen.value = false
  paletteQuery.value = ''
  sheetApp.value = null
  void refreshGrants()
}, { flush: 'sync' })
const filteredProjects = computed(() => projects.value.slice(0, 3))
const primaryProject = computed(() => projects.value[0] || null)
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

const openProject = (p: DramaProjectSummary) => {
  if (!dramaReadable.value || !projects.value.includes(p)) return
  return router.push(`/drama/${encodeURIComponent(p.id)}`)
}
const onPrimaryAction = () => {
  if (!dramaReadable.value) return
  const p = primaryProject.value
  if (p) router.push(`/drama/${encodeURIComponent(p.id)}`)
  else router.push('/drama')
}

/* ===== 应用卡点击 ===== */
const sheetApp = ref<HomeService | null>(null)
const closeSheet = () => { sheetApp.value = null }
const sheetCanOpen = computed(() => {
  if (!sheetApp.value?.available || blockedApp(sheetApp.value.id)) return false
  return sheetApp.value.id !== 'webssh' || isAdmin.value
})
const sheetEntryType = (s: HomeService) => {
  if (['drama-workshop','webssh','meme-studio'].includes(s.id)) return '站内应用'
  return s.url ? '外部链接' : '详情页'
}
const sheetAccessLevel = (s: HomeService) => {
  if (s.id === 'webssh') return isAdmin.value ? '管理员' : '需管理员'
  if (workshopKey(s.id)) return homeAccessLabel(s.id) || '需登录'
  return '公开'
}
const sheetActionLabel = (s: HomeService) => {
  if (!s.available) return '暂未开放'
  if (blockedApp(s.id)) return homeAccessLabel(s.id)
  if (s.id === 'webssh' && !isAdmin.value) return '仅管理员可用'
  return '打开应用'
}
const onCardClick = (s: HomeService) => {
  if (s.available && (s.id !== 'webssh' || isAdmin.value)) { openApp(s); return }
  sheetApp.value = s
}
const openApp = (s: HomeService) => {
  if (blockedApp(s.id)) { showToast(`${s.name}：${homeAccessLabel(s.id)}`); return }
  if (!isLoggedIn.value && s.available && (s.id === 'drama-workshop' || s.id === 'meme-studio')) {
    beginAuth(s.id === 'drama-workshop' ? 'drama' : 'meme')
    return
  }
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
const authTitles = {
  home: '欢迎回来', drama: '登录后开始短剧创作', meme: '登录后制作表情', profile: '登录后管理你的账号',
}
type Intent = keyof typeof authTitles
const authIntent = ref<Intent | null>(null)
const overlayOpen = computed(() => paletteOpen.value || !!sheetApp.value || authIntent.value !== null)
let authOpener: HTMLElement | null = null
function beginAuth(intent: Intent) {
  if (authIntent.value !== null) return
  authOpener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
  paletteOpen.value = false
  sheetApp.value = null
  authIntent.value = intent
}
function finishAuth(success: boolean) {
  const intent = authIntent.value
  authIntent.value = null
  const target = authOpener
  authOpener = null
  if (success && intent && intent !== 'home') {
    const destinations = { drama: '/drama', meme: '/meme', profile: '/profile' }
    void router.push(destinations[intent])
    return
  }
  nextTick(() => {
    const el = target?.isConnected ? target : document.querySelector<HTMLElement>('.hv-user-pill')
    el?.focus({ preventScroll: true })
  })
}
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
  list.push({ kind: 'quick', key: 'q-profile', name: '个人中心', sub: '个人资料与登录安全',
    icon: '◎', grad: 'linear-gradient(135deg,#6056db,#107d9c)',
    run: () => isLoggedIn.value ? go('/profile') : beginAuth('profile') })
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
  if (authIntent.value !== null) return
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
  --c-t3: #9ba8c5;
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
  --c-t3: #54627a;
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


 .horizon { position:relative; isolation:isolate; min-height:clamp(365px,31vw,470px); display:flex; align-items:center; }
.field { position:absolute; z-index:-1; width:72%; right:-3%; top:50%; transform:translateY(-50%); pointer-events:none; }
.intro { padding:40px 0; }
.edition { font:600 11px var(--mono); color:var(--c-t2); letter-spacing:.19em; }
.hv-hero-title { font-size:clamp(60px,6.1vw,94px); line-height:1.18; letter-spacing:.065em; margin:18px 0; font-weight:800; }
.intro p { color:var(--c-t2); font-size:clamp(14px,1.2vw,18px); line-height:1.9; margin:0; }
.launch,.studio-heading { display:flex; gap:24px; align-items:center; }
.launch { margin-top:32px; }
.launch a,.studio-heading a,.studio-heading span { color:var(--c-t2); font-size:14px; text-decoration:none; }
.launch a:hover,.studio-heading a:hover { color:var(--c-accent); }
.studio-heading { justify-content:space-between; margin:0 0 18px; border-top:1px solid var(--c-border-hi); padding-top:24px; }
.studio-heading h2 { font-size:22px; margin:0; letter-spacing:.04em; }
#studio-apps { scroll-margin-top:76px; }
/* 最近项目 */
.hv-recents { display: flex; flex-direction: column; gap: 6px; }
.hv-recent-row {
  display: grid;
  grid-template-columns: 32px minmax(0,1fr) auto 20px;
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
.hv-recent-empty button {
  font-size: 12px; font-family: inherit; color: var(--c-accent);
  background: none; border: none; cursor: pointer; padding: 0; text-decoration: none;
  transition: opacity .14s;
}
.hv-recent-empty button:hover { opacity: .75; }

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

/* 应用空间 */
.hv-bento { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px; }
.hv-bcard { position:relative; border:1px solid var(--c-border); border-radius:20px; padding:22px; text-align:left; background:var(--c-card); font:inherit; color:var(--c-t1); cursor:pointer; display:flex; flex-direction:column; gap:14px; overflow:hidden; transition:transform .2s,border-color .2s; }
.hv-bcard:hover { transform:translateY(-4px); border-color:var(--c); }
.hv-bcard-bg { position:absolute; inset:0; background:radial-gradient(ellipse at top right,var(--c),transparent 67%); opacity:.12; pointer-events:none; }
.hv-bcard-ico { display:grid; place-items:center; width:44px; height:44px; background:var(--g); border-radius:14px; color:white; }
.hv-bcard-body { flex:1; }
.hv-bcard-body h3 { margin:0 0 8px; font-size:18px; }
.hv-bcard-body p { font-size:13px; color:var(--c-t2); line-height:1.75; margin:0; overflow-wrap:anywhere; }
.hv-bcard-foot { font-size:12px; color:var(--c-accent); font-weight:600; }
.hv-bcard-tags { display:none; }
.hv-bcard-off { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; padding:16px; border-radius:14px; background:transparent; gap:10px; }
.hv-bcard-off h3 { margin:0; font-size:15px; }
.hv-bcard-off .hv-bcard-foot {color:var(--c-t3)}
.hv-bcard-off .hv-bcard-body p,.hv-bcard-off .hv-bcard-bg {display:none}
.hv-bcard-off .hv-bcard-ico { width:32px; height:32px; background:var(--c-surf2); color:var(--c-t2); border-radius:9px; }
.hv .hv-hero-wrap { display:flex; flex-direction:column; align-items:stretch; gap:32px; }
.hv .hv-main,.hv .hv-bar-inner { max-width:1400px; padding-inline:clamp(20px,5vw,80px); }
.hv .hv-main { padding-block:0 56px; }
.hv .hv-bar-inner { height:70px; }
.hv .hv-brand-name { font-size:17px; }
.hv .hv-recents { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr)); gap:14px; }
.hv .hv-recent-row { min-width:0; }
.hv .hv-cta { height:48px; padding:0 24px; background:var(--c-t1); color:var(--c-bg); box-shadow:none; }
.hv .hv-cta:hover { box-shadow:0 6px 30px #6c8fff33; }
@media(max-width:1080px){.hv-bento{grid-template-columns:repeat(2,minmax(0,1fr))}.field{width:65%;right:-4%}.intro p{max-width:300px}}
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
/* 窄屏：隐藏部分顶栏元素 */
@media (max-width: 860px) {
  .hv-nav { display: none; }
  .hv-search-trigger span { display: none; }
  .hv-search-trigger { width: 36px; height: 36px; padding: 0; border-radius: 10px; justify-content: center; gap: 0; }
  .hv-search-trigger kbd { display: none; }
}
@media(max-width:760px){
  .hv .hv-bar-inner{gap:6px;height:60px;padding-inline:12px}.hv .hv-brand-name{font-size:14px}.hv-brand{gap:6px;padding:0}.hv-uname,.hv-user-pill svg{display:none}.hv-user-pill{padding:2px}.hv-login-btn{padding:0 12px}
  .horizon{display:flex;flex-direction:column;min-height:0}.intro{text-align:center;padding:32px 0 0}.hv-hero-title{font-size:clamp(44px,12vw,68px);margin:10px 0}.edition{font-size:10px}.intro p{max-width:none;font-size:13px;text-wrap:balance}.launch{justify-content:center;gap:16px;margin-top:18px}.field{position:relative;top:auto;right:auto;transform:none;width:min(108%,510px);order:2;margin:4px 0 -16px}.hv .hv-hero-wrap{gap:18px}.hv .hv-cta{height:44px;padding-inline:16px}.studio-heading{padding-top:16px;margin-bottom:14px}.studio-heading h2{font-size:19px}
}
@media(max-width:580px){.hv-bento{grid-template-columns:minmax(0,1fr);gap:12px}.hv-bcard{padding:16px;gap:10px}.hv-sheet{width:100%}.hv-sheet-meta{grid-template-columns:1fr}}
/* 星环的光流与品牌标志共用青白色高光；不增加画布或逐帧脚本。 */
.hv-brand-mark {
  position:relative; width:36px; height:36px; border-radius:12px;
  background:radial-gradient(circle at 30% 15%,#6562d8,transparent 65%),linear-gradient(145deg,#262664,#0a3056);
  box-shadow:inset 0 0 0 1px #99dfff66,0 4px 16px #3779e52b;
}
.hv-brand-mark svg { width:26px; height:26px; stroke-width:1.5; }
.hv-brand-mark svg ellipse:last-child { stroke:#94f5ff; }
.brand-satellite { position:absolute; inset:5px; pointer-events:none; }
.brand-satellite::before { content:''; position:absolute; left:1px; top:5px; width:4px; height:4px; border-radius:50%; background:white; box-shadow:0 0 6px 2px #50eaff; }
.signal-stars path { opacity:.55; }
.orbit-light ellipse { stroke-dashoffset:-210; }
.hv-bcard-ico { position:relative; overflow:hidden; }
.hv-bcard-ico::after { content:''; position:absolute; inset:0; transform:translateX(-110%); background:linear-gradient(115deg,transparent 25%,#fff6,transparent 75%); }
.hv-bcard:not(.hv-bcard-off) .hv-bcard-ico { box-shadow:inset 0 1px 1px #ffffff65,0 6px 18px color-mix(in srgb,var(--c) 20%,transparent); }
.hv-bcard:focus-visible { outline:2px solid var(--c-accent); outline-offset:3px; }
@keyframes flux-orbit { to { stroke-dashoffset:-1210; } }
@keyframes flux-spin { to { transform:rotate(360deg); } }
@keyframes flux-star { 0%,100% { opacity:.22 } 50% { opacity:.95 } }
@keyframes flux-shine { to { transform:translateX(110%); } }
@keyframes flux-bob { 45% { transform:translateY(-2px) rotate(-9deg) scale(1.09); } }
@keyframes flux-smile { 40% { transform:scaleY(.12); } }
@keyframes flux-pen { 45% { transform:translate(2px,-2px) rotate(12deg); } }
@keyframes flux-cursor { 50% { opacity:.1; } }
@media (prefers-reduced-motion:no-preference) {
  .brand-satellite { animation:flux-spin 8s linear infinite; }
  .hv-brand:is(:hover,:focus-visible) svg { animation:flux-bob .55s ease; }
  .signal-stars path { animation:flux-star 5s ease-in-out infinite; }
  .orbit-light ellipse { animation:flux-orbit 18s linear infinite; }
  .orbit-light ellipse:last-child { animation-duration:29s; animation-direction:reverse; animation-delay:-9s; }
  .field > g:last-child circle:first-child { animation:flux-star 6s ease-in-out infinite; }
  .hv-bcard:is(:hover,:focus-visible,:active) .hv-bcard-ico::after { animation:flux-shine .7s ease-out; }
  .hv-bcard:is(:hover,:focus-visible,:active) .hv-bcard-ico :deep(svg) { animation:flux-bob .54s ease; }
  .hv-bcard-moshu:is(:hover,:focus-visible,:active) .hv-bcard-ico :deep(svg) { animation:flux-pen .6s ease; }
  .hv-bcard-meme-studio:is(:hover,:focus-visible,:active) .hv-bcard-ico :deep(path:last-child) { transform-origin:center; transform-box:fill-box; animation:flux-smile .42s ease; }
  .hv-bcard-webssh:is(:hover,:focus-visible,:active) .hv-bcard-ico :deep(path) { animation:flux-cursor .48s ease 2; }
  .launch .hv-cta span { transition:transform .25s ease; }
  .launch .hv-cta:is(:hover,:focus-visible) span { transform:translateX(4px); }
}
@media (max-width:760px) {
  .hv-brand-mark { width:30px; height:30px; }
  .brand-satellite { inset:2px; }
  .orbit-light ellipse:first-child { display:none; }
}
/* 首屏字标：保留可选中的标题文字，光带仅在字形内部移动。 */
.intro .hv-hero-title {
  --spectrum: #91aaff, #c59aff, #ff95c9, #ffae88, #ffe381, #77efbd, #65e9ff, #91aaff;
  display: inline-flex;
  position: relative;
  font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-weight: 700;
  font-size: clamp(62px, 6.5vw, 98px);
  letter-spacing: .035em;
  line-height: 1.28;
  transform: skewX(-6deg);
  white-space: nowrap;
  filter: drop-shadow(0 3px 0 #38579666) drop-shadow(0 6px 21px #4487ee35);
}
.hv[data-theme="light"] .hv-hero-title {
  --spectrum: #304ac4, #762fc4, #bc2469, #b74216, #925a05, #007650, #006d95, #304ac4;
  filter: drop-shadow(0 2px 0 #5177ac20);
}
@supports (background-clip: text) {
  .intro .hv-hero-title {
    background-image: linear-gradient(90deg, var(--spectrum));
    background-size: 115% 100%;
    background-repeat: repeat-x;
    background-clip: text;
    color: transparent;
  }
}
@keyframes wordmark-flow {
  to { background-position-x: -766.666667%; }
}
@media (prefers-reduced-motion:no-preference) {
  .intro .hv-hero-title { animation:wordmark-flow 12s linear infinite; }
}
@media(max-width:760px) {
  .intro .hv-hero-title { font-size:clamp(36px,14.6vw,72px); }
}
@media(forced-colors:active),print {
  .intro .hv-hero-title { filter:none; color:CanvasText; background:none; animation:none; }
}
/* 桌面优先使用横向空间，内容增加时仍允许自然滚动。 */
@media (min-width: 1024px) {
  .hv .hv-main, .hv .hv-bar-inner { max-width: none; padding-inline: 3.5vw; }
  .hv .hv-bar-inner { height: clamp(54px, 7vh, 76px); }
  .hv .hv-main { min-height: auto; padding-block: 0 2vh; }
  .hv .hv-hero-wrap { display: grid; grid-template-columns: minmax(0,1fr); gap: 0 2vw; }
  .hv .hv-hero-wrap:has(.resume) { grid-template-columns: minmax(0,1fr) clamp(290px,26vw,480px); }
  .horizon { min-height: clamp(240px, 44vh, 680px); }
  .horizon .field { width: 62%; height: 100%; right: 0; }
  .intro { padding: 12px 0; }
  .intro .hv-hero-title { display: flex; width: fit-content; font-size: min(6vw,10vh,120px); margin: 8px 0; }
  .intro p { max-width: 37vw; }
  .launch { margin-top: 2vh; }
  .launch a[href="#studio-apps"] { display: none; }
  .hv-hero-wrap:has(.resume) .intro p { max-width: 26vw; }
  .hv-hero-wrap:has(.resume) .field { width: 56%; }
  .resume { min-width: 0; align-self: center; padding-block: 10px; }
  .resume .studio-heading { border: 0; padding: 0; }
  .hv .hv-recents { grid-template-columns: minmax(0,1fr); gap: 7px; }
  .hv-recent-row { padding: 7px 12px; grid-template-rows: auto 3px; row-gap: 5px; }
  #studio-apps { grid-column: 1 / -1; min-width: 0; }
  .studio-heading { margin-bottom: 1.5vh; padding-top: 1.7vh; }
  .studio-heading h2 { font-size: clamp(18px,2.2vh,26px); }
  .hv-bento { grid-template-columns: repeat(4,minmax(0,1fr)); gap: clamp(10px,1.6vh,22px); }
  .hv-bcard { padding: clamp(12px,2vh,26px); gap: 1.2vh; min-width: 0; }
  .hv-bcard:not(.hv-bcard-off) { min-height: 26vh; }
  .hv-bcard-body h3 { font-size: clamp(16px,1.06vw,22px); }
  .hv-bcard-body p { font-size: clamp(13px,.85vw,16px); line-height: 1.55; }
  .hv-bcard-off { padding-block: clamp(12px,2vh,26px); }
  .hv-bcard-off h3 { font-size: 15px; }
}
@media (min-width:1024px) and (max-height:880px) {
  .horizon { min-height: clamp(230px,42vh,370px); }
  .hv-bcard:not(.hv-bcard-off) {
    display: grid; grid-template-columns: auto minmax(0,1fr);
    align-content: center; column-gap: 12px; min-height: 24vh;
  }
  .hv-bcard:not(.hv-bcard-off) .hv-bcard-body { display: contents; }
  .hv-bcard:not(.hv-bcard-off) h3 { align-self: center; margin: 0; }
  .hv-bcard:not(.hv-bcard-off) p, .hv-bcard:not(.hv-bcard-off) .hv-bcard-foot { grid-column: 1 / -1; }
  .hv-bcard-ico { width: 36px; height: 36px; border-radius: 11px; }
  .hv .hv-cta { height: 42px; }
}
@media (min-width:1024px) and (max-height:700px) {
  .horizon { min-height: 234px; }
  .hv-recent-row { padding-block: 4px; }
  .hv-bcard { padding-block: 9px; }
  .intro .hv-hero-title { margin: 4px 0; }
}

.member-home .welcome { font-size:clamp(26px,3vw,52px); line-height:1.35; margin:14px 0; max-width:34vw; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.member-home .launch { gap:12px; flex-wrap:wrap; }
.member-home .new-project,.app-switch { background:var(--c-surf); color:var(--c-t1); border:1px solid var(--c-border-hi); padding:10px 16px; border-radius:24px; font:600 13px var(--font); cursor:pointer; }
.member-home .new-project:hover,.app-switch:hover { background:var(--c-surf2); border-color:var(--c-accent); }
.member-home .field { opacity:.67; scale:.8; }
.member-home .hv-bento:has(> :nth-child(3):last-child) { grid-template-columns:repeat(3,minmax(0,1fr)); }
@media(max-width:760px) {
  .member-home .welcome { max-width:82vw; }
  .member-home .field { position:absolute; width:68%; right:-4%; top:0; opacity:.22; }
  .member-home .launch { justify-content:center; }
  .member-home .hv-bento:has(> :nth-child(3):last-child) { grid-template-columns:minmax(0,1fr); }
}
@media(prefers-reduced-motion:no-preference) {
  .member-home .welcome,.member-home .resume { animation:hvRise .46s var(--ease) both; }
}
.hv-login-btn { cursor:pointer; border:0; font-family:inherit; }
.intro .mission { color:var(--c-t1); font-weight:600; margin-bottom:6px; font-size:clamp(18px,1.55vw,25px); }
.intro .hv-hero-title { display:flex; width:fit-content; }
@media(max-width:760px) { .intro .hv-hero-title { margin-inline:auto; } }
@media(prefers-reduced-motion:no-preference) {
  .field { transition:translate .56s cubic-bezier(.2,.7,.2,1),scale .56s ease; }
  .auth-open .orbit-light ellipse { animation-play-state:paused; }
  @media(min-width:761px) { .auth-open .field { translate:-23% 0; scale:.86; } }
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
