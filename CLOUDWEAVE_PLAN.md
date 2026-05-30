# 云织梦 详细开发计划（单线版）

> 版本：v2.0 | 日期：2026-05-30
> 原则：**单线开发，做完一步验证一步，绝不并行**

---

## 开发原则

1. **单线执行** — 一次只做一个任务，完成+验证后才开始下一个
2. **后端先行** — 先把 API 做通，再做前端页面
3. **每步验证** — 每个任务完成后必须跑测试/调接口/截图确认
4. **铁律遵守** — 改之前 grep 全局，改之后回归检查
5. **deploy.sh 部署** — 统一用 `bash deploy.sh` 部署和验证

---

## 依赖链

```
Step 1: 后端骨架
  ↓
Step 2: 数据库建表
  ↓
Step 3: 项目 CRUD API
  ↓
Step 4: 章节 CRUD API
  ↓
Step 5: 大纲 CRUD API
  ↓
Step 6: 人物 CRUD API
  ↓
Step 7: 世界观 CRUD API
  ↓
Step 8: AI 模型适配层
  ↓
Step 9: Prompt 模板
  ↓
Step 10: 大纲生成 AI
  ↓
Step 11: 单章写作 AI
  ↓
Step 12: 前端路由+布局
  ↓
Step 13: 项目仪表盘
  ↓
Step 14: 创作工作台
  ↓
Step 15: 世界观管理页面
  ↓
Step 16: AI 面板集成
  ↓
Step 17: 流水线引擎
  ↓
Step 18: 导出功能
  ↓
Step 19: 部署上线
  ↓
Step 20: 全面验收
```

---

## Step 1：后端项目骨架

**负责人：** 铸锋
**前置条件：** 无
**预估：** 4h

### 任务
1. 在 `~/Project Development/超导智联/` 下创建 `cloudweave-backend/` 目录
2. 初始化 NestJS 项目（参考超导智联 backend 的结构）
3. 配置 TypeORM + PostgreSQL 连接（复用超导智联的数据库）
4. 配置 JWT Auth Guard（复用超导智联的 JWT_SECRET）
5. 创建 Dockerfile（参考超导智联 admin-backend 的 Dockerfile）
6. 在 docker-compose.yml 添加 cloudweave 服务（端口 3200）
7. 在 nginx.conf 添加 `/cloudweave-api/` 代理到 3200

### 验证
- `npm run build` 构建通过
- Docker 容器启动正常
- `curl http://localhost:3200/` 返回 404（正常，没有路由）
- `bash deploy.sh verify` 所有服务正常

### 交付物
- `cloudweave-backend/` 完整项目骨架
- docker-compose.yml 已更新
- nginx.conf 已更新

---

## Step 2：数据库建表

**负责人：** 铸锋
**前置条件：** Step 1 完成
**预估：** 3h

### 任务
1. 创建数据库迁移文件
2. 执行建表 SQL（8 张表）：

```sql
-- cw_projects（小说项目）
-- cw_chapters（章节）
-- cw_outlines（大纲节点，树形）
-- cw_characters（人物）
-- cw_world_settings（世界观设定）
-- cw_generation_history（AI 生成历史）
-- cw_agent_tasks（Agent 任务队列）
-- cw_exports（导出记录）
```

3. 验证外键约束正确（cw_projects → users, cw_chapters → cw_projects 等）
4. 插入测试数据验证

### 验证
- 数据库中 8 张 cw_ 表全部存在
- 外键约束正确（删除项目时级联删除章节）
- `SELECT count(*) FROM cw_projects;` 正常返回

### 交付物
- 数据库迁移文件
- 测试数据

---

## Step 3：项目 CRUD API

**负责人：** 铸锋
**前置条件：** Step 2 完成
**预估：** 3h

