"""
cdzl-metrics 配置
"""
import os
import base64
from cryptography.fernet import Fernet

# 服务端口
PORT = int(os.getenv("METRICS_PORT", "9100"))


def _load_or_create_key(env_var: str, key_file: str) -> str:
    """从环境变量或文件加载密钥，不存在则自动生成"""
    key = os.getenv(env_var)
    if key:
        return key
    if os.getenv("NODE_ENV", "development") == "production":
        raise RuntimeError(f"{env_var} environment variable is required in production")
    if os.path.exists(key_file):
        with open(key_file, "r") as f:
            return f.read().strip()
    # 自动生成 32 字节密钥并保存
    key = base64.urlsafe_b64encode(os.urandom(32)).decode()
    os.makedirs(os.path.dirname(key_file) or ".", exist_ok=True)
    with open(key_file, "w") as f:
        f.write(key)
    return key


# 密码加密密钥（Fernet 要求 32 字节 URL-safe base64）
ENCRYPTION_KEY = _load_or_create_key("ENCRYPTION_KEY", "/data/.encryption_key")

# JWT 验证密钥（与 cdzl-backend 共享）
JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET environment variable is required")
JWT_ALGORITHM = "HS256"

# PostgreSQL 数据库配置（与 cdzl-backend 共享同一个 superlink 数据库）
DB_CONFIG = {
    "host": os.getenv("DB_HOST", "127.0.0.1"),
    "port": int(os.getenv("DB_PORT", "5433")),
    "user": os.getenv("DB_USERNAME", "superlink"),
    "password": os.getenv("DB_PASSWORD", ""),
    "database": os.getenv("DB_DATABASE", "superlink"),
}

# 采集间隔（秒）
COLLECT_INTERVAL = int(os.getenv("COLLECT_INTERVAL", "5"))

# Sparkline 保留点数
HISTORY_POINTS = int(os.getenv("HISTORY_POINTS", "30"))

# NAS 数据库配置（从环境变量读取）
NAS_CONFIG = {
    "databases": [
        {
            "type": "postgresql",
            "host": os.getenv("NAS_PG_HOST", ""),
            "port": int(os.getenv("NAS_PG_PORT", "5432")),
            "user": os.getenv("NAS_PG_USER", "monitor"),
            "password": os.getenv("NAS_PG_PASSWORD", ""),
        },
        {
            "type": "mysql",
            "host": os.getenv("NAS_MYSQL_HOST", ""),
            "port": int(os.getenv("NAS_MYSQL_PORT", "3306")),
            "user": os.getenv("NAS_MYSQL_USER", "monitor"),
            "password": os.getenv("NAS_MYSQL_PASSWORD", ""),
        },
        {
            "type": "redis",
            "host": os.getenv("NAS_REDIS_HOST", ""),
            "port": int(os.getenv("NAS_REDIS_PORT", "6379")),
            "password": os.getenv("NAS_REDIS_PASSWORD", ""),
        },
        {
            "type": "mongodb",
            "host": os.getenv("NAS_MONGO_HOST", ""),
            "port": int(os.getenv("NAS_MONGO_PORT", "27017")),
            "user": os.getenv("NAS_MONGO_USER", ""),
            "password": os.getenv("NAS_MONGO_PASSWORD", ""),
        },
    ],
    "storage": {
        "total": int(os.getenv("NAS_STORAGE_TOTAL", "8589934592000")),
        "used": int(os.getenv("NAS_STORAGE_USED", "2254857809792")),
    },
}
