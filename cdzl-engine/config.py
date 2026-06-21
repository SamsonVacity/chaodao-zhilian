"""
cdzl-engine 配置
PlotPilot Python 引擎微服务
"""
import os

# 服务端口
PORT = int(os.getenv("ENGINE_PORT", "18006"))

# LLM 配置 (OpenAI 兼容 API)
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
LLM_DEFAULT_MODEL = os.getenv("LLM_DEFAULT_MODEL", "gpt-4o-mini")
LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "120"))  # 请求超时秒数
LLM_MAX_RETRIES = int(os.getenv("LLM_MAX_RETRIES", "3"))

# 向量模型配置
VECTOR_MODEL_NAME = os.getenv("VECTOR_MODEL_NAME", "BAAI/bge-small-zh-v1.5")
VECTOR_CACHE_DIR = os.getenv("VECTOR_CACHE_DIR", "/data/models")
VECTOR_DIMENSIONS = int(os.getenv("VECTOR_DIMENSIONS", "512"))  # bge-small-zh-v1.5 默认维度

# FAISS 索引存储路径
FAISS_INDEX_DIR = os.getenv("FAISS_INDEX_DIR", "/data/faiss_indexes")

# 日志级别
LOG_LEVEL = os.getenv("LOG_LEVEL", "info").upper()

# JWT 验证密钥（与 cdzl-backend 共享）
JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_ALGORITHM = "HS256"

# CORS 配置
_cors_origins_str = os.environ.get("CORS_ORIGINS", "")
CORS_ORIGINS = [o.strip() for o in _cors_origins_str.split(",") if o.strip()] or [
    "https://cdzl.cloud",
    "http://YOUR_HOST_IP:18000",
    "http://localhost:18000",
    "http://127.0.0.1:18000",
    "http://YOUR_HOST_IP:18005",
    "http://localhost:18005",
    "http://127.0.0.1:18005",
]