### 任务
1. 创建 `projects/` 模块（module, service, controller, entity）
2. 实现 API：
   - `POST /cloudweave-api/projects` — 创建项目
   - `GET /cloudweave-api/projects` — 项目列表（当前用户）
   - `GET /cloudweave-api/projects/:id` — 项目详情
   - `PUT /cloudweave-api/projects/:id` — 更新项目
   - `DELETE /cloudweave-api/projects/:id` — 删除项目
3. JWT Auth 保护所有接口
4. 只返回当前用户的项目

### 验证
```bash
# 创建项目
curl -X POST http://localhost:3200/cloudweave-api/projects \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"测试小说","genre":"玄幻","targetWords":100000}'

# 获取项目列表
curl http://localhost:3200/cloudweave-api/projects \
  -H "Authorization: Bearer $TOKEN"

# 获取项目详情
curl http://localhost:3200/cloudweave-api/projects/$ID \
  -H "Authorization: Bearer $TOKEN"
```

### 交付物
- projects 模块完整代码
- API 测试通过

---

## Step 4：章节 CRUD API

**负责人：** 铸锋
**前置条件：** Step 3 完成
**预估：** 3h

### 任务
1. 创建 `chapters/` 模块
2. 实现 API：
   - `GET /cloudweave-api/projects/:id/chapters` — 章节列表
   - `GET /cloudweave-api/projects/:id/chapters/:cid` — 章节内容
   - `POST /cloudweave-api/projects/:id/chapters` — 创建章节
   - `PUT /cloudweave-api/projects/:id/chapters/:cid` — 编辑章节
   - `DELETE /cloudweave-api/projects/:id/chapters/:cid` — 删除章节
3. 章节自动计算字数（word_count）
4. 章节按 chapter_number 排序

### 验证
```bash
# 创建章节
curl -X POST http://localhost:3200/cloudweave-api/projects/$ID/chapters \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"第一章 觉醒","content":"在一个遥远的世界..."}'

# 获取章节列表
curl http://localhost:3200/cloudweave-api/projects/$ID/chapters \
  -H "Authorization: Bearer $TOKEN"
```

### 交付物
- chapters 模块完整代码
- API 测试通过

---

## Step 5：大纲 CRUD API

**负责人：** 铸锋
**前置条件：** Step 4 完成
**预估：** 4h

### 任务
1. 创建 `outlines/` 模块
2. 实现 API：
   - `GET /cloudweave-api/projects/:id/outlines` — 大纲树
   - `POST /cloudweave-api/projects/:id/outlines` — 添加大纲节点
   - `PUT /cloudweave-api/projects/:id/outlines/:oid` — 编辑大纲
   - `DELETE /cloudweave-api/projects/:id/outlines/:oid` — 删除大纲
3. 支持树形结构（parent_id 自引用）
4. 支持拖拽排序（sort_order 字段）

### 验证
- 创建 3 级大纲树（卷→章→节）
- 大纲树返回正确的嵌套结构
- 删除父节点时级联删除子节点

### 交付物
- outlines 模块完整代码
- API 测试通过

---

## Step 6：人物 CRUD API

**负责人：** 铸锋
**前置条件：** Step 5 完成
**预估：** 3h

### 任务
1. 创建 `characters/` 模块
2. 实现 API：
   - `GET /cloudweave-api/projects/:id/characters` — 人物列表
   - `POST /cloudweave-api/projects/:id/characters` — 创建人物
   - `PUT /cloudweave-api/projects/:id/characters/:cid` — 编辑人物
   - `DELETE /cloudweave-api/projects/:id/characters/:cid` — 删除人物
3. personality 字段用 JSONB 存储（traits, motivation, flaws）
4. relationships 字段用 JSONB 存储（character_id, relation, description）

### 验证
- 创建 3 个角色（主角、反派、配角）
- 设置角色关系
- 返回的人物列表包含完整信息

### 交付物
- characters 模块完整代码
- API 测试通过

---

## Step 7：世界观 CRUD API

