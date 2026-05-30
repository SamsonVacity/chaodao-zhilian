# 云织梦 — 前端设计方案

> AI 小说流水生产线 · 超导智联子项目
> 设计日期：2026-05-30
> 技术栈：Vue3 + Element Plus + Pinia + Canvas/ECharts

---

## 一、项目定位

云织梦是超导智联的子项目，定位为 **AI 小说流水生产线** —— 从世界观构建、大纲生成、AI 分章写作、多 Agent 协作审阅到多平台格式导出的全流程写作工具。

核心差异化：
- **流水线理念**：不是"AI 帮你写"而是"AI 流水线协同写作"
- **多 Agent 编排**：不同 Agent 负责不同角色（大纲师/写手/审阅/润色）
- **世界观深度管理**：人物关系图谱、时间线、地图三位一体

---

## 二、页面结构与路由设计

### 路由表

```
/cloudweave                          → 项目仪表盘（首页）
/cloudweave/:projectId               → 创作工作台
/cloudweave/:projectId/world         → 世界观管理
/cloudweave/:projectId/agents        → AI Agent 面板
/cloudweave/:projectId/read          → 阅读模式
/cloudweave/:projectId/export        → 导出中心
```

### 页面清单

| 路由 | 页面 | 描述 |
|------|------|------|
| `/cloudweave` | ProjectDashboard | 项目卡片网格 + 进度概览 |
| `/cloudweave/:id` | WritingWorkbench | 三栏布局：大纲树 + 编辑器 + AI面板 |
| `/cloudweave/:id/world` | WorldBuilding | 人物/关系/地图/时间线 |
| `/cloudweave/:id/agents` | AgentPanel | 多 Agent 状态/产出监控 |
| `/cloudweave/:id/read` | ReadingMode | 纯净阅读+目录导航 |
| `/cloudweave/:id/export` | ExportCenter | 多格式导出配置 |

---

## 三、组件树设计

### 页面级组件

```
CloudWeaveApp.vue                    # 云织梦根布局（复用超导导航栏）
├── ProjectDashboard.vue             # 项目仪表盘
│   ├── ProjectCard.vue              # 项目卡片（封面/标题/进度条/最近编辑时间）
│   ├── CreateProjectDialog.vue      # 创建项目弹窗
│   └── QuickStats.vue               # 快捷统计（字数/章节/AI调用次数）
│
├── WritingWorkbench.vue             # 创作工作台
│   ├── OutlineTree.vue              # 左侧：大纲树（卷→章→节 拖拽排序）
│   ├── EditorPanel.vue              # 中间：编辑器
│   │   ├── EditorToolbar.vue        # 工具栏（加粗/斜体/标题/H2/评论）
│   │   ├── RichTextEditor.vue       # Tiptap/Quill 富文本编辑器
│   │   └── ChapterNav.vue           # 底部：上/下章节导航
│   └── AiAssistantPanel.vue         # 右侧：AI 助手面板
│       ├── AiChatBubble.vue         # 对话气泡
│       ├── AiPromptTemplates.vue    # 快捷 Prompt 模板
│       └── AiGenerateButton.vue     # 生成按钮（带加载状态）
│
├── WorldBuilding.vue                # 世界观管理
│   ├── CharacterList.vue            # 人物卡片列表
│   │   └── CharacterCard.vue        # 人物卡片（头像/姓名/标签/简介）
│   ├── CharacterDetail.vue          # 人物详情弹窗/抽屉
│   ├── RelationshipGraph.vue        # 关系图谱（力导向图）
│   ├── WorldMap.vue                 # 世界观地图（Canvas/Leaflet）
│   ├── Timeline.vue                 # 时间线组件
│   │   └── TimelineEvent.vue        # 时间线事件卡片
│   └── LocationCard.vue             # 地点卡片
│
├── AgentPanel.vue                   # AI Agent 面板
│   ├── AgentCard.vue                # Agent 状态卡片
│   ├── AgentTaskQueue.vue           # 任务队列
│   └── AgentOutputFeed.vue          # 实时产出流
│
├── ReadingMode.vue                  # 阅读模式
│   ├── ReadingToolbar.vue           # 工具栏（字体/主题/宽度）
│   ├── ReadingContent.vue           # 内容渲染（Markdown→HTML）
│   └── TableOfContents.vue          # 侧边目录（可收起）
│
└── ExportCenter.vue                 # 导出中心
    ├── ExportPreview.vue            # 导出预览
    ├── ExportFormatSelect.vue       # 格式选择（epub/pdf/起点/txt）
    └── ExportProgress.vue           # 导出进度条
```

### 可复用基础组件

