import unittest

from cdzl_drama import stages
from cdzl_drama.config import Config


class StageTokenBudgetTest(unittest.TestCase):
    def test_long_document_stages_leave_headroom(self):
        """分镜/视频提示词成稿已到 1.3 万字上下，12288 会截断；至少留到 24576。"""
        by_id = stages.BY_ID
        self.assertGreaterEqual(by_id["storyboard"].max_tokens, 24576)
        self.assertGreaterEqual(by_id["video-prompts"].max_tokens, 24576)
        self.assertGreaterEqual(by_id["director"].max_tokens, 16384)
        self.assertGreaterEqual(by_id["image-prompts"].max_tokens, 16384)

    def test_runtime_stage_override_still_wins(self):
        cfg = Config()
        cfg.llm_max_tokens = 2048
        cfg.llm_stage_max_tokens = {"storyboard": 30000}
        cfg.llm_max_tokens_cap = 0
        self.assertEqual(cfg.max_tokens_for(stages.BY_ID["storyboard"]), 30000)
        cfg.llm_stage_max_tokens = {}
        self.assertEqual(cfg.max_tokens_for(stages.BY_ID["storyboard"]), 24576)


if __name__ == "__main__":
    unittest.main()
