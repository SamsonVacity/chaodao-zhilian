# PlotPilot 4.6.0 → 超导智联 1:1 迁移计划

> **基准**：`041a9de`（当前迁移率 65.8%）  
> **目标**：100% 1:1 复刻  
> **制定日期**：2026-06-24

---

## 总体路线图

```
Phase 8  ████████████████████░░░░░░  65.8% → 75%   Prompt 正文 + 题材 Agent 骨架
Phase 9  ██████████████████████░░░░  75% → 85%   题材 Agent 完整 + 生成规则补齐
Phase 10 ████████████████████████░░  85% → 92%   LLM Providers + 导出 + Domain 补齐
Phase 11 █████████████████████████░  92% → 97%   基础设施补齐 + 流式解析
Phase 12 ██████████████████████████  97% → 100%  测试套件 + 运维脚本 + 收尾
```

---

## Phase 8：Prompt 正文 + 题材 Agent 骨架（65.8% → 75%）

> **工期预估**：3-5 天  
> **优先级**：🔴 极高  
> **目标文件数**：~230+

### 8.1 Prompt 正文迁移（~200 YAML/MD）

**当前状态**：`infrastructure/ai/prompt_packages/` 233 个 Prompt 仅迁移了元数据结构，正文内容几乎全缺。

**迁移策略**：
- 从原版 PlotPilot 提取 `prompt_packages/` 下的 YAML/MD 文件
- 按模块分组迁移，优先高频使用的 Prompt

| 子任务 | Prompt 类别 | 预估数量 | 说明 |
|--------|-----------|---------|------|
| 8.1a | generation/ — 章节生成 Prompt | ~40 | 核心生成 Prompt，最高优先级 |
| 8.1b | planning/ — 大纲/规划 Prompt | ~30 | 故事规划、章节规划 |
| 8.1c | character/ — 角色 Prompt | ~25 | 角色创建、发展、对话 |
| 8.1d | world/ — 世界观 Prompt | ~20 | 设定生成、一致性检查 |
| 8.1e | bible/ — 圣经/设定 Prompt | ~15 | 设定提取、更新 |
| 8.1f | audit/ — 审核/质检 Prompt | ~20 | 质量检查、一致性审核 |
| 8.1g | analyst/ — 分析 Prompt | ~15 | 风格分析、节奏分析 |
| 8.1h | governance/ — 治理 Prompt | ~15 | 故事线治理、伏笔管理 |
| 8.1i | 其他 Prompt | ~20 | 导出、元数据等 |

**文件结构**：
```
cdzl-engine/prompts/
├── generation/
│   ├── chapter_draft.yaml
│   ├── scene_expansion.yaml
│   ├── prose_polish.yaml
│   └── ...
├── planning/
│   ├── outline_generation.yaml
│   ├── chapter_planning.yaml
│   └── ...
├── character/
├── world/
├── bible/
├── audit/
├── analyst/
├── governance/
└── ...
```

### 8.2 题材 Agent 骨架搭建

**当前状态**：`engine/theme/` 21 文件 100% 缺失。

**迁移策略**：先搭骨架（注册表 + 基类 + 2-3 个高频题材），后续 Phase 补齐全部。

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 8.2a | `engine/theme/__init__.py` | 包初始化 |
| 8.2b | `engine/theme/base_theme_agent.py` | 题材 Agent 基类 |
| 8.2c | `engine/theme/theme_registry.py` | 题材注册表 |
| 8.2d | `engine/theme/theme_integrator.py` | 题材集成器（注入生成管线） |
| 8.2e | `engine/theme/fusion_config.py` | 多题材融合配置 |
| 8.2f | `engine/theme/agents/urban.py` | 都市题材 Agent |
| 8.2g | `engine/theme/agents/wuxia.py` | 武侠题材 Agent |
| 8.2h | `engine/theme/agents/fantasy.py` | 奇幻题材 Agent |

### 8.3 配套 Service + Router

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 8.3a | `services/theme_service.py` | 题材服务 |
| 8.3b | `routers/theme_router.py` | 题材 API 路由 |

---

## Phase 9：题材 Agent 完整 + 生成规则补齐（75% → 85%）

> **工期预估**：2-3 天  
> **优先级**：🔴 极高  
> **目标文件数**：~40+

### 9.1 题材 Agent 补齐（剩余 8 个题材）

| 子任务 | 题材 | 文件 |
|--------|------|------|
| 9.1a | 历史 | `engine/theme/agents/historical.py` |
| 9.1b | 言情 | `engine/theme/agents/romance.py` |
| 9.1c | 科幻 | `engine/theme/agents/scifi.py` |
| 9.1d | 悬疑 | `engine/theme/agents/mystery.py` |
| 9.1e | 仙侠 | `engine/theme/agents/xianxia.py` |
| 9.1f | 玄幻 | `engine/theme/agents/xuanhuan.py` |
| 9.1g | 游戏 | `engine/theme/agents/game.py` |
| 9.1h | 其他 | `engine/theme/agents/other.py` |

