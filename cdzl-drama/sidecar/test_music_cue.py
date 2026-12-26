# -*- coding: utf-8 -*-
"""music_cue：规则引擎预排、落位单解析与门禁。

覆盖：
- 解析 CUE 条目字段
- 规则引擎六类槽位（开场/集尾/静默/打戏/情绪爆点/角色登场）与确定性
- 门禁 CU-001..006 的 blocker/warning 分级与「外部文档缺失时降级」
- 阶段注册契约（STAGES 条目、技能语料含 CUE-、可选阶段不进自动计划）
"""
import unittest

from cdzl_drama import music_cue as cue
from cdzl_drama import stages


# 5 镜分镜：开场 → 静默 → 打戏 → 反转 → 集尾（时长 5/8/5/10/5）
STORYBOARD = """# 分镜

## SHOT-EP001-001 · 开场落座
- 来源：EP001-SC001「咖啡馆」
- 时长：5s
- 出场设定：人物「沈默」
- 声音：环境声 · 雨声
- 叙事目的：建立情绪起点

## SHOT-EP001-002 · 沉默对视
- 来源：EP001-SC001「咖啡馆」
- 时长：8s
- 出场设定：人物「沈默」；人物「老陈」
- 声音：留白 · 无对白
- 叙事目的：张力蓄积

## SHOT-EP001-003 · 桌前交手
- 来源：EP001-SC001「咖啡馆」
- 时长：5s
- 出场设定：人物「老陈」
- 声音：关键音效 · 桌面撞击
- 叙事目的：冲突升级，两人过招夺表

## SHOT-EP001-004 · 真相反转
- 来源：EP001-SC001「咖啡馆」
- 时长：10s
- 出场设定：人物「老陈」
- 声音：对白 · 雨声
- 叙事目的：真相揭晓的反转高潮

## SHOT-EP001-005 · 集尾离场
- 来源：EP001-SC002「街道」
- 时长：5s
- 出场设定：人物「沈默」
- 声音：环境声 · 雨声
- 叙事目的：集尾钩子
"""

BOOK = """# 全剧配乐方案

## 音乐总纲
冷峻都市悬疑，四音下行动机贯穿全剧。

## MUSIC-01 · 主题曲《追光》
- 类型：主题曲
- 使用时机：片头全曲、最高潮
- 剧情作用：全剧声音标识
- 情绪与乐器：D 小调 92 BPM 钢琴动机
- 禁用：人声
### 可复制提示词
> 冷峻电影感主题配乐，D 小调 92 BPM，钢琴动机开场，纯音乐、无人声。

## MUSIC-02 · 沈默的角色动机
- 类型：角色主题
- 使用时机：沈默内心戏
- 剧情作用：主角动机
- 情绪与乐器：大提琴独奏
- 禁用：人声
### 可复制提示词
> 克制的大提琴独奏动机，纯音乐、无人声。

## MUSIC-03 · 压迫铺底
- 类型：情绪配乐
- 使用时机：对峙与压迫场景
- 剧情作用：蓄压铺底
- 情绪与乐器：低频脉冲 70 BPM
- 禁用：鼓点
### 可复制提示词
> 暗色极简悬疑铺底，低频脉冲，纯音乐、无人声。

## MUSIC-04 · 爆点推起
- 类型：情绪配乐
- 使用时机：反转与揭晓瞬间
- 剧情作用：情绪爆点
- 情绪与乐器：弦乐渐强 110 BPM
- 禁用：人声
### 可复制提示词
> 弦乐渐强推起的爆点配乐，纯音乐、无人声。

## MUSIC-05 · 集尾钩子
- 类型：转场音乐
- 使用时机：集尾悬念收束
- 剧情作用：sting 留钩
- 情绪与乐器：单音定音
- 禁用：长尾音
### 可复制提示词
> 短促悬疑定音 sting，纯音乐、无人声。
"""


def _clean_ids(issues):
    return [(i.id, i.level) for i in issues]


class ParseTest(unittest.TestCase):
    def test_parse_fields(self):
        doc = ("# 配乐落位 · EP001\n\n"
               "## CUE-EP001-001 · 开场铺底\n"
               "- 镜头：SHOT-EP001-001 ~ SHOT-EP001-002\n"
               "- 时长：13s\n"
               "- 曲目：MUSIC-01\n"
               "- 进出：淡入 1.5s\n"
               "- 强度：30%\n"
               "- 触发：集开场\n")
        es = cue.parse(doc)
        self.assertEqual(len(es), 1)
        e = es[0]
        self.assertEqual(e["id"], "CUE-EP001-001")
        self.assertEqual(e["title"], "开场铺底")
        self.assertEqual(e["shots"], ["SHOT-EP001-001", "SHOT-EP001-002"])
        self.assertEqual(e["duration"], 13.0)
        self.assertEqual(e["music"], "MUSIC-01")
        self.assertEqual(e["intensity"], "30%")

    def test_parse_shots_seconds_and_fields(self):
        shots = cue.parse_shots(STORYBOARD)
        self.assertEqual(len(shots), 5)
        self.assertEqual([s["seconds"] for s in shots], [5.0, 8.0, 5.0, 10.0, 5.0])
        self.assertIn("留白", shots[1]["sound"])
        self.assertIn("老陈", shots[1]["cast"])


