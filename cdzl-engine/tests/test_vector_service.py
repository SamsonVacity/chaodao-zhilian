#!/usr/bin/env python3
"""
Tests for VectorService — 向量嵌入和搜索

主要测试：
- 索引创建/持久化/恢复
- 嵌入向量生成（mock）
- 向量搜索（mock）
- 健康检查
"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# ── Mock FAISS ────────────────────────────────────────────
class FakeFAISSIndex:
    """Mock FAISS 索引"""

    def __init__(self, dim):
        self.dim = dim
        self.ntotal = 0
        self._vectors = []
        self._ids = []

    def add(self, vectors):
        import numpy as np
        for v in vectors:
            self._vectors.append(v.copy())
            self._ids.append(len(self._vectors))
            self.ntotal += 1

    def search(self, query, k):
        import numpy as np
        # Simple brute-force inner product search
        n = self.ntotal
        if n == 0:
            return (np.array([[]], dtype=np.float32), np.array([[]], dtype=np.int64))

        actual_k = min(k, n)
        scores_list = []
        for qv in query:
            sims = [float(np.dot(qv, sv)) for sv in self._vectors]
            # Get top k
            idx_scores = sorted(enumerate(sims), key=lambda x: x[1], reverse=True)
            top = idx_scores[:actual_k]
            scores_list.append([s for _, s in top])
            indices_list = [i for i, _ in top]

        return (
            np.array([scores_list[0]], dtype=np.float32),
            np.array([indices_list], dtype=np.int64),
        )


class FakeFAISSModule:
    """Mock faiss 模块"""

    def IndexFlatIP(self, dim):
        return FakeFAISSIndex(dim)

    def write_index(self, index, path):
        # Serialize vectors to simple format
        data = {
            "dim": index.dim,
            "ntotal": index.ntotal,
            "vectors": [v.tolist() for v in index._vectors],
        }
        with open(path, "w") as f:
            json.dump(data, f)

    def read_index(self, path):
        with open(path, "r") as f:
            data = json.load(f)
        import numpy as np
        idx = FakeFAISSIndex(data["dim"])
        idx.ntotal = data["ntotal"]
        idx._vectors = [np.array(v, dtype=np.float32) for v in data["vectors"]]
        idx._ids = list(range(1, idx.ntotal + 1))
        return idx


# ── Mock SentenceTransformer ──────────────────────────────
class FakeEmbeddingModel:
    """Mock SentenceTransformer"""

    ENCODINGS: dict = {}
    _counter = 0

    @classmethod
    def encode(cls, text, normalize_embeddings=False):
        import numpy as np
        import hashlib
        # Deterministic: hash text → embedding
        h = hashlib.md5(text.encode()).digest()
        vec = np.array([(b / 255.0) * 2 - 1 for b in h], dtype=np.float32)
        # Pad/truncate to 512 dims
        if len(vec) < 512:
            vec = np.pad(vec, (0, 512 - len(vec)), mode="constant")
        else:
            vec = vec[:512]
        if normalize_embeddings:
            norm = np.linalg.norm(vec)
            if norm > 0:
                vec = vec / norm
        return vec


# ── Apply mocks ───────────────────────────────────────────
import services.vector_service as vs

vs._faiss = FakeFAISSModule()
vs._embedding_model = FakeEmbeddingModel()
vs._faiss_indexes = {}
vs._dirty_indexes = set()

from services.vector_service import VectorService


class TestVectorService:
    """向量服务核心测试"""

    def setup_method(self):
        self.tmpdir = tempfile.mkdtemp()
        # Reset global state
        vs._faiss_indexes.clear()
        vs._dirty_indexes.clear()
        vs._faiss = FakeFAISSModule()
        vs._embedding_model = FakeEmbeddingModel()
        self.service = VectorService()
        self.service.index_dir = self.tmpdir

    def teardown_method(self):
        import shutil
        if os.path.exists(self.tmpdir):
            shutil.rmtree(self.tmpdir, ignore_errors=True)

    # ── Health Check ──────────────────────────────────────
    def test_health_check_structure(self):
        hc = self.service.health_check()
        assert hc["status"] == "ok"
        assert "model" in hc
        assert "dimensions" in hc
        assert hc["dimensions"] == 512

    def test_health_check_model_loaded(self):
        hc = self.service.health_check()
        assert hc["model_loaded"] is True

    # ── Embed ─────────────────────────────────────────────
    async def test_embed_returns_vector_id_and_dimensions(self):
        result = await self.service.embed("测试文本", index_id="test_embed")
        assert "vector_id" in result
        assert result["vector_id"].startswith("v_")
        assert "dimensions" in result
        assert result["dimensions"] == 512

    async def test_embed_persists_index(self):
        result = await self.service.embed("星空下的城市", index_id="persist_test")
        idx_path = os.path.join(self.tmpdir, "persist_test.faiss")
        meta_path = os.path.join(self.tmpdir, "persist_test.meta.json")
        assert os.path.exists(idx_path), f"Expected {idx_path} to exist"
        assert os.path.exists(meta_path), f"Expected {meta_path} to exist"

        # Verify metadata
        with open(meta_path, "r") as f:
            meta = json.load(f)
        assert "texts" in meta
        assert meta["texts"][0] == "星空下的城市"
        assert "ids" in meta
        assert meta["ids"][0] == result["vector_id"]

    async def test_embed_multiple_texts_same_index(self):
        texts = ["第一章：开端", "第二章：发展", "第三章：高潮", "第四章：结尾"]
        ids = []
        for t in texts:
            r = await self.service.embed(t, index_id="multi_test")
            ids.append(r["vector_id"])

        # Check index state
        idx_data = vs._faiss_indexes["multi_test"]
        assert idx_data["index"].ntotal == 4
        assert len(idx_data["texts"]) == 4
        assert len(idx_data["ids"]) == 4
        assert len(set(ids)) == 4  # unique IDs

    async def test_embed_different_indexes_isolated(self):
        await self.service.embed("角色A的冒险", index_id="novel_1")
        await self.service.embed("角色B的旅途", index_id="novel_2")

        idx1 = vs._faiss_indexes["novel_1"]
        idx2 = vs._faiss_indexes["novel_2"]

        assert idx1["index"].ntotal == 1
        assert idx2["index"].ntotal == 1
        assert idx1["texts"][0] == "角色A的冒险"
        assert idx2["texts"][0] == "角色B的旅途"

    async def test_embed_unicode_chinese(self):
        result = await self.service.embed("修真界第一剑仙渡劫飞升失败，重生都市", index_id="cn")
        assert result["vector_id"].startswith("v_")
        assert result["dimensions"] > 0

    # ── Search ────────────────────────────────────────────
    async def test_search_empty_index(self):
        # Ensure clean index
        idx_id = "empty_search"
        await self.service.embed("初始化数据", index_id=idx_id)
        vs._faiss_indexes.pop(idx_id, None)  # force empty
        vs._faiss_indexes[idx_id] = {
            "index": FakeFAISSIndex(512),
            "texts": [],
            "ids": [],
        }

        result = await self.service.search("搜索关键词", index_id=idx_id)
        assert result["results"] == []

    async def test_search_returns_similar_text(self):
        await self.service.embed("修仙小说主角修炼功法", index_id="search_test")
        await self.service.embed("都市言情男女主角相遇", index_id="search_test")

        result = await self.service.search("修仙功法", top_k=2, index_id="search_test")
        assert "results" in result
        assert len(result["results"]) >= 1

        # First result should have "score" and "content"
        first = result["results"][0]
        assert "score" in first
        assert "content" in first
        assert "id" in first

    async def test_search_content_truncation(self):
        long_text = "这是一个非常长的文本" * 100  # ~1200 chars
        await self.service.embed(long_text, index_id="trunc_test")

        result = await self.service.search("长文本", top_k=1, index_id="trunc_test")
        if result["results"]:
            assert len(result["results"][0]["content"]) <= 500

    # ── Persistence ───────────────────────────────────────
    async def test_index_loaded_from_disk(self):
        """Index persisted in test_embed_persists_index should be loadable"""
        # First embed to persist
        await self.service.embed("持久化测试文本", index_id="disk_load")

        # Simulate restart: cleanup in-memory but keep disk
        vs._faiss_indexes.pop("disk_load", None)

        loaded = self.service._load_index_from_disk("disk_load", 512)
        assert loaded is not None
        assert loaded["index"].ntotal == 1
        assert loaded["texts"][0] == "持久化测试文本"

    async def test_corrupt_index_graceful_fallback(self):
        # Write corrupt data
        idx_path = os.path.join(self.tmpdir, "corrupt.faiss")
        with open(idx_path, "w") as f:
            f.write("not valid")

        loaded = self.service._load_index_from_disk("corrupt", 512)
        assert loaded is None  # graceful

    async def test_get_or_create_creates_new(self):
        idx = self.service._get_or_create_index("fresh_idx", 256)
        assert idx["index"].ntotal == 0
        assert idx["texts"] == []
        assert idx["ids"] == []

    async def test_index_path_format(self):
        p = self.service._index_path("my_index")
        assert p.endswith("my_index.faiss")
        assert p.startswith(self.tmpdir)

    async def test_meta_path_format(self):
        p = self.service._meta_path("my_index")
        assert p.endswith("my_index.meta.json")
