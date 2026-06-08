"""
SQLite 持久化存储 — 保存 cloud/nas 指标历史
"""
import os
import time
import sqlite3
import json
import logging

logger = logging.getLogger("storage")

DB_PATH = os.getenv("METRICS_DB_PATH", "/data/cdzl-metrics.db")

_conn = None


def _get_conn():
    global _conn
    if _conn is None:
        os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False)
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute("""
            CREATE TABLE IF NOT EXISTS metrics_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                role TEXT NOT NULL,
                data TEXT NOT NULL,
                timestamp REAL NOT NULL,
                created_at REAL DEFAULT (strftime('%s','now'))
            )
        """)
        _conn.execute("CREATE INDEX IF NOT EXISTS idx_metrics_role_ts ON metrics_history(role, timestamp DESC)")
        _conn.commit()
    return _conn


def store_metrics(role: str, data: dict, timestamp: float):
    """存储一次指标数据"""
    try:
        conn = _get_conn()
        conn.execute(
            "INSERT INTO metrics_history (role, data, timestamp) VALUES (?, ?, ?)",
            (role, json.dumps(data), timestamp)
        )
        conn.commit()
    except Exception as e:
        logger.error(f"Failed to store metrics for {role}: {e}")


def get_latest(role: str) -> dict | None:
    """获取指定角色的最新一条数据"""
    try:
        conn = _get_conn()
        row = conn.execute(
            "SELECT data, timestamp FROM metrics_history WHERE role = ? ORDER BY timestamp DESC LIMIT 1",
            (role,)
        ).fetchone()
        if row:
            return {"data": json.loads(row[0]), "timestamp": row[1]}
    except Exception as e:
        logger.error(f"Failed to get latest metrics for {role}: {e}")
    return None


def get_history(role: str, limit: int = 60) -> list:
    """获取指定角色的历史数据（最近 N 条）"""
    try:
        conn = _get_conn()
        rows = conn.execute(
            "SELECT data, timestamp FROM metrics_history WHERE role = ? ORDER BY timestamp DESC LIMIT ?",
            (role, limit)
        ).fetchall()
        return [{"data": json.loads(r[0]), "timestamp": r[1]} for r in rows]
    except Exception as e:
        logger.error(f"Failed to get history for {role}: {e}")
    return []


def cleanup(before_ts: float):
    """清理过期数据"""
    try:
        conn = _get_conn()
        conn.execute("DELETE FROM metrics_history WHERE timestamp < ?", (before_ts,))
        conn.commit()
    except Exception as e:
        logger.error(f"Failed to cleanup: {e}")
