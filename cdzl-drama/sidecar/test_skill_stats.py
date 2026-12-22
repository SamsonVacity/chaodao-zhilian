"""技能版本 × 门禁通过率的聚合（skill_digest 的 A/B 依据）。

`pipeline._record` 每跑一步就往 `episodes[ep]["steps"]` 追加一条，带
`skill_digest` 与 `gate_ok`。这个聚合把它们按（阶段, 指纹）收拢成
通过率——换一版 SKILL.md 前后对比，「改技能有没有用」才不用靠感觉。
"""
import unittest

from cdzl_drama import scan


def steps(*records):
    return {"EP001": {"steps": list(records)}, "EP002": {"steps": []}}


class SkillStatsTest(unittest.TestCase):
    def test_aggregates_by_stage_and_digest(self):
        records = steps(
            {"stage": "write", "skill_digest": "aaa", "gate_ok": True, "at": "2026-01-01 10:00:00"},
            {"stage": "write", "skill_digest": "aaa", "gate_ok": False, "at": "2026-01-02 10:00:00"},
            {"stage": "write", "skill_digest": "aaa", "gate_ok": True, "at": "2026-01-03 10:00:00"},
            {"stage": "write", "skill_digest": "bbb", "gate_ok": True, "at": "2026-01-04 10:00:00"},
        )
        stats = scan.skill_gate_stats(records)
        self.assertEqual(len(stats), 2, "同阶段不同指纹必须分开统计")
        by_digest = {s["skill_digest"]: s for s in stats}
        self.assertEqual([by_digest["aaa"]["attempts"], by_digest["aaa"]["passed"]], [3, 2])
        self.assertEqual(by_digest["aaa"]["pass_rate"], 0.667)
        self.assertEqual([by_digest["bbb"]["attempts"], by_digest["bbb"]["passed"]], [1, 1])
        self.assertEqual(by_digest["bbb"]["last_at"], "2026-01-04 10:00:00")

    def test_steps_without_digest_are_excluded(self):
        """老记录没有指纹，混进来会把新旧版本搅在一起。"""
        records = steps(
            {"stage": "write", "gate_ok": True},
            {"stage": "write", "skill_digest": "aaa", "gate_ok": False},
        )
        stats = scan.skill_gate_stats(records)
        self.assertEqual(len(stats), 1, "没有 digest 的步骤不该进统计")
        self.assertEqual(stats[0]["skill_digest"], "aaa")
        self.assertEqual(stats[0]["attempts"], 1)

    def test_malformed_and_empty_input(self):
        self.assertEqual(scan.skill_gate_stats({}), [])
        self.assertEqual(scan.skill_gate_stats({"EP001": {"steps": "not-a-list"}}), [])
        self.assertEqual(scan.skill_gate_stats({"EP001": {"steps": [None, 42, "x"]}}), [])
        self.assertEqual(scan.skill_gate_stats({"EP001": {"steps": [{"no_stage": 1}]}}), [])

    def test_last_at_tracks_the_newest_attempt(self):
        records = steps(
            {"stage": "assets", "skill_digest": "aaa", "gate_ok": False, "at": "2026-02-01 09:00:00"},
            {"stage": "assets", "skill_digest": "aaa", "gate_ok": True, "at": "2026-02-05 09:00:00"},
        )
        stats = scan.skill_gate_stats(records)
        self.assertEqual(stats[0]["last_at"], "2026-02-05 09:00:00", "要取最新一次，不是第一次")
        self.assertEqual(stats[0]["pass_rate"], 0.5)


if __name__ == "__main__":
    unittest.main()
