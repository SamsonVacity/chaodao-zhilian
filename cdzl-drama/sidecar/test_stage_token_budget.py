import unittest

from cdzl_drama import stages
from cdzl_drama.config import Config


class StageTokenBudgetTest(unittest.TestCase):
    def test_long_document_stages_leave_headroom(self):
        """按线上实际成稿量（分镜 13k 字、视频提示词 16k 字）给长文档阶段留余量。"""
        by_id = stages.BY_ID
        # 每个文档阶段至少 12288：线上长稿（对标/审查/视觉等）已到 3~4k tokens，
        # 模型偶尔写详尽一点会翻倍，8k 容易撞线。
        for sid, st in by_id.items():
            self.assertGreaterEqual(st.max_tokens, 12288, f"{sid} 上限偏低")
        self.assertGreaterEqual(stages.EXTRACT_STAGE.max_tokens, 12288)
        # 一次吐四份全书文档 + 分集地图区块的阶段要更多余量
        self.assertGreaterEqual(stages.BOOK_STAGE.max_tokens, 24576)
        self.assertGreaterEqual(by_id["develop"].max_tokens, 16384, "分集大纲还要带分集地图")
        self.assertGreaterEqual(by_id["write"].max_tokens, 16384)
        for sid in ("image-prompts", "director"):
            self.assertGreaterEqual(by_id[sid].max_tokens, 16384, sid)
        for sid in ("storyboard", "video-prompts"):
            self.assertGreaterEqual(by_id[sid].max_tokens, 24576, sid)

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
