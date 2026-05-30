# 云织梦 全链路测试用例

> 版本：v1.0 | 日期：2026-05-31
> 测试环境：https://www.cdzl.cloud/cloudweave
> 测试账号：samson/***REDACTED***（管理员）

---

## 测试范围

| 模块 | 后端 API | 前端页面 | 联调 |
|------|---------|---------|------|
| 项目管理 | ✅ | ✅ | ✅ |
| 章节管理 | ✅ | ✅ | ✅ |
| 大纲管理 | ✅ | ✅ | ✅ |
| 人物管理 | ✅ | ✅ | ✅ |
| 世界观管理 | ✅ | ✅ | ✅ |
| AI 生成 | ✅ | ✅ | ✅ |
| 流水线 | ✅ | ✅ | ✅ |
| 导出 | ✅ | ✅ | ✅ |

---

## 一、后端 API 测试（铸锋）

### 1.1 项目 CRUD

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-001 | 创建项目 | POST | /cloudweave-api/projects | 201，返回项目对象含 id |
| API-002 | 创建项目（缺必填字段） | POST | /cloudweave-api/projects (无title) | 400，返回验证错误 |
| API-003 | 获取项目列表 | GET | /cloudweave-api/projects | 200，返回当前用户的项目数组 |
| API-004 | 获取项目详情 | GET | /cloudweave-api/projects/:id | 200，返回完整项目信息 |
| API-005 | 获取不存在的项目 | GET | /cloudweave-api/projects/00000000 | 404 |
| API-006 | 更新项目 | PUT | /cloudweave-api/projects/:id | 200，返回更新后的项目 |
| API-007 | 删除项目 | DELETE | /cloudweave-api/projects/:id | 200/204 |
| API-008 | 删除项目级联清理 | DELETE | /cloudweave-api/projects/:id | 章节/大纲/人物/世界观一并删除 |
| API-009 | 未登录访问 | GET | /cloudweave-api/projects (无token) | 401 |
| API-010 | 访问他人项目 | GET | /cloudweave-api/projects/:id (test用户) | 403 或 404 |

### 1.2 章节 CRUD

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-011 | 创建章节 | POST | /cloudweave-api/projects/:id/chapters | 201，含 wordCount |
| API-012 | 自动字数统计 | POST | 创建章节带 content | wordCount = 中英文混合字数 |
| API-013 | 章节序号冲突 | POST | 创建重复 chapterNumber | 409 Conflict |
| API-014 | 获取章节列表 | GET | /cloudweave-api/projects/:id/chapters | 200，按 chapterNumber 排序 |
| API-015 | 获取章节详情 | GET | /cloudweave-api/projects/:id/chapters/:cid | 200，含 content |
| API-016 | 编辑章节 | PUT | /cloudweave-api/projects/:id/chapters/:cid | 200，wordCount 更新 |
| API-017 | 删除章节 | DELETE | /cloudweave-api/projects/:id/chapters/:cid | 200/204 |

### 1.3 大纲 CRUD

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-018 | 创建大纲节点（卷） | POST | /cloudweave-api/projects/:id/outlines | 201，depth=0 |
| API-019 | 创建大纲节点（章，挂在卷下） | POST | 带 parentId | 201，depth=1 |
| API-020 | 获取大纲树 | GET | /cloudweave-api/projects/:id/outlines | 200，返回嵌套 children 结构 |
| API-021 | 编辑大纲节点 | PUT | /cloudweave-api/projects/:id/outlines/:oid | 200 |
| API-022 | 删除大纲节点（级联） | DELETE | 删除父节点 | 子节点一并删除 |
| API-023 | 父节点归属验证 | POST | parentId 属于其他项目 | 403/400 |

### 1.4 人物 CRUD

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-024 | 创建人物 | POST | /cloudweave-api/projects/:id/characters | 201 |
| API-025 | 创建人物（含 personality JSONB） | POST | 带 traits/motivation/flaws | 201，JSONB 正确存储 |
| API-026 | 创建人物（含 relationships JSONB） | POST | 带关系数组 | 201，JSONB 正确存储 |
| API-027 | role 枚举验证 | POST | role=invalid | 400 |
| API-028 | 获取人物列表 | GET | /cloudweave-api/projects/:id/characters | 200 |
| API-029 | 编辑人物 | PUT | /cloudweave-api/projects/:id/characters/:cid | 200 |
| API-030 | 删除人物 | DELETE | /cloudweave-api/projects/:id/characters/:cid | 200/204 |

### 1.5 世界观 CRUD

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-031 | 创建世界观设定 | POST | /cloudweave-api/projects/:id/world | 201 |
| API-032 | category 枚举验证 | POST | category=invalid | 400 |
| API-033 | 获取世界观列表 | GET | /cloudweave-api/projects/:id/world | 200 |
| API-034 | 编辑世界观 | PUT | /cloudweave-api/projects/:id/world/:wid | 200 |
| API-035 | 删除世界观 | DELETE | /cloudweave-api/projects/:id/world/:wid | 200/204 |

### 1.6 AI 生成

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-036 | AI 文本生成 | POST | /cloudweave-api/ai/generate | 200，返回 {content, tokens, model, duration} |
| API-037 | AI 生成（指定模型） | POST | model=deepseek-v4 | 200 |
| API-038 | AI 生成（空 prompt） | POST | prompt="" | 400 |
| API-039 | 获取可用模型列表 | GET | /cloudweave-api/ai/models | 200 |
| API-040 | 获取 Prompt 模板列表 | GET | /cloudweave-api/ai/prompts | 200 |

### 1.7 大纲生成 AI

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-041 | AI 生成大纲 | POST | /cloudweave-api/projects/:id/outlines/generate | 200，返回 {nodesCreated, volumes} |
| API-042 | AI 生成大纲（指定章节数） | POST | chapters=10 | 生成约 10 章大纲 |
| API-043 | AI 生成大纲（无项目） | POST | 不存在的项目 id | 404 |

### 1.8 单章写作 AI

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-044 | AI 写章节 | POST | /cloudweave-api/projects/:id/chapters/:cid/generate | 200，返回 {wordCount, content} |
| API-045 | AI 写章节（指定字数） | POST | targetWords=2000 | wordCount 约 2000 |
| API-046 | AI 写章节（无大纲） | POST | 无对应大纲 | 400 或降级处理 |

### 1.9 流水线

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-047 | 启动流水线 | POST | /cloudweave-api/projects/:id/pipeline/start | 200，pipeline_status=running |
| API-048 | 查询流水线状态 | GET | /cloudweave-api/projects/:id/pipeline/status | 200，含 stage/progress |
| API-049 | 暂停流水线 | POST | /cloudweave-api/projects/:id/pipeline/pause | 200，pipeline_status=paused |
| API-050 | 恢复流水线 | POST | /cloudweave-api/projects/:id/pipeline/resume | 200，pipeline_status=running |
| API-051 | 重复启动流水线 | POST | 已在运行时 start | 409 或幂等处理 |

### 1.10 导出

| 编号 | 用例 | 方法 | 路径 | 预期结果 |
|------|------|------|------|----------|
| API-052 | 导出 TXT | POST | /cloudweave-api/projects/:id/exports {format:"txt"} | 200，返回文件路径 |
| API-053 | 导出 EPUB | POST | format="epub" | 200 |
| API-054 | 导出历史 | GET | /cloudweave-api/projects/:id/exports | 200 |
| API-055 | 下载导出文件 | GET | /cloudweave-api/projects/:id/exports/:eid/download | 200，文件内容 |

---

## 二、前端页面测试（琢玉）

### 2.1 项目仪表盘

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| FE-001 | 页面加载 | 访问 /cloudweave | 正常显示项目卡片网格 |
| FE-002 | 创建项目 | 点击"创建项目"，填写表单 | 弹窗正确显示，提交成功 |
| FE-003 | 创建项目（验证） | 提交后查看列表 | 新项目出现在列表中 |
| FE-004 | 项目卡片信息 | 查看卡片 | 显示标题/类型/字数/状态/时间 |
| FE-005 | 搜索项目 | 输入关键词 | 列表实时过滤 |
| FE-006 | 点击项目卡片 | 点击某项目 | 跳转到 /cloudweave/:id 创作工作台 |
| FE-007 | 删除项目 | 点击删除 | 确认弹窗，删除后列表更新 |
| FE-008 | 空状态 | 无项目时 | 显示空状态提示 |
| FE-009 | 移动端 | 375px 宽度 | 卡片自适应，无溢出 |

### 2.2 创作工作台

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| FE-010 | 页面加载 | 访问 /cloudweave/:id | 三栏布局正常（大纲+编辑器+AI） |
| FE-011 | 大纲树显示 | 查看左侧 | 树形结构（卷→章→节） |
| FE-012 | 点击大纲节点 | 点击某章 | 中间编辑器加载对应章节内容 |
| FE-013 | 编辑器输入 | 在编辑器打字 | 正常输入，字数统计更新 |
| FE-014 | 编辑器工具栏 | 点击加粗/斜体/标题 | 格式正确应用 |
| FE-015 | 自动保存 | 编辑后等待 | 内容自动保存（检查网络请求） |
| FE-016 | AI 生成大纲 | 点击"生成大纲"按钮 | 加载状态 → 大纲树出现新节点 |
| FE-017 | AI 写本章 | 点击"写本章"按钮 | 加载状态 → 编辑器出现生成内容 |
| FE-018 | AI 面板对话 | 在 AI 面板输入消息 | 对话正常显示 |
| FE-019 | 添加大纲节点 | 右键或按钮添加 | 新节点出现在树中 |
| FE-020 | 编辑大纲节点 | 修改标题 | 保存后显示新标题 |
| FE-021 | 删除大纲节点 | 删除某节点 | 节点及子节点消失 |
| FE-022 | 移动端 | 375px 宽度 | 三栏切换为 Tab 或堆叠 |

### 2.3 世界观管理

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| FE-023 | 页面加载 | 访问 /cloudweave/:id/world | 世界观页面正常显示 |
| FE-024 | 人物列表 Tab | 点击人物 Tab | 人物卡片网格显示 |
| FE-025 | 创建人物 | 点击"创建人物" | 弹窗正确显示，提交成功 |
| FE-026 | 人物卡片信息 | 查看卡片 | 显示头像/姓名/角色/描述/标签 |
| FE-027 | 人物详情 | 点击人物卡片 | 抽屉打开，显示完整信息 |
| FE-028 | 编辑人物 | 在详情中编辑 | 保存后信息更新 |
| FE-029 | 删除人物 | 点击删除 | 确认弹窗，删除后列表更新 |
| FE-030 | 关系图谱 Tab | 点击关系图谱 Tab | ECharts 力导向图正常渲染 |
| FE-031 | 关系图谱交互 | 拖拽节点/缩放 | 交互正常 |
| FE-032 | 时间线 Tab | 点击时间线 Tab | 时间线正常显示 |
| FE-033 | 添加时间线事件 | 点击添加 | 事件卡片出现 |
| FE-034 | 移动端 | 375px 宽度 | 各 Tab 正常切换 |

### 2.4 AI Agent 面板

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| FE-035 | 页面加载 | 访问 /cloudweave/:id/agents | Agent 面板正常显示 |
| FE-036 | Agent 卡片 | 查看卡片 | 显示名称/角色/状态/当前任务 |
| FE-037 | 启动流水线 | 点击启动按钮 | 流水线开始，进度条更新 |
| FE-038 | 暂停流水线 | 点击暂停 | 流水线暂停 |
| FE-039 | 恢复流水线 | 点击恢复 | 流水线继续 |
| FE-040 | 阶段进度条 | 观察进度 | 7 个阶段正确显示，当前阶段高亮 |
| FE-041 | 实时产出流 | Agent 工作时 | 新产出实时显示 |

### 2.5 导出中心

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| FE-042 | 页面加载 | 访问 /cloudweave/:id/export | 导出页面正常显示 |
| FE-043 | 选择 TXT 格式 | 点击 TXT 导出 | 文件下载成功 |
| FE-044 | 选择 EPUB 格式 | 点击 EPUB 导出 | 文件下载成功 |
| FE-045 | 导出历史 | 查看导出记录 | 显示历史导出列表 |

### 2.6 阅读模式

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| FE-046 | 页面加载 | 访问 /cloudweave/:id/read | 阅读界面正常显示 |
| FE-047 | 目录导航 | 点击目录章节 | 跳转到对应章节 |
| FE-048 | 字体调整 | 调整字体大小 | 内容字体变化 |
| FE-049 | 夜间模式 | 切换主题 | 背景变暗 |

---

## 三、全链路联调测试（秘苏）

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| E2E-001 | 完整流程 | 创建项目→生成大纲→写章节→编辑→导出 | 全流程无报错 |
| E2E-002 | 首页入口 | 首页点击云织梦星辰 | 跳转到 /cloudweave |
| E2E-003 | 访问控制 | 未登录访问 /cloudweave | 重定向到登录页 |
| E2E-004 | 访问控制 | test 用户（非管理员）访问 | 正常访问（云织梦不限制角色） |
| E2E-005 | 数据隔离 | test 用户看不到 samson 的项目 | 数据正确隔离 |
| E2E-006 | 级联删除 | 删除有章节/人物/大纲的项目 | 所有关联数据清除 |
| E2E-007 | 控制台检查 | 全流程操作 | 无 JS 错误 |
| E2E-008 | 网络检查 | 全流程操作 | 无 500/404 错误（预期的 401 除外） |

---

## 四、性能与安全（铸锋）

| 编号 | 用例 | 操作 | 预期结果 |
|------|------|------|----------|
| SEC-001 | 未认证访问 | 无 token 调 API | 401 |
| SEC-002 | 跨用户访问 | 用 A 的 token 访问 B 的项目 | 403 或 404 |
| SEC-003 | SQL 注入 | title 中输入特殊字符 | 正常存储，无注入 |
| SEC-004 | XSS | content 中输入 script 标签 | 正常存储，前端转义 |
| SEC-005 | 大文件上传 | content 超长（10万字） | 正常处理或限制 |

---

## 执行计划

| 阶段 | 负责人 | 测试范围 | 预估 |
|------|--------|---------|------|
| 1 | 铸锋 | 后端 API 全量测试（API-001 ~ API-055） | 2h |
| 2 | 琢玉 | 前端页面全量测试（FE-001 ~ FE-049） | 2h |
| 3 | 秘苏 | 全链路联调（E2E-001 ~ E2E-008） | 1h |
| 4 | 铸锋 | 性能与安全测试（SEC-001 ~ SEC-005） | 1h |

**每个阶段完成后：**
1. 输出测试报告（通过/失败/跳过）
2. 失败项记录 BUG 详情
3. BUG 修复后回归测试
