"""
向量嵌入/搜索服务
使用 sentence-transformers 本地模型做嵌入，faiss 做向量索引
支持索引持久化（容器重启不丢失）
"""
import json
import logging
import os
import uuid
from typing import List, Optional

import numpy as np

from config import (
    VECTOR_MODEL_NAME,
    VECTOR_CACHE_DIR,
    VECTOR_DIMENSIONS,
    FAISS_INDEX_DIR,
)

logger = logging.getLogger(__name__)

# 延迟导入，避免在模块加载时就加载模型
_embedding_model = None
_faiss_indexes: dict = {}  # indexId -> {"index": faiss.Index, "texts": list, "ids": list}
_faiss = None
_dirty_indexes: set = set()  # 标记需要持久化的索引


def _get_faiss():
    global _faiss
    if _faiss is None:
        try:
            import faiss
            _faiss = faiss
            logger.info("FAISS imported successfully")
        except ImportError:
            logger.error(
                "FAISS not installed. Install with: pip install faiss-cpu"
            )
            raise
    return _faiss


def _get_embedding_model():
    """延迟加载 embedding 模型"""
    global _embedding_model
    if _embedding_model is None:
        try:
            from sentence_transformers import SentenceTransformer
            logger.info(f"Loading embedding model: {VECTOR_MODEL_NAME}")
            os.makedirs(VECTOR_CACHE_DIR, exist_ok=True)
            _embedding_model = SentenceTransformer(
                VECTOR_MODEL_NAME,
                cache_folder=VECTOR_CACHE_DIR,
            )
            logger.info("Embedding model loaded successfully")
        except ImportError:
            logger.error(
                "sentence-transformers not installed. "
                "Install with: pip install sentence-transformers"
            )
            raise
    return _embedding_model


