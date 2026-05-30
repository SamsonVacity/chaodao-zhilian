# 云织梦 (CloudWeave) — 产品设计方案

> 版本：v1.0 | 日期：2026-05-30
> 定位：超导智联子项目 · AI 小说流水生产线

---

## 一、产品定位

**一句话定义：** 云织梦是一个基于多 Agent 群体智能协作的 AI 小说流水生产线——不是"AI 帮你写"，而是一个由 Orchestrator 统一调度的 Agent 工作室（大纲师/写手/审阅/润色/角色/场景 6 类 Agent）分工协作完成创作。

### 核心卖点

| 卖点 | 说明 | 对比竞品 |
|------|------|----------|
| **多 Agent 群体智能** | 6 类 Agent 协作写作，不是一个 Agent 独写 | sumeru/novel-control-station 都是单 Agent |
| **7 阶段流水线** | 构思→人物→大纲→初稿→修订→润色→汇编，全自动推进 | sumeru 有类似流程但无并行 |
| **MiroFish 式推演** | 多 Agent 模拟读者反应，预测剧情走向 | 独创 |
| **世界观深度管理** | 人物关系图谱 + 时间线 + 地图三位一体 | 51mazi 有类似功能但非 AI 驱动 |
| **Web 原生** | 浏览器直接用，免安装 | 51mazi 是桌面应用 |
| **多平台导出** | 起点/番茄/晋江/epub/pdf 一键导出 | sumeru 支持，其他不支持 |

---

## 二、功能模块

### 模块架构

```
┌─────────────────────────────────────────────────────────┐
│                    云织梦 (CloudWeave)                    │
├─────────┬──────────┬──────────┬──────────┬──────────────┤
│  种子    │  世界观   │  流水线   │  可视化   │  发布        │
│  输入    │  管理    │  引擎    │  阅读    │  导出        │
├─────────┼──────────┼──────────┼──────────┼──────────────┤
│ 题材选择 │ 人物管理  │ 7阶段AI  │ 关系图谱  │ 多平台格式   │
│ 受众定位 │ 关系图谱  │ 并行写作  │ 时间线   │ epub/pdf/txt │
│ 风格设定 │ 时间线   │ 质检审查  │ 地图    │ 起点/番茄/晋江│
│ 一句话梗 │ 地图    │ 润色优化  │ 纯净阅读  │ 封面生成     │
│ 概       │ 势力设定  │ 版本对比  │ 批注    │              │
└─────────┴──────────┴──────────┴──────────┴──────────────┘
```

### 模块详解

#### 1. 种子输入
- 用户输入：题材（玄幻/科幻/都市/悬疑）、受众（男频/女频）、风格（爽文/精品/古风）、一句话梗概
- AI 根据输入生成：世界观框架、主线剧情、3-5 个核心冲突
- 输出：种子文件（JSON Schema 结构化）

#### 2. 世界观管理（借鉴 51mazi）
- **人物管理**：卡片式人物档案（姓名/性格/动机/缺陷/弧光）
- **关系图谱**：力导向图，可视化人物关系网络
- **时间线**：事件时间轴，支持拖拽编辑
- **地图**：世界观地图标注（可选，后期扩展）
- **势力设定**：门派/组织/阵营的档案管理

#### 3. 7 阶段流水线引擎（借鉴 sumeru + novel-control-station）

| 阶段 | 名称 | Agent | 输入 | 输出 |
|------|------|-------|------|------|
| 1 | 构思 | ConceptAgent | 种子输入 | 世界观框架 + 主线剧情 |
| 2 | 人物 | CharacterAgent | 世界观 | 角色档案 + 关系图 |
| 3 | 大纲 | OutlineAgent | 世界观 + 人物 | 章节大纲树（卷→章→节） |
| 4 | 初稿 | DraftAgent × N | 大纲 + 世界观 + 人物 | 章节正文（并行生成） |
| 5 | 修订 | ReviseAgent | 初稿 + 世界观 | 连贯性检查 + 修订版 |
| 6 | 润色 | PolishAgent | 修订稿 | 文笔优化 + 风格统一 |
| 7 | 汇编 | CompileAgent | 润色稿 | 最终版 + 导出文件 |

