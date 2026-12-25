"""分镜机读格式与时长/认领门禁一致性回归测试。

防止 stages.hint、shot-fields.md 示例与 export.parse / lint 三方再次打架
（历史上曾因「九列表 vs 十列表 vs 字段列表」+「22镜×5s 对 60s 目标」导致模型死循环思考）。
"""
import unittest
from pathlib import Path

from cdzl_drama import export, lint, stages


class StoryboardFormatContractTest(unittest.TestCase):
    def test_stage_hint_and_extra_skills_consistent(self):
        st = stages.BY_ID["storyboard"]
        self.assertIn("严禁写成 Markdown 大表格", st.hint)
        self.assertIn("认领节拍", st.hint)
        self.assertNotIn("short-drama-shot-people", st.extra_skills)

    def test_shot_fields_example_parses_cleanly(self):
        md_path = (
            Path(__file__).resolve().parent.parent
            / "skills" / "short-drama-storyboard" / "references" / "shot-fields.md"
        )
        text = md_path.read_text(encoding="utf-8")
        block = text.split("## 输出骨架示例（唯一标准排版）", 1)[1]
        md = block.split("```markdown", 1)[1].split("```", 1)[0].strip()
        shots = export.parse(md, "shot")
        self.assertEqual(len(shots), 1)
        self.assertEqual(shots[0]["id"], "SHOT-EP001-001")
        self.assertEqual(shots[0]["duration"], "5s")
        self.assertTrue(shots[0]["prompt"].startswith("Medium close-up"))
        self.assertIn("出场设定", shots[0]["fields"])
        res = lint.lint("storyboard", md, "分镜.md", target_seconds=60)
        # 单镜示例不在 ±10% 合计内（DU-002），但绝不允许出现字段解析失败导致的档位或认领格式错误
        ids = {i.id for i in res.issues}
        self.assertNotIn("DU-001", ids)
        self.assertNotIn("SC-001", ids)

    def test_60s_storyboard_passes_all_duration_gates(self):
        # 11 个合法档位镜头：前 5 个 5s（累计 25s）→ 第 6 个 15s 落在 25~40s（覆盖峰值段 30s）→ 后 5 个 5s，合计 65s
        durs = [5, 5, 5, 5, 5, 15, 5, 5, 5, 5, 5]
        self.assertTrue(54 <= sum(durs) <= 66)
        parts = []
        claims = ["B01", "B02", "B03", "B04-B05", "B06", "B07", "B08", "B09", "B10", "B11", "B12"]
        for i, (sec, cl) in enumerate(zip(durs, claims), 1):
            parts.append(
                f"## SHOT-EP001-{i:03d} · 镜头{i}\n"
                f"- 来源：EP001-SC001\n- 时长：{sec}s\n- 认领节拍：{cl}\n"
                f"- 人物：苏砚\n- 景别/机位：中景，平视\n- 起点：起\n- 动作：动\n- 终点：落\n"
                f"- 声音：静默，嘴唇闭合\n- 目的：推进\n"
                f"- 出场设定：《视觉设定.md》·人物「苏砚」（控制：半身）\n"
                f"- 输入参考图：无（待补参考图：首帧出图后回填）\n\n"
                f"### 首帧提示词\n> Medium shot of Su Yan in a workshop, dramatic rim light.\n"
            )
        md = "\n".join(parts)
        parsed = export.parse(md, "shot")
        self.assertEqual(len(parsed), 11)
        res = lint.lint("storyboard", md, "分镜.md", target_seconds=60)
        blockers = [i.id for i in res.issues if i.level == "blocker"]
        self.assertEqual(blockers, [], [i.message for i in res.issues])


if __name__ == "__main__":
    unittest.main()
