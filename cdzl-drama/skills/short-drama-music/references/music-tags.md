# 配乐标签速查（MUSIC-* 可复制提示词用）

> 用途：写 `MUSIC-*` 条目的 `### 可复制提示词` 时参考选词。最终提示词正文**直接用简体中文书写**（60–120 字），不要整句写英文。
> 标签顺序固定：**曲风 → 情绪与调式 → BPM → 核心乐器/音色 → 结构/起伏 → 收尾方式 → 尾段（纯音乐类写「纯音乐、无人声」；主题曲人声版写人声方向与进退）及中文禁用项**；可在「结构/起伏」之后**可选**插半句「制作质感」（见 §1 末尾）。
> 下表英文列仅作编曲术语对照，输出提示词时用中文栏的说法；BPM、调号（如 D 小调）等通用符号可保留。
> 版本认知（2026-12 核）：Suno 已到 **v6**（2026-03 发布，v5.5 随之退役）；v6 新增 Voices / Custom Models / My Taste，但下方标签与纯音乐纪律依然适用。提示词密度按 V5/V6 实践收紧——**贵精不贵多**，见 §8。

## 1. 拼装骨架

```text
<中文曲风>，<情绪 A>且<情绪 B>，<调式>，<N> BPM，<核心乐器与音色>，<曲式结构与动态起伏>，[<制作质感>，]<收尾方式>，<纯音乐、无人声 ｜ 人声方向（仅主题曲）>，<中文禁用项>
```

**尾段二选一（歌词纪律分类型）**：
- 角色主题 / 情绪配乐 / 插曲 / 转场音乐 → 固定写 `纯音乐、无人声`
- **主题曲（含片尾曲）允许人声** → 改写人声方向与进退（如「清澈女声主唱、第二段进唱、高潮后渐隐」），不写「纯音乐、无人声」；歌词本体交给生成环节（平台按描述原创，或贴用户来稿），本文档只承载风格提示词

示例（悬疑铺底）：
`暗色极简悬疑铺底配乐，冷峻克制、暗流涌动，D 小调，80 BPM，低频脉冲合成器贝斯与大提琴泛音拨弦交替，慢速蓄压后突然留白静默，干脆利落的短尾音收束，纯音乐、无人声，不要明亮打击乐。`

**可选槽「制作质感」**（描述式生成平台的第 7 要素）：在「结构/起伏」之后、收尾之前插半句混音质地（5–15 字），**不写不破格式**：

| 气质 | 质感写法示例 |
|---|---|
| 干净通透 | 干净现代混音、中频清晰 / 录音室级通透 |
| 温暖包裹 | 温暖低频、胶片质感 / 柔和混响包裹 |
| 宽阔史诗 | 宽阔空间感、大厅混响 / 宏大纵深 |
| 复古颗粒 | 磁带颗粒感、轻微失谐 / 老式模拟温暖 |

> 依据：Mureka 官方提示词指南的 7 要素 = 曲风 + 情绪 + 节奏 + 人声 + 乐器 + 段落 + **制作质感**——我们固定顺序覆盖前 6 项，本槽补第 7 项。描述式平台（Mureka / Suno 等）对质地词的遵循度高于对禁用项，质感就是那句「能听见」的收口。

## 2. 曲风（Genre）中英对照

| 中文场景/曲风 | 英文标签（逗号前首段） | 常用 BPM | 核心乐器/音色词 |
|---|---|---|---|
| 悬疑/刑侦/暗涌 | Dark minimalist suspense underscore / cinematic thriller score | 60–90 | low pulsing analog synth bass, pizzicato cello, tick-tock percussion, sub drone, string tremolo |
| 复仇/逆袭/高燃 | Cinematic epic hybrid trailer music / driving orchestral rock | 110–140 | staccato strings, taiko drums, distorted guitar power chords, brass stabs, synth arpeggio |
| 都市/职场/轻快节奏 | Modern urban pop groove / light contemporary soundtrack | 95–120 | muted electric guitar, warm Rhodes piano, finger snaps, plucked synth bass, crisp rimshot |
| 甜宠/治愈/日常 | Warm acoustic romance / cozy indie pop instrumental | 85–110 | acoustic guitar fingerpicking, celesta, glockenspiel, soft upright piano, warm pad |
| 虐恋/悲伤/遗憾 | Emotional piano ballad underscore / melancholic strings | 60–80 | felt piano, solo cello, ambient strings pad, sparse bell chimes |
| 古风/武侠/权谋 | Chinese cinematic guzheng and bamboo flute score / oriental epic | 70–100（慢）/ 120–135（战） | guzheng glissando, dizi bamboo flute, erhu long bow, guqin harmonics, Chinese war drums |
| 科幻/赛博/未来 | Dark synthwave / cyberpunk ambient score | 90–115 | analog saw bass, arpeggiated synth sequence, granular pad, metallic textures |
| 恐怖/惊悚/心跳 | Horror tension sound design drone | 50–70（心跳感） | sub-bass rumble, dissonant violin cluster, reversed cymbal swell, metallic scrape |
| 大气史诗/片头 | Cinematic orchestral main theme / majestic symphonic score | 90–110 | full strings section, French horns, timpani, choir pad (无词哼鸣不写 lyrics), grand piano |

## 3. 情绪（Mood）词

- 压抑/紧张：`tense`, `claustrophobic`, `ominous`, `simmering tension`, `uneasy`
- 克制/冷峻：`restrained`, `brooding`, `cold`, `composed`, `detached`
- 燃/昂扬：`triumphant`, `driving`, `resolute`, `anthemic`, `uplifting`
- 温柔/甜：`tender`, `intimate`, `warm`, `breezy`, `bittersweet`
- 悲/宿命：`melancholic`, `heartbreaking`, `solemn`, `wistful`, `funereal`