| 组件 | 描述 | 复用场景 |
|------|------|----------|
| `GlassCard` | 玻璃拟态卡片封装 | 全局 |
| `GradientButton` | 渐变按钮 | 全局 CTA |
| `GradientText` | 渐变文字 | 标题/强调 |
| `PageHeader` | 页面头部（标题+副标题+操作） | 所有页面 |
| `EmptyState` | 空状态提示 | 无数据时 |
| `LoadingSkeleton` | 骨架屏加载 | 数据加载中 |
| `ConfirmDialog` | 确认弹窗（深色主题） | 删除/覆盖 |
| `StatBadge` | 统计徽章 | 仪表盘/Agent面板 |
| `ProgressRing` | 圆形进度环 | 项目进度 |
| `AnimatedCounter` | 数字滚动动画 | 字数统计 |
| `TouchSlider` | 移动端可滑动容器 | 移动端表格替代 |

---

## 四、关键交互流程

### 流程1：创建项目 → 写大纲

```
[项目仪表盘] → 点击"新建项目"
  → CreateProjectDialog（书名/类型/简介/封面AI生成）
  → 创建成功 → 跳转 WritingWorkbench
  → 左侧 OutlineTree 自动生成空结构（卷1 → 第1章）
  → 用户在树节点上右键 → "AI 生成大纲"
  → AI 返回大纲内容 → 用户确认/微调
  → 大纲确定，开始写作
```

### 流程2：AI 写章节

```
[WritingWorkbench] → 选中大纲节点（如"第3章 初遇"）
  → 右侧 AI 面板选择 Prompt 模板："根据大纲写本章正文"
  → AI 流式输出内容到编辑区
  → 用户审阅修改 → 点击"确认"保存
  → AI 自动更新大纲状态（已写/待写/审核中）
```

### 流程3：多 Agent 协作审查

```
[AgentPanel] → 配置 Agent 流水线
  → 大纲师 Agent: 根据上下文生成下一章大纲
  → 写手 Agent: 根据大纲写正文
  → 审阅 Agent: 检查一致性/逻辑/人物OOC
  → 润色 Agent: 优化文笔/对话/描写
  → 输出最终章节
  → 人工验收 → 合入正文
```

### 流程4：导出

```
[ExportCenter] → 选择导出格式
  → 起点格式：自动添加章节标题格式 + 作者的话
  → 番茄格式：分卷自动编号 + 简介插入
  → epub：生成封面/目录/元数据 → 下载
  → pdf：排版预览 → 确认 → 下载
```

---

## 五、与超导智联集成方案

### 5.1 共享架构

```
frontend/src/
├── cloudweave/                     # 云织梦模块（新增）
│   ├── router.ts                   # 云织梦路由（挂载到 /cloudweave）
│   ├── stores/                     # 云织梦状态
│   │   ├── project.ts              # 项目 CRUD
│   │   ├── outline.ts              # 大纲树状态
│   │   ├── editor.ts               # 编辑器状态
│   │   ├── world.ts                # 世界观数据
│   │   └── agent.ts                # Agent 状态
│   ├── components/                 # 云织梦专用组件
│   │   ├── project/
│   │   ├── workbench/
│   │   ├── world/
│   │   └── agent/
│   └── views/                      # 云织梦页面
│       ├── ProjectDashboard.vue
│       ├── WritingWorkbench.vue
│       ├── WorldBuilding.vue
│       ├── AgentPanel.vue
│       ├── ReadingMode.vue
│       └── ExportCenter.vue
├── api/
│   └── cloudweave.ts               # 云织梦 API
├── stores/                         # 现有 stores（复用）
│   └── auth.ts                     # 复用认证
├── assets/
│   └── styles/                     # 复用 DESIGN.md 变量
└── router/
    └── index.ts                    # 合并云织梦路由
```

### 5.2 路由集成

在超导智联路由中追加云织梦路由：

```typescript
// router/index.ts
{
  path: '/cloudweave',
  component: () => import('@/cloudweave/CloudWeaveApp.vue'),
  meta: { requiresAuth: true },
  children: [
    { path: '', name: 'CloudWeaveDashboard', component: () => import('@/cloudweave/views/ProjectDashboard.vue') },
    { path: ':projectId', name: 'CloudWeaveWorkbench', component: () => import('@/cloudweave/views/WritingWorkbench.vue') },
    { path: ':projectId/world', name: 'CloudWeaveWorld', component: () => import('@/cloudweave/views/WorldBuilding.vue') },
    { path: ':projectId/agents', name: 'CloudWeaveAgents', component: () => import('@/cloudweave/views/AgentPanel.vue') },
    { path: ':projectId/read', name: 'CloudWeaveRead', component: () => import('@/cloudweave/views/ReadingMode.vue') },
    { path: ':projectId/export', name: 'CloudWeaveExport', component: () => import('@/cloudweave/views/ExportCenter.vue') },
  ]
}
```

### 5.3 状态集成

```typescript
// cloudweave/stores/project.ts
import { useAuthStore } from '@/stores/auth'

export const useProjectStore = defineStore('cloudweave-project', () => {
  const auth = useAuthStore()          // 复用认证
  const token = computed(() => auth.token)  // API 请求用

  const projects = ref<Project[]>([])
  const currentProject = ref<Project | null>(null)

  // ... CRUD 操作
})
```

### 5.4 布局集成

`CloudWeaveApp.vue` 作为云织梦的根布局，复用超导智联的导航栏结构：

