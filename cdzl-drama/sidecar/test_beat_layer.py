"""节拍层（beat_split）：结构切分与 BT-* 校验。

为什么单列一个测试文件：这层是批2b「分镜认领节拍」的硬前置——
边界切错了，下游 SHOT 就会认领到错的范围，而且没有任何报错。
BT-001/BT-002 是构造保证的，断言它们「永不触发」是唯一能发现
"构造逻辑被改坏"的手段。
"""
import sys
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent / "skills" / "short-drama-write" / "scripts"
sys.path.insert(0, str(SCRIPTS))

from beat_split import build_beats, propose_beats  # noqa: E402


FULL = """# EP001

## EP001-SC001 内 · 教室 · 日

林昭盯着墙上的水渍，迟迟没有翻开书。

林昭：……今天几号？

同桌把笔记推过来，他伸手接住。

[转场] 走廊

林昭：谢了。

## EP001-SC002 外 · 操场 · 傍晚

他把笔记还回去，转身走开。
"""


class BeatSplitTest(unittest.TestCase):
    def test_no_blockers_on_a_normal_script(self):
        """BT-001/BT-002 由构造保证——出现即说明切分逻辑被改坏。"""
        r = build_beats(FULL.encode("utf-8"), "EP001")
        blockers = [i for i in r["issues"] if i["level"] == "blocker"]
        self.assertEqual(blockers, [], blockers)
        self.assertTrue(r["ok"])

    def test_scenes_and_beats_are_produced(self):
        r = build_beats(FULL.encode("utf-8"), "EP001")
        self.assertEqual(r["totals"]["scenes"], 2)
        self.assertGreaterEqual(r["totals"]["beats"], 3)
        ids = [s["scene_id"] for s in r["scenes"]]
        self.assertEqual(ids, ["EP001-SC001", "EP001-SC002"], "场次顺序要保持出现顺序")

    def test_beat_ids_restart_per_scene(self):
        r = build_beats(FULL.encode("utf-8"), "EP001")
        for scene in r["scenes"]:
            self.assertEqual([b["beat_id"] for b in scene["beats"]],
                             [f"B{n:02d}" for n in range(1, len(scene["beats"]) + 1)])

    def test_boundary_rules_fire(self):
        """三条边界规则都要真的生效：换说话人 / 台词后接动作 / 转场标记。"""
        text = ("## EP001-SC001 内 · 教室 · 日\n\n"
                "A：第一句。\n\nB：第二句。\n\n"
                "他把本子合上。\n\n[转场] 走廊\n\n"
                "A：第三句。\n")
        r = build_beats(text.encode("utf-8"), "EP001")
        scene = r["scenes"][0]
        opens = [b["open"] for b in scene["beats"]]
        self.assertIn("tag:转场", opens, opens)
        # 至少切出3 拍（换人 / 动作 / 转场 各一刀）
        self.assertGreaterEqual(len(scene["beats"]), 3, opens)

    def test_thin_scene_reports_bt003_not_blocker(self):
        """短场只有1 拍是现实，报 warning让人决定拆不拆，不阻断既有流程。"""
        text = "## EP001-SC001 内 · 教室 · 日\n\n他站了一会儿。\n"
        r = build_beats(text.encode("utf-8"), "EP001")
        codes = {(i["code"], i["level"]) for i in r["issues"]}
        self.assertIn(("BT-003", "warning"), codes, codes)
        self.assertNotIn(("BT-003", "blocker"), codes)

    def test_empty_intent_emotion_warns_once_per_scene(self):
        r = build_beats(FULL.encode("utf-8"), "EP001")
        warns = [i for i in r["issues"] if i["code"] == "BT-004"]
        # 每场最多一条（不逐拍刷屏）
        self.assertLessEqual(len(warns), r["totals"]["scenes"], warns)

    def test_propose_beats_covers_exactly(self):
        """propose_beats 的区间必须首尾相接、覆盖全部。"""
        text = ("## EP001-SC001 内 · 教室 · 日\n\n甲：一。\n\n乙：二。\n\n"
                "他走了。\n\n丙：三。\n")
        r = build_beats(text.encode("utf-8"), "EP001")
        scene = r["scenes"][0]
        covered = []
        for b in scene["beats"]:
            covered.extend(range(b["block_range"][0], b["block_range"][1] + 1))
        # 块数 = 标题 + 内容
        self.assertEqual(covered, list(range(len(covered))), covered)
        self.assertEqual(covered[0], 0, "必须从0 开始")

    def test_empty_script_is_not_an_error(self):
        r = build_beats(b"", "EP001")
        self.assertEqual(r["totals"]["scenes"], 0)
        self.assertEqual(r["totals"]["beats"], 0)
        self.assertTrue(r["ok"], "空剧本不该报阻断")


if __name__ == "__main__":
    unittest.main()
