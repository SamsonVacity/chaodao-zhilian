# cdzl-engine 架构文档

## 概述

cdzl-engine 是超导智联平台的 AI 写作核心引擎，负责小说的自动生成、质量管理、题材适配和导出。

## 技术栈

- **语言**: Python 3.10+
- **框架**: FastAPI (异步 Web 服务)
- **LLM**: 多 Provider 支持（OpenAI / Anthropic / Gemini）
- **数据库**: PostgreSQL + SQLite（双轨）
- **模板**: Jinja2（Prompt 渲染）

## 架构层次

```
                    ┌──────────────────────────────┐
                    │         API Routers           │
                    │  (50+ 路由端点，FastAPI)        │
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │       Service Layer           │
                    │  Theme/Prop/Bible/Export...   │
                    └──────────────┬───────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        │                          │                          │
┌───────▼────────┐    ┌────────────▼────────────┐    ┌───────▼────────┐
│  Engine Core   │    │     Domain Layer        │    │ Infrastructure│
│  autopilot/    │    │  value_objects.py       │    │  ai/providers/ │
│  generation/   │    │  services/              │    │  persistence/  │
│  pipeline/     │    │     consistency_checker │    │  json_stream/  │
│  theme/        │    │     bible/              │    │  storage/      │
│  guardrails/   │    │                         │    │  runtime/      │
└───────┬────────┘    └─────────────────────────┘    └───────┬────────┘
        │                                                    │
        └────────────────────┬───────────────────────────────┘
                             │
                    ┌────────▼────────┐
                    │   LLM Gateway   │
                    │  (providers/)   │
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              │              │              │
         ┌────▼────┐   ┌────▼────┐   ┌────▼────┐
         │ OpenAI  │   │Anthropic│   │ Gemini  │
         └─────────┘   └─────────┘   └─────────┘
```

## 核心模块

### 1. Engine Core（写作引擎核心）

| 子模块 | 文件 | 职责 |
|--------|------|------|
| `autopilot/` | 3 文件 | 全自动状态机、检查点持久化、章后管线 |
| `generation/` | 5 文件 | Evolution/Governance/Memory 三引擎 |
| `pipeline/` | 9 文件 | 十步生成管线 (StoryPipeline) |
| `theme/` | 21 文件 | 12 题材 Agent + 5 写作技能 |
| `guardrails/` | 9 文件 | 8 个质量护栏（加权评分） |
| `rules/` | 3 文件 | 流式扫描、状态刷新、规则解析 |

### 2. Domain Layer（领域层）

- **value_objects.py** (618行)：NovelId, ChapterId, WordCount, TensionScore, QualityScore, TokenBudget 等
- **services/consistency_checker.py**：跨章节一致性验证
- **services/bible/**：圣经提取、同步、校验

### 3. Infrastructure（基础设施）

| 子模块 | 职责 |
|--------|------|
| `ai/providers/` | 多 LLM 提供商适配 |
| `persistence/` | 数据持久化（SQLite + PostgreSQL） |
| `json_stream/` | SSE 流式 JSON 解析 |
| `storage/` | 文件存储 + TTL 缓存 |
| `export/` | DOCX/EPUB/PDF 导出 |
| `runtime/` | 进程管理 + 资源监控 + 健康检查 |

### 4. Prompts（Prompt 模板）

28+ YAML 模板，10 个分类：
- generation（5）：章节生成、润色、改写
- planning（5）：大纲、章节规划、幕规划
- character（3）：创建、发展、对话
- world（3）：创建、地点、一致性
- bible（2）：提取、冲突检测
- audit（1）：章节审核
- analyst（2）：风格分析、张力分析
- governance（2）：预算、质量检查
- rules（3）：连续性、节奏、风格
- export（2）：章节导出、摘要导出

## 数据流

### 章节生成流程

```
用户请求 → Autopilot 状态机
         → Governance 预算管理
         → Pipeline (10步管线)
            → 步骤1: 上下文构建
            → 步骤2: 节拍合约
            → 步骤3: 题材增强
            → 步骤4: 护栏检查
            → 步骤5: Prompt 渲染
            → 步骤6: LLM 调用
            → 步骤7: 流式解析
            → 步骤8: 表面审计
            → 步骤9: 圣经同步
            → 步骤10: 持久化
         → 返回章节内容
```

## 端口

| 服务 | 端口 | 说明 |
|------|------|------|
| cdzl-engine | 18006 | 引擎主服务 |
| PostgreSQL | 192.168.31.168:5433 | 主数据库 |