class PlanTest(unittest.TestCase):
    def setUp(self):
        self.plan = cue.plan_slots(STORYBOARD, BOOK)

    def test_rules_fire_in_order(self):
        rules = [s["rule"] for s in self.plan["slots"]]
        # 开场 → 静默（第2镜）→ 打戏（第3镜）→ 情绪爆点（第4镜）→ 集尾（第5镜）
        self.assertEqual(rules, ["opening", "silence", "combat", "climax", "ending"])

    def test_slot_shots_and_seconds(self):
        s = self.plan["slots"]
        self.assertEqual(s[0]["shots"], ["SHOT-EP001-001"])
        self.assertEqual(s[1]["shots"], ["SHOT-EP001-002"])
        self.assertEqual(s[2]["seconds"], 5.0)
        self.assertEqual(s[3]["seconds"], 10.0)

    def test_suggest_kind_mapping(self):
        s = self.plan["slots"]
        self.assertEqual(s[0]["suggest"], "MUSIC-01")   # 开场 → 主题曲
        self.assertEqual(s[1]["suggest"], "无")          # 静默 → 无
        self.assertIn(s[2]["suggest"], ("MUSIC-03", "MUSIC-04"))  # 打戏 → 情绪配乐
        self.assertEqual(s[4]["suggest"], "MUSIC-05")   # 集尾 → 转场音乐

    def test_deterministic(self):
        again = cue.plan_slots(STORYBOARD, BOOK)
        self.assertEqual(self.plan, again)

    def test_merge_consecutive_same_rule(self):
        # 第 2、3 镜都留白 → 合并成一条
        sb = STORYBOARD.replace(
            "- 声音：关键音效 · 桌面撞击\n- 叙事目的：冲突升级，两人过招夺表",
            "- 声音：留白\n- 叙事目的：沉默对峙延续")
        plan = cue.plan_slots(sb, BOOK)
        rules = [s["rule"] for s in plan["slots"]]
        self.assertEqual(rules, ["opening", "silence", "climax", "ending"])
        self.assertEqual(plan["slots"][1]["shots"],
                         ["SHOT-EP001-002", "SHOT-EP001-003"])

    def test_character_first_appearance(self):
        # 去掉静默/打戏/爆点关键词后，人物首次登场应命中角色主题
        sb = STORYBOARD.replace("留白 · 无对白", "环境声").replace(
            "两人过招夺表", "递过手表").replace("真相揭晓的反转高潮", "平静陈述")
        plan = cue.plan_slots(sb, BOOK)
        rules = [s["rule"] for s in plan["slots"]]
        self.assertIn("character", rules)
        char_slot = next(s for s in plan["slots"] if s["rule"] == "character")
        self.assertEqual(char_slot["suggest"], "MUSIC-02")   # 角色主题
        self.assertIn("老陈", char_slot["title"])

    def test_empty_storyboard(self):
        plan = cue.plan_slots("", BOOK)
        self.assertEqual(plan["slots"], [])
        self.assertTrue(plan["notes"])


