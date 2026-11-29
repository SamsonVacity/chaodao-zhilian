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

  // 个人中心
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { requiresAuth: true },
  },

  // 产品详情
  {
    path: '/product/:id',
    name: 'ProductDetail',
    component: () => import('@/views/ProductDetailView.vue'),
  },

  // 星辰详情
  {
    path: '/star/:starId',
    name: 'StarDetail',
    component: () => import('@/views/StarDetailView.vue'),
  },

  // 短剧进度看板（只读；数据来自 cdzl-drama sidecar）
  {
    path: '/drama/progress',
    name: 'DramaProgress',
    component: () => import('@/views/DramaProgressView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/drama',
    redirect: '/drama/progress',
  },

  // 设置
  {
    path: '/settings/users',
    name: 'UserList',
    component: () => import('@/views/settings/UserListView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/settings/permissions',
    name: 'Permissions',
    component: () => import('@/views/settings/PermissionsView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/settings',
    redirect: '/settings/users',
  },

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
      {
        path: 'dashboard',
        name: 'AdminDashboard',
        component: () => import('@/views/admin/AdminDashboard.vue'),
      },
      {
        path: 'users',
        name: 'AdminUsers',
        component: () => import('@/views/admin/AdminUserList.vue'),
      },
      {
        path: 'users/:id',
        name: 'AdminUserDetail',
        component: () => import('@/views/admin/AdminUserDetail.vue'),
      },
      {
        path: 'roles',
        name: 'AdminRoles',
        component: () => import('@/views/admin/RoleManagement.vue'),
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
      {
        path: 'audit',
        name: 'AdminAudit',
        component: () => import('@/views/admin/AuditLog.vue'),
      },
      {
        path: 'services',
        name: 'AdminServices',
        component: () => import('@/views/admin/ServiceManagement.vue'),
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

/**
 * 版本更新自愈
 * 【2026-11-29】每次重新构建，JS 文件名（hash）都会变。若用户标签页里还开着旧版页面，
 * 点「个人中心 / 管理后台」这类懒加载页面时，浏览器会去要已经不存在的旧文件 → 404，
 * 表现就是「点了没任何反应」。这里检测到就直接整页刷新一次，拿到新版本。
 * 10 秒内只自动刷一次，避免死循环；仍失败则提示用户手动强刷。
 */
const CHUNK_RELOAD_KEY = 'cdzl_chunk_reload_at'

function isChunkLoadError(error: any): boolean {
  const msg = String(error?.message || error || '')
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|Unable to preload CSS/i.test(msg)
}

function recoverFromChunkError(): void {
  const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0)
  if (Date.now() - last < 10_000) {
    ElMessage.error('页面版本已更新，请按 Ctrl+Shift+R（Mac: Cmd+Shift+R）强制刷新')
    return
  }
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
  location.reload()
}

// Vite 在预加载 chunk 失败时会派发该事件
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  recoverFromChunkError()
})

router.onError((error) => {
  if (isChunkLoadError(error)) recoverFromChunkError()
})

export default router

