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
 *   /product/:id       — 产品详情
 *   /star/:starId      — 星辰详情
 *     /star/:starId/        — 星辰概览
 *     /star/:starId/lumenx  — LumenX 子项目
 *   /cloudweave           — 云织梦（AI小说流水线）
 *     /cloudweave             — 项目仪表盘
 *     /cloudweave/:id         — 创作工作台
 *     /cloudweave/:id/world   — 世界观管理
 *     /cloudweave/:id/agents  — AI Agent 面板
 *     /cloudweave/:id/read    — 阅读模式
 *     /cloudweave/:id/export  — 导出中心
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
  // 管理后台 — 需要管理员权限，使用 AdminLayout 侧边栏布局
  {
    path: '/admin',
    component: () => import('@/views/admin/AdminLayout.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
    children: [
      { path: '', redirect: '/admin/dashboard' },
      { path: 'dashboard', name: 'AdminDashboard', component: () => import('@/views/admin/AdminDashboard.vue') },
      { path: 'users', name: 'AdminUsers', component: () => import('@/views/admin/AdminUserList.vue') },
      { path: 'roles', name: 'AdminRoles', component: () => import('@/views/admin/RoleManagement.vue') },
      { path: 'services', name: 'AdminServices', component: () => import('@/views/admin/ServiceManagement.vue') },
      { path: 'model-keys', name: 'AdminModelKeys', component: () => import('@/views/admin/ModelKeyManagement.vue') },
      { path: 'audit', name: 'AdminAudit', component: () => import('@/views/admin/AuditLog.vue') }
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
  // 星辰详情页 — 包含概览和子项目
  {
    path: '/star/:starId',
    name: 'StarDetail',
    component: () => import('@/views/StarDetailView.vue'),
    children: [
      { path: '', name: 'StarOverview', component: () => import('@/views/star/StarOverview.vue') },
      { path: 'lumenx', name: 'LumenX', component: () => import('@/views/star/CloudForgeLumenX.vue') }
    ]
  },
  // 云织梦 — AI 小说流水生产线（需登录）
  {
    path: '/cloudweave',
    component: () => import('@/views/cloudweave/CloudWeaveLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', name: 'CloudWeaveDashboard', component: () => import('@/views/cloudweave/ProjectDashboard.vue') },
      { path: ':projectId', name: 'CloudWeaveWorkbench', component: () => import('@/views/cloudweave/WritingWorkbench.vue') },
      { path: ':projectId/world', name: 'CloudWeaveWorld', component: () => import('@/views/cloudweave/WorldBuilding.vue') },
      { path: ':projectId/agents', name: 'CloudWeaveAgents', component: () => import('@/views/cloudweave/AgentPanel.vue') },
      { path: ':projectId/read', name: 'CloudWeaveRead', component: () => import('@/views/cloudweave/ReadingMode.vue') },
      { path: ':projectId/export', name: 'CloudWeaveExport', component: () => import('@/views/cloudweave/ExportCenter.vue') }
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
