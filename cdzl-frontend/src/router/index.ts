/**
 * 路由配置
 *
 * 页面路由结构：
 *   /                  — 首页（星辰宇宙）
 *   /login             — 登录页
 *   /register          — 注册页
 *   /profile           — 个人中心（需登录）
 *   /settings/users    — 用户管理（需管理员）
 *   /settings/permissions — 权限管理（需管理员）
 *   /admin/*           — 管理后台（需管理员）
 *     /admin/center    — 管理首页
 *     /admin/users     — 用户管理
 *     /admin/roles     — 角色管理
 *     /admin/models    — 模型管理
 *     /admin/terminal  — 终端管理
 *     /admin/invites   — 邀请码管理
 *     /admin/audit     — 操作审计
 *   /product/:id       — 产品详情
 *   /star/:starId      — 星辰详情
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
  // 注册页
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/RegisterView.vue')
  },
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
      { path: 'dashboard', name: 'AdminDashboard', component: () => import('@/views/admin/AdminDashboard.vue') },
      { path: 'users', name: 'AdminUsers', component: () => import('@/views/admin/AdminUserList.vue') },
      { path: 'users/:id', name: 'AdminUserDetail', component: () => import('@/views/admin/AdminUserDetail.vue') },
      { path: 'roles', name: 'AdminRoles', component: () => import('@/views/admin/RoleManagement.vue') },
      { path: 'audit', name: 'AdminAudit', component: () => import('@/views/admin/AuditLog.vue') },
      { path: 'services', name: 'AdminServices', component: () => import('@/views/admin/ServiceManagement.vue') },
      { path: 'models', name: 'AdminModels', component: () => import('@/views/admin/ModelsView.vue') },
      { path: 'terminal', name: 'AdminTerminal', component: () => import('@/views/admin/terminal/TerminalView.vue') },
      { path: 'invites', name: 'AdminInvites', component: () => import('@/views/admin/InvitesView.vue') }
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
  // ═══ 墨枢 PlotPilot — 叙事引擎 ═══
  // 首页 — 小说列表 + 左侧 StatsSidebar
  {
    path: '/plot',
    name: 'PlotNovelList',
    component: () => import('@/views/plot/PlotNovelList.vue'),
    meta: { requiresAuth: true, title: '墨枢 · 叙事引擎' },
  },
  // 工作台 — StatsTopBar + 三栏（章节列表 | 编辑器 | 工具面板）
  {
    path: '/plot/book/:novelId/workbench',
    name: 'PlotWorkbench',
    component: () => import('@/views/plot/PlotWorkbench.vue'),
    meta: { requiresAuth: true, title: '创作工作台' },
  },
  // 章节独立编辑器
  {
    path: '/plot/book/:novelId/chapter/:chapterId',
    name: 'PlotChapter',
    component: () => import('@/views/plot/PlotChapter.vue'),
    meta: { requiresAuth: true, title: '章节编辑器' },
  },
  // 角色关系图
  {
    path: '/plot/book/:novelId/cast',
    name: 'PlotCast',
    component: () => import('@/views/plot/PlotCast.vue'),
    meta: { requiresAuth: true, title: '人物关系网' },
  },
  // 人物关系图谱（ECharts）
  {
    path: '/plot/book/:novelId/character-graph',
    name: 'PlotCharacterGraph',
    component: () => import('@/views/plot/PlotCharacterGraph.vue'),
    meta: { requiresAuth: true, title: '人物关系图' },
  },
  // 地点关系图谱（ECharts）
  {
    path: '/plot/book/:novelId/location-graph',
    name: 'PlotLocationGraph',
    component: () => import('@/views/plot/PlotLocationGraph.vue'),
    meta: { requiresAuth: true, title: '地点关系图' },
  },
  // ========== PlotPilot 子页面（保持一致） ==========
  {
    path: '/plot/novel/:novelId/bible',
    name: 'PlotBible',
    component: () => import('@/views/plot/PlotBible.vue'),
    meta: { requiresAuth: true, title: '世界观设定' },
  },
  {
    path: '/plot/novel/:novelId/planning',
    name: 'PlotPlanning',
    component: () => import('@/views/plot/PlotPlanning.vue'),
    meta: { requiresAuth: true, title: '故事规划' },
  },
  {
    path: '/plot/novel/:novelId/generation',
    name: 'PlotGeneration',
    component: () => import('@/views/plot/PlotGeneration.vue'),
    meta: { requiresAuth: true, title: 'AI 生成' },
  },
  {
    path: '/plot/novel/:novelId/autopilot',
    name: 'PlotAutopilot',
    component: () => import('@/views/plot/PlotAutopilot.vue'),
    meta: { requiresAuth: true, title: '自动推进' },
  },
  {
    path: '/plot/novel/:novelId/knowledge',
    name: 'PlotKnowledge',
    component: () => import('@/views/plot/PlotKnowledge.vue'),
    meta: { requiresAuth: true, title: '知识管理' },
  },
  {
    path: '/plot/novel/:novelId/vector',
    name: 'PlotVector',
    component: () => import('@/views/plot/PlotVector.vue'),
    meta: { requiresAuth: true, title: '向量检索' },
  },
  {
    path: '/plot/novel/:novelId/llm-config',
    name: 'PlotLLMConfig',
    component: () => import('@/views/plot/PlotLLMConfig.vue'),
    meta: { requiresAuth: true, title: 'LLM 配置' },
  },
  // ========== PlotPilot 新模块页面 ==========
  {
    path: '/plot/novel/:novelId/checkpoint',
    name: 'PlotCheckpoint',
    component: () => import('@/views/plot/PlotCheckpoint.vue'),
    meta: { requiresAuth: true, title: '检查点管理' },
  },
  {
    path: '/plot/novel/:novelId/props',
    name: 'PlotProp',
    component: () => import('@/views/plot/PlotProp.vue'),
    meta: { requiresAuth: true, title: '道具管理' },
  },
  {
    path: '/plot/novel/:novelId/evolution',
    name: 'PlotEvolution',
    component: () => import('@/views/plot/PlotEvolution.vue'),
    meta: { requiresAuth: true, title: '世界线演化' },
  },
  {
    path: '/plot/novel/:novelId/workflows',
    name: 'PlotWorkflow',
    component: () => import('@/views/plot/PlotWorkflow.vue'),
    meta: { requiresAuth: true, title: '工作流管理' },
  },
  {
    path: '/plot/novel/:novelId/governance',
    name: 'PlotGovernance',
    component: () => import('@/views/plot/PlotGovernance.vue'),
    meta: { requiresAuth: true, title: '叙事治理' },
  },
  {
    path: '/plot/novel/:novelId/memory',
    name: 'PlotMemory',
    component: () => import('@/views/plot/PlotMemory.vue'),
    meta: { requiresAuth: true, title: '长期记忆' },
  },
  {
    path: '/plot/novel/:novelId/onboarding',
    name: 'PlotOnboarding',
    component: () => import('@/views/plot/PlotOnboarding.vue'),
    meta: { requiresAuth: true, title: '新书向导' },
  },
  {
    path: '/plot/novel/:novelId/codex',
    name: 'PlotCodex',
    component: () => import('@/views/plot/PlotCodex.vue'),
    meta: { requiresAuth: true, title: '叙事法典' },
  },
  {
    path: '/plot/novel/:novelId/manuscript',
    name: 'PlotManuscript',
    component: () => import('@/views/plot/PlotManuscript.vue'),
    meta: { requiresAuth: true, title: '手稿索引' },
  },
  {
    path: '/plot/novel/:novelId/narrative',
    name: 'PlotNarrative',
    component: () => import('@/views/plot/PlotNarrative.vue'),
    meta: { requiresAuth: true, title: '叙事分析' },
  },
  {
    path: '/plot/novel/:novelId/analyst',
    name: 'PlotAnalyst',
    component: () => import('@/views/plot/PlotAnalyst.vue'),
    meta: { requiresAuth: true, title: '叙事分析' },
  },
  {
    path: '/plot/novel/:novelId/reader',
    name: 'PlotReader',
    component: () => import('@/views/plot/PlotReader.vue'),
    meta: { requiresAuth: true, title: '读者模拟' },
  },
  {
    path: '/plot/novel/:novelId/snapshots',
    name: 'PlotSnapshot',
    component: () => import('@/views/plot/PlotSnapshot.vue'),
    meta: { requiresAuth: true, title: '快照管理' },
  },

  {
    path: '/plot/novel/:novelId/taxonomy',
    name: 'PlotTaxonomy',
    component: () => import('@/views/plot/PlotTaxonomy.vue'),
    meta: { requiresAuth: true, title: '分类体系' },
  },
  {
    path: '/plot/novel/:novelId/narrative-facts',
    name: 'PlotNarrativeFacts',
    component: () => import('@/views/plot/PlotNarrativeFacts.vue'),
    meta: { requiresAuth: true, title: '叙事事实' },
  },
  {
    path: '/plot/novel/:novelId/guardrails',
    name: 'PlotGuardrails',
    component: () => import('@/views/plot/PlotGuardrails.vue'),
    meta: { requiresAuth: true, title: '质量护栏' },
  },
  {
    path: '/plot/novel/:novelId/blueprint',
    name: 'PlotBlueprint',
    component: () => import('@/views/plot/PlotBlueprint.vue'),
    meta: { requiresAuth: true, title: '蓝图规划' },
  },
  {
    path: '/plot/novel/:novelId/audit',
    name: 'PlotAudit',
    component: () => import('@/views/plot/PlotAudit.vue'),
    meta: { requiresAuth: true, title: '质量审计' },
  },
  {
    path: '/plot/novel/:novelId/world',
    name: 'PlotWorld',
    component: () => import('@/views/plot/PlotWorld.vue'),
    meta: { requiresAuth: true, title: '世界观' },
  },
  {
    path: '/plot/novel/:novelId/stats',
    name: 'PlotStats',
    component: () => import('@/views/plot/PlotStats.vue'),
    meta: { requiresAuth: true, title: '统计' },
  },
  {
    path: '/plot/novel/:novelId/macro-refactor',
    name: 'PlotMacroRefactor',
    component: () => import('@/views/plot/PlotMacroRefactor.vue'),
    meta: { requiresAuth: true, title: '宏观重构' },
  },
  // ========== 新增后端对齐模块 ==========
  {
    path: '/plot/novel/:novelId/worldline',
    name: 'PlotWorldline',
    component: () => import('@/views/plot/PlotWorldline.vue'),
    meta: { requiresAuth: true, title: '世界线管理' },
  },
  {
    path: '/plot/novel/:novelId/structure',
    name: 'PlotStructure',
    component: () => import('@/views/plot/PlotStructure.vue'),
    meta: { requiresAuth: true, title: '故事结构树' },
  },
  {
    path: '/plot/novel/:novelId/chronicles',
    name: 'PlotChronicles',
    component: () => import('@/views/plot/PlotChronicles.vue'),
    meta: { requiresAuth: true, title: '双螺旋编年史' },
  },
  {
    path: '/plot/novel/:novelId/sandbox',
    name: 'PlotSandbox',
    component: () => import('@/views/plot/PlotSandbox.vue'),
    meta: { requiresAuth: true, title: '沙盒对话' },
  },
  {
    path: '/plot/novel/:novelId/anti-ai',
    name: 'PlotAntiAI',
    component: () => import('@/views/plot/PlotAntiAI.vue'),
    meta: { requiresAuth: true, title: '反AI防御' },
  },
  {
    path: '/plot/novel/:novelId/voice',
    name: 'PlotVoice',
    component: () => import('@/views/plot/PlotVoice.vue'),
    meta: { requiresAuth: true, title: '文风金库' },
  },
  {
    path: '/plot/novel/:novelId/confluence',
    name: 'PlotConfluence',
    component: () => import('@/views/plot/PlotConfluence.vue'),
    meta: { requiresAuth: true, title: '汇流点管理' },
  },
  {
    path: '/plot/novel/:novelId/chapter/:chapterNumber/elements',
    name: 'PlotChapterElements',
    component: () => import('@/views/plot/PlotChapterElements.vue'),
    meta: { requiresAuth: true, title: '章节元素' },
  },
  {
    path: '/plot/novel/:novelId/drafts',
    name: 'PlotDrafts',
    component: () => import('@/views/plot/PlotDrafts.vue'),
    meta: { requiresAuth: true, title: '草稿管理' },
  },
  {
    path: '/plot/novel/:novelId/chapter/:chapterNumber/drafts',
    name: 'PlotChapterDrafts',
    component: () => import('@/views/plot/PlotChapterDrafts.vue'),
    meta: { requiresAuth: true, title: '章节草稿' },
  },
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
