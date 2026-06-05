/**
 * 云织梦前端路由配置
 *
 * 注意：nginx proxy_pass 会剥掉 /cloudweave/ 前缀，
 * 所以路由不需要 /cloudweave 前缀。
 *
 * 路由结构：
 *   /             — 项目仪表盘
 *   /:projectId   — 创作工作台
 *   /:projectId/world   — 世界观管理
 *   /:projectId/agents  — AI Agent 面板
 *   /:projectId/read    — 阅读模式
 *   /:projectId/export  — 导出中心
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
