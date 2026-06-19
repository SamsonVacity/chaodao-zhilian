/**
 * 路由配置
 *
 * 页面路由结构：
 *   /                  — 首页（星辰宇宙）
 *   /login             — 登录页
 *   /profile           — 个人中心（需登录）
 *   /settings/users    — 用户管理（需管理员）
 *   /settings/permissions — 权限管理（需管理员）
 *   /admin/*           — 管理后台（需管理员）
 *     /admin/users     — 用户管理
 *     /admin/roles     — 角色管理
 *     /admin/services  — 服务管理
 *     /admin/audit     — 操作审计
 *     /admin/models    — 模型管理
 *   /product/:id       — 产品详情
 *   /star/:starId      — 星辰详情
 *     /star/:starId/        — 星辰概览
 *     /star/:starId/lumenx  — LumenX 子项目
 */
import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'

const routes: RouteRecordRaw[] = [
  // 首页 — 星辰宇宙主界面
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/HomeView.vue')
  },
  // 登录页
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue')
  },
  // 注册页（已隐藏，恢复时取消注释即可）
  // {
  //   path: '/register',
  //   name: 'Register',
  //   component: () => import('@/views/RegisterView.vue')
  // },
  // 个人中心 — 需要登录
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { requiresAuth: true }
  },
  // 用户管理（旧版入口） — 需要管理员权限
  {
    path: '/settings/users',
    name: 'UserList',
    component: () => import('@/views/settings/UserListView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true }
  },
  // 权限管理（旧版入口） — 需要管理员权限
  {
    path: '/settings/permissions',
    name: 'Permissions',
    component: () => import('@/views/settings/PermissionsView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true }
  },
  // 设置页 — 重定向到用户管理
  {
    path: '/settings',
    redirect: '/settings/users'
  },
  // 管理后台 — 需要管理员权限，使用 AdminLayout 侧边栏布局
  {
    path: '/admin',
    component: () => import('@/views/admin/AdminLayout.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
    children: [
      { path: '', redirect: '/admin/center' },
      { path: 'center', name: 'AdminCenter', component: () => import('@/views/admin/AdminCenter.vue') },
      { path: 'users/:id', name: 'AdminUserDetail', component: () => import('@/views/admin/AdminUserDetail.vue') },
      { path: 'models', name: 'AdminModels', component: () => import('@/views/admin/ModelsView.vue') },
      { path: 'terminal', name: 'AdminTerminal', component: () => import('@/views/admin/terminal/TerminalView.vue') }
    ]
  },
  // AI 助手 — 全屏 iframe（独立于 AdminLayout）
  {
    path: '/admin/ai',
    name: 'AdminAiAssistant',
    component: () => import('@/views/admin/AiAssistant.vue'),
    meta: { requiresAuth: true, requiresAdmin: true }
  },
  // 产品详情页
  {
    path: '/product/:id',
    name: 'ProductDetail',
    component: () => import('@/views/ProductDetailView.vue')
  },
  // 星辰详情页
  {
    path: '/star/:starId',
    name: 'StarDetail',
    component: () => import('@/views/StarDetailView.vue'),
  },
  // ── 墨枢 CDZL-PlotPilot ──
  {
    path: '/plotpilot',
    component: () => import('@/views/plotpilot/PlotPilotLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', name: 'PlotPilotHome', component: () => import('@/plotpilot/views/Home.vue') },
      { path: 'book/:slug/workbench', name: 'PlotPilotWorkbench', component: () => import('@/plotpilot/views/Workbench.vue') },
      { path: 'book/:slug/chapter/:id', name: 'PlotPilotChapter', component: () => import('@/plotpilot/views/Chapter.vue') },
      { path: 'book/:slug/cast', name: 'PlotPilotCast', component: () => import('@/plotpilot/views/Cast.vue') },
      { path: 'book/:slug/character-graph', name: 'PlotPilotCharacterGraph', component: () => import('@/plotpilot/views/CharacterGraph.vue') },
      { path: 'book/:slug/location-graph', name: 'PlotPilotLocationGraph', component: () => import('@/plotpilot/views/LocationGraph.vue') },
      { path: 'debug/scheduler', name: 'PlotPilotScheduler', component: () => import('@/plotpilot/components/debug/CharacterSchedulerSimulator.vue') },
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

/**
 * 路由守卫
 * - requiresAuth：未登录用户重定向到登录页
 * - requiresAdmin：非管理员用户重定向到首页
 *
 * 关键：每次守卫触发时都确保 auth store 已从 localStorage 恢复状态，
 * 避免因 store 尚未初始化导致已登录用户被误判为未登录。
 */
router.beforeEach((to, from, next) => {
  if (to.meta.requiresAuth) {
    const authStore = useAuthStore()

    // 确保 store 已从 localStorage 恢复（防止初始化竞态）
    if (!authStore.isLoggedIn) {
      authStore.init()
    }

    if (!authStore.isLoggedIn) {
      ElMessage.warning('请先登录')
      // 将目标路径存入 localStorage，登录后可读取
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

export default router
