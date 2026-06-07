"""
cdzl-metrics 配置
"""
import os

# 服务端口
PORT = int(os.getenv("METRICS_PORT", "9100"))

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
