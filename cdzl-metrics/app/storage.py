"""
PostgreSQL 持久化存储 — 保存 cloud/nas 指标历史
"""
import json
import logging

import psycopg2
import psycopg2.extras
from app.config import DB_CONFIG

logger = logging.getLogger("storage")

_conn = None


def _get_conn():
    global _conn
    if _conn is None or _conn.closed:
        try:
            _conn = psycopg2.connect(
                host=DB_CONFIG["host"],
                port=DB_CONFIG["port"],
                user=DB_CONFIG["user"],
                password=DB_CONFIG["password"],
                database=DB_CONFIG["database"],
            )
            _conn.autocommit = True
            _init_tables(_conn)
        except Exception as e:
            logger.error(f"PostgreSQL connection failed: {e}")
            raise
    return _conn


def _init_tables(conn):
    """初始化指标历史表"""
    with conn.cursor() as cur:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS metrics_history (
                id SERIAL PRIMARY KEY,
                role VARCHAR(100) NOT NULL,
                data JSONB NOT NULL,
                timestamp DOUBLE PRECISION NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            );

            CREATE INDEX IF NOT EXISTS idx_metrics_role_ts 
            ON metrics_history(role, timestamp DESC);
        """)


def store_metrics(role: str, data: dict, timestamp: float):
    """存储一次指标数据"""
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO metrics_history (role, data, timestamp) VALUES (%s, %s, %s)",
                (role, json.dumps(data), timestamp)
            )
    except Exception as e:
        logger.error(f"Failed to store metrics for {role}: {e}")


def get_latest(role: str) -> dict | None:
    """获取指定角色的最新一条数据"""
    try:
        conn = _get_conn()
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                "SELECT data, timestamp FROM metrics_history WHERE role = %s ORDER BY timestamp DESC LIMIT 1",
                (role,)
            )
            row = cur.fetchone()
        if row:
            return {"data": row["data"], "timestamp": row["timestamp"]}
    except Exception as e:
        logger.error(f"Failed to get latest metrics for {role}: {e}")
    return None


def get_history(role: str, limit: int = 60) -> list:
    """获取指定角色的历史数据（最近 N 条）"""
    try:
        conn = _get_conn()
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                "SELECT data, timestamp FROM metrics_history WHERE role = %s ORDER BY timestamp DESC LIMIT %s",
                (role, limit)
            )
            rows = cur.fetchall()
        return [{"data": r["data"], "timestamp": r["timestamp"]} for r in rows]
    except Exception as e:
        logger.error(f"Failed to get history for {role}: {e}")
    return []


def cleanup(before_ts: float):
    """清理过期数据"""
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("DELETE FROM metrics_history WHERE timestamp < %s", (before_ts,))
    except Exception as e:
        logger.error(f"Failed to cleanup: {e}")
