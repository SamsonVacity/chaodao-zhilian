﻿/**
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

  // 墨枢叙事引擎（PlotPilot）— 星辰入口跳转
  {
    path: '/moshu',
    name: 'Moshu',
    component: () => import('@/views/MoshuHome.vue'),
    meta: { requiresAuth: true, title: '墨枢 — 叙事引擎' },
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
        path: 'invites',
        name: 'AdminInvites',
        component: () => import('@/views/admin/InvitesView.vue'),
      },
      {
        path: 'audit',
        name: 'AdminAudit',
        component: () => import('@/views/admin/AuditLog.vue'),
      },
      {
        path: 'ai-assistant',
        name: 'AdminAiAssistant',
        component: () => import('@/views/admin/AiAssistant.vue'),
      },
      {
        path: 'services',
        name: 'AdminServices',
        component: () => import('@/views/admin/ServiceManagement.vue'),
      },
      {
        path: 'llm-config',
        name: 'AdminLLMConfig',
        component: () => import('@/views/admin/LLMConfigView.vue'),
      },
    ],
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

export default router

