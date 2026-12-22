/**
 * 路由配置 — 超导智联主站
 *
 * /                    — 首页（星辰宇宙）
 * /login /register     — 认证
 * /profile             — 个人中心
 * /admin/*             — 管理后台
 * /star/:id            — 星辰详情
 * /product/:id         — 产品详情
 */
import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { accessLabel, createWorkshopNavigation } from '@/api/workshop-access'

const routes: RouteRecordRaw[] = [
  // ═══════════════════════════════════════
  // 超导智联主站 — 首页
  // ═══════════════════════════════════════
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/HomeView.vue'),
  },

  // 登录
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue'),
  },

  // 注册
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/RegisterView.vue'),
  },

  // 找回密码（邮箱链接入口，不需要登录）
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('@/views/ForgotPasswordView.vue'),
  },
  {
    path: '/reset-password',
    name: 'ResetPassword',
    component: () => import('@/views/ResetPasswordView.vue'),
  },
  {
    path: '/verify-email',
    name: 'VerifyEmail',
    component: () => import('@/views/VerifyEmailView.vue'),
  },

  // 个人中心
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { requiresAuth: true },
  },

  // 星辰详情
  {
    path: '/star/:starId',
    name: 'StarDetail',
    component: () => import('@/views/StarDetailView.vue'),
  },

  // 短剧工坊（统一外壳）
  //   /drama              工坊首页：?view=projects（默认，项目列表）/ ?view=overview（跨项目总览）
  //   /drama/:id          项目工作台：?tab=pipeline|matrix|source|memory|review
  //
  // 2026-12-16 布局重设计：
  //   - 取消独立的 /drama/all，总览并入 /drama?view=overview；
  //   - 旧地址全部重定向到新规范地址；
  //   - 旧版 /settings/* 已被管理中心 tabs 取代，重定向过去。
  {
    path: '/drama',
    name: 'DramaWorkshop',
    component: () => import('@/views/drama/DramaWorkshopView.vue'),
    meta: { requiresAuth: true, workshop: 'drama' },
  },
  {
    path: '/drama/all',
    redirect: (to) => ({ path: '/drama', query: { ...to.query, view: 'overview' } }),
  },
  {
    path: '/drama/progress',
    redirect: (to) => ({ path: '/drama', query: { ...to.query, view: 'overview' } }),
  },
  { path: '/drama/outputs', redirect: '/drama' },
  {
    path: '/drama/:id',
    name: 'DramaWorkbench',
    component: () => import('@/views/drama/DramaWorkbenchView.vue'),
    meta: { requiresAuth: true, workshop: 'drama' },
  },

  // 表情工坊：模板化表情包 / GIF 生成
  {
    path: '/meme',
    name: 'MemeStudio',
    component: () => import('@/views/meme/MemeStudioView.vue'),
    meta: { requiresAuth: true, workshop: 'meme' },
  },

  // 旧版设置页 → 管理中心对应 tab
  { path: '/settings', redirect: '/admin/center?tab=users' },
  { path: '/settings/users', redirect: '/admin/center?tab=users' },
  { path: '/settings/permissions', redirect: '/admin/center?tab=roles' },

  // 管理后台
  {
    path: '/admin',
    component: () => import('@/views/admin/AdminLayout.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
    children: [
      { path: '', redirect: '/admin/center' },
      {
        path: 'center',
        name: 'AdminCenter',
        component: () => import('@/views/admin/AdminCenter.vue'),
      },
      // 旧的独立管理页已被 /admin/center?tab=... 取代，保留重定向避免旧书签失效
      { path: 'dashboard', redirect: '/admin/center?tab=dashboard' },
      { path: 'users', redirect: '/admin/center?tab=users' },
      { path: 'roles', redirect: '/admin/center?tab=roles' },
      { path: 'audit', redirect: '/admin/center?tab=audit' },
      { path: 'services', redirect: '/admin/center?tab=services' },
      {
        path: 'users/:id',
        name: 'AdminUserDetail',
        component: () => import('@/views/admin/AdminUserDetail.vue'),
      },
      {
        path: 'models',
        name: 'AdminModels',
        component: () => import('@/views/admin/ModelsView.vue'),
      },
      {
        path: 'terminal',
        name: 'AdminTerminal',
        component: () => import('@/views/admin/terminal/TerminalView.vue'),
      },
    ],
  },

  // 【2026-11-29】兜底路由：未匹配的路径不再渲染成「只有星空背景的白页」。
  // 旧的 /cloud-forge、/webssh 这类地址（历史书签、后台 services.url 的旧值）
  // 会转到对应的星辰详情页；其余无法识别的路径回首页。
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    redirect: (to) => {
      const slug = to.path.replace(/^\/+|\/+$/g, '')
      const legacy = ['cloud-forge', 'mirror-world', 'voice-soul', 'code-genie', 'flow-market', 'webssh', 'drama-workshop', 'moshu']
      if (legacy.includes(slug)) return { path: `/star/${slug}` }
      return { path: '/' }
    },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

/**
 * 路由守卫
 */
router.beforeEach((to, _from, next) => {
  if (to.meta.requiresAuth) {
    const authStore = useAuthStore()

    if (!authStore.isLoggedIn) {
      authStore.init()
    }

    if (!authStore.isLoggedIn) {
      ElMessage.warning('请先登录')
      localStorage.setItem('loginRedirect', to.fullPath)
      return next({ path: '/login', query: { redirect: to.fullPath } })
    }

    if (to.meta.requiresAdmin && authStore.user?.role !== 'admin') {
      ElMessage.error('仅管理员可访问此页面')
      return next('/')
    }
  }
  next()
})

// Run after login/role checks but before lazy loading workshop views.
const checkWorkshop = createWorkshopNavigation()
router.beforeEach(async to => {
  // Only the explicit creation intent needs write; the ordinary list stays readable.
  const createProject = to.name === 'DramaWorkshop' && 'create' in to.query
  const app = to.meta.workshop
  const auth = useAuthStore()
  const decision = await checkWorkshop(
    app === 'drama' || app === 'meme' ? app : undefined,
    () => auth.isLoggedIn && auth.user?.id ? String(auth.user.id) : null,
    createProject,
  )
  if (typeof decision === 'object') {
    ElMessage.warning(`${app === 'drama' ? '短剧工坊' : '表情工坊'}：${accessLabel[decision.query.access]}`)
  }
  return decision
})

/**
 * 版本更新自愈
 * 【2026-11-29 修订】每次重新构建，JS 文件名（hash）都会变。若用户标签页里还开着旧版页面，
 * 点「个人中心 / 管理后台」这类懒加载页面时，浏览器会去要已经不存在的旧文件 → 404，
 * 表现就是「点了没任何反应」。这里在真正发生懒加载 chunk 失败时整页刷新一次，拿到新版本。
 *
 * 【重要】不要再监听 vite:preloadError 去 reload！该事件是 Vite 的 modulepreload polyfill
 * 在预加载请求被取消/中断时派发的，属于高频误报（实测每次首屏加载都会触发一次，即使所有
 * chunk 都是 200）。据此 reload 会制造「reload → 中断预加载 → 再 reload」死循环，
 * 表现就是每次访问都弹「请强制刷新」。这里只做 preventDefault 阻止 Vite 默认行为。
 */
const CHUNK_RELOAD_KEY = 'cdzl_chunk_reload_at'

function isChunkLoadError(error: any): boolean {
  const msg = String(error?.message || error || '')
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|Unable to preload CSS/i.test(msg)
}

function recoverFromChunkError(): void {
  // 同一标签页会话内只自动重载一次：reload 后标记仍在 sessionStorage，
  // 若重载后依然失败则静默放弃，不再反复弹提示骚扰用户。
  if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) return
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
  location.reload()
}

// Vite 预加载失败事件多为 prefetch 被取消的误报，只阻止默认行为，不 reload
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
})

// 真正的懒加载路由 chunk 失败（用户点击导航时触发），才做自愈重载
router.onError((error) => {
  if (isChunkLoadError(error)) recoverFromChunkError()
})

export default router
