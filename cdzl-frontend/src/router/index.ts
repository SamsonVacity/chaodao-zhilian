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

  // 短剧工坊
  //   /drama          创作列表（项目增删改查）
  //   /drama/:id      项目页（一页五个标签，看和做合在一起）
  //                     ?tab=pipeline 流水线（动手）· ?tab=matrix 总览
  //                     ?tab=source 原著 · ?tab=media 成片 · ?tab=files 文件
  //   /drama/all      全部项目（跨项目矩阵，原是 /drama/progress）
  // 顺序有讲究：all 必须排在 :id 前面，否则会被当成项目 id。
  //
  // /drama/progress 与 /drama/outputs 已合并进项目页，旧链接留重定向：
  //   progress → 不能猜是哪部剧，落到「全部项目」；
  //   outputs  → 单部剧的成片在 ?tab=media，同样先落到「全部项目」再挑。
  {
    path: '/drama',
    name: 'DramaWorkshop',
    component: () => import('@/views/drama/DramaWorkshopView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/drama/all',
    name: 'DramaAll',
    component: () => import('@/views/drama/DramaAllView.vue'),
    meta: { requiresAuth: true },
  },
  { path: '/drama/progress', redirect: '/drama/all' },
  { path: '/drama/outputs', redirect: '/drama/all' },
  {
    path: '/drama/:id',
    name: 'DramaWorkbench',
    component: () => import('@/views/drama/DramaWorkbenchView.vue'),
    meta: { requiresAuth: true },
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

