# 云织梦 — 全面审计 & 开发计划

> 审计日期：2026-06-01
> 审计人：秘苏（基于全项目代码扫描+API实测+运行状态验证）

---

## 一、项目定位回顾

云织梦是超导智联的子项目，定位为 **AI 小说流水生产线**：

**核心创新：** 不是"AI 帮你写"，而是一个 Orchestrator 统一调度的 6 类 Agent 工作室（构思师/角色师/大纲师/写手/审阅员/润色师）分工协作，按 7 阶段流水线自动推进完成小说创作。

**关键差异化：**
- 多 Agent 协作（竞品都是单 Agent）
- 7 阶段流水线（构思→人物→大纲→初稿→修订→润色→汇编）
- 并行写作（多个写手 Agent 同时写不同章节）
- 世界观深度管理（人物关系图谱 + 时间线）

---

## 二、Agent 设计详解

### Agent 是什么？

云织梦的 Agent **不是** OpenClaw 系统里的独立 Agent 实体。它是**后端代码内部的 Pipeline 阶段**，本质是 **Prompt 模板 + AI API 调用**，不同阶段用不同的 System Prompt 和角色设定来模拟"专家分工"。

### 6 类 Agent 对照表

| Agent | 中文名 | Pipeline 阶段 | 串行/并行 | 模型建议 | 输出 |
|-------|--------|-------------|----------|----------|------|
| ConceptAgent | 构思师 | Stage 1 | 串行 | GPT-4o / MiMo Pro | 世界观框架 + 主线剧情 |
| CharacterAgent | 角色师 | Stage 2 | 串行 | GPT-4o | 人物档案 + 关系图 |
| OutlineAgent | 大纲师 | Stage 3 | 串行 | DeepSeek V4 | 卷→章→节大纲树 |
| DraftAgent × N | 写手 | Stage 4 | **并行** | DeepSeek V4 / MiMo | 章节正文 |
| ReviseAgent × N | 审阅员 | Stage 5 | 并行 | GPT-4o | 连贯性检查 + 修订 |
| PolishAgent × N | 润色师 | Stage 6 | 并行 | Claude / MiMo | 文笔优化 |

> ⚠️ **页面只显示 4 个 Agent 的原因：** 前端 AgentPanel 只展示了可交互的 4 种（大纲师/写手/审阅官/润色师），缺少构思师和角色师。这是因为 **构思师和角色师在 Pipeline 的 Stage 1/2 阶段自动执行**，不需要独立任务卡片。但文档和设计图里有 6 个，前端应该补充这 2 个卡片的展示（即使它们不可手动触发）。

### 协作机制

```
用户输入种子
  → Stage 1: ConceptAgent（1个，串行）
  → Stage 2: CharacterAgent（1个，串行）
  → Stage 3: OutlineAgent（1个，串行）
  → Stage 4: DraftAgent × 6（并行，各写 5 章）
  → Stage 5: ReviseAgent × 2（并行审查）
  → Stage 6: PolishAgent × 3（并行润色）
  → Stage 7: CompileAgent（汇总 + 导出）
```

**上下文传递：** 世界观 + 人物档案保持全局不变，每章附带前面章节的**摘要**（非全文，防 token 爆炸）。审阅阶段负责检查跨章节的连贯性矛盾，由 Orchestrator 决策修复方案。

---

## 三、运行状态验证（实测）

### 🟢 当前运行状况

| 检查项 | 状态 | 详情 |
|--------|------|------|
| 云织梦后端 | ✅ 运行中 | Docker 容器 `cloudweave-backend`，端口 3200 |
| Health Check | ✅ 200 | `/api/v1/health` 返回正常 |
| 数据库连通 | ✅ 正常 | PostgreSQL（NAS 100.90.144.106:5433，共享超导智联 DB） |
| 数据库表 | ✅ 已创建 | 已有测试项目（id: 2966ceb2...） |
| Nginx 反向代理 | ✅ 配置完成 | `cdzl.cloud/cloudweave-api/` → `localhost:3200` |
| 前端路由 | ✅ 已挂载 | `cdzl.cloud/cloudweave` 返回 200 |
| Model API Key | ✅ 已配置 | 主后端有 6 个 Key（mimo×5 + deepseek×1 + sensenova×1） |
| Key 可用性 API | ✅ 公开接口 | `/model-api-keys/available` 无需 JWT，子服务直接调用 |
| MiMo Key 验证 | ✅ valid | `mimo-v2.5-pro` 已通过验证 |
| DeepSeek Key 验证 | ✅ valid | `deepseek-v4-flash` 已通过验证 |
| 容器部署 | ✅ docker-compose | cloudweave-backend 已在 docker-compose.yml 中定义 |

