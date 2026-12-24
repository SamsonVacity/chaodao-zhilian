# -*- coding: utf-8 -*-
"""四槽位统一设置：Config 运行时绑定元信息与字段清理单元测试。"""
import json
import os
import pathlib
import tempfile
import unittest
from unittest.mock import patch

from cdzl_drama.config import Config


class ModelBindingsConfigTest(unittest.TestCase):
    def _new_config(self, root: pathlib.Path):
        rf = root / "runtime-llm.json"
        env = {
            "DRAMA_LLM_BASE_URL": "http://env-gw/v1",
            "DRAMA_LLM_API_KEY": "env-key",
            "DRAMA_LLM_MODEL": "env-model",
            "DRAMA_LLM_RUNTIME_FILE": str(rf),
        }
        with patch.dict(os.environ, env, clear=False):
            cfg = Config()
            # 先造一段旧的阶段模型覆盖与云端/图片密钥
            cfg.apply_runtime({
                "llm_model": "old-model",
                "llm_stage_models": {"write": "stage-model", "develop": "stage-model"},
                "llm_stage_max_tokens": {"write": 8192},
                "cloud_api_key": "old-cloud-key",
                "image_api_key": "old-img-key",
            })
            return cfg, rf

    def test_model_bindings_persist_and_clear_stage_models(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            cfg, rf = self._new_config(root)
            self.assertIn("write", cfg.llm_stage_models)
            self.assertIn("write", cfg.llm_stage_max_tokens)

            bindings = {
                "local_text": {"token_id": 16, "token_name": "短剧工坊", "model": "local:qwen4"},
                "cloud_text": {"token_id": 17, "token_name": "云端", "model": "kimi-k3"},
                "local_image": None,
                "cloud_image": None,
                "image_source": "",
            }
            cfg.apply_runtime({
                "clear_stage_models": True,
                "llm_model": "local:qwen4",
                "model_bindings": bindings,
                "cloud_api_key": "",
                "image_api_key": "",
            })
            self.assertEqual(cfg.llm_stage_models, {})
            # 阶段输出上限不受 clear_stage_models 影响
            self.assertEqual(cfg.llm_stage_max_tokens.get("write"), 8192)
            self.assertEqual(cfg.llm_api_key and cfg.cloud_api_key, "")  # cloud_api_key 被显式清空
            self.assertEqual(cfg.image_api_key, "")
            self.assertEqual(cfg.model_bindings, bindings)

            # 落盘文件不含明文 sk key 之外的泄漏（model_bindings 里只有 token_id/名称/模型）
            raw = json.loads(rf.read_text(encoding="utf-8"))
            self.assertEqual(raw["model_bindings"], bindings)

            # 重新实例化：从 runtime 文件恢复 model_bindings 与空 stage_models
            full_env = {
                "DRAMA_LLM_BASE_URL": "http://env-gw/v1",
                "DRAMA_LLM_API_KEY": "env-key",
                "DRAMA_LLM_MODEL": "env-model",
                "DRAMA_LLM_RUNTIME_FILE": str(rf),
            }
            with patch.dict(os.environ, full_env, clear=False):
                cfg2 = Config()
            self.assertEqual(cfg2.model_bindings, bindings)
            self.assertEqual(cfg2.llm_stage_models, {})

            # describe 返回 model_bindings 且不回显 api_key 明文
            desc = cfg2.describe()
            self.assertEqual(desc["model_bindings"], bindings)
            self.assertNotIn("llm_api_key", desc)
            self.assertNotIn("cloud_api_key", desc)
            self.assertNotIn("image_api_key", desc)

            # reset_runtime 清空 model_bindings
            with patch.dict(os.environ, full_env, clear=False):
                cfg2.reset_runtime()
            self.assertEqual(cfg2.model_bindings, {})
            self.assertEqual(cfg2.llm_model, "env-model")


if __name__ == "__main__":
    unittest.main()
