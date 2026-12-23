"""references 注入：挤掉的文件必须报出来，两种布局都要认。

1. **不许静默丢**：`build_prompt` 的统计里本来就写着要报「有没有被预算截断」，
   但旧实现只 `continue` 掉——模型和用户都不知道少了哪份资料，事后排查
   「为什么这次没按规则写」时无从下手。
2. **两种布局都要认**：本仓库技能用 `references/` 目录；screenwriting-skills 用
   平级 `reference.md` 单文件。只认目录的话，吸收它就会整份 reference 静默丢失。
"""
import tempfile
import unittest
from pathlib import Path

from cdzl_drama import skills


class ReferenceBudgetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.skill = skills.load("short-drama-write")
        if cls.skill is None:
            raise unittest.SkipTest("技能未安装")

    def test_over_budget_reports_every_dropped_file(self):
        picked, dropped = self.skill.pick_references_with_report(budget=1)
        self.assertEqual(picked, [], "预算为1 时不该塞进任何文件")
        self.assertTrue(dropped, "被挤掉的文件必须报出来，不能静默丢")
        self.assertEqual(sorted(dropped),
                         sorted(p.name for p in self.skill.references()))

    def test_generous_budget_reports_nothing_dropped(self):
        picked, dropped = self.skill.pick_references_with_report(budget=10 ** 7)
        self.assertTrue(picked)
        self.assertEqual(dropped, [], "预算够就不该报丢弃")

    def test_old_signature_still_returns_a_plain_list(self):
        """source_extract 等旧调用点仍按列表用，不能被这次改动打断。"""
        result = self.skill.pick_references(budget=10 ** 7)
        self.assertIsInstance(result, list)
        self.assertTrue(all(isinstance(x, tuple) and len(x) == 2 for x in result))

    def test_preferred_files_come_first_even_when_tight(self):
        prefer = ["stage-contract.md"]
        picked, dropped = self.skill.pick_references_with_report(budget=4000, prefer=prefer)
        self.assertTrue(picked, "预算再紧也要保证点名的文件进上下文")
        self.assertEqual(picked[0][0], "stage-contract.md", "点名的参考必须排第一")

    # ---- 两种目录布局（吸收外部技能时暴露的缺陷）----

    @staticmethod
    def _make_skill(layout: str) -> "skills.Skill":
        root = Path(tempfile.mkdtemp())
        (root / "SKILL.md").write_text("---\nname: probe\n---\n# body\n", encoding="utf-8")
        if layout == "dir":
            (root / "references").mkdir()
            (root / "references" / "a.md").write_text("dir ref", encoding="utf-8")
        else:
            (root / "reference.md").write_text("sibling ref", encoding="utf-8")
        return skills.Skill("probe", root)

    def test_references_directory_layout_is_recognised(self):
        names = [p.name for p in self._make_skill("dir").references()]
        self.assertIn("a.md", names, "references/ 目录里的文件要认")

    def test_sibling_reference_md_is_recognised(self):
        """screenwriting-skills 用平级 reference.md——只认目录会整份静默丢失。"""
        names = [p.name for p in self._make_skill("sibling").references()]
        self.assertIn("reference.md", names,
                      "平级 reference.md 必须被认出来，否则吸收即丢资料")

    def test_both_layouts_are_picked_up_together(self):
        root = Path(tempfile.mkdtemp())
        (root / "SKILL.md").write_text("---\nname: probe\n---\n", encoding="utf-8")
        (root / "references").mkdir()
        (root / "references" / "a.md").write_text("x", encoding="utf-8")
        (root / "reference.md").write_text("y", encoding="utf-8")
        names = [p.name for p in skills.Skill("probe", root).references()]
        self.assertEqual(sorted(names), ["a.md", "reference.md"], names)


if __name__ == "__main__":
    unittest.main()
