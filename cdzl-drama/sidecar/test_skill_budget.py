"""references 注入预算：挤掉的文件必须报出来，不许静默丢。

`build_prompt` 的统计里本来就写着要报「有没有被预算截断」，但旧实现只
`continue` 掉——模型和用户都不知道少了哪份资料，事后排查「为什么这次没按
规则写」时无从下手。这里钉住两件事：报告确实给得出名单，旧接口保持不变。
"""
import unittest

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


if __name__ == "__main__":
    unittest.main()
