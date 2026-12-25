"""技能、stages.py、lint.py 三处的格式契约必须同源。

为什么需要这个测试
------------------
同一条格式规则现在写在三个地方：

1. 技能（``SKILL.md`` + ``references/``）—— 教模型怎么写；
2. ``stages.py`` —— 门禁声明（``entry_prefix`` / ``min_entries`` / ``required_sections``）；
3. ``lint.py`` —— 机器校验（``DU-001`` 等）。

三处各写一份的失败模式很具体：改了技能里的格式说明，门禁阈值和 lint 规则没跟着改，
于是**模型按新格式写、门禁按旧格式打回，产出永远过不了**——而且报错信息里
完全看不出是「规则漂移」，只会让人以为模型不听话。

所以这里不做运行时合并，而是用断言把三处钉在一起：任何一处漂移，测试先红。
档位表同理——``lint.duration_tiers()`` 是唯一事实源，技能文档必须照抄同一串数字。
"""
import unittest
from pathlib import Path

from cdzl_drama import lint, skills
from cdzl_drama.stages import BY_ID, STAGES


class SkillContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = skills.skills_root()

    def skill_dir(self, name: str) -> Path:
        directory = self.root / name
        self.assertTrue((directory / "SKILL.md").is_file(),
                        f"技能缺失：{name}（skills_home={self.root}）")
        return directory

    def corpus(self, name: str) -> str:
        """技能正文 + 全部 references，拼成一份可搜索的文本。"""
        directory = self.skill_dir(name)
        parts = [(directory / "SKILL.md").read_text(encoding="utf-8", errors="replace")]
        refs = directory / "references"
        if refs.is_dir():
            for path in sorted(refs.rglob("*.md")):
                parts.append(path.read_text(encoding="utf-8", errors="replace"))
        return "\n".join(parts)

    # ---- stages.py 声明的东西，技能里必须真的写了 ----

    def test_style_fit_index_matches_director_lenses(self):
        """选型索引的导演名单必须与 director-lenses.md 完全一致。

        索引是从原文件**程序化提取**的精简版，供 develop 阶段做风格推荐。
        原文件以后增删导演而索引没跟上 → 推荐就会漏人或多出不存在的名字，
        而且没有任何报错。这里把两份名单钉死。
        """
        import re
        lens = self.root / "short-drama-director" / "references" / "director-lenses.md"
        idx = self.root / "short-drama-develop" / "references" / "style-fit-index.md"
        self.assertTrue(lens.is_file(), "director-lenses.md 缺失")
        self.assertTrue(idx.is_file(), "style-fit-index.md 缺失")

        lens_names = set(re.findall(
            r"^##\s*\d+\.\s*(.+?)\s*$",
            lens.read_text(encoding="utf-8"), re.M))
        idx_names = set(re.findall(
            r"^\|\s*\d+\s*\|\s*([^|]+?)\s*\|",
            idx.read_text(encoding="utf-8"), re.M))

        self.assertTrue(lens_names, "没从 director-lenses.md 解析出导演")
        self.assertEqual(
            lens_names, idx_names,
            "选型索引与 director-lenses.md 名单不一致——"
            f"只在原文件：{sorted(lens_names - idx_names)}；"
            f"只在索引：{sorted(idx_names - lens_names)}")

    def test_develop_stage_points_at_the_index(self):
        """develop 阶段必须点名 style-fit-index.md，否则推荐步骤拿不到名单。"""
        stage = BY_ID["develop"]
        self.assertIn("style-fit-index.md", stage.refs,
                      "develop 的 refs 没有选型索引，SKILL.md 里写的推荐步骤会落空")

    def test_every_declared_stage_has_its_skill(self):
        for stage in STAGES:
            with self.subTest(stage=stage.id):
                self.skill_dir(stage.skill)

    def test_extra_skills_exist_and_load(self):
        """阶段注入的补充技能（漫剧专用）必须真实存在且有正文。"""
        for stage in STAGES:
            for extra_id in stage.extra_skills:
                with self.subTest(stage=stage.id, extra=extra_id):
                    loaded = skills.load(extra_id)
                    self.assertIsNotNone(loaded, f"{stage.id} 注入了 {extra_id}，但技能不存在")
                    self.assertGreater(len(loaded.body()), 200,
                                       f"{extra_id} 正文过短，可能是空壳")
                    self.assertTrue(loaded.digest(), f"{extra_id} 算不出 digest")

    def test_every_new_manga_skill_is_wired_into_a_stage(self):
        """新建的技能必须被某个阶段注入，否则只是给人看的死文件。

        一个阶段只有一个主 skill；补充技能靠 ``Stage.extra_skills`` 进提示词，
        没接进去就永远不会被流水线读到。
        """
        wired = {extra for stage in STAGES for extra in stage.extra_skills}
        for name in ("short-drama-manga-style", "short-drama-asset-reference",
                     "short-drama-qa-rubric", "short-drama-combat"):
            with self.subTest(skill=name):
                self.assertIn(name, wired,
                              f"{name} 没有被任何阶段注入，等于没接进流水线")
                self.skill_dir(name)
        # short-drama-shot-people 主张「九列改十列大表格」，与分镜机读格式冲突，有意只保留技能目录、不自动注入 storyboard
        self.skill_dir("short-drama-shot-people")

    def test_entry_prefix_is_declared_in_the_skill(self):
        for stage in STAGES:
            if not stage.entry_prefix:
                continue
            with self.subTest(stage=stage.id):
                self.assertIn(stage.entry_prefix, self.corpus(stage.skill),
                              f"{stage.id} 声明了条目前缀 {stage.entry_prefix}，但技能里没有")

    def test_required_sections_appear_in_the_skill(self):
        for stage in STAGES:
            for section in stage.required_sections:
                with self.subTest(stage=stage.id, section=section):
                    self.assertIn(section, self.corpus(stage.skill),
                                  f"{stage.id} 门禁要求含「{section}」，但技能里没写")

    # ---- 档位表只有一份 ----

    def test_duration_tiers_match_the_skill_docs(self):
        """lint.duration_tiers() 是唯一事实源，技能文档必须照抄同一串数字。

        改档位只改 lint（或环境变量），技能文档没跟上时这条先红——
        否则模型按旧表写、lint 按新表打回，死锁没有任何提示。
        """
        rendered = " / ".join(str(t) for t in lint.duration_tiers())
        for name, relative in (
            ("short-drama-storyboard", "references/shot-fields.md"),
            ("short-drama-video-prompts", "references/format-spec.md"),
        ):
            with self.subTest(skill=name):
                text = (self.skill_dir(name) / relative).read_text(
                    encoding="utf-8", errors="replace")
                self.assertIn(rendered, text,
                              f"{name}/{relative} 的档位表与 lint.duration_tiers() 不一致，"
                              f"应为 {rendered}")

    # ---- 门禁点名的参考文件必须真的存在 ----

    def test_stage_named_references_exist(self):
        for stage in STAGES:
            for ref in stage.refs:
                with self.subTest(stage=stage.id, ref=ref):
                    self.assertTrue(
                        (self.skill_dir(stage.skill) / "references" / ref).is_file(),
                        f"{stage.id} 点名了 references/{ref}，但技能里没有这个文件")

    # ---- 导入的技能不能是空壳 ----

    def test_skills_have_real_content(self):
        for stage in STAGES:
            with self.subTest(stage=stage.id):
                body = skills.load(stage.skill)
                self.assertIsNotNone(body, f"加载不到技能 {stage.skill}")
                self.assertGreater(len(body.body()), 200,
                                   f"{stage.skill} 的 SKILL.md 正文过短，可能是空壳")
                self.assertTrue(body.digest(), f"{stage.skill} 算不出 digest")


if __name__ == "__main__":
    unittest.main()