class VectorService:
    """向量嵌入与搜索服务（支持磁盘持久化）"""

    def __init__(self):
        self.model_name = VECTOR_MODEL_NAME
        self.dimensions = VECTOR_DIMENSIONS
        self.index_dir = FAISS_INDEX_DIR
        os.makedirs(self.index_dir, exist_ok=True)

    def _index_path(self, index_id: str) -> str:
        """FAISS 索引文件路径"""
        return os.path.join(self.index_dir, f"{index_id}.faiss")

    def _meta_path(self, index_id: str) -> str:
        """索引元数据（texts/ids）JSON 路径"""
        return os.path.join(self.index_dir, f"{index_id}.meta.json")

    def _load_index_from_disk(self, index_id: str, dimensions: int):
        """从磁盘恢复 FAISS 索引"""
        global _faiss_indexes
        faiss = _get_faiss()
        idx_path = self._index_path(index_id)
        meta_path = self._meta_path(index_id)

        if os.path.exists(idx_path) and os.path.exists(meta_path):
            try:
                index = faiss.read_index(idx_path)
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                _faiss_indexes[index_id] = {
                    "index": index,
                    "texts": meta.get("texts", []),
                    "ids": meta.get("ids", []),
                }
                logger.info(
                    f"Loaded FAISS index from disk: {index_id} "
                    f"(ntotal={index.ntotal})"
                )
                return _faiss_indexes[index_id]
            except Exception as e:
                logger.warning(f"Failed to load index {index_id}: {e}")

        return None

    def _persist_index(self, index_id: str):
        """将索引持久化到磁盘"""
        global _faiss_indexes, _dirty_indexes
        faiss = _get_faiss()

        if index_id not in _faiss_indexes:
            return
        idx_data = _faiss_indexes[index_id]
        idx_path = self._index_path(index_id)
        meta_path = self._meta_path(index_id)

        try:
            faiss.write_index(idx_data["index"], idx_path)
            with open(meta_path, "w", encoding="utf-8") as f:
                json.dump({
                    "texts": idx_data["texts"],
                    "ids": idx_data["ids"],
                }, f, ensure_ascii=False)
            _dirty_indexes.discard(index_id)
            logger.debug(f"Persisted index: {index_id}")
        except Exception as e:
            logger.error(f"Failed to persist index {index_id}: {e}")

    def _get_or_create_index(self, index_id: str, dimensions: int):
        """获取或创建 FAISS 索引（优先从磁盘加载）"""
        global _faiss_indexes
        faiss = _get_faiss()

        if index_id not in _faiss_indexes:
            # 尝试从磁盘恢复
            loaded = self._load_index_from_disk(index_id, dimensions)
            if loaded:
                return loaded
            # 新建索引
            index = faiss.IndexFlatIP(dimensions)
            _faiss_indexes[index_id] = {
                "index": index,
                "texts": [],
                "ids": [],
            }
            logger.info(f"Created FAISS index: {index_id} (dim={dimensions})")

        return _faiss_indexes[index_id]

    async def embed(
        self,
        content: str,
        model: Optional[str] = None,
        index_id: str = "default",
    ) -> dict:
        """
        将文本转换为向量并存储

        Args:
            content: 待向量化的文本
            model: 嵌入模型名称
            index_id: 目标索引标识（按小说/业务隔离）

        Returns:
            {"vector_id": "...", "dimensions": 768}
        """
        model = model or self.model_name
        embedding_model = _get_embedding_model()

        # 生成嵌入向量
        logger.info(f"Embedding text: len={len(content)}, model={model}, index={index_id}")
        vector = embedding_model.encode(content, normalize_embeddings=True)
        dimensions = len(vector)

        # 生成唯一 ID
        vector_id = f"v_{uuid.uuid4().hex[:12]}"

        # 存入指定索引
        index_data = self._get_or_create_index(index_id, dimensions)
        index_data["index"].add(np.array([vector], dtype=np.float32))
        index_data["texts"].append(content)
        index_data["ids"].append(vector_id)

        # 标记后异步持久化
        global _dirty_indexes
        _dirty_indexes.add(index_id)
        self._persist_index(index_id)

        logger.info(f"Embedded: vector_id={vector_id}, dims={dimensions}, index={index_id}")
        return {
            "vector_id": vector_id,
            "dimensions": dimensions,
        }

    async def search(
        self,
        query: str,
        top_k: int = 5,
        index_id: str = "default",
    ) -> dict:
        """
        向量搜索

        Args:
            query: 搜索查询文本
            top_k: 返回结果数
            index_id: 索引标识

        Returns:
            {"results": [{"id": "...", "score": 0.95, "content": "..."}]}
        """
        embedding_model = _get_embedding_model()

        # 生成查询向量
        query_vector = embedding_model.encode(query, normalize_embeddings=True)
        dimensions = len(query_vector)

        # 获取索引
        index_data = self._get_or_create_index(index_id, dimensions)
        faiss_index = index_data["index"]
        texts = index_data["texts"]
        ids = index_data["ids"]

        if faiss_index.ntotal == 0:
            logger.info(f"Search on empty index: {index_id}")
            return {"results": []}

        # 搜索
        actual_k = min(top_k, faiss_index.ntotal)
        scores, indices = faiss_index.search(
            np.array([query_vector], dtype=np.float32), actual_k
        )

        # 构建结果
        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx >= 0 and idx < len(texts):
                results.append({
                    "id": ids[idx],
                    "score": round(float(score), 4),
                    "content": texts[idx][:500],  # 截断过长内容
                })

        logger.info(
            f"Search: index={index_id}, query_len={len(query)}, "
            f"results={len(results)}"
        )
        return {"results": results}

    def health_check(self) -> dict:
        """健康检查"""
        return {
            "status": "ok",
            "model": self.model_name,
            "dimensions": self.dimensions,
            "index_dir": self.index_dir,
            "model_loaded": _embedding_model is not None,
        }


# 全局单例
vector_service = VectorService()