**并行策略（借鉴 MiroFish）：**
- 阶段 4（初稿）支持多 Agent 并行：每个 Agent 负责 3-5 章
- Orchestrator 负责：任务分配、进度跟踪、结果汇总、冲突解决
- 每个 Agent 读取相同的世界观 + 人物档案，确保一致性

#### 4. 可视化与阅读
- **关系图谱**：ECharts 力导向图
- **时间线**：Canvas 绘制的可交互时间轴
- **纯净阅读**：类似小说阅读器，支持目录导航、字体调整、夜间模式
- **批注系统**：在任意段落添加 AI 或人工批注

#### 5. 导出中心
- **格式**：epub、pdf、txt、起点格式、番茄格式、晋江格式
- **封面生成**：AI 根据小说内容生成封面图
- **预览**：导出前可预览效果

---

## 三、技术架构

### 3.1 整体架构

```
┌──────────────────────────────────────────────────────┐
│                    浏览器 (Vue3 + Element Plus)        │
├──────────────────────────────────────────────────────┤
│                 Nginx 反向代理 (cdzl.cloud)            │
├──────────────┬───────────────┬───────────────────────┤
│  超导智联     │  云织梦后端    │  AI 调用层             │
│  (端口 9000)  │  (端口 3200)  │  (OpenAI 兼容)         │
│  用户/JWT     │  项目/章节    │  GPT/Claude/DeepSeek   │
│  产品/分类    │  流水线/Agent  │  MiniMax/Kimi          │
├──────────────┴───────────────┴───────────────────────┤
│              PostgreSQL (100.90.144.106:5433)          │
│              users | cw_* tables | products           │
├──────────────────────────────────────────────────────┤
│              文件存储 (.cloudweave/ 目录)               │
│              项目数据 | 中间产物 | 导出文件              │
└──────────────────────────────────────────────────────┘
```

### 3.2 技术栈

| 层 | 技术 | 理由 |
|----|------|------|
| 前端 | Vue3 + Element Plus + Pinia | 与超导智联一致，复用组件和样式 |
| 富文本 | Tiptap (ProseMirror) | Vue3 原生，扩展性强，支持协作编辑 |
| 图表 | ECharts | 关系图谱、时间线、统计图表 |
| 后端 | NestJS + TypeORM | 与超导智联一致，复用 auth/guard |
| 数据库 | PostgreSQL (共享) | 复用超导智联数据库，cw_ 前缀区分 |
| 任务队列 | BullMQ (Redis) | AI 并行任务调度 |
| AI 调用 | OpenAI SDK 兼容 | 统一接口，支持多模型切换 |
| 文件存储 | 本地 + 可选 MinIO | .cloudweave/ 目录结构 |

### 3.3 数据库设计

所有表放在超导智联共享 PostgreSQL，前缀 `cw_` 区分：

| 表名 | 说明 | 关联 |
|------|------|------|
| `cw_projects` | 小说项目 | → users(id) |
| `cw_chapters` | 章节 | → cw_projects(id) |
| `cw_outlines` | 大纲节点（树形） | → cw_projects(id), cw_outlines(id) |
| `cw_characters` | 人物 | → cw_projects(id) |
| `cw_world_settings` | 世界观设定 | → cw_projects(id) |
| `cw_generation_history` | AI 生成历史 | → cw_projects(id), cw_chapters(id) |
| `cw_agent_tasks` | Agent 任务队列 | → cw_projects(id) |
| `cw_exports` | 导出记录 | → cw_projects(id) |

### 3.4 API 设计

