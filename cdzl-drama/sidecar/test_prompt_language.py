"""提示词语种注入 + 按需中文翻译（translate）的单元测试。"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import llm, translate
from cdzl_drama.project import Project, build_prompt
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


class FakeSkill:
    def body(self) -> str:
        return "技能正文：按规范输出。"

    def pick_references_with_report(self, budget=12000, prefer=()):
        return [], []


def make_project(root: Path, manifest=None, brief=None) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        if manifest is not None:
            (folder / "short-drama.json").write_text(
                json.dumps(manifest, ensure_ascii=False), encoding="utf-8"
            )
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {"id": "demo", "title": "演示", "brief": brief or {}, "episodes": {}, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        return Project.load("demo")


class PromptLanguageTest(unittest.TestCase):
    def test_manifest_format_wins_over_brief(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(
                Path(d),
                {"format": {"prompt_language": "zh-CN"}},
                {"prompt_language": "en"},
            )
            self.assertEqual(proj.prompt_language(), "zh-CN")
            self.assertEqual(proj.prompt_language("video"), "zh-CN")

    def test_video_family_forced_zh_and_syncs_manifest(self):
        manifest = {
            "format": {"prompt_language": "en"},
            "creator_authority": {
                "production_profile": {
                    "status": "accepted",
                    "choices": {"video_prompt_language": "en"},
                }
            },
        }
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), manifest)
            self.assertEqual(proj.prompt_language("image"), "zh-CN")
            self.assertEqual(proj.prompt_language("video"), "zh-CN")
            saved = json.loads(
                (proj.path / "short-drama.json").read_text(encoding="utf-8")
            )
            self.assertEqual(saved["format"]["prompt_language"], "zh-CN")
            self.assertEqual(
                saved["creator_authority"]["production_profile"]["choices"]["video_prompt_language"],
                "zh-CN",
            )

    def test_unaccepted_profile_language_is_ignored(self):
        manifest = {
            "format": {"prompt_language": "zh-CN"},
            "creator_authority": {
                "production_profile": {
                    "status": "unset",
                    "choices": {"video_prompt_language": "en"},
                }
            },
        }
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), manifest)
            self.assertEqual(proj.prompt_language("video"), "zh-CN")

    def test_brief_fallback_when_manifest_missing_format(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), {}, {"prompt_language": "zh-CN"})
            self.assertEqual(proj.prompt_language(), "zh-CN")

    def test_build_prompt_injects_language_for_prompt_stages(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), {"format": {"prompt_language": "zh-CN"}})
            for sid in ("image-prompts", "storyboard", "video-prompts"):
                messages, stats = build_prompt(BY_ID[sid], FakeSkill(), proj, "EP001", "")
                self.assertIn("提示词语言（prompt_language）：zh-CN", messages[-1]["content"])
                self.assertIn("不要因为参考文件里的英文示例就改写成英文", messages[-1]["content"])
                self.assertEqual(stats.get("prompt_language"), "zh-CN")

    def test_build_prompt_does_not_add_language_note_to_other_stages(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), {"format": {"prompt_language": "zh-CN"}})
            messages, stats = build_prompt(BY_ID["write"], FakeSkill(), proj, "EP001", "")
            self.assertNotIn("提示词语言（prompt_language）", messages[-1]["content"])
            self.assertNotIn("prompt_language", stats)


class TranslateTest(unittest.TestCase):
    def test_stream_builds_translation_messages_and_forwards_tag(self):
        seen = {}

        def fake_stream(messages, stage=None, tag=""):
            seen["messages"] = messages
            seen["stage"] = stage
            seen["tag"] = tag
            yield "中景，平视。"
            yield "焊弧亮起。"

        with patch.object(llm, "stream", side_effect=fake_stream):
            out = "".join(translate.translate_stream("Medium shot, eye level.", tag="tag-x"))
        self.assertEqual(out, "中景，平视。焊弧亮起。")
        self.assertEqual(seen["tag"], "tag-x")
        self.assertEqual(seen["messages"][1], {"role": "user", "content": "Medium shot, eye level."})
        self.assertIn("只输出译文正文", seen["messages"][0]["content"])
        self.assertEqual(seen["stage"].id, "translate")

    def test_empty_and_too_long_inputs_raise(self):
        with self.assertRaises(translate.TranslateError):
            list(translate.translate_stream("   "))
        with self.assertRaises(translate.TranslateError):
            list(translate.translate_stream("x" * (translate.MAX_INPUT_CHARS + 1)))


if __name__ == "__main__":
    unittest.main()