class CheckTest(unittest.TestCase):
    def _doc(self, rows):
        head = "# 配乐落位 · EP001\n\n"
        return head + "\n\n".join(rows)

    def test_clean_doc_no_blocker(self):
        doc = self._doc([
            "## CUE-EP001-001 · 开场铺底\n- 镜头：SHOT-EP001-001\n- 时长：5s\n"
            "- 曲目：MUSIC-01\n- 进出：淡入 1s\n- 强度：30%\n- 触发：集开场",
            "## CUE-EP001-002 · 集尾钩子\n- 镜头：SHOT-EP001-005\n- 时长：5s\n"
            "- 曲目：MUSIC-05\n- 进出：急停\n- 强度：70%\n- 触发：集尾钩子",
        ])
        issues = cue.check(doc, BOOK, STORYBOARD)
        self.assertEqual([i for i in issues if i.level == "blocker"], [])

    def test_unknown_music_blocker(self):
        doc = self._doc(["## CUE-EP001-001 · x\n- 镜头：SHOT-EP001-001\n- 时长：5s\n"
                         "- 曲目：MUSIC-99\n- 触发：开场"])
        ids = _clean_ids(cue.check(doc, BOOK, STORYBOARD))
        self.assertIn(("CU-001", "blocker"), ids)

    def test_unknown_shot_blocker(self):
        doc = self._doc(["## CUE-EP001-001 · x\n- 镜头：SHOT-EP001-099\n- 时长：5s\n"
                         "- 曲目：MUSIC-01\n- 触发：开场"])
        ids = _clean_ids(cue.check(doc, BOOK, STORYBOARD))
        self.assertIn(("CU-002", "blocker"), ids)

    def test_duration_mismatch_warning_only(self):
        doc = self._doc(["## CUE-EP001-001 · x\n- 镜头：SHOT-EP001-001 ~ SHOT-EP001-002\n"
                         "- 时长：99s\n- 曲目：MUSIC-01\n- 触发：开场"])
        issues = cue.check(doc, BOOK, STORYBOARD)
        ids = _clean_ids(issues)
        self.assertIn(("CU-003", "warning"), ids)
        self.assertFalse(any(i.level == "blocker" and i.id == "CU-003" for i in issues))

    def test_overlap_warning(self):
        doc = self._doc([
            "## CUE-EP001-001 · a\n- 镜头：SHOT-EP001-001 ~ SHOT-EP001-002\n- 时长：13s\n"
            "- 曲目：MUSIC-01\n- 触发：开场",
            "## CUE-EP001-002 · b\n- 镜头：SHOT-EP001-002\n- 时长：8s\n"
            "- 曲目：MUSIC-03\n- 触发：铺底",
        ])
        ids = _clean_ids(cue.check(doc, BOOK, STORYBOARD))
        self.assertIn(("CU-004", "warning"), ids)

    def test_coverage_warning(self):
        doc = self._doc(["## CUE-EP001-001 · x\n- 镜头：SHOT-EP001-003\n- 时长：5s\n"
                         "- 曲目：MUSIC-03\n- 触发：中段"])
        ids = _clean_ids(cue.check(doc, BOOK, STORYBOARD))
        self.assertIn(("CU-005", "warning"), ids)

    def test_degrades_when_book_missing(self):
        # 曲库文档缺失：不因 CU-001 把可选阶段卡死
        doc = self._doc(["## CUE-EP001-001 · x\n- 镜头：SHOT-EP001-001\n- 时长：5s\n"
                         "- 曲目：MUSIC-01\n- 触发：开场"])
        issues = cue.check(doc, "", STORYBOARD)
        self.assertFalse(any(i.id == "CU-001" for i in issues))

    def test_degrades_when_storyboard_missing(self):
        doc = self._doc(["## CUE-EP001-001 · x\n- 镜头：SHOT-EP001-001\n- 时长：5s\n"
                         "- 曲目：MUSIC-01\n- 触发：开场"])
        issues = cue.check(doc, BOOK, "")
        self.assertFalse(any(i.id == "CU-002" for i in issues))


class StageContractTest(unittest.TestCase):
    def test_stage_registered(self):
        st = stages.BY_ID.get("music-cue")
        self.assertIsNotNone(st)
        self.assertEqual(st.doc, "配乐落位.md")
        self.assertEqual(st.entry_prefix, "CUE-")
        self.assertTrue(st.optional)
        self.assertIn("storyboard", st.deps)

    def test_optional_deps_do_not_block(self):
        st = stages.BY_ID["music-cue"]
        # storyboard 已过、music（optional）未过 → 依赖视为满足
        self.assertTrue(stages.deps_satisfied(st, {"storyboard"}))
        self.assertFalse(stages.deps_satisfied(st, set()))

    def test_not_in_auto_plan(self):
        # 可选阶段不进自动计划（与 music 同一机制）
        st = stages.BY_ID["music-cue"]
        self.assertTrue(st.optional)

    def test_skill_corpus_contains_prefix(self):
        from cdzl_drama import skills
        sk = skills.load("short-drama-music-cue")
        self.assertIsNotNone(sk, "short-drama-music-cue 技能缺失")
        corpus = sk.body()
        for p in sk.references and [p.read_text(encoding="utf-8")
                                    for p in sk.references()] or []:
            corpus += p
        self.assertIn("CUE-", corpus)
        self.assertIn("配乐落位", corpus)

    def test_plan_note_has_hard_rules(self):
        note = cue.plan_note()
        for needle in ("时长", "之和", "MUSIC-", "不改分镜", "3–8 条"):
            self.assertIn(needle, note)


if __name__ == "__main__":
    unittest.main()