### 🟡 deploy.sh 未集成云织梦

`deploy.sh` 只包含 `backend | admin | frontend | verify`，没有 `cloudweave`。但云织梦的 Docker 容器已经在跑了（通过 `docker-compose up -d` 全量启动时一起带上）。如果需要单独构建重启云织梦，目前只能手动执行 `docker-compose up -d --build cloudweave-backend`。

---

## 四、如何给 6 类 Agent 配置模型

### 现状

云织梦后端通过 `ModelKeysClientService` 从主后端获取 Key：

```
云织梦容器 → GET http://superlink-backend:9000/api/v1/model-api-keys/available?providerName=mimo
```

主后端的 `/model-api-keys/available` 是**公开接口（无需 JWT）**，按 `providerName` 过滤返回可用的 Key。

### 当前已配置的 API Key

| Provider | 模型 | 验证状态 |
|----------|------|----------|
| **mimo** | mimo-v2.5-pro | ✅ valid |
| **mimo** | mimo-v2.5 | ✅ valid |
| **deepseek** | deepseek-v4-flash | ✅ valid |
| **openai-compatible** | sensenova-6.7-flash-lite | ✅ valid |

### 给不同 Agent 分配不同模型的方案

**方案 A（当前设计，已支持）：** Pipeline 启动时指定模型

调用 `POST /projects/:id/pipeline/start` 时可以传 `model` 参数，目前默认 `deepseek-v4`。但这是个**全局模型**，所有 Agent 用同一个。

**方案 B（推荐改进）：** 按 Agent 类型指定模型

目前云织梦的 `AiService` 注册了 4 个适配器：

```typescript
'deepseek-v4' → DeepSeekAdapter
'mimo-v2.5-pro' → MiMoAdapter  
'gpt-4o' → OpenAiAdapter
'minimax' → MiniMaxAdapter
```

要按 Agent 类型指定模型，需要改造 PipelineService：

```typescript
// 当前：所有阶段用同一个 model
{ model: 'deepseek-v4' }

// 改进后：每个阶段/Agent 用不同 model
{
  agentModels: {
    concept: 'gpt-4o',       // 构思 → GPT-4o（创造力强）
    character: 'gpt-4o',     // 角色 → GPT-4o
    outline: 'deepseek-v4',  // 大纲 → DeepSeek（性价比高）
    draft: 'mimo-v2.5-pro',  // 写手 → MiMo（中文好）
    revise: 'gpt-4o',        // 审阅 → GPT-4o（逻辑强）
    polish: 'mimo-v2.5-pro', // 润色 → MiMo
  }
}
```

改造量很小，只需改 `PipelineService.executePipeline()` 传参和 `start()` DTO。

**要新增模型（如 OpenAI GPT-4o），只需：**
1. 在超导智联后台 `/admin/model-keys` 添加一个 `openai` provider 的 Key
2. 云织梦 `model-keys-client` 会自动拉取到（通过 `getApiKey('openai')`）
3. Pipeline 启动时指定 `model: 'gpt-4o'` 即可

---

## 五、代码现状

### ✅ 后端（cloudweave-backend/）— 2304 行，已 build 为 dist/

| 模块 | 状态 | 说明 |
|------|------|------|
| 项目 CRUD | ✅ | 有 1 个测试项目 |
| 章节管理 | ✅ | CRUD + AI 生成 |
| 大纲树 | ✅ | 树形 CRUD + JSON 解析 |
| 人物管理 | ✅ | CRUD |
| 世界观 | ✅ | CRUD |
| 人物关系 | ✅ | CRUD |
| AI 调用层 | ✅ | 4 个 Adapter（MiMo/DeepSeek/OpenAI/MiniMax） |
| Prompt 模板 | ✅ | 5 个文件，255 行 |
| Pipeline 引擎 | ✅ | 7 阶段逻辑完整 |
| Agent 任务 | ✅ | CRUD + 状态跟踪 |
| 导出 | ✅ | TXT/HTML（epub/PDF 简化版） |
| JWT 认证 | ✅ | 复用超导智联 Secret |
| Model Key 客户端 | ✅ | 从主后端拉取 + 5min缓存 + fallback |
| Dockerfile | ✅ | 已构建并运行 |

### ✅ 前端（frontend/src/views/cloudweave/）— 5664 行