### 9.2 写作技能补齐

| 子任务 | 技能 | 文件 |
|--------|------|------|
| 9.2a | 战斗编排 | `engine/theme/skills/combat_choreography.py` |
| 9.2b | 修炼体系 | `engine/theme/skills/cultivation_system.py` |
| 9.2c | 推理逻辑 | `engine/theme/skills/deduction_logic.py` |
| 9.2d | 情感节奏 | `engine/theme/skills/emotion_rhythm.py` |
| 9.2e | 自定义包装 | `engine/theme/skills/custom_wrapper.py` |

### 9.3 生成中守护规则补齐（5 文件）

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 9.3a | `engine/generation/generation_token_policy.py` | Token 预算策略 |
| 9.3b | `guardrails/novelist_surface_audit.py` | 表面质检护栏 |
| 9.3c | `pipeline/generation_prompt_builder.py` | 独立 Prompt 构建器 |
| 9.3d | `engine/rules/stream_scanner.py` | 流式扫描 |
| 9.3e | `engine/rules/state_refresher.py` | 状态刷新 |

### 9.4 题材管线补齐

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 9.4a | `pipelines/themed_pipeline.py` | 通用题材管线 |
| 9.4b | `pipelines/wuxia_pipeline.py` | 武侠专用管线 |

---

## Phase 10：LLM Providers + 导出 + Domain 补齐（85% → 92%）

> **工期预估**：2-3 天  
> **优先级**：🟡 高  
> **目标文件数**：~30+

### 10.1 LLM Providers 补齐

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 10.1a | `infrastructure/ai/providers/anthropic_provider.py` | Anthropic Claude |
| 10.1b | `infrastructure/ai/providers/gemini_provider.py` | Google Gemini |
| 10.1c | `infrastructure/ai/providers/mock_provider.py` | Mock/测试用 |
| 10.1d | `infrastructure/ai/providers/model_resolution.py` | 模型解析/路由 |

### 10.2 导出系统

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 10.2a | `infrastructure/export/docx_exporter.py` | DOCX 导出 |
| 10.2b | `infrastructure/export/epub_exporter.py` | EPUB 导出 |
| 10.2c | `infrastructure/export/pdf_exporter.py` | PDF 导出 |
| 10.2d | `infrastructure/export/base_exporter.py` | 导出基类 |
| 10.2e | `infrastructure/export/export_manager.py` | 导出管理器 |

### 10.3 Domain 层补齐

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 10.3a | `domain/value_objects/action_transition_graph.py` | 动作转换图 |
| 10.3b | `domain/value_objects/consistency_report.py` | 一致性报告 |
| 10.3c | `domain/value_objects/tension_dimensions.py` | 张力维度 |
| 10.3d | `domain/value_objects/storyline_milestone.py` | 故事线里程碑 |
| 10.3e | `domain/value_objects/storyline_role.py` | 故事线角色 |
| 10.3f | `domain/value_objects/storyline_status.py` | 故事线状态 |
| 10.3g | `domain/value_objects/storyline_type.py` | 故事线类型 |
| 10.3h | `domain/services/consistency_checker.py` | 跨章节一致性验证器 |
| 10.3i | `domain/services/bible/` (3 个缺失) | 圣经领域服务 |

### 10.4 节拍管线中间件

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 10.4a | `pipeline/beat_coherence.py` | 节拍一致性 |
| 10.4b | `pipeline/cot_bridge.py` | Chain-of-Thought 桥接 |
| 10.4c | `pipeline/middleware.py` | 管线中间件 |

---

## Phase 11：基础设施补齐 + 流式解析 + Prop 系统（92% → 97%）

> **工期预估**：2-3 天  
> **优先级**：🟡 中  
> **目标文件数**：~25+

### 11.1 JSON Stream 解析器

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 11.1a | `infrastructure/json_stream/stream_parser.py` | 增量 JSON 解析 |
| 11.1b | `infrastructure/json_stream/token_buffer.py` | Token 缓冲 |

### 11.2 Runtime 基础设施

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 11.2a | `infrastructure/runtime/process_manager.py` | 进程管理 |
| 11.2b | `infrastructure/runtime/resource_monitor.py` | 资源监控 |
| 11.2c | `infrastructure/runtime/health_check.py` | 健康检查 |

### 11.3 Storage 层

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 11.3a | `infrastructure/storage/file_storage.py` | 文件存储 |
| 11.3b | `infrastructure/storage/cache_storage.py` | 缓存存储 |

### 11.4 写入调度

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 11.4a | `infrastructure/write_dispatch.py` | 写入调度器 |

