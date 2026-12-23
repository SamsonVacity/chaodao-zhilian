"""分集剧本的结构门禁：按场景标题结构判，不按自然语言关键词判。

回归背景：技能规定场景标题写成 ``## EP001-SC001 内 · 地点 · 时间``，格式里
没有「场景」二字；旧门禁却用 ``required_sections=["场景"]`` 做子串匹配，
导致完全合规的剧本被 ``缺少必要小节：场景`` 拦下，必须手工添字才能推进。
现在改成按标题结构计数（``Stage.entry_pattern``）。
"""
import pathlib
import tempfile
import unittest

from cdzl_drama import project, scan
from cdzl_drama.stages import BY_ID

SKILLS = pathlib.Path(__file__).resolve().parents[1] / "skills"
WRITE = BY_ID["write"]

GOOD_SCRIPT = """# EP001 锚点觉醒

## EP001-SC001 内 · 月背拆解车间 · 夜

- 动作：林晚盯着监控屏。
- 林晚：这是哪？
"""


def issues_for(text):
    p = object.__new__(project.Project)
    p.read_doc = lambda stage, episode: text
    return p._structural_checks(WRITE, "EP001")


class WriteGateTest(unittest.TestCase):
    def test_compliant_script_without_the_word_scene_passes(self):
        self.assertNotIn("场景", GOOD_SCRIPT)
        self.assertEqual(issues_for(GOOD_SCRIPT), [])

    def test_script_without_scene_heading_is_blocked(self):
        issues = issues_for("# EP001 锚点觉醒\n\n林晚醒来，发现自己失忆了。\n")
        self.assertEqual([i.id for i in issues], ["GN-004"])
        self.assertEqual(issues[0].level, "blocker")
        self.assertIn("EP001-SC001", issues[0].fix)

    def test_keyword_alone_does_not_pass(self):
        """有「场景」两个字但没按格式写标题，照样拦。"""
        issues = issues_for("# EP001 锚点觉醒\n\n本集场景：月背车间。\n")
        self.assertEqual([i.id for i in issues], ["GN-004"])

    def test_season_scoped_scene_id_is_accepted(self):
        text = "# EP001 锚点觉醒\n\n## S01-EP001-SC001 内 · 车间 · 夜\n"
        self.assertEqual(issues_for(text), [])

    def test_skill_examples_match_entry_pattern(self):
        """技能文档里的场景标题示例必须能被门禁正则认出来，两边不能脱节。"""
        import re
        ref = SKILLS / "short-drama-write" / "references" / "screenplay-format.md"
        text = ref.read_text(encoding="utf-8", errors="replace")
        heads = [m.group(0) for m in re.finditer(WRITE.entry_pattern, text, re.MULTILINE)]
        self.assertTrue(heads, "screenplay-format.md 里没有能被 entry_pattern 匹配的场景标题示例")

    def test_scan_counts_scene_headings(self):
        with tempfile.TemporaryDirectory() as tmp:
            ep = pathlib.Path(tmp) / "EP001"
            ep.mkdir()
            (ep / "剧本.md").write_text(GOOD_SCRIPT, encoding="utf-8")
            info = scan.read_doc(ep, WRITE)
        self.assertEqual(info.entries, 1)


if __name__ == "__main__":
    unittest.main()