| 页面/组件 | 行数 | 完成度 |
|-----------|------|--------|
| CloudWeaveLayout | 204 | ✅ 完整 |
| ProjectDashboard | 517 | ✅ 完整 |
| WritingWorkbench | 253 | ✅ 完整 |
| OutlineTree | 243 | ✅ 完整 |
| EditorPanel | 390 | ✅ 完整（contentEditable） |
| AiAssistantPanel | 402 | ✅ UI 完整，逻辑未对接 |
| AgentPanel | 212 | ✅ UI 完整，逻辑未对接 |
| WorldBuilding | 241 | ✅ 完整 |
| ReadingMode | 216 | ✅ 完整 |
| ExportCenter | 413 | ✅ 完整 |
| API 层 | 223 | ✅ 类型定义完整 |
| Store | 240 | ✅ Pinia 完整 |
| 路由 | ✅ | `/cloudweave` 已挂载 |

### 🔴 Agent 数量不一致

**设计文档说 6 类 Agent，前端只展示 4 类：**

| 设计文档中的 Agent | 前端 AgentPanel | 原因 |
|-------------------|----------------|------|
| 构思师 (ConceptAgent) | ❌ 缺失 | 在 Pipeline Stage 1 内部执行，未暴露 |
| 角色师 (CharacterAgent) | ❌ 缺失 | 在 Pipeline Stage 2 内部执行，未暴露 |
| 大纲师 (OutlineAgent) | ✅ outliner | |
| 写手 (DraftAgent) | ✅ writer | |
| 审阅官 (ReviseAgent) | ✅ reviewer | |
| 润色师 (PolishAgent) | ✅ polisher | |

**前端 API 类型也只定义了 4 种：**
```typescript
agentType: 'outliner' | 'writer' | 'reviewer' | 'polisher'
```

需要补充 `concept` 和 `character`。

### 🔴 前端 AI 对话完全未对接后端

AiAssistantPanel 中：
- `handleQuickAction()` → `setTimeout` 模拟，返回 "（AI 功能待接入后端）"
- `handleAiSend()` → `setTimeout` 模拟
- `handleAiOutline()` → 硬编码文本

AgentPanel 中：
- `handleQuickAction()` → `setTimeout` 模拟
- `toggleAgent()` → 只是切换 CSS 状态
- 任务队列 → 空壳

---

## 六、逻辑链路断裂点

### 断裂点总结

| # | 断裂点 | 位置 | 严重性 |
|---|--------|------|--------|
| 🔴 1 | 前端 AI 对话未对接后端 | AiAssistantPanel / AgentPanel | 致命 |
| 🔴 2 | 前端 Store 缺 pipeline 方法 | cloudweave store | 致命 |
| 🔴 3 | 前端 API 缺 pipeline 调用 | cloudweave.ts | 致命 |
| 🔴 4 | 前端只显示 4 个 Agent（缺构思师/角色师） | AgentPanel / cloudweave.ts | 中等 |
| 🟡 5 | 并行写手未实现 | PipelineService Stage 4 | 重要 |
| 🟡 6 | 无 BullMQ/Redis（worker 模式） | package.json | 重要 |
| 🟡 7 | 进度实时推送缺失 | 前后端都缺 | 中等 |
| 🟡 8 | 编辑器是 contentEditable 非 Tiptap | EditorPanel | 优化项 |
| 🟢 9 | deploy.sh 未集成 cloudweave | deploy.sh | 优化项 |
| 🟢 10 | 导出格式不完整（epub/PDF 是 HTML） | ExportService | 优化项 |

---

## 七、开发计划

### 总览

```
Phase   内容                          预估工时    优先级
─────────────────────────────────────────────────────
P0-A    补充前端 6 Agent + Pipeline API对接    3h    🔴 致命
P0-B    前端 AI 对话对接后端（流式）           3h    🔴 致命
P0-C    Pipeline 按 Agent 分配模型             1h    🟡 重要
P1-A    并行 Agent 实现（BullMQ）              4h    🟡 重要
P1-B    进度实时推送（SSE/Polling）            2h    🟡 重要
P1-C    端点验证 + 修 Bug                      2h    🟡 重要
P2-A    deploy.sh 集成 cloudweave              1h    🟢 优化
P2-B    导出格式完善                           3h    🟢 优化
P2-C    编辑器升级 Tiptap + 移动端打磨          4h    🟢 优化
─────────────────────────────────────────────────────
        P0 总计                                7h
        全部总计                               23h
```

### P0-A：前端 Pipeline + 6 Agent 补齐（3h）

**目标：Agent 面板显示 6 个 Agent，工作台能启动流水线并看到进度**