```
# 项目管理
POST   /api/v1/projects                     # 创建项目
GET    /api/v1/projects                     # 项目列表
GET    /api/v1/projects/:id                 # 项目详情
PUT    /api/v1/projects/:id                 # 更新项目

# 流水线控制
POST   /api/v1/projects/:id/pipeline/start  # 启动流水线
GET    /api/v1/projects/:id/pipeline/status # 流水线状态
POST   /api/v1/projects/:id/pipeline/pause  # 暂停
POST   /api/v1/projects/:id/pipeline/resume # 恢复

# 章节管理
GET    /api/v1/projects/:id/chapters        # 章节列表
GET    /api/v1/projects/:id/chapters/:cid   # 章节内容
PUT    /api/v1/projects/:id/chapters/:cid   # 编辑章节
POST   /api/v1/projects/:id/chapters/:cid/regenerate  # AI重写

# 世界观
GET    /api/v1/projects/:id/characters      # 人物列表
POST   /api/v1/projects/:id/characters      # 创建人物
GET    /api/v1/projects/:id/world           # 世界观设定

# 导出
POST   /api/v1/projects/:id/export          # 导出
```

---

## 四、与超导智联集成

| 维度 | 方案 | 说明 |
|------|------|------|
| **用户系统** | 复用 JWT auth | 用超导智联的 token 直接调用云织梦 API |
| **数据库** | 共享 PostgreSQL | cw_ 前缀区分，外键关联 users 表 |
| **前端** | 子路由 `/cloudweave` | 复用超导智联的导航栏、样式系统、auth store |
| **部署** | 独立 Docker 容器 | 端口 3200，nginx 代理 `/cloudweave-api/` |
| **AI 调用** | 统一 API 网关 | 复用超导智联的 API Keys 管理 |

---

## 五、差异化竞争

| 竞品 | 不足 | 云织梦的优势 |
|------|------|-------------|
| sumeru | 单 Agent，CLI 操作 | 多 Agent 协作，Web 原生 |
| novel-control-station | CLI，无可视化 | 关系图谱 + 时间线 + 地图 |
| AI Novel Lab | 无编辑界面 | 完整工作台（大纲+编辑+AI） |
| 51mazi | 桌面应用，AI 弱 | Web 原生，多 Agent 智能 |
| 91Writing | 功能单一 | 流水线 + 世界观 + 导出 |

---

## 六、里程碑规划

| 阶段 | 时间 | 内容 | 优先级 |
|------|------|------|--------|
| **P0 MVP** | 第1-2月 | 项目创建 + 大纲生成 + 单章AI写作 + 基础编辑器 | P0 |
| **P1 流水线** | 第3-4月 | 7阶段流水线 + 并行Agent + 章节管理 | P0 |
| **P2 世界观** | 第4-5月 | 人物管理 + 关系图谱 + 时间线 | P1 |
| **P3 导出** | 第5月 | 多格式导出 + 封面生成 | P1 |
| **P4 推演** | 第6月 | MiroFish式多Agent推演 + 读者模拟 | P2 |

---

## 七、目录结构

```
~/Project Development/超导智联/
├── cloudweave-backend/          # 云织梦后端（NestJS）
│   ├── src/
│   │   ├── projects/
│   │   ├── chapters/
│   │   ├── outlines/
│   │   ├── characters/
│   │   ├── worldbuilding/
│   │   ├── pipeline/
│   │   ├── ai/
│   │   ├── export/
│   │   └── storage/
│   ├── Dockerfile
│   └── package.json
├── frontend/src/views/cloudweave/  # 云织梦前端页面
│   ├── ProjectDashboard.vue
│   ├── WritingWorkbench.vue
│   ├── WorldBuilding.vue
│   ├── AgentPanel.vue
│   ├── ReadingMode.vue
│   └── ExportCenter.vue
└── .cloudweave/                 # 项目数据目录
    └── {projectId}/
        ├── seed.json
        ├── world.md
        ├── characters/
        ├── outlines/
        ├── chapters/
        └── exports/
```

---

## 八、多 Agent 实现方案

### 8.1 架构概览

云织梦的核心创新是**多 Agent 群体智能协作写作**。不是单个 AI 写到底，而是一群专业 Agent 分工协作。

