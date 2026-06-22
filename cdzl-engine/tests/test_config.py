#!/usr/bin/env python3
"""
Tests for config module — 验证默认值和环境变量解析
"""
import os
import sys

# Add project root to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import config


class TestConfigDefaults:
    """测试配置默认值"""

    def test_port_default(self):
        assert config.PORT == 18006

    def test_llm_defaults(self):
        assert config.LLM_API_KEY == ""
        assert config.LLM_BASE_URL == "https://api.openai.com/v1"
        assert config.LLM_DEFAULT_MODEL == "gpt-4o-mini"
        assert config.LLM_TIMEOUT == 120
        assert config.LLM_MAX_RETRIES == 3

    def test_vector_defaults(self):
        assert config.VECTOR_MODEL_NAME == "BAAI/bge-small-zh-v1.5"
        assert config.VECTOR_CACHE_DIR == "/data/models"
        assert config.VECTOR_DIMENSIONS == 512
        assert config.FAISS_INDEX_DIR == "/data/faiss_indexes"

    def test_jwt_defaults(self):
        assert config.JWT_SECRET == ""
        assert config.JWT_ALGORITHM == "HS256"

    def test_cors_origins_default(self):
        origins = config.CORS_ORIGINS
        assert isinstance(origins, list)
        assert len(origins) >= 4
        assert "https://cdzl.cloud" in origins


class TestConfigTypes:
    """测试配置类型正确性"""

    def test_port_is_int(self):
        assert isinstance(config.PORT, int)

    def test_timeout_is_int(self):
        assert isinstance(config.LLM_TIMEOUT, int)

    def test_max_retries_is_int(self):
        assert isinstance(config.LLM_MAX_RETRIES, int)

    def test_dimensions_is_int(self):
        assert isinstance(config.VECTOR_DIMENSIONS, int)

    def test_cors_origins_is_list(self):
        assert isinstance(config.CORS_ORIGINS, list)

    def test_cors_all_items_are_strings(self):
        assert all(isinstance(o, str) for o in config.CORS_ORIGINS)


class TestConfigEnvOverride:
    """测试环境变量覆盖"""

    def test_port_env_override(self, monkeypatch):
        monkeypatch.setenv("ENGINE_PORT", "9999")
        # Re-read config to pick up env var
        import importlib
        importlib.reload(config)
        assert config.PORT == 9999
        # Restore
        monkeypatch.delenv("ENGINE_PORT", raising=False)
        importlib.reload(config)

    def test_llm_base_url_override(self, monkeypatch):
        monkeypatch.setenv("LLM_BASE_URL", "http://localhost:8080/v1")
        import importlib
        importlib.reload(config)
        assert config.LLM_BASE_URL == "http://localhost:8080/v1"
        monkeypatch.delenv("LLM_BASE_URL", raising=False)
        importlib.reload(config)

    def test_llm_timeout_override(self, monkeypatch):
        monkeypatch.setenv("LLM_TIMEOUT", "300")
        import importlib
        importlib.reload(config)
        assert config.LLM_TIMEOUT == 300
        monkeypatch.delenv("LLM_TIMEOUT", raising=False)
        importlib.reload(config)

    def test_vector_dimensions_override(self, monkeypatch):
        monkeypatch.setenv("VECTOR_DIMENSIONS", "768")
        import importlib
        importlib.reload(config)
        assert config.VECTOR_DIMENSIONS == 768
        monkeypatch.delenv("VECTOR_DIMENSIONS", raising=False)
        importlib.reload(config)
