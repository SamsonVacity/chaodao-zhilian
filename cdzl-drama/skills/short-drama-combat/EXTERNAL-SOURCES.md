# 外部参考来源

## short-drama-combat

| 来源 | 许可 | 用法 |
|---|---|---|
| [lixiaoxiao9888-create/manju-laoli-skill](https://github.com/lixiaoxiao9888-create/manju-laoli-skill) · `sd-combat-engine` / `sd-real-engine` / `sd-xuanhuan-engine` | **MIT** ©2026 Short-Drama Director Suite contributors | **方法论学习后以本项目口径重写，未照搬原文。** |

**采纳的方法要点**（重写后的表述见 `SKILL.md`）：

- 构思层先于画面层：动机 / 强弱错位 / 赌注 / 环境变数 四件套 + 五段式节奏（起承危破收）
- 五阶破坏尺度 T1–T5，全程不越阶
- 发力链（蹬地→转胯→腰→肩→手）与"力的回执"概念
- 五维交替检验（类型/空间/景别/速度/特效，任一维连续 5 镜相同即违规）
- 运镜配额：禁长慢动作、升格只给命中瞬间、镜头也要受力

**为什么重写而非照搬**：该仓库 CHANGELOG 明确记载其吸收过外部技能（如"吸收韩系电影感全流程 Skill
实测节奏基准"、"四位一体站位铁律全量吸收"），但未在 LICENSE 中披露被吸收来源——
其 MIT 授权未必覆盖那些上游内容。**只取方法与结构、用自己的话表达**，既合规也便于接入本项目契约。
详见《短剧工坊技能融合对照表.md》第5 节。

**同源问题**：该仓库同样存在"子技能间契约"缺失的反面教材——它的做法（每个子技能声明
"我不管什么、谁说了算"、共享红线改总控即自动同步）值得借鉴，已体现在本项目
`stages.py` 的 `extra_skills` 注入与 `test_skill_contract.py` 的同源断言上。
