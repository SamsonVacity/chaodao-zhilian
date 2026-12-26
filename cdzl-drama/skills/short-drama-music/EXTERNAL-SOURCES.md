# 外部参考来源

> 本文件登记 `short-drama-music` 技能及其音乐能力升级（P1–P5）所借鉴的外部来源。
> 纪律：**借结构与方法论，内容自行重写，不整段照搬**；每批引入前先核对本表许可。

## music-tags.md（配乐标签速查）

| 来源 | 许可 | 用法 |
|---|---|---|
| [yzfly/awesome-music-prompts](https://github.com/yzfly/awesome-music-prompts) | **MIT** | 标签顺序与曲风术语体系参考后自行整理的中文对照词表，未照搬原文；版本认知（Suno v6 / v5.5 退役）据其 README 刷新。 |
| [Vocaler-AI/music-skills](https://github.com/Vocaler-AI/music-skills) | **MIT** | 提示词纪律与 songwriting 段落结构参考，重写为中文写法。 |

## P1 能力层（ARR-SPEC 化、Suno 规则刷新）——计划引入

| 来源 | 许可 | 用法 | 合规要点 |
|---|---|---|---|
| [jtydhr88/music-composition-skills](https://github.com/jtydhr88/music-composition-skills) | **MIT**（skill 本体） | ARR-SPEC 规格表**字段结构**（调性、段落图、能量曲线、进出方式）简化后引入提示词指导。 | ⚠️ 其 `NOTICE` 声明**底本引文不随 MIT**（版权属原作者/译者）：只借字段结构，**所有描述文字自己写**，不复制其书中引文。 |
| [bitwize-music-studio/claude-ai-music-skills](https://github.com/bitwize-music-studio/claude-ai-music-skills) | **CC0-1.0** | Suno V5/V6 最佳实践：描述符密度纪律（约 10 个、每个挣得位置、禁同义词堆）与官方 MCP 接入路径。 | CC0 可自由使用；其免责声明亦要求最终产出合规。 |
| [suno-ai-mastery skill](https://github.com/sandyj4858/claude-skills-library)（frankxai/claude-skills-library 目录内） | **MIT** | 曲风词汇量与 `[Intro][Build][Outro]` 等结构标签术语参考。 | 结构标签按本项目「中文提示词为主」契约降级为可选附注。 |
| [Vocaler-AI/music-skills](https://github.com/Vocaler-AI/music-skills) | **MIT** | 同上（songwriting 段落纪律）。 | — |

## P2 落位核心（music-cue 阶段）——计划引入

| 来源 | 许可 | 用法 | 合规要点 |
|---|---|---|---|
| [bmz404/ReelCue](https://github.com/bmz404/ReelCue)（sickn33/agentic-awesome-skills 收录） | **MIT** v1.0.1 | cue sheet 范式：剪辑事件标记 → 编排计划 → 提示单的分层结构。 | 保留 MIT 声明即可；其本地合成/FFmpeg 部分**不在本次范围**（见 P5）。 |
| [zhengxn1/auto-cut-skill](https://github.com/zhengxn1/auto-cut-skill) | **MIT** | `audio_cue_sheet.v1` 的 cue 字段设计与 plan→apply→confirm→verify 闭环思想。 | 其 HyperFrames/Remotion/字体等第三方依赖不随 MIT，本项目不引入。 |
| [IJCAI 2025 · 叙事结构与张力驱动作曲](https://www.ijcai.org/proceedings/2025/1116.pdf) | 论文（思路引用） | leitmotif 作为叙事实体 + 张力曲线 → 落位单「强度」字段的设计依据。 | 只引用**思路与事实**，不复制论文文字。 |

## P3 界面 / P4 可选增强 —— 计划引入

| 来源 | 许可 | 用法 | 合规要点 |
|---|---|---|---|
| [bitwize-music-studio/claude-ai-music-skills](https://github.com/bitwize-music-studio/claude-ai-music-skills)（MCP 文档） | **CC0-1.0** | Suno 官方 MCP 接入方案与「连不上回落剪贴板」的降级设计。 | MCP 为可选增强，默认关闭。 |
| [suno-mcp](https://pypi.org/project/suno-mcp) | ⚠️ **待核**（P4 实施前必查） | 官方 MCP 不通时的账号级生成备选。 | **未核到许可前不引入其代码**。 |

## P5 远期（登记不实施）

| 来源 | 许可 | 为什么暂不做 |
|---|---|---|
| [shibuiwilliam/YouAndOrchestra](https://github.com/shibuiwilliam/YouAndOrchestra) | ⚠️ **待核** | MIDI 分轨/可溯源超出「纯文本提示词」边界，需动音频管线，风险高。 |
| [MVAA · 节拍对齐成片](https://ar5iv.labs.arxiv.org/html/2506.18881) | 论文 | 成片节拍对齐属剪辑期能力，非生成期；思路留档备用。 |