```
用户创建小说项目
    ↓
云织梦后端 → 启动 Agent 工作室
    ↓
┌─────────────────────────────────────────────────┐
│              Orchestrator Agent（导演）            │
│  负责：任务拆分、进度跟踪、冲突解决、结果汇总       │
├─────────┬─────────┬─────────┬─────────┬─────────┤
│ 大纲师   │ 写手A   │ 写手B   │ 审阅员   │ 润色师   │
│ Agent   │ Agent   │ Agent   │ Agent   │ Agent   │
│ 生成大纲  │ 写1-10章│ 写11-20章│ 检查逻辑  │ 优化文笔 │
└─────────┴─────────┴─────────┴─────────┴─────────┘
         所有 Agent 共享：世界观 + 人物档案 + 大纲
```

### 8.2 实现方案：自建 Agent 调度引擎

在云织梦后端内部实现，不依赖外部 Agent 框架：

```typescript
// pipeline/stages/stage-4-draft.ts
async function parallelDraft(project: Project, outline: Outline[]) {
  // 1. 把大纲按章节分组，每组 5 章
  const groups = chunk(outline.chapters, 5)
  
  // 2. 为每组创建一个 Agent 任务
  const tasks = groups.map((group, i) => ({
    agentId: `draft-agent-${i}`,
    role: 'draft',
    prompt: buildDraftPrompt(project.worldSettings, project.characters, group),
    model: 'deepseek-v4',  // 或 'gpt-4o', 'claude-3.5'
    chapters: group,
  }))
  
  // 3. 并行提交到任务队列（BullMQ）
  const results = await Promise.all(
    tasks.map(task => taskQueue.add('draft', task))
  )
  
  // 4. Orchestrator 检查连贯性，解决冲突
  const conflicts = await checkContinuity(results)
  if (conflicts.length) {
    await resolveConflicts(conflicts)  // 让审阅 Agent 修复
  }
  
  return results
}
```

### 8.3 核心组件

| 组件 | 作用 | 技术 |
|------|------|------|
| **Agent 定义** | 每个 Agent 的角色、Prompt 模板、模型选择 | JSON Schema 配置 |
| **任务队列** | 并行调度多个 Agent 任务 | BullMQ + Redis |
| **共享记忆** | 所有 Agent 读取的世界观/人物/大纲 | PostgreSQL + 文件 |
| **消息总线** | Agent 之间的通信和状态同步 | WebSocket + 数据库 |
| **Orchestrator** | 拆任务、分任务、收结果、解冲突 | 自定义调度逻辑 |

### 8.4 6 类 Agent 定义

| Agent | 角色 | 输入 | 输出 | 并行度 |
|-------|------|------|------|--------|
| **ConceptAgent** | 构思师 | 种子输入 | 世界观框架 + 主线剧情 | 1（串行） |
| **CharacterAgent** | 角色师 | 世界观 | 角色档案 + 关系图 | 1（串行） |
| **OutlineAgent** | 大纲师 | 世界观 + 角色 | 章节大纲树 | 1（串行） |
| **DraftAgent** | 写手 | 大纲 + 世界观 + 角色 + 前文摘要 | 章节正文 | N（并行） |
| **ReviseAgent** | 审阅员 | 初稿 + 世界观 + 角色 | 问题列表 + 修订版 | 2-3（并行） |
| **PolishAgent** | 润色师 | 修订稿 | 润色版 | 2-3（并行） |

### 8.5 执行流程（30 章小说为例）