**负责人：** 铸锋
**前置条件：** Step 6 完成
**预估：** 2h

### 任务
1. 创建 `worldbuilding/` 模块
2. 实现 API：
   - `GET /cloudweave-api/projects/:id/world` — 世界观设定列表
   - `POST /cloudweave-api/projects/:id/world` — 添加设定
   - `PUT /cloudweave-api/projects/:id/world/:wid` — 编辑设定
   - `DELETE /cloudweave-api/projects/:id/world/:wid` — 删除设定
3. category 字段支持：geography/history/magic/technology/culture

### 验证
- 创建 3 个世界观设定
- 按 category 筛选正常

### 交付物
- worldbuilding 模块完整代码
- API 测试通过

---

## Step 8：AI 模型适配层

**负责人：** 铸锋
**前置条件：** Step 7 完成
**预估：** 4h

### 任务
1. 创建 `ai/` 模块
2. 实现统一 AI 调用接口：
   - `POST /cloudweave-api/ai/generate` — 通用 AI 生成
3. 实现多模型适配器：
   - OpenAI（GPT-4o）
   - DeepSeek
   - MiniMax
   - 通过 `model` 参数切换
4. 统一返回格式：`{ content, tokens, model, duration }`
5. 错误处理：超时、限流、模型不可用

### 验证
```bash
# 用 DeepSeek 生成一段文字
curl -X POST http://localhost:3200/cloudweave-api/ai/generate \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"prompt":"写一段玄幻小说的开头","model":"deepseek-v4","maxTokens":500}'

# 用 GPT-4o 生成
curl -X POST http://localhost:3200/cloudweave-api/ai/generate \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"prompt":"写一段玄幻小说的开头","model":"gpt-4o","maxTokens":500}'
```

### 交付物
- ai 模块完整代码
- 至少 2 个模型调用成功

---

## Step 9：Prompt 模板

**负责人：** 铸锋
**前置条件：** Step 8 完成
**预估：** 3h

### 任务
1. 创建 `prompts/` 目录
2. 编写 Prompt 模板文件：
   - `prompts/concept.md` — 构思阶段（输入种子 → 输出世界观+主线）
   - `prompts/outline.md` — 大纲阶段（输入世界观+人物 → 输出章节大纲）
   - `prompts/draft.md` — 写作阶段（输入大纲+世界观+人物 → 输出章节正文）
   - `prompts/revise.md` — 修订阶段（输入初稿 → 输出问题+修订版）
   - `prompts/polish.md` — 润色阶段（输入修订稿 → 输出润色版）
3. 实现 Prompt 加载服务（从文件读取模板，替换变量）
4. 每个 Prompt 支持变量注入：世界观、人物档案、前文摘要、当前大纲

### 验证
- 加载每个 Prompt 模板
- 变量替换正确
- Prompt 长度合理（不超过模型 token 限制）

### 交付物
- 5 个 Prompt 模板文件
- Prompt 加载服务代码

---

## Step 10：大纲生成 AI

**负责人：** 铸锋
**前置条件：** Step 9 完成
**预估：** 4h

### 任务
1. 实现大纲生成 API：
   - `POST /cloudweave-api/projects/:id/outline/generate` — AI 生成大纲
2. 流程：
   - 读取项目的种子信息（title, genre, description）
   - 加载 `prompts/outline.md` 模板
   - 调用 AI 生成大纲（JSON 格式）
   - 解析 JSON，创建大纲节点（cw_outlines 表）
   - 返回大纲树
3. 支持参数：章节数量（默认30章）、每章字数（默认3000字）

### 验证
```bash
# 为项目生成大纲
curl -X POST http://localhost:3200/cloudweave-api/projects/$ID/outline/generate \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"chapters":10,"wordsPerChapter":3000}'
```

### 交付物
- 大纲生成 API
- 测试通过（能生成 10 章大纲）

---

## Step 11：单章写作 AI

