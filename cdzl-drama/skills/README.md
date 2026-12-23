# cdzl-drama/skills

短剧工坊的技能库。流水线每个阶段从这里读 `SKILL.md` 与 `references/`，**运行时读磁盘、不改写**。

## 目录来源

| 部分 | 内容 | 许可 |
|---|---|---|
| **上游 drama-skills** | 12 个 `short-drama*` 技能（`short-drama`、`-novel-analyze`、`-breakdown`、`-develop`、`-write`、`-assets`、`-image-prompts`、`-director` 之外的九个 + `short-drama` 本体） | MIT / CC-BY-4.0，保留署名 |
| **本项目自建** | `short-drama-director/`（导演定调：20 位导演风格镜头、五步手册、场景判准、词库、连戏规则） | 本项目 |
| **本项目增强** | 各技能 `references/` 下新增：结构模型、对白去 AI 味、断章公式、综合审查清单、分镜字段/词库 | 引用外部来源，见各技能内 `EXTERNAL-SOURCES.md` |

> 上游项目：drama-skills（GitHub）。原设计是「不 vendor、只依赖路径」，
> 但默认路径 `~/.claude/skills` 在部署机上并不存在，实际内容曾散落在临时解压目录，
> 流水线随时可能 `FileNotFoundError`；且技能已成为本项目的交付物（规则同源、
> 时长档位、漫剧专用规则都要改它），与消费它的代码同历史才能回溯改动。
> 需要切换到别处的副本时，设 `DRAMA_SKILLS_HOME` 即可。

## 结构约定

```
short-drama-<环节>/
├── SKILL.md            # 技能正文（YAML frontmatter 会被剥掉，只取正文）
├── references/         # 按需注入的参考资料（阶段在 stages.py 里点名优先）
├── openai.yaml         # 上游自带的元数据（保留，不参与流水线）
└── *.py / *.md         # 上游自带的辅助文件
```

- **技能正文** → `Skill.body()` → 每步流水线的提示词主体
- **references** → `Skill.pick_references(budget, prefer)` → 按阶段点名优先、按体量补位，受总预算约束
- **指纹** → `Skill.digest()`（sha1 前 12 位）→ 每步事件都带，用于证明「这一步确实装了技能」并支持按版本统计通过率

## 改动须知

1. 改 `SKILL.md` 会改变 `digest`，历史事件里的指纹对不上是**预期行为**（指纹本就用来发现改动）。
2. `stages.py` 的 `required_sections` / `entry_prefix` / `min_entries` 与 `lint.py` 的检查规则
   必须与 `SKILL.md` 里的格式说明**保持同源**——改一处要同步另一处，否则会出现
   「模型按新格式写、lint 按旧格式打回」的死锁。
3. 新增技能：在本目录建 `short-drama-<名字>/SKILL.md`，然后在 `stages.py` 的
   `STAGES` 里引用它（`skill` 字段）。

## 融合来源（B · 模块化吸收）

技能层不再只有 drama-skills 一家。以下为已吸收的外部来源，**全部原文保留 + 逐文件署名**：

| 批次 | 来源 | 许可 | 落点 | 状态 |
|---|---|---|---|---|
| **批1 剧作工艺** | [jtydhr88/screenwriting-skills](https://github.com/jtydhr88/screenwriting-skills) | MIT ©2026 Terry Jia | `short-drama-write/references/sw-*.md`（11 个文件，约226KB） | ✅ 已入库并注入 |

### 融合批次进度

| 批次 | 来源 | 许可 | 落点 | 状态 |
|---|---|---|---|---|
| **批1 剧作工艺** | [jtydhr88/screenwriting-skills](https://github.com/jtydhr88/screenwriting-skills) | MIT ©2026 Terry Jia | `short-drama-write/references/sw-*.md`（11 文件约226KB） | ✅ `c42a6e21` |
| **批2a 节拍层** | 自建（结构借鉴 shuohao 的"节拍认领"） | 本项目 | `short-drama-write/scripts/beat_split.py` | ✅ `feffad55` |
| **批2b 认领对账** | 同上 | 本项目 | `beat_split.py --claims` + `DU-005`/`SC-001`/`CL-001..004` | ✅ `830e9091` |
| **批3 打戏+画风锁** | [lixiaoxiao9888-create/manju-laoli-skill](https://github.com/lixiaoxiao9888-create/manju-laoli-skill) | MIT（**重写不照搬**） | `short-drama-combat/` 新技能 + `short-drama-manga-style` 画风卡 | ✅ `7419fae6` |
| **批4 质检+投喂** | 同上 | MIT（**重写不照搬**） | `short-drama-video-prompts/references/feed-gate.md` + `short-drama-review/references/continuity-ledger.md` | ✅ `aa0d86a8` |

**批1 注入机制**：`stages.py` 的 `Stage.refs_budget` 控制每阶段参考预算（默认12000，`write` 调到50000、`director` 调到25000）；
`refs` 列表的**顺序即注入优先级**。预算装不下的进 `refs_dropped` 上报，**不再静默丢弃**。

> 顺带修掉的既有缺陷：旧实现按「前3 个 × 7000 字符」截断注入，导致
> **`write` 的 `dialogue-doctor-anti-ai.md` 与 `director` 的 `director-lenses.md` 长期只进清单、不进上下文**。
> 现改为「按预算整份注入」——`pick` 阶段已累计筛过，能走到这里的总和必然 ≤ 预算。

**当前 `write` 阶段实测**：注入10 个 /49975 字，含 `sw-scene-craft`、`sw-dialogue`、`sw-story-structure`
三份剧作工艺正文；`sw-premise-theme`、`sw-character-conflict`、`sw-workflow-terms` 等因预算被挤掉（已上报），
**提高 `refs_budget` 即可解锁**。

### 体量提醒（为什么不能整包搬）

漫剧老李仅总控 `references/` 就 **949KB**（单文件154KB），而 `write` 阶段预算50000 字符 ≈ 它的5%。
**整包搬必然失败**——只能「按阶段点名」或「提炼成 `lint.py` 规则」。本项目的吸收一律走前者。