```
1. 用户输入种子
   → Orchestrator 生成任务计划

2. ConceptAgent（串行）
   → 生成世界观框架、主线剧情、核心冲突

3. CharacterAgent（串行）
   → 设计主角、配角、反派，建立关系图

4. OutlineAgent（串行）
   → 生成 30 章大纲（卷→章→节），每章标注关键事件

5. DraftAgent × 6（并行）
   → 写手A: 第 1-5 章
   → 写手B: 第 6-10 章
   → 写手C: 第 11-15 章
   → 写手D: 第 16-20 章
   → 写手E: 第 21-25 章
   → 写手F: 第 26-30 章
   每个写手读取：世界观 + 角色档案 + 完整大纲 + 前面章节摘要

6. ReviseAgent × 2（并行）
   → 审阅A: 检查第 1-15 章连贯性
   → 审阅B: 检查第 16-30 章连贯性
   → 输出：问题列表 + 修复建议

7. Orchestrator（冲突解决）
   → 合并审阅结果，分配修复任务

8. PolishAgent × 3（并行）
   → 润色A: 第 1-10 章
   → 润色B: 第 11-20 章
   → 润色C: 第 21-30 章

9. Orchestrator（最终汇总）
   → 合并所有章节、最终检查、导出
```

### 8.6 关键技术点

#### 上下文管理（最重要）

每个 Agent 写章节时，需要读取：
- 世界观设定（不变）
- 人物档案（不变）
- 章节大纲（当前章的详细大纲）
- 前面章节的**摘要**（不是全文，否则 token 爆炸）
- 当前章的**关键事件和伏笔**

```typescript
function buildDraftPrompt(world: World, characters: Character[], chapter: Outline) {
  return `
你是一位专业的网络小说写手。

## 世界观
${world.summary}

## 人物档案
${characters.map(c => `- ${c.name}: ${c.description}`).join('\n')}

## 前文摘要
${chapter.previousSummary}

## 本章大纲
标题：${chapter.title}
关键事件：${chapter.plotPoints.join(', ')}
需要出场的人物：${chapter.characters.join(', ')}
字数要求：${chapter.targetWords}字

请根据以上信息，写出本章的完整正文。
  `
}
```

#### 一致性保障

```
Agent 写完一章
    ↓
Orchestrator 提取：新出场人物、新设定、新伏笔
    ↓
更新到共享记忆库（cw_world_settings + cw_characters）
    ↓
下一个 Agent 读取最新记忆
```

#### 并行冲突处理

```
写手A 写了第5章：主角在京城
写手B 写了第6章：主角在边关
    ↓
审阅 Agent 检测到矛盾
    ↓
Orchestrator 决定：
  - 方案1: 让写手B 修改第6章，加一段赶路情节
  - 方案2: 调整大纲，第5章末尾加赶路
```

### 8.7 Agent 配置示例

```json
{
  "agents": {
    "concept": {
      "role": "构思师",
      "model": "gpt-4o",
      "temperature": 0.8,
      "maxTokens": 4000,
      "promptTemplate": "prompts/concept.md"
    },
    "draft": {
      "role": "写手",
      "model": "deepseek-v4",
      "temperature": 0.7,
      "maxTokens": 8000,
      "promptTemplate": "prompts/draft.md",
      "parallelism": 6
    },
    "revise": {
      "role": "审阅员",
      "model": "gpt-4o",
      "temperature": 0.3,
      "maxTokens": 4000,
      "promptTemplate": "prompts/revise.md",
      "parallelism": 2
    },
    "polish": {
      "role": "润色师",
      "model": "claude-3.5-sonnet",
      "temperature": 0.5,
      "maxTokens": 6000,
      "promptTemplate": "prompts/polish.md",
      "parallelism": 3
    }
  }
}
```

### 8.8 技术选型理由

| 选择 | 理由 |
|------|------|
| 自建调度（不用 OpenClaw sessions） | 云织梦的 Agent 逻辑定制化程度高，通用 Agent 调度不够精细 |
| BullMQ 任务队列 | 支持并行、重试、优先级、延迟任务，适合 AI 长任务 |
| PostgreSQL 存储状态 | 与超导智联共享数据库，事务一致性好 |
| JSON Schema 定义 Agent | 灵活配置，不硬编码，方便扩展新 Agent 类型 |
| Prompt 模板外置 | 修改 Prompt 不用改代码，支持 A/B 测试 |
| 多模型适配 | 不同 Agent 用不同模型（创作用大模型，审查用小模型，降低成本） |