**负责人：** 铸锋
**前置条件：** Step 10 完成
**预估：** 4h

### 任务
1. 实现单章写作 API：
   - `POST /cloudweave-api/projects/:id/chapters/:cid/generate` — AI 写章节
2. 流程：
   - 读取章节大纲（cw_outlines）
   - 读取世界观设定（cw_world_settings）
   - 读取人物档案（cw_characters）
   - 读取前面章节的摘要（cw_chapters）
   - 加载 `prompts/draft.md` 模板
   - 调用 AI 生成章节正文
   - 保存到 cw_chapters 表
   - 返回章节内容
3. 自动计算字数

### 验证
```bash
# 为项目的第一章生成内容
curl -X POST http://localhost:3200/cloudweave-api/projects/$ID/chapters/1/generate \
  -H "Authorization: Bearer $TOKEN"
```

### 交付物
- 单章写作 API
- 测试通过（能生成 3000 字章节）

---

## Step 12：前端路由 + 基础布局

**负责人：** 琢玉
**前置条件：** Step 11 完成
**预估：** 3h

### 任务
1. 在 `frontend/src/views/cloudweave/` 创建页面目录
2. 在 `frontend/src/router/index.ts` 添加云织梦路由：
   - `/cloudweave` → ProjectDashboard
   - `/cloudweave/:id` → WritingWorkbench
   - `/cloudweave/:id/world` → WorldBuilding
   - `/cloudweave/:id/agents` → AgentPanel
   - `/cloudweave/:id/read` → ReadingMode
   - `/cloudweave/:id/export` → ExportCenter
3. 创建 CloudWeaveLayout.vue（复用超导智联的导航栏样式）
4. 创建 `frontend/src/api/cloudweave.ts`（API 请求封装）
5. 创建 `frontend/src/stores/cloudweave.ts`（Pinia 状态管理）

### 验证
- 访问 `/cloudweave` 路由正常加载（空白页面，无报错）
- 控制台无错误

### 交付物
- 路由配置
- 布局组件
- API 封装
- 状态管理

---

## Step 13：项目仪表盘

**负责人：** 琢玉
**前置条件：** Step 12 完成
**预估：** 4h

### 任务
1. 实现 ProjectDashboard.vue：
   - 项目卡片网格（封面/标题/类型/字数/进度/最近编辑时间）
   - 创建项目弹窗（标题/类型/目标字数/一句话梗概）
   - 搜索和筛选
2. 样式复用 DESIGN.md 的深空主题 + 玻璃拟态
3. 移动端适配（卡片自适应）

### 验证
- 项目列表正确显示
- 创建项目成功
- 点击项目跳转到工作台

### 交付物
- ProjectDashboard.vue
- CreateProjectDialog.vue

---

## Step 14：创作工作台

**负责人：** 琢玉
**前置条件：** Step 13 完成
**预估：** 6h

### 任务
1. 实现 WritingWorkbench.vue（三栏布局）：
   - 左侧：OutlineTree.vue（大纲树，支持拖拽）
   - 中间：EditorPanel.vue（Tiptap 富文本编辑器）
   - 右侧：AiAssistantPanel.vue（AI 助手面板）
2. 大纲树组件：
   - 树形展示（卷→章→节）
   - 点击章节加载内容到编辑器
   - 支持添加/编辑/删除节点
3. 编辑器组件：
   - Tiptap 集成
   - 工具栏（加粗/斜体/标题/引用）
   - 自动保存
   - 字数统计
4. AI 助手面板：
   - "生成大纲"按钮
   - "写本章"按钮
   - 加载状态显示

### 验证
- 三栏布局正常显示
- 大纲树可操作
- 编辑器可输入和保存
- AI 按钮可点击

### 交付物
- WritingWorkbench.vue
- OutlineTree.vue
- EditorPanel.vue
- AiAssistantPanel.vue

---

## Step 15：世界观管理页面

