/**
 * 云织梦前端路由配置
 *
 * vite base: '/cloudweave/' 使所有静态资源路径以 /cloudweave/ 开头。
 * vue-router history base: '/cloudweave/' 会从浏览器 URL 中剥离此前缀。
 * 因此路由定义中不需要 /cloudweave 前缀。
 *
 * 浏览器 URL → 内部路由：
 *   /cloudweave/             → /
 *   /cloudweave/:projectId   → /:projectId
 *   /cloudweave/:projectId/world → /:projectId/world
 */
import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('@/views/cloudweave/CloudWeaveLayout.vue'),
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
  history: createWebHistory('/cloudweave/'),
  routes
})

export default router
