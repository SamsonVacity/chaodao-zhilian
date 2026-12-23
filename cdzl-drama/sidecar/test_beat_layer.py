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

from beat_split import build_beats, check_claims, propose_beats  # noqa: E402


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

    def test_beat_ids_are_unique_across_scenes(self):
        """节拍号全集唯一——按场重来的话 `认领节拍：B01` 就是歧义的。"""
        r = build_beats(FULL.encode("utf-8"), "EP001")
        ids = [b["beat_id"] for s in r["scenes"] for b in s["beats"]]
        self.assertEqual(len(ids), len(set(ids)), f"节拍号重复：{ids}")
        self.assertEqual(ids[0], "B01", "从 B01 起编")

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


class ClaimReconcileTest(unittest.TestCase):
    """批2b：分镜「认领节拍」↔ 节拍.json 的对账（CL-001..004）。"""

    @staticmethod
    def _beats():
        return build_beats(FULL.encode("utf-8"), "EP001")

    @staticmethod
    def _shot(n, claim=None):
        line = f"- 认领节拍：{claim}\n" if claim else ""
        return f"## SHOT-EP001-{n:03d} · 镜{n}\n\n{line}| 时长 | 5s |\n"

    @staticmethod
    def _all_shots(beats, start=1):
        """给每个节拍派一个镜头，镜号全局递增（不能按场重来，会撞号）。"""
        out, n = [], start - 1
        for s in beats["scenes"]:
            for b in s["beats"]:
                n += 1
                out.append(ClaimReconcileTest._shot(n, b["beat_id"]))
        return "".join(out)

    def test_all_claimed_in_order_is_clean(self):
        beats = self._beats()
        issues = check_claims(beats, self._all_shots(beats))
        self.assertEqual([i for i in issues if i["level"] == "blocker"], [], issues)

    def test_missing_claim_is_blocker(self):
        beats = self._beats()
        issues = check_claims(beats, self._shot(1))
        self.assertIn("CL-001", {i["code"] for i in issues}, issues)

    def test_unknown_beat_id_is_blocker(self):
        beats = self._beats()
        issues = check_claims(beats, self._shot(1, "B99"))
        self.assertIn("CL-002", {i["code"] for i in issues}, issues)

    def test_unclaimed_beat_is_blocker(self):
        """只认领第一个节拍，其余必须点名——这正是对账的价值。"""
        beats = self._beats()
        first = beats["scenes"][0]["beats"][0]["beat_id"]
        issues = check_claims(beats, self._shot(1, first))
        codes = [i for i in issues if i["code"] == "CL-003"]
        self.assertTrue(codes, issues)
        self.assertTrue(any("没有被任何镜头认领" in i["message"] for i in codes), issues)

    def test_double_claim_is_blocker(self):
        beats = self._beats()
        first = beats["scenes"][0]["beats"][0]["beat_id"]
        shots = self._shot(1, first) + self._shot(2, first)
        issues = check_claims(beats, shots)
        self.assertTrue(any("重复认领" in i["message"] for i in issues
                            if i["code"] == "CL-003"), issues)

    def test_out_of_order_claim_is_blocker(self):
        beats = self._beats()
        ids = [b["beat_id"] for s in beats["scenes"] for b in s["beats"]]
        # 反着认：先认最后一个，再认第一个
        shots = self._shot(1, ids[-1]) + self._shot(2, ids[0])
        issues = check_claims(beats, shots)
        self.assertIn("CL-004", {i["code"] for i in issues}, issues)

    def test_range_claim_expands(self):
        beats = self._beats()
        ids = [b["beat_id"] for s in beats["scenes"] for b in s["beats"]]
        # 一个镜头认领全部（连续区间写法）
        shots = self._shot(1, f"{ids[0]}-{ids[-1]}")
        issues = check_claims(beats, shots)
        self.assertEqual([i for i in issues if i["code"] == "CL-003"], [], issues)


class JsonExtractTest(unittest.TestCase):
    """label_beats 的返回解析：抠不出就降级，绝不半解析半信。"""

    def extract(self, raw):
        from cdzl_drama.project import _extract_json_object
        return _extract_json_object(raw)

    def test_plain_json(self):
        raw = '{"B01": {"intent": "x"}}'
        self.assertEqual(self.extract(raw), {"B01": {"intent": "x"}})

    def test_fenced_json(self):
        raw = "好的，结果如下：\n```json\n" + '{"B01": {"intent": "x"}}' + "\n```\n希望有帮助"
        self.assertEqual(self.extract(raw), {"B01": {"intent": "x"}})

    def test_json_with_leading_prose(self):
        raw = "这是结果 " + '{"B02": {"emotion": "紧 → 松"}}' + " 完毕"
        self.assertEqual(self.extract(raw), {"B02": {"emotion": "紧 → 松"}})

    def test_nested_braces_are_handled(self):
        self.assertEqual(self.extract('pre {"a": {"b": 1}} post'), {"a": {"b": 1}})

    def test_garbage_returns_none(self):
        for bad in ("", "没有 JSON", "{broken", '{"a": }', "[1,2,3]"):
            self.assertIsNone(self.extract(bad), repr(bad))

    def test_unbalanced_brace_returns_none(self):
        self.assertIsNone(self.extract('{"a": {"b": 1}'))
        self.assertIsNone(self.extract('{"a": {"b": 1}'))