**负责人：** 琢玉
**前置条件：** Step 14 完成
**预估：** 6h

### 任务
1. 实现 WorldBuilding.vue：
   - CharacterList.vue（人物卡片列表）
   - CharacterCard.vue（人物卡片）
   - CharacterDetail.vue（人物详情抽屉）
   - RelationshipGraph.vue（ECharts 力导向图）
   - Timeline.vue（时间线组件）
2. 人物管理：
   - 创建/编辑/删除人物
   - 人物卡片展示（头像/姓名/角色/简介）
   - 人物详情（性格/动机/缺陷/背景/关系）
3. 关系图谱：
   - ECharts 力导向图
   - 节点 = 人物，边 = 关系
   - 点击节点查看详情
4. 时间线：
   - 竖向时间轴
   - 事件卡片（时间/标题/描述）
   - 支持添加/编辑

### 验证
- 人物列表正确显示
- 创建人物成功
- 关系图谱可交互
- 时间线可操作

### 交付物
- WorldBuilding.vue
- CharacterList.vue
- CharacterCard.vue
- CharacterDetail.vue
- RelationshipGraph.vue
- Timeline.vue

---

## Step 16：AI 面板集成

**负责人：** 琢玉
**前置条件：** Step 15 完成
**预估：** 4h

### 任务
1. 实现 AgentPanel.vue：
   - AgentCard.vue（Agent 状态卡片：名称/角色/状态/当前任务）
   - AgentTaskQueue.vue（任务队列列表）
   - AgentOutputFeed.vue（实时产出流）
2. 流水线控制：
   - 启动/暂停/恢复按钮
   - 阶段进度条（7 个阶段）
   - 当前阶段高亮
3. 实时更新：
   - WebSocket 连接（如果实现了）或轮询
   - 新产出实时显示

### 验证
- Agent 面板正确显示
- 流水线控制按钮可用
- 进度条正确更新

### 交付物
- AgentPanel.vue
- AgentCard.vue
- AgentTaskQueue.vue
- AgentOutputFeed.vue

---

## Step 17：流水线引擎

**负责人：** 铸锋
**前置条件：** Step 16 完成
**预估：** 8h

### 任务
1. 创建 `pipeline/` 模块
2. 实现流水线 API：
   - `POST /cloudweave-api/projects/:id/pipeline/start` — 启动流水线
   - `GET /cloudweave-api/projects/:id/pipeline/status` — 流水线状态
   - `POST /cloudweave-api/projects/:id/pipeline/pause` — 暂停
   - `POST /cloudweave-api/projects/:id/pipeline/resume` — 恢复
3. 实现 7 个阶段（串行执行）：
   - Stage 1: 构思（ConceptAgent）
   - Stage 2: 人物（CharacterAgent）
   - Stage 3: 大纲（OutlineAgent）
   - Stage 4: 初稿（DraftAgent × N，并行写不同章节）
   - Stage 5: 修订（ReviseAgent）
   - Stage 6: 润色（PolishAgent）
   - Stage 7: 汇编（CompileAgent）
4. BullMQ 任务队列集成（用于并行写作）
5. 流水线状态持久化（cw_projects.pipeline_status, pipeline_stage, pipeline_progress）

### 验证
```bash
# 启动流水线
curl -X POST http://localhost:3200/cloudweave-api/projects/$ID/pipeline/start \
  -H "Authorization: Bearer $TOKEN"

# 查询状态
curl http://localhost:3200/cloudweave-api/projects/$ID/pipeline/status \
  -H "Authorization: Bearer $TOKEN"
```

### 交付物
- pipeline 模块完整代码
- 7 个阶段实现
- 任务队列集成

---

## Step 18：导出功能

**负责人：** 铸锋
**前置条件：** Step 17 完成
**预估：** 4h

### 任务
1. 创建 `export/` 模块
2. 实现导出 API：
   - `POST /cloudweave-api/projects/:id/export` — 导出
