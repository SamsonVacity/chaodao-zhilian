# 配乐标签速查（MUSIC-* 可复制提示词用）

> 用途：写 `MUSIC-*` 条目的 `### 可复制提示词` 时直接查表拼装**英文标签**。
> 标签顺序固定：**曲风 → 情绪 → BPM → 核心乐器/音色 → 结构/起伏 → 收尾方式 → `instrumental, no vocals` 或禁用项**，40–80 个英文词。
> 许可与来源说明：本表按常见曲风/编曲术语整理，标签顺序纪律借鉴 `yzfly/awesome-music-prompts`（MIT）与
> `Vocaler-AI/music-skills`（MIT）的公开写法，未整段复制上游文本。歌词纪律不变：除用户来稿或定稿剧本已明确写出的唱词外，
> 一律写 `instrumental, no vocals`。

## 1. 拼装骨架

```text
<Genre>, <Mood A> and <Mood B>, <N> bpm, <Instruments/Timbres>, <Arc/Structure>, <Ending/Tail>, instrumental, no vocals[, no 禁用项]
```

示例（悬疑铺底）：
`Dark minimalist suspense underscore, cold and restrained, 80 bpm, low pulsing analog synth bass, pizzicato cello harmonics, slow tension build then sudden silence, clean abrupt tail, instrumental, no vocals, no bright percussion.`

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

## 7. 四类条目的常见搭配

| 类别 | 写法要点 | 推荐组合 |
|---|---|---|
| 主题曲 | 记忆点旋律、主副歌轮廓、情绪辨识度高；区间标片头/全剧主题与本集引用镜头 | 曲风选大气史诗/复仇逆袭 → anthemic → brass + piano motif → build to chorus → fade out |
| 插曲 | 只填剧情片段、贴合角色关系或情绪高光，避免满铺 | 温柔钢琴/弦乐 或 甜宠木吉他 → 60–95 bpm → fade out |
| 过渡音乐 | 5–15s 短段落、转场钩子或闪黑，短促有力 | 悬疑脉冲 / 大气打击 → 结构写 `riser swell into impact hit, clean abrupt stop` |
| 背景音乐 | 对白下面垫底、动态均匀不抢戏 | underscore / minimal ambient → 60–90 bpm → `even dynamics, no big peaks` |
