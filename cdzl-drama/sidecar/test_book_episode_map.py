"""P1/P2：书级共享原著分析、全书汇总（map-reduce）、分集地图与门禁。"""

import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from cdzl_drama import episode_map, llm, pipeline, scan, source_book
from cdzl_drama.project import Project
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


def _write_jsonl(path: Path, records) -> None:
    path.write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in records) + "\n",
        encoding="utf-8",
    )


def _rec(ep: str, span: str, **extra) -> dict:
    base = {
        "episode_id": ep,
        "title": f"{ep} 标题",
        "goal": "本集目标",
        "hook": "开场钩子",
        "conflict": "冲突阻力",
        "turn": "局势转折",
        "climax": "高潮兑现",
        "ending_hook": "集尾悬念",
        "handoff_state": "交接事实",
        "setup_payoff": ["F1 埋下"],
        "locations": ["仓库"],
        "characters": ["主角"],
        "chapter_range": span,
    }
    base.update(extra)
    return base


def make_project(root: Path, brief=None, episodes=None, chapters: int = 0,
                 extracts: int = 0, extract_text: str = "") -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        (folder / "short-drama.json").write_text("{}", encoding="utf-8")
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {
                    "id": "demo",
                    "title": "演示",
                    "brief": brief or {"episode_count": 2, "target_seconds": 60},
                    "episodes": episodes if episodes is not None else {"EP001": {}},
                    "comfy": {},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        if chapters:
            sa = folder / "项目开发" / "source-analysis"
            ch = sa / "chapters"
            ch.mkdir(parents=True)
            idx = {
                "source": {"artifact": "演示原著.txt", "char_count": chapters * 200},
                "chapter_unit": "章",
                "chapters": [
                    {"sequence": i, "source_number": i, "title": f"第{i}章", "char_count": 200}
                    for i in range(1, chapters + 1)
                ],
                "problems": [],
            }
            (sa / "_index.json").write_text(json.dumps(idx, ensure_ascii=False), encoding="utf-8")
            for i in range(1, extracts + 1):
                text = extract_text or (
                    f"# ch-{i} 第{i}章\n\n## 情节点\n"
                    "P1 行动 | 事件一 | 涉及：甲 | 功能：变局\n"
                    "P2 对话 | 事件二 | 涉及：乙 | 功能：变局\n"
                    "P3 信息 | 事件三 | 涉及：丙 | 功能：变局\n"
                )
                (ch / f"ch-{i}-extract.md").write_text(text, encoding="utf-8")
        return Project.load("demo")


class SharedAnalysisTest(unittest.TestCase):
    def test_analyze_doc_is_book_level_shared(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                p = proj.doc_path(BY_ID["analyze"], "EP001")
                self.assertEqual(
                    p, proj.path / "项目开发" / "source-analysis" / "analysis.md"
                )
                text = "# 原著分析\n\n## 分集\n" + "正" * 620
                proj.write_doc(BY_ID["analyze"], "EP001", text)
                self.assertTrue(p.is_file())
                self.assertEqual(proj.read_doc(BY_ID["analyze"], "EP002"), text)
                self.assertIn("项目开发/source-analysis/analysis.md",
                              proj.doc_rel(BY_ID["analyze"], "EP001"))

    def test_legacy_per_episode_analysis_still_readable_and_inherited(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                legacy = proj.ep_dir("EP001") / "原著分析.md"
                legacy.parent.mkdir(parents=True, exist_ok=True)
                legacy.write_text("# 原著分析\n\n## 分集\n" + "旧" * 600, encoding="utf-8")
                proj.meta["episodes"]["EP001"]["analyze"] = {"status": "passed"}
                proj.save()
                self.assertTrue(proj.read_doc(BY_ID["analyze"], "EP001").startswith("# 原著分析"))
                self.assertIn("analyze", proj.passed("EP001"))
                self.assertIn("analyze", proj.passed("EP002"))
                self.assertIn("analyze", proj.states("EP002"))


class EpisodeMapTest(unittest.TestCase):
    def test_check_text_valid_and_mismatches(self):
        recs = [_rec("EP001", "第1-30章"), _rec("EP002", "第31-60章")]
        text = "\n".join(json.dumps(r, ensure_ascii=False) for r in recs)
        ok = episode_map.check_text(text, list(range(1, 61)), 2)
        self.assertTrue(ok["valid"], ok["problems"])
        self.assertEqual(ok["episode_count"], 2)
        self.assertEqual(ok["episodes"][0], {"episode_id": "EP001", "start": 1, "end": 30})

        # 滚动规划：已规划行数少于计划集数是允许的（后续随补拆延展），超过计划集数才拦截
        partial = episode_map.check_text(text, list(range(1, 61)), 3)
        self.assertTrue(partial["valid"], partial["problems"])
        self.assertEqual(partial["warnings"], [], "滚动进度未覆盖全季属于正常状态，不应刷 warnings 误报黄警")
        over = episode_map.check_text(text, list(range(1, 61)), 1)
        self.assertFalse(over["valid"])
        self.assertTrue(any("超过简报计划集数" in p for p in over["problems"]))

        # 区间越界 / 重叠
        bad_range = "\n".join(json.dumps(r, ensure_ascii=False) for r in [
            _rec("EP001", "第1-40章"), _rec("EP002", "第30-60章"),
            _rec("EP003", "第61-70章"),
        ])
        res = episode_map.check_text(bad_range, list(range(1, 61)), None)
        self.assertFalse(res["valid"])
        self.assertTrue(any("重叠" in p for p in res["problems"]))
        self.assertTrue(any("不在原著索引" in p for p in res["problems"]))

        # 缺键 / 缺区间
        missing = json.dumps({"episode_id": "EP001", "title": "x"}, ensure_ascii=False)
        res2 = episode_map.check_text(missing, [1, 2, 3], None)
        self.assertFalse(res2["valid"])
        self.assertTrue(any("缺少必填键" in p for p in res2["problems"]))
        self.assertTrue(any("缺少原著章节区间" in p for p in res2["problems"]))

    def test_split_output_and_write_doc(self):
        main = "# 分集大纲\n\n## 分集\n" + "纲" * 620
        body = "\n".join(json.dumps(r, ensure_ascii=False) for r in [
            _rec("EP001", "第1-3章"), _rec("EP002", "第4-6章"),
        ])
        combined = f"{main}\n\n{episode_map.BEGIN}\n{body}\n{episode_map.END}\n"
        clean, block = episode_map.split_output(combined)
        self.assertEqual(clean, main)
        self.assertEqual(block.strip(), body)

        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=6, extracts=6)
                proj.write_doc(BY_ID["develop"], "EP001", combined)
                doc = proj.read_doc(BY_ID["develop"], "EP001")
                self.assertNotIn(episode_map.BEGIN, doc)
                # 新规则：write_doc 只暂存候选地图，门禁通过前正式地图文件尚不存在
                self.assertFalse((proj.path / episode_map.MAP_REL).is_file())
                self.assertTrue(episode_map.candidate_path(proj.path).is_file())
                g = proj.gate(BY_ID["develop"], "EP001")
                self.assertTrue(g["ok"], g["reasons"])
                self.assertTrue((proj.path / episode_map.MAP_REL).is_file())
                self.assertFalse(episode_map.candidate_path(proj.path).exists())
                st = episode_map.status(proj)
                self.assertTrue(st["present"])
                self.assertEqual(st["episode_count"], 2)
                self.assertTrue(st["matches_plan"], st)
                # 再写一次并过门禁（内容有变）会留旧地图备份；EP001 已过门禁锁定在 1-3，只改 EP002
                changed = "\n".join(json.dumps(r, ensure_ascii=False) for r in [
                    _rec("EP001", "第1-3章"), _rec("EP002", "第4-5章"),
                ])
                proj.write_doc(
                    BY_ID["develop"], "EP001",
                    f"{main}\n\n{episode_map.BEGIN}\n{changed}\n{episode_map.END}\n",
                )
                g2 = proj.gate(BY_ID["develop"], "EP001")
                self.assertTrue(g2["ok"], g2["reasons"])
                backups = list((proj.path / "项目开发/source-analysis/_work").glob("episode-map.prev-*.jsonl"))
                self.assertTrue(backups)

    def test_gate_requires_valid_map_and_creates_missing_episodes(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=6,
                                    brief={"episode_count": 2, "target_seconds": 60})
                # 没有地图 → 门禁问题单里明确缺分集地图
                issues = episode_map.gate_issues(proj)
                self.assertTrue(any(i.id == "GN-030" and i.level == "blocker" for i in issues))
                # 合法地图 → 无阻断问题
                _write_jsonl(proj.path / episode_map.MAP_REL, [
                    _rec("EP001", "第1-3章"), _rec("EP002", "第4-6章"),
                ])
                issues2 = episode_map.gate_issues(proj)
                self.assertEqual([i.message for i in issues2 if i.level == "blocker"], [])

                created = episode_map.ensure_episodes(proj)
                self.assertEqual(created, ["EP001", "EP002"])
                self.assertIn("EP002", proj.episodes())

    def test_develop_prompt_requires_map_only_when_needed(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=6,
                                    brief={"episode_count": 2, "target_seconds": 60},
                                    extracts=2)
                from cdzl_drama.project import build_prompt, load_skill_for
                skill = load_skill_for(BY_ID["develop"])
                _, stats = build_prompt(BY_ID["develop"], skill, proj, "EP001", "")
                self.assertTrue(stats.get("map_required"))
                msgs = build_prompt(BY_ID["develop"], skill, proj, "EP001", "")[0]
                self.assertIn(episode_map.BEGIN, msgs[-1]["content"])
                # 已有合法地图且本集已在地图内 → 只写本集，不再要求区块
                _write_jsonl(proj.path / episode_map.MAP_REL, [
                    _rec("EP001", "第1-3章"), _rec("EP002", "第4-6章"),
                ])
                _, stats2 = build_prompt(BY_ID["develop"], skill, proj, "EP001", "")
                self.assertFalse(stats2.get("map_required"))
                msgs2 = build_prompt(BY_ID["develop"], skill, proj, "EP001", "")[0]
                self.assertNotIn("本次必须输出", msgs2[-1]["content"])
                self.assertIn("不要输出 <<<EPISODE_MAP_JSONL>>>", msgs2[-1]["content"])


class SourceBookTest(unittest.TestCase):
    def test_partial_sections_and_candidates_checks(self):
        partial = (
            "## 剧情单元候选\n- 单元：觉醒（ch-1–ch-2）｜开场局面：x｜核心冲突：y｜付出代价：z｜结束局面：w\n"
            "## 情节点与爽点候选\n- PAY-候选：位置 ch-1｜类型：奇观｜促成方与落点：甲｜开场潜质与前置依赖：无\n"
            "## 人物与世界观候选\n- 人物：甲（首次出场 ch-1）｜立场：x｜关键变化：y\n"
            "## 载体与改编要点\n- ch-1：动作 → 可直接拍\n" + "说明" * 100
        )
        self.assertEqual(source_book.check_partial(partial), [])
        self.assertTrue(source_book.check_partial("太短"))

        docs = "\n".join([
            "===FILE:story-units.md===",
            "> 覆盖范围：ch-1–ch-2\n## 剧情单元\n### 单元1：觉醒（ch-1–ch-2）\n" + "剧情" * 200,
            "## 爽点表\nPAY-1 位置 ch-1 类型 奇观",
            "===FILE:characters.md===",
            "## 人物\n- 甲（首次出场 ch-1）" + "人物" * 100,
            "===FILE:world.md===",
            "## 世界观\n规则说明（ch-1）" + "设定" * 80,
            "===FILE:adaptation-value.md===",
            "## 三类判定\nscreen_ready：可直接拍" + "判定" * 120,
            "===END===",
        ])
        parsed, problems = source_book.parse_doc_sections(docs)
        self.assertEqual(problems, [])
        self.assertEqual(set(parsed), set(source_book.DOC_PRODUCTS))
        for name in source_book.DOC_PRODUCTS:
            self.assertEqual(source_book._DOC_CHECKS[name](parsed[name]), [], name)

        cand = "\n".join([
            json.dumps({
                "candidate_id": "CAND-01", "chapter_range": "ch-1–ch-2",
                "story_units": ["觉醒"], "screen_judgement": "screen_ready",
                "payoffs": ["PAY-1"], "entering_knowledge": "前情",
                "promise_paid": "兑现", "exit_pressure": "悬念", "inherited_facts": ["事实"],
            }, ensure_ascii=False),
        ])
        recs, probs = source_book.check_candidates(cand, 1, 2)
        self.assertEqual(probs, [])
        self.assertEqual(len(recs), 1)
        _, probs2 = source_book.check_candidates(cand, 3, 5)
        self.assertTrue(any("超出已汇总范围" in p for p in probs2))

    def test_plan_chunks_done_chapters(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=30, extracts=25)
                planned = source_book.plan(proj.path, {"chunk": 10})
                self.assertEqual(planned["from"], 1)
                self.assertEqual(planned["to"], 25)
                self.assertEqual(len(planned["chunks"]), 3)
                self.assertEqual(planned["chunks"][1]["from"], 11)
                self.assertEqual(planned["chunks"][1]["to"], 20)

    def test_book_job_end_to_end_with_fake_llm(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(
                    root, chapters=8, extracts=8,
                    brief={"episode_count": 2, "target_seconds": 60, "aspect_ratio": "9:16"},
                )
                calls = {"map": 0, "docs": 0, "jsonl": 0}

                def fake_stream(messages, stage=None, tag=""):
                    user = messages[-1]["content"]
                    if "分段汇总（map）" in user:
                        calls["map"] += 1
                        yield (
                            "## 剧情单元候选\n- 单元：开局（ch-1–ch-2）｜开场局面：x｜核心冲突：y｜付出代价：z｜结束局面：w\n"
                            "## 情节点与爽点候选\n- PAY-候选：位置 ch-1｜类型：奇观｜促成方与落点：甲｜开场潜质与前置依赖：无\n"
                            "## 人物与世界观候选\n- 人物：甲（首次出场 ch-1）｜立场：x｜关键变化：y\n"
                            "## 载体与改编要点\n- ch-1：动作 → 可直接拍\n" + "说明" * 100
                        )
                        return
                    if "输出四份文档" in user:
                        calls["docs"] += 1
                        yield "\n".join([
                            "===FILE:story-units.md===",
                            "> 覆盖范围：ch-1–ch-8\n## 剧情单元\n### 单元1：开局（ch-1–ch-8）\n" + "剧情" * 200,
                            "## 爽点表\nPAY-1 位置 ch-1 奇观",
                            "===FILE:characters.md===",
                            "## 人物\n- 甲（首次出场 ch-1）" + "人物" * 100,
                            "===FILE:world.md===",
                            "## 世界观\n规则（ch-1）" + "设定" * 80,
                            "===FILE:adaptation-value.md===",
                            "## 三类判定\nscreen_ready 可直接拍" + "判定" * 120,
                            "===END===",
                        ])
                        return
                    calls["jsonl"] += 1
                    yield "\n".join(json.dumps(r, ensure_ascii=False) for r in [
                        {"candidate_id": "CAND-01", "chapter_range": "ch-1–ch-2",
                         "story_units": ["开局"], "screen_judgement": "screen_ready",
                         "payoffs": ["PAY-1"], "entering_knowledge": "前情",
                         "promise_paid": "兑现", "exit_pressure": "悬念", "inherited_facts": ["事实"]},
                        {"candidate_id": "CAND-02", "chapter_range": "ch-3–ch-4",
                         "story_units": ["开局"], "screen_judgement": "screen_ready",
                         "payoffs": ["PAY-2"], "entering_knowledge": "前情",
                         "promise_paid": "兑现", "exit_pressure": "悬念", "inherited_facts": ["事实"]},
                    ])

                with mock.patch.object(llm, "stream", side_effect=fake_stream), \
                        mock.patch.object(llm, "finish_reason", return_value="stop"):
                    source_book.start("demo", proj.path, {"chunk": 5})
                    for _ in range(200):
                        st = source_book.status("demo", proj.path)
                        if st["status"] in ("done", "error", "stopped", "interrupted"):
                            break
                        time.sleep(0.05)
                self.assertEqual(st["status"], "done", st.get("message"))
                self.assertEqual(st["candidates"], 2)
                self.assertEqual(calls["map"], 2)
                self.assertEqual(calls["docs"], 1)
                self.assertEqual(calls["jsonl"], 1)
                for name in source_book.PRODUCTS:
                    self.assertTrue((proj.path / "项目开发/source-analysis" / name).is_file(), name)
                brief = source_book.brief_status(proj.path)
                self.assertTrue(brief["ready"])
                self.assertEqual(brief["candidates"], 2)
                # 模型注入：原著分析/故事开发能读到书级汇总
                from cdzl_drama.project import build_prompt, load_skill_for
                skill = load_skill_for(BY_ID["analyze"])
                msgs, stats2 = build_prompt(BY_ID["analyze"], skill, proj, "EP001", "")
                self.assertIn("原著书级汇总", msgs[-1]["content"])
                self.assertIn("story-units.md", stats2["book_files"])


if __name__ == "__main__":
    unittest.main()
