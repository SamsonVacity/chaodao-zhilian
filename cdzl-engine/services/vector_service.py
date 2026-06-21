"""
向量嵌入/搜索服务
使用 sentence-transformers 本地模型做嵌入，faiss 做向量索引
"""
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
_faiss_indexes: dict = {}  # indexId -> {"index": faiss.Index, "texts": list}
_faiss = None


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
    """向量嵌入与搜索服务"""

    def __init__(self):
        self.model_name = VECTOR_MODEL_NAME
        self.dimensions = VECTOR_DIMENSIONS
        self.index_dir = FAISS_INDEX_DIR
        os.makedirs(self.index_dir, exist_ok=True)

    def _get_or_create_index(self, index_id: str, dimensions: int):
        """获取或创建 FAISS 索引"""
        global _faiss_indexes
        faiss = _get_faiss()

        if index_id not in _faiss_indexes:
            # 使用内积相似度（需配合归一化向量）
            index = faiss.IndexFlatIP(dimensions)
            _faiss_indexes[index_id] = {
                "index": index,
                "texts": [],
                "ids": [],
            }
            logger.info(f"Created FAISS index: {index_id} (dim={dimensions})")

        return _faiss_indexes[index_id]

    async def embed(self, content: str, model: Optional[str] = None) -> dict:
        """
        将文本转换为向量并存储

        Args:
            content: 待向量化的文本
            model: 嵌入模型名称

        Returns:
            {"vector_id": "...", "dimensions": 768}
        """
        model = model or self.model_name
        embedding_model = _get_embedding_model()

        # 生成嵌入向量
        logger.info(f"Embedding text: len={len(content)}, model={model}")
        vector = embedding_model.encode(content, normalize_embeddings=True)
        dimensions = len(vector)

        # 生成唯一 ID
        vector_id = f"v_{uuid.uuid4().hex[:12]}"

        # 存入默认索引
        index_data = self._get_or_create_index("default", dimensions)
        index_data["index"].add(np.array([vector], dtype=np.float32))
        index_data["texts"].append(content)
        index_data["ids"].append(vector_id)

        logger.info(f"Embedded: vector_id={vector_id}, dims={dimensions}")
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