### 11.5 Prop 系统补齐

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 11.5a | `services/prop_event_service.py` | 道具事件服务 |
| 11.5b | `services/prop_port_service.py` | 道具端口服务 |
| 11.5c | `routers/prop_event_router.py` | 道具事件路由 |
| 11.5d | `routers/prop_port_router.py` | 道具端口路由 |

### 11.6 SQLite 持久化补齐

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 11.6a | `infrastructure/persistence/sqlite/` (8 文件) | SQLite 本地持久化 |

### 11.7 剩余 Prompt 正文（~80 YAML）

- 补齐 Phase 8 中未完成的低频 Prompt

---

## Phase 12：测试套件 + 运维脚本 + 收尾（97% → 100%）

> **工期预估**：3-5 天  
> **优先级**：🟡 高（测试）/ 💭 中低（运维）  
> **目标文件数**：~325+

### 12.1 测试套件

| 子任务 | 测试范围 | 预估数量 | 说明 |
|--------|---------|---------|------|
| 12.1a | 单元测试 — Domain 值对象 | ~50 | 值对象创建、验证、序列化 |
| 12.1b | 单元测试 — Engine 模块 | ~40 | autopilot、generation、pipeline |
| 12.1c | 单元测试 — Guardrails | ~30 | 9 个护栏各 3-4 个测试 |
| 12.1d | 单元测试 — Services | ~80 | 每个 service 2-3 个核心测试 |
| 12.1e | 单元测试 — Infrastructure | ~40 | 事件总线、内存、持久化 |
| 12.1f | 集成测试 — API 路由 | ~50 | 关键路由端到端测试 |
| 12.1g | 集成测试 — 生成管线 | ~25 | 完整生成流程 |
| 12.1h | 集成测试 — 题材 Agent | ~20 | 各题材 Agent 输出验证 |
| 12.1i | 集成测试 — 导出 | ~15 | DOCX/EPUB/PDF 导出验证 |

### 12.2 运维脚本

| 子任务 | 脚本 | 说明 |
|--------|------|------|
| 12.2a | `scripts/setup.sh` | 环境初始化 |
| 12.2b | `scripts/migrate_db.sh` | 数据库迁移 |
| 12.2c | `scripts/seed_data.sh` | 种子数据 |
| 12.2d | `scripts/backup.sh` | 备份脚本 |
| 12.2e | `scripts/health_check.sh` | 健康检查 |
| 12.2f | `scripts/benchmark.sh` | 性能基准 |

### 12.3 文档

| 子任务 | 文件 | 说明 |
|--------|------|------|
| 12.3a | `docs/API.md` | API 文档 |
| 12.3b | `docs/ARCHITECTURE.md` | 架构文档 |
| 12.3c | `docs/DEPLOYMENT.md` | 部署文档 |

### 12.4 最终验证

- [ ] 全量 `pytest` 通过
- [ ] Docker 部署验证
- [ ] 端到端生成流程验证（创建小说 → 生成章节 → 导出）
- [ ] 各题材 Agent 功能验证
- [ ] LLM Provider 切换验证

---

## 📊 各阶段汇总

| Phase | 名称 | 迁移率 | 新增文件 | 累计文件 | 工期 |
|-------|------|--------|---------|---------|------|
| **Phase 8** | Prompt + 题材骨架 | 65.8% → 75% | ~230 | ~387 | 3-5 天 |
| **Phase 9** | 题材完整 + 规则补齐 | 75% → 85% | ~40 | ~427 | 2-3 天 |
| **Phase 10** | Provider + 导出 + Domain | 85% → 92% | ~30 | ~457 | 2-3 天 |
| **Phase 11** | 基础设施补齐 | 92% → 97% | ~25 | ~482 | 2-3 天 |
| **Phase 12** | 测试 + 运维 + 收尾 | 97% → 100% | ~325 | ~807 | 3-5 天 |
| **总计** | — | 65.8% → 100% | ~650 | ~807 | **12-19 天** |

---

## 🎯 里程碑检查点

| 里程碑 | 迁移率 | 关键交付 |
|--------|--------|---------|
| **M1** | 75% | 核心 Prompt 可用，题材骨架可运行 |
| **M2** | 85% | 全题材写作，守护规则完整 |
| **M3** | 92% | 多 LLM 支持，导出可用，一致性检查上线 |
| **M4** | 97% | 基础设施完整，Prop 系统闭环 |
| **M5** | 100% | 测试覆盖，运维就绪，生产可部署 |

---

## ⚠️ 风险与依赖

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| 原版 Prompt YAML 获取困难 | Phase 8 阻塞 | 优先从原版仓库提取；缺失则基于模板重建 |
| 题材 Agent 逻辑复杂 | Phase 9 延期 | 先骨架后完整，分批交付 |
| 测试编写量大 | Phase 12 工期长 | 优先核心模块测试，非核心可延后 |
| LLM Provider API 变更 | Phase 10 返工 | 使用适配器模式隔离变化 |