3. 支持格式：
   - TXT（纯文本）
   - EPUB（电子书）
   - PDF（文档）
4. 导出内容：
   - 封面页（书名+作者+简介）
   - 目录
   - 所有章节正文
5. 导出文件保存到 `.cloudweave/{projectId}/exports/`

### 验证
```bash
# 导出 TXT
curl -X POST http://localhost:3200/cloudweave-api/projects/$ID/export \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"format":"txt"}' --output novel.txt

# 导出 EPUB
curl -X POST http://localhost:3200/cloudweave-api/projects/$ID/export \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"format":"epub"}' --output novel.epub
```

### 交付物
- export 模块完整代码
- TXT/EPUB/PDF 导出测试通过

---

## Step 19：部署上线

**负责人：** 铸锋
**前置条件：** Step 18 完成
**预估：** 2h

### 任务
1. `bash deploy.sh all` 部署所有服务
2. 更新云服务器 nginx 配置（添加 cloudweave-api 代理）
3. 验证全链路：
   - 浏览器访问 cdzl.cloud/cloudweave
   - 创建项目
   - 生成大纲
   - AI 写章节
   - 导出小说

### 验证
- `bash deploy.sh verify` 所有服务正常
- 浏览器访问正常
- 控制台无错误

### 交付物
- 所有服务部署完成
- 全链路验证通过

---

## Step 20：全面验收

**负责人：** 秘苏
**前置条件：** Step 19 完成
**预估：** 2h

### 任务
1. 浏览器访问 cdzl.cloud/cloudweave
2. 完整流程测试：
   - 登录 → 创建项目 → 生成大纲 → AI 写章节 → 编辑 → 导出
3. 移动端测试（375px / 768px）
4. 控制台错误检查
5. 性能检查（页面加载速度）
6. 生成验收报告

### 验收标准
- 创建项目成功
- AI 生成大纲成功（10 章以上）
- AI 写章节成功（3000 字以上）
- 编辑器可正常编辑
- 导出 TXT/EPUB 成功
- 移动端无溢出
- 控制台无错误

### 交付物
- 验收报告
- BUG 列表（如有）

---

## 总预估

| Step | 任务 | 负责人 | 预估 |
|------|------|--------|------|
| 1 | 后端骨架 | 铸锋 | 4h |
| 2 | 数据库建表 | 铸锋 | 3h |
| 3 | 项目 CRUD | 铸锋 | 3h |
| 4 | 章节 CRUD | 铸锋 | 3h |
| 5 | 大纲 CRUD | 铸锋 | 4h |
| 6 | 人物 CRUD | 铸锋 | 3h |
| 7 | 世界观 CRUD | 铸锋 | 2h |
| 8 | AI 适配层 | 铸锋 | 4h |
| 9 | Prompt 模板 | 铸锋 | 3h |
| 10 | 大纲生成 AI | 铸锋 | 4h |
| 11 | 单章写作 AI | 铸锋 | 4h |
| 12 | 前端路由+布局 | 琢玉 | 3h |
| 13 | 项目仪表盘 | 琢玉 | 4h |
| 14 | 创作工作台 | 琢玉 | 6h |
| 15 | 世界观管理 | 琢玉 | 6h |
| 16 | AI 面板 | 琢玉 | 4h |
| 17 | 流水线引擎 | 铸锋 | 8h |
| 18 | 导出功能 | 铸锋 | 4h |
| 19 | 部署上线 | 铸锋 | 2h |
| 20 | 全面验收 | 秘苏 | 2h |
| **总计** | | | **76h** |

---

## 执行顺序

```
铸锋（Step 1-11）→ 琢玉（Step 12-16）→ 铸锋（Step 17-19）→ 秘苏（Step 20）
```

**每个 Step 完成后：**
1. 跑验证命令
2. 截图/日志确认
3. git commit + push
4. 通知下一个负责人
