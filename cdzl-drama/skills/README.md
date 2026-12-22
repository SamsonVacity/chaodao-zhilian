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