```
1. cloudweave.ts 补充 API（琢玉）：
   - startPipeline(projectId, params)
   - getPipelineStatus(projectId)
   - pausePipeline / resumePipeline
   
2. cloudweave.ts 扩展 agentType（琢玉）：
   - 'outliner' | 'writer' | 'reviewer' | 'polisher' 
   → 'concept' | 'character' | 'outliner' | 'writer' | 'reviewer' | 'polisher'

3. AgentPanel.vue 补全 6 个 Agent 卡片（琢玉）：
   - 构思师 (concept) — 🧠
   - 角色师 (character) — 🧑
   
4. cloudweave store 加 pipeline 方法（琢玉）：
   - pipelineStatus state
   - fetchPipelineStatus / startPipeline / pausePipeline
   - 轮询 timer（3秒间隔）

5. WritingWorkbench 加 Pipeline 进度组件（琢玉）：
   - 显示 7 阶段进度条
   - 当前阶段高亮
   - 暂停/继续按钮
```

### P0-B：前端 AI 对话对接后端（3h）

**目标：AiAssistantPanel 和 AgentPanel 能真正调用后端 AI**

```
1. 后端加 AI 聊天接口（铸锋）：
   POST /api/v1/ai/chat
   body: { prompt, systemPrompt?, context?, history? }
   支持 SSE 流式响应

2. 前端对接（琢玉）：
   - handleSend → POST /ai/chat → EventSource 流式展示
   - handleQuickAction → 不同 prompt 模板（大纲/写作/润色）
   - "插入编辑器" → 正常注入
   - 对话历史和上下文管理

3. AgentPanel 对接（琢玉）：
   - handleQuickAction → 调用 Pipeline start/单阶段
   - 任务队列 → 调 agents API
   - 实时产出 → WebSocket/SSE（见 P1-B）
```

### P0-C：按 Agent 类型分配模型（1h）

**目标：不同 Agent 使用不同模型，充分利用已配置的 API Key**

```
1. 改造 PipelineService 启动参数（铸锋）：
   start({ model: 'deepseek-v4' })
   → start({ agentModels: { concept: 'gpt-4o', draft: 'mimo-v2.5-pro', ... } })

2. 各阶段使用对应模型（铸锋）：
   executeConcept(project, agentModels.concept)
   executeDraft(project, ..., agentModels.draft)

3. 前端启动 Pipeline 时可选模型配置（琢玉）
```

### P1-A：并行 Agent 实现（4h）

```
1. install @nestjs/bull bullmq ioredis
2. 配置 Redis 连接
3. 创建 DraftProcessor + ReviseProcessor + PolishProcessor
4. 改造 PipelineService 批量提交 jobs
5. 等待所有 job 完成后继续下一阶段
```

### P1-B：进度实时推送（2h）

```
方案A（快速）：前端 3 秒轮询 pipeline/status
方案B（更好）：WebSocket 推送 PipelineEvent
  - @nestjs/websockets + socket.io 已在 dependencies
  - 每个阶段完成推送进度事件
```

### P1-C：端点验证 + 修 Bug（2h）

```
1. 逐 API 测试：创建项目 → 角色 → 启动流水线 → 编辑 → 导出
2. 修 Bug：大纲 JSON 解析容错、AI 返回空处理、暂停/恢复一致性
```

### P2 优化项（按需决定）

- deploy.sh 集成 cloudweave（1h）
- 真 epub/PDF 导出（3h）
- Tiptap 编辑器升级（4h）

---

## 八、给森哥的决策摘要

### 好消息

1. **数据库早就通了** — NAS 上共享 PostgreSQL，表已建，有测试数据
2. **云端可访问** — cdzl.cloud 已经能打开云织梦页面，后端 API 正常
3. **API Key 已配置** — MiMo、DeepSeek 都已验证有效，公开接口可被云织梦获取
4. **容器运行正常** — cloudweave-backend 在 Docker 里稳定运行

### 核心问题（P0）

**用户能在页面上创建项目、编辑大纲、写章节，但点击 AI 按钮都返回假的模拟响应。** 整个 AI 智能部分的前端桥没有接上——这是连接"好看的 UI"和"真正的 AI 能力"的最后一段路，大约 7 小时工作量。

### 关于"配模型就能写小说吗"

**已经配了。** MiMo v2.5-pro 和 DeepSeek v4 Flash 都已配置且验证通过。云织梦后端可以通过 `model-keys-client` 自动获取这些 Key。现在的问题是**前端没接上**，点了 AI 按钮没反应。

### 建议优先执行

```
1. 先做 P0-C（1h）→ 铸锋改 Pipeline 按 Agent 分配模型
2. P0-A + P0-B 并行启动 → 琢玉做前端对接（6h），铸锋做后端 AI 聊天接口
3. 验证最小链路 → 森哥体验
4. 决定要不要深入 P1
```

---

*以上。森哥看看还有哪些要调整的。*
