# 云织梦 开发计划

> 版本：v1.0 | 日期：2026-05-30
> 项目：~/Project Development/超导智联/cloudweave-backend/
> 前端：~/Project Development/超导智联/frontend/src/views/cloudweave/

---

## 一、可利用的开发技能

### 已安装的开发 Skills

| 技能 | 用途 | 应用阶段 |
|------|------|----------|
| **frontend-craft** | 前端工程化全家桶（13个Agent + 40个技能 + 代码审查/安全/性能/无障碍） | 全程 |
| **full-stack-skills** | React最佳实践(40+规则) + Web设计审查(100+规则) | 全程 |
| **tdd** | 测试驱动开发 | 全程 |
| **code-review-assistant** | 代码审查 | 全程 |
| **improve-codebase-architecture** | 架构优化 | P0 架构设计 |
| **e2e-testing** | 端到端测试 | P1+ |
| **sql-toolkit** | 数据库操作 | P0 数据库设计 |
| **ui-design** | UI 设计 | P0 前端设计 |
| **ui-ux-pro-max** | 设计系统（67种风格/161种配色/57种字体） | P0 前端设计 |
| **awesome-design-md** | DESIGN.md 设计系统 | P0 前端设计 |
| **ai-doc** | 文档生成 | 全程 |
| **cascade-reasoning** | 复杂推理 | AI Prompt 设计 |
| **data-analyst** | 数据分析 | P2 统计功能 |
| **diagnose** | 问题诊断 | 全程 |
| **investigate** | 代码调查 | 全程 |
| **review** | 代码审查 | 全程 |

### EvoMap 资产

- 已购买 537 个资产，可通过 `node index.js sync` 查看
- 可搜索写作/Agent/前端相关资产辅助开发

---

## 二、开发阶段

### P0：MVP 核心（第1-2月）

**目标：** 用户能创建项目 → 生成大纲 → AI 写单章 → 基础编辑

#### 后端任务（铸锋）

| # | 任务 | 技能 | 预估 |
|---|------|------|------|
| 1 | 项目初始化：NestJS 项目 + Docker + 数据库迁移 | — | 4h |
| 2 | cw_projects CRUD API | sql-toolkit | 3h |
| 3 | cw_chapters CRUD API | sql-toolkit | 3h |
| 4 | cw_outlines CRUD API（树形结构） | sql-toolkit | 4h |
| 5 | AI 模型适配层（OpenAI SDK 兼容） | — | 4h |
| 6 | 大纲生成 AI（调用 novel-outliner） | novel-outliner, cascade-reasoning | 4h |
| 7 | 单章写作 AI（调用 zh-novel-writer） | zh-novel-writer | 4h |
| 8 | Prompt 模板管理 | ai-doc | 2h |
| 9 | JWT Auth 集成（复用超导智联） | — | 2h |
| 10 | Nginx 代理配置 + Docker 部署 | — | 2h |

#### 前端任务（琢玉）

| # | 任务 | 技能 | 预估 |
|---|------|------|------|
| 1 | 云织梦路由 + 布局（复用超导导航栏） | ui-design | 3h |
| 2 | 项目仪表盘（项目卡片 + 创建弹窗） | ui-ux-pro-max | 4h |
| 3 | 创作工作台（三栏布局：大纲+编辑器+AI） | ui-design | 6h |
| 4 | 大纲树组件（拖拽排序） | — | 4h |
| 5 | 富文本编辑器（Tiptap 集成） | — | 4h |
| 6 | AI 助手面板（对话 + 生成按钮） | — | 3h |
| 7 | 移动端适配 | ui-ux-pro-max | 3h |

#### 秘苏（协调）

| # | 任务 |
|---|------|
| 1 | 安装并配置 novel-outliner / zh-novel-writer 技能 |
| 2 | 协调前后端 API 对齐 |
| 3 | Prompt 模板设计和优化 |
| 4 | 集成测试和验收 |

---

### P1：流水线 + 并行（第3-4月）

**目标：** 7阶段流水线 + 多Agent并行写作 + 章节管理

#### 后端任务

| # | 任务 | 技能 | 预估 |
|---|------|------|------|
| 1 | BullMQ 任务队列集成 | — | 4h |
| 2 | 流水线引擎（7阶段调度） | cascade-reasoning | 8h |
| 3 | 多Agent并行写作（DraftAgent × N） | zh-novel-writer | 6h |
| 4 | 连贯性检查（ReviseAgent） | novel-quality-checker | 4h |
| 5 | 润色Agent | zh-novel-writer | 3h |
| 6 | cw_characters 人物管理 API | sql-toolkit | 3h |
| 7 | cw_world_settings 世界观 API | sql-toolkit | 3h |
| 8 | 流水线状态 API + WebSocket 实时推送 | — | 4h |
| 9 | Agent 任务队列 API | — | 3h |

#### 前端任务