```vue
<template>
  <div class="cloudweave-app">
    <!-- 复用超导智联的顶部导航栏样式 -->
    <header class="app-header">
      <div class="header-left">
        <el-button link @click="$router.push('/')">← 超导智联</el-button>
        <el-divider direction="vertical" />
        <h1>☁️ 云织梦</h1>
      </div>
      <div class="header-right">
        <span v-if="currentProject">{{ currentProject.name }}</span>
        <el-dropdown><!-- 用户菜单，复用 auth store --></el-dropdown>
      </div>
    </header>
    <div class="cloudweave-body">
      <router-view />
    </div>
  </div>
</template>
```

### 5.5 样式集成

直接引用超导智联的 SCSS 变量和全局样式：

```scss
// cloudweave 组件中
<style lang="scss" scoped>
@import '@/assets/styles/variables';

.workspace {
  background: linear-gradient(180deg, $color-bg-deep, $color-bg-surface);
}

.card {
  @include glass;
  border-radius: $radius-lg;
  @include hover-lift;
}

.primary-btn {
  background: $gradient-primary;
  @include hover-lift;
}
</style>
```

---

## 六、移动端适配策略

### 6.1 布局断点

| 断点 | 宽度 | 布局 |
|------|------|------|
| 手机竖屏 | < 768px | 单栏，底部 Tab 导航 |
| 平板 | 768-1023px | 双栏（大纲+内容） |
| 桌面 | ≥ 1024px | 三栏（大纲+编辑器+AI） |

### 6.2 各页面移动端方案

**创作工作台**（核心页面）
- 桌面：三栏（大纲树 240px + 编辑器 flex + AI面板 320px）
- 平板：双栏（大纲可收起，编辑器 + AI面板）
- 手机：单栏 + 底部 Tab 切换（大纲 / 写作 / AI）
  - 编辑器全屏沉浸
  - AI 面板变为底部抽屉

**世界观管理**
- 关系图谱：Canvas 触控缩放/拖拽
- 人物卡片：横向滑动卡片流
- 时间线：垂直滚动列表替代水平时间线

**项目仪表盘**
- 卡片网格从 3 列 → 2 列 → 1 列
- 统计数字横向滚动

**阅读模式**
- 全屏沉浸阅读
- 目录从侧边栏改为底部弹出抽屉
- 字体大小/主题快速切换条

### 6.3 移动端通用适配

```scss
// 移动端三栏→底部Tab
@media (max-width: 767px) {
  .workbench-layout {
    flex-direction: column;
    height: calc(100vh - 52px);
  }
  
  .outline-panel { display: none; }
  .editor-panel { flex: 1; }
  .ai-panel {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 60vh;
    border-radius: 16px 16px 0 0;
    transform: translateY(calc(100% - 48px)); // 可拖拽展开
  }
  
  .mobile-tabs {
    display: flex;
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 52px;
    background: rgba(10, 10, 26, 0.95);
    backdrop-filter: blur(20px);
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }
}
```

---

## 七、技术选型与依赖

| 类别 | 技术 | 用途 |
|------|------|------|
| 框架 | Vue 3 + Composition API | 核心框架 |
| UI库 | Element Plus 2.x | 基础组件 |
| 状态 | Pinia | 状态管理 |
| 路由 | Vue Router 4 | 路由 |
| 编辑器 | Tiptap (ProseMirror) | 富文本编辑器 |
| 图表 | ECharts 5 + echarts-force | 关系图谱（力导向图） |
| 地图 | Leaflet + Canvas overlay | 世界观地图 |
| Markdown | markdown-it + highlight.js | 阅读模式渲染 |
| 导出 | epub-gen + jspdf + html2canvas | 多格式导出 |
| 拖拽 | vuedraggable (SortableJS) | 大纲树拖拽排序 |
| 动画 | CSS transitions + GSAP (可选) | 页面切换/元素动效 |

### 与超导智联共享

| 资源 | 说明 |
|------|------|
| `auth store` | 登录态/Token/用户信息 |
| `request.ts` / `admin.ts` | Axios 实例 + 拦截器 |
| `_variables.scss` | 设计变量 |
| `_components.scss` | Element Plus 深色覆写 |
| `main.scss` | 全局样式 + 响应式 |
| `index.html` | Plus Jakarta Sans 字体 |
| `vite.config.ts` | 代理配置 |

---

## 八、开发路线图

| 阶段 | 内容 | 预估工时 |
|------|------|----------|
| Phase 0 | 路由模块 + CloudWeaveApp 布局 | 2h |
| Phase 1 | 项目仪表盘（CRUD + 卡片列表）| 3h |
| Phase 2 | 创作工作台（三栏布局 + 大纲树 + 编辑器）| 6h |
| Phase 3 | AI Agent 面板 + AI 对话组件 | 4h |
| Phase 4 | 世界观管理（人物/关系图谱/时间线）| 6h |
| Phase 5 | 阅读模式 + 导出中心 | 3h |
| Phase 6 | 移动端适配 + 测试 | 3h |
| **合计** | | **27h** |