## 4. 结构与起伏（Arc/Structure）

- 淡入铺底：`gentle fade-in, steady ambient bed, slow harmonic swell`
- 步步紧逼：`gradual tension build with rising string ostinato, second swell at midpoint`
- 钩子反转：`sudden drop-out before the beat drops, sharp accent hit then brief silence`
- 高潮收束：`climax with full brass and percussion swell, resolving to quiet piano`
- 循环可剪（BGM）：`seamless loopable structure, even dynamics, no big peaks, consistent groove`（背景铺乐保持平稳动态，不抢对白）

## 5. 收尾方式（Ending/Tail）与时长对齐

- 尾音淡出（对应区间末尾淡出）：`smooth 3-second fade out`
- 干净急停（反转/黑场前）：`clean abrupt stop, dry tail`
- 自然残响：`natural room reverb tail, decaying into silence`

## 6. 禁用项与否定写法

`禁用：` 字段写中文（如「人声哼唱、欢快鼓点」），`### 可复制提示词` 末尾用英文 `no ...` 或 `without ...`：
- 不要人声：`no vocals`（默认必带），严格无人哼唱再加 `no choir, no humming`
- 不要鼓点：`no drums, no percussion`
- 不要电音高频：`no EDM synths, no harsh high frequencies`
- 不要悲伤感：`no sad strings`
- 注意：MUSIC 条目正文不要写 `REF-` / `PLAN-` 编号（会误触参考图校验）。

## 7. 五类条目的常见搭配（对应 `- 类型：` 的合法取值）

| 类别 | 写法要点 | 推荐组合 |
|---|---|---|
| 主题曲 | 记忆点动机、主副歌轮廓、情绪辨识度高；写全剧通用情境（片头、最高潮、海报），不绑单集镜头 | 大气史诗/复仇逆袭 → anthemic → brass + piano motif → build → fade out |
| 角色主题 | 同一动机的不同情绪变奏（主角明版/对手暗版），点名「谁的动机」与其代表乐器 | 按人设选曲风 → 固定 2–3 件代表乐器 → 写清变奏方向 |
| 情绪配乐 | 全剧反复铺底，按本剧主情绪细分（悬疑压迫/热血爆发/虐心低谷/温情治愈） | 对应 §2 曲风行 → 铺底动态均匀 `no big peaks` → 循环可剪 |
| 插曲 | 高光情节/回忆杀的插曲式纯音乐，剧型不需要就少写并在该处注明 | 温柔钢琴弦乐 或 甜宠木吉他 → 60–95 bpm → fade out |
| 转场音乐 | 场景切换、时间跳转、集尾钩子的短句过桥/定音（sting） | 悬疑脉冲 / 大气打击 → `riser swell into impact hit, clean abrupt stop` |

## 8. 描述符密度纪律（贵精不贵多）

按 Suno V5/V6 实践，提示词**不是越长越好**，一条 60–120 字的中文提示词按下面配额取词：

- **目标约 10 个描述符**：曲风 1–2、情绪 1–2、调式/BPM、乐器 2–3、结构起伏 1–2、收尾 1、禁用 1–2。每个词都要**挣得位置**——删掉它信息就丢了，才留。
- **禁同义词堆**：五个都表示「柔和」的情绪词连写（安静、轻柔、舒缓、淡雅、宁静）只会互相稀释，留一个最准的。
- **禁自相矛盾**：不同时写「极简安静」与「轰鸣史诗音墙」；要换色板就整条重写，不在一条里打架。
- **一条一个焦点**：一条提示词只服务一个音乐意图；需要两种气质写两条 `MUSIC-*`，不要塞进同一条。

## 9. 段落图与能量曲线（主题曲/高潮曲建议补）

铺底类曲目可不写；**主题曲与高潮向曲目**建议在 `情绪与乐器：` 字段末尾补一句段落与能量，让生成结果有起承转合而不是全程满格（结构规格思路借鉴 ARR-SPEC 规格表，文字自行表述）：

- **段落图**（中文顺序词）：`引子 → 铺底 → 蓄压 → 爆发 → 回落 → 尾声`
- **能量曲线**（百分比锚点）：如 `35% → 60% → 95% → 40%`，避免从头到尾满能量
- **进出方式**：淡入几秒 / 淡出几秒 / 急停（见 §5）
- **和弦级数**（可选，通用符号）：如 `i–VI–III–VII 循环`，与 §2 调式一致不冲突

示例（写进 `情绪与乐器：` 字段）：
`D 小调，92 BPM，段落：引子-铺底-蓄压-爆发-回落，能量 35%→60%→95%→40%，独奏钢琴动机 + 弦乐群，淡入 2s、尾音淡出 3s`

## 10. 段落结构标签（目标工具支持时可选）

若复制目标是支持方括号段落标签的工具（如 Suno），可在中文提示词**末尾、禁用项之后**追加 1–2 个英文结构标签，如 `[Build]`、`[Outro]`、`[Instrumental]`：

- **默认不加**——中文主体已写清结构时无需重复；只在确实要点名结构时加。
- 不替换中文主体、不减少中文字数（本项目提示词仍以简体中文为准，MU-008 照常校验）。
- 纯音乐曲目用 `[Instrumental]`、**不写** `[Verse]` / `[Chorus]` 等人声段标签；**人声主题曲**（仅主题曲类）可用 `[Verse]` / `[Chorus]` 标注段落，其余四类仍然禁用人声段标签。