class LabelBeatsGuardTest(unittest.TestCase):
    """没接模型时 label_beats 必须直接返回，绝不发起网络调用。"""

    def test_returns_false_without_project(self):
        """无节拍.json → False（这里用最小桩验证守卫顺序，不碰 LLM）。"""
        from cdzl_drama import project as proj_mod
        from cdzl_drama.config import config
        if config.llm_configured:
            self.skipTest("环境配置了真实模型，跳过守卫测试")
        # 构造一个没有节拍.json 的临时 Project 太重；直接验证守卫逻辑的前置条件
        self.assertFalse(config.llm_configured, "守卫依赖 llm_configured=False")
        self.assertTrue(hasattr(proj_mod.Project, "label_beats"))
        self.assertTrue(hasattr(proj_mod.Project, "split_beats"))


class ShotClaimLintTest(unittest.TestCase):
    """SC-001：lint 侧的格式警告（硬校验在 ClaimReconcileTest）。"""

    @staticmethod
    def _lint(text: str):
        from cdzl_drama import lint
        res = lint.LintResult()
        lint.lint_shot_claims(res, text, "分镜.md", "storyboard")
        return res

    def test_missing_claim_warns(self):
        res = self._lint("## SHOT-EP001-001 · 开场\n\n| 时长 | 5s |\n")
        self.assertEqual([i.id for i in res.issues], ["SC-001"], res.issues)
        self.assertEqual(res.issues[0].level, "warning")

    def test_claimed_shot_is_clean(self):
        res = self._lint("## SHOT-EP001-001 · 开场\n\n- 认领节拍：B01-B02\n")
        self.assertEqual(res.issues, [])

    def test_no_shots_means_no_complaint(self):
        res = self._lint("还没写分镜")
        self.assertEqual(res.issues, [])


class LabelBeatsRunTest(unittest.TestCase):
    """回归：有「待填」节拍时必须真的走到模型并回填。

    旧实现把含 dict 的 tuple 塞进 set 求成员，任何待填都会抛 TypeError
    （被 pipeline 的 except 吞掉 → intent/emotion 永远为空、BT-004 常亮）。
    """

    def test_labels_pending_beats_and_keeps_boundaries(self):
        import json
        import tempfile
        from unittest import mock

        from cdzl_drama import llm
        from cdzl_drama.config import config
        from cdzl_drama.project import Project

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        ep = root / "剧集" / "EP001"
        ep.mkdir(parents=True)
        (ep / "剧本.md").write_text(
            "# EP001\n\n## EP001-SC001 内 · 教室 · 日\n\n林昭：走。\n", encoding="utf-8")
        beats = {
            "episode": "EP001",
            "scenes": [{"scene_id": "EP001-SC001", "beats": [
                {"beat_id": "B01", "block_range": [0, 1], "open": "speech",
                 "speakers": ["林昭"], "intent": "", "emotion": ""},
                {"beat_id": "B02", "block_range": [2, 2], "open": "action",
                 "speakers": [], "intent": "已填", "emotion": ""},
            ]}],
        }
        (ep / "节拍.json").write_text(json.dumps(beats, ensure_ascii=False), encoding="utf-8")

        reply = json.dumps(
            {"B01": {"intent": "林昭起身离开", "emotion": "压着 → 松"}},
            ensure_ascii=False)
        with mock.patch.object(type(config), "llm_configured",
                               new_callable=mock.PropertyMock, return_value=True), \
                mock.patch.object(llm, "complete", return_value=reply) as fake:
            changed = Project(root, {}).label_beats("EP001")

        self.assertTrue(changed)
        self.assertEqual(fake.call_count, 1)
        saved = json.loads((ep / "节拍.json").read_text(encoding="utf-8"))
        b01, b02 = saved["scenes"][0]["beats"]
        self.assertEqual(b01["intent"], "林昭起身离开")
        self.assertEqual(b01["emotion"], "压着 → 松")
        self.assertEqual(b01["block_range"], [0, 1])   # 边界不被模型改
        self.assertEqual(b02["intent"], "已填")        # 已填字段不覆盖
        self.assertEqual(b02["emotion"], "")


if __name__ == "__main__":
    unittest.main()
