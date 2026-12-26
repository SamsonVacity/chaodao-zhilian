# 外部参考来源

> 本文件登记 `short-drama-music` 技能及其音乐能力升级（P1–P5）所借鉴的外部来源。
> 纪律：**借结构与方法论，内容自行重写，不整段照搬**；每批引入前先核对本表许可。

## music-tags.md（配乐标签速查）

| 来源 | 许可 | 用法 |
|---|---|---|
| [yzfly/awesome-music-prompts](https://github.com/yzfly/awesome-music-prompts) | **MIT** | 标签顺序与曲风术语体系参考后自行整理的中文对照词表，未照搬原文；版本认知（Suno v6 / v5.5 退役）据其 README 刷新。 |
| [Vocaler-AI/music-skills](https://github.com/Vocaler-AI/music-skills) | **MIT** | 提示词纪律与 songwriting 段落结构参考，重写为中文写法。 |
| [Mureka 官方提示词指南](https://www.mureka.ai/blog_zh-CN/how-to-write-ai-music-prompts.html) | 官方文档（思路引用） | 7 要素框架（曲风/情绪/节奏/人声/乐器/段落/**制作质感**）→ §1 可选「制作质感」槽的设计依据；只借框架概念，不复制文字。 |

## P1 能力层（ARR-SPEC 化、Suno 规则刷新）—— 已完成，commit 3601a4da

| 来源 | 许可 | 用法 | 合规要点 |
|---|---|---|---|
| [jtydhr88/music-composition-skills](https://github.com/jtydhr88/music-composition-skills) | **MIT**（skill 本体） | ARR-SPEC 规格表**字段结构**（调性、段落图、能量曲线、进出方式）简化后引入提示词指导。 | ⚠️ 其 `NOTICE` 声明**底本引文不随 MIT**（版权属原作者/译者）：只借字段结构，**所有描述文字自己写**，不复制其书中引文。 |
| [bitwize-music-studio/claude-ai-music-skills](https://github.com/bitwize-music-studio/claude-ai-music-skills) | **CC0-1.0** | Suno V5/V6 最佳实践：描述符密度纪律（约 10 个、每个挣得位置、禁同义词堆）与官方 MCP 接入路径。 | CC0 可自由使用；其免责声明亦要求最终产出合规。 |
| [suno-ai-mastery skill](https://github.com/sandyj4858/claude-skills-library)（frankxai/claude-skills-library 目录内） | **MIT** | 曲风词汇量与 `[Intro][Build][Outro]` 等结构标签术语参考。 | 结构标签按本项目「中文提示词为主」契约降级为可选附注。 |
| [Vocaler-AI/music-skills](https://github.com/Vocaler-AI/music-skills) | **MIT** | 同上（songwriting 段落纪律）。 | — |

## P2 落位核心（music-cue 阶段）—— 已完成，commit 466b22b6

| 来源 | 许可 | 用法 | 合规要点 |
|---|---|---|---|
| [bmz404/ReelCue](https://github.com/bmz404/ReelCue)（sickn33/agentic-awesome-skills 收录） | **MIT** v1.0.1 | cue sheet 范式：剪辑事件标记 → 编排计划 → 提示单的分层结构。 | 保留 MIT 声明即可；其本地合成/FFmpeg 部分**不在本次范围**（见 P5）。 |
| [zhengxn1/auto-cut-skill](https://github.com/zhengxn1/auto-cut-skill) | **MIT** | `audio_cue_sheet.v1` 的 cue 字段设计与 plan→apply→confirm→verify 闭环思想。 | 其 HyperFrames/Remotion/字体等第三方依赖不随 MIT，本项目不引入。 |
| [IJCAI 2025 · 叙事结构与张力驱动作曲](https://www.ijcai.org/proceedings/2025/1116.pdf) | 论文（思路引用） | leitmotif 作为叙事实体 + 张力曲线 → 落位单「强度」字段的设计依据。 | 只引用**思路与事实**，不复制论文文字。 |

## P3 界面（已完成，commit 839caad8）

| 来源 | 许可 | 用法 |
|---|---|---|
| [bmz404/ReelCue](https://github.com/bmz404/ReelCue) | **MIT** v1.0.1 | cue sheet 范式 → 落位单视图与 DAW 式时间轴的分层结构（曲库 × 落位两层分离）。 |

## P4 预留：工坊内一键试听（Mureka MCP）—— 已评估，暂缓实施

**决定（2026-12-26）**：当前只有 Mureka 网页版积分，**API 平台账户无余额**（网页会员/Gold
与 API 计费是两套独立体系），MCP 接入暂缓。本节是完整实施预案（口子），前置条件满足后
照此开工即可，预计 1–1.5 天一个独立 commit。

### 前置条件（缺一不可）

1. [platform.mureka.ai/apiKeys](https://platform.mureka.ai/apiKeys) 的 **API Key**
2. **API 账户有余额**（⚠️ 网页年卡/积分不覆盖 API 调用，README 明确 "Website membership and Gold apply only to the website"）
3. 运行环境：Python 3.10+ 与 uv（`uvx --from mureka-mcp==0.1.0 mureka-mcp`）

### 来源与许可

| 来源 | 许可 | 用法 |
|---|---|---|
| [Mureka-ai/mureka-mcp](https://github.com/Mureka-ai/mureka-mcp) | **MIT**（已核 LICENSE，©2025 Mureka.ai） | 官方 MCP：stdio 服务器，工具调用、task_id 断线恢复与本地回执照官方实现，不自造协议。 |
| [bitwize-music-studio/claude-ai-music-skills](https://github.com/bitwize-music-studio/claude-ai-music-skills)（MCP 文档） | **CC0-1.0** | 「连不上就回落、什么都不坏」的降级设计参考。 |

### 功能与成本（2026-11-30 官方 USD 价，按次）

- **主力**：四类纯音乐曲目走 `generate_instrumental` + `n=1` + `mureka-7.6` = **$0.03/首**（整套 8 首 ≈ $0.24）；**人声主题曲**走 `generate_song`（$0.03–0.15，来稿歌词）或 `generate_song_from_prompt`（$0.30–0.50，平台原创词）
- 高质量备选：`mureka-9.5` $0.15/首
- 后续可选：`generate_soundtrack`（封面/预告片配乐）、`stem_song`（分轨）、`remix_song`（按落位微调）、`transcribe_song`（转谱）
- 价格以 [platform.mureka.ai/pricing](https://platform.mureka.ai/pricing) 实施时为准

### 架构（已定）

```
面板 [生成试听] → POST /music-audio/generate {music_id | all}
  → mureka_client.py：spawn `uvx mureka-mcp`（stdio）→ tools/call generate_instrumental（wait=false）
  → 存 task_id → query_task 轮询 → result_urls → 下载缓存至 制作成果/配乐/MUSIC-XX.mp3
  → GET /music-audio/file/<MUSIC-id> 供 <audio> 播放
条目状态：not_generated / running(task_id) / ready(audio) / failed（存项目元数据）
```

### 防崩约束

- `MUREKA_API_KEY` 未配置 → 面板不显示任何生成按钮，**功能整体休眠，行为与今天完全一致**
- 花钱必确认：按钮明示单价、批量前 confirm、**永不进自动流水线**（同 music/music-cue 的 optional 纪律）
- 测试用官方支持的 `MUREKA_API_URL` 指本地 mock + 假 key（**零花费**）
- uvx/依赖缺失 → 优雅降级隐藏，不报错

### 实施时的代码接缝

- 后端：新增 `cdzl_drama/mureka_client.py` + `server.py` 两条路由（照 `music-cue` 路由模式）
- 前端：`DramaMusicPanel.vue` 曲库卡加试听区（三视图结构已就位）
- 配置：`/home/samson/cdzl-drama/drama-service.env` 加 `MUREKA_API_KEY`（不进 git）
- 测试：新增 `test_mureka_audio.py`（mock API 离线跑）+ 现有回归

### 暂缓的替代案

Suno MCP（需 Suno 账号，官方 MCP 2026-10 起 beta）—— 若将来改用 Suno 再评估；
[suno-mcp](https://pypi.org/project/suno-mcp) 许可仍待核，未核不引入其代码。

## P5 远期（登记不实施）

| 来源 | 许可 | 为什么暂不做 |
|---|---|---|
| [shibuiwilliam/YouAndOrchestra](https://github.com/shibuiwilliam/YouAndOrchestra) | ⚠️ **待核** | MIDI 分轨/可溯源超出「纯文本提示词」边界，需动音频管线，风险高。 |
| [MVAA · 节拍对齐成片](https://ar5iv.labs.arxiv.org/html/2506.18881) | 论文 | 成片节拍对齐属剪辑期能力，非生成期；思路留档备用。 |