| # | 任务 | 技能 | 预估 |
|---|------|------|------|
| 1 | 流水线控制面板（启动/暂停/恢复） | ui-design | 3h |
| 2 | Agent 面板（状态卡片 + 任务队列 + 实时产出） | ui-ux-pro-max | 6h |
| 3 | 人物管理页面（卡片列表） | ui-design | 3h |
| 4 | 世界观管理页面 | ui-design | 3h |
| 5 | 章节编辑器增强（版本对比 + AI重写） | — | 4h |
| 6 | 进度可视化（阶段进度条 + 字数统计） | — | 3h |

---

### P2：世界观 + 可视化（第5月）

**目标：** 人物关系图谱 + 时间线 + 知识管理

#### 后端任务

| # | 任务 | 预估 |
|---|------|------|
| 1 | 人物关系图谱数据结构 | 3h |
| 2 | 时间线数据结构 | 2h |
| 3 | 知识库搜索（全文检索） | 3h |
| 4 | 生成历史版本管理 | 3h |

#### 前端任务

| # | 任务 | 技能 | 预估 |
|---|------|------|------|
| 1 | 关系图谱（ECharts 力导向图） | — | 6h |
| 2 | 时间线组件（Canvas 可交互） | — | 6h |
| 3 | 人物详情页（完整档案） | ui-design | 3h |
| 4 | 知识库搜索页面 | — | 3h |

---

### P3：导出 + 推演（第6月）

**目标：** 多格式导出 + MiroFish式推演

#### 后端任务

| # | 任务 | 预估 |
|---|------|------|
| 1 | EPUB 导出 | 4h |
| 2 | PDF 导出 | 3h |
| 3 | 起点/番茄/晋江格式导出 | 4h |
| 4 | AI 封面生成 | 3h |
| 5 | 多Agent推演引擎（MiroFish式） | 8h |

#### 前端任务

| # | 任务 | 预估 |
|---|------|------|
| 1 | 导出中心页面 | 3h |
| 2 | 导出预览 | 3h |
| 3 | 阅读模式 | 4h |
| 4 | 推演结果可视化 | 4h |

---

## 三、技术栈

| 层 | 技术 | 说明 |
|----|------|------|
| 前端 | Vue3 + Element Plus + Pinia + Tiptap + ECharts | 与超导智联一致 |
| 后端 | NestJS + TypeORM + BullMQ | 与超导智联一致 |
| 数据库 | PostgreSQL（共享，cw_ 前缀） | 复用超导智联 |
| AI | OpenAI SDK 兼容（GPT/Claude/DeepSeek/MiniMax） | 多模型切换 |
| 存储 | 本地 .cloudweave/ 目录 | 中间数据持久化 |
| 部署 | Docker + Nginx | 端口 3200 |

---

## 四、里程碑

| 阶段 | 时间 | 交付物 | 验收标准 |
|------|------|--------|----------|
| **P0 MVP** | 第1-2月 | 项目创建 + 大纲 + 单章写作 + 编辑器 | 能创建项目，AI 生成大纲和章节 |
| **P1 流水线** | 第3-4月 | 7阶段流水线 + 并行Agent | 能自动写30章小说 |
| **P2 世界观** | 第5月 | 人物图谱 + 时间线 | 能可视化人物关系 |
| **P3 导出** | 第6月 | 多格式导出 + 推演 | 能导出 epub/pdf |

---

## 五、Agent 分工

| Agent | 负责模块 | 使用的技能 |
|-------|---------|-----------|
| **铸锋** | 后端 API、数据库、AI 集成、任务队列 | sql-toolkit, tdd, cascade-reasoning |
| **琢玉** | 前端页面、组件、交互、移动端 | ui-design, ui-ux-pro-max |
| **弈策** | AI Prompt 设计、模型选择策略 | cascade-reasoning, data-analyst |
| **秘苏** | 协调、验收、文档、技能配置 | ai-doc, code-review-assistant |

---

## 六、第一步行动

### 立即可做

1. **秘苏：** 配置 novel-outliner / zh-novel-writer / novel-quality-checker 技能
2. **铸锋：** 创建 cloudweave-backend 项目骨架（NestJS + Docker）
3. **琢玉：** 创建 cloudweave 前端路由和基础布局
4. **弈策：** 设计 AI Prompt 模板（大纲生成 + 章节写作）

### 依赖关系

```
铸锋后端骨架 ──→ 琢玉前端页面（需要 API）
    ↓
秘苏配置技能 ──→ 铸锋 AI 集成（需要 Prompt）
    ↓
弈策 Prompt ──→ 铸锋 AI 集成（需要模板）
```

### 建议执行顺序

```
第1周：铸锋后端骨架 + 琢玉前端布局 + 秘苏配置技能
第2周：铸锋 CRUD API + 琢玉项目仪表盘 + 弈策 Prompt 设计
第3周：铸锋 AI 集成 + 琢玉创作工作台
第4周：联调 + 测试 + 验收
```
