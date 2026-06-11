"""
SSH 终端模块 — SQLite 持久化存储
管理主机、密钥、会话记录
"""
import os
import sqlite3
import uuid
import json
import logging
from datetime import datetime

logger = logging.getLogger("ssh_db")

SSH_DB_PATH = os.getenv("SSH_DB_PATH", "/data/ssh-terminal.db")

_conn = None


def _get_conn():
    global _conn
    if _conn is None:
        os.makedirs(os.path.dirname(SSH_DB_PATH), exist_ok=True)
        _conn = sqlite3.connect(SSH_DB_PATH, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute("PRAGMA foreign_keys=ON")
        _init_tables(_conn)
    return _conn


def _init_tables(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS ssh_hosts (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            hostname TEXT NOT NULL,
            port INTEGER DEFAULT 22,
            username TEXT NOT NULL,
            group_name TEXT DEFAULT 'default',
            tags TEXT DEFAULT '[]',
            is_favorite INTEGER DEFAULT 0,
            key_id TEXT,
            auth_type TEXT DEFAULT 'password',
            password TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS ssh_keys (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            type TEXT NOT NULL,
            public_key TEXT NOT NULL,
            private_key_encrypted TEXT,
            fingerprint TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS ssh_sessions (
            id TEXT PRIMARY KEY,
            host_id TEXT NOT NULL,
            user_id TEXT,
            started_at TEXT DEFAULT (datetime('now')),
            ended_at TEXT,
            duration INTEGER DEFAULT 0,
            command_count INTEGER DEFAULT 0,
            FOREIGN KEY (host_id) REFERENCES ssh_hosts(id)
        );

        CREATE TABLE IF NOT EXISTS ssh_audit_logs (
            id TEXT PRIMARY KEY,
            host_id TEXT,
            action TEXT NOT NULL,
            target TEXT,
            detail TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );
    """)
    conn.commit()


# ========== Host CRUD ==========

def create_host(data: dict) -> dict:
    conn = _get_conn()
    host_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()
    conn.execute(
        """INSERT INTO ssh_hosts (id, name, hostname, port, username, group_name, tags,
           is_favorite, key_id, auth_type, password, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            host_id, data["name"], data["hostname"], data.get("port", 22),
            data["username"], data.get("group_name", "default"),
            json.dumps(data.get("tags", [])), 1 if data.get("is_favorite") else 0,
            data.get("key_id"), data.get("auth_type", "password"),
            data.get("password"), data.get("created_by"), now, now,
        ),
    )
    conn.commit()
    return get_host(host_id)


def get_host(host_id: str) -> dict | None:
    conn = _get_conn()
    row = conn.execute("SELECT * FROM ssh_hosts WHERE id = ?", (host_id,)).fetchone()
    return _row_to_dict(row) if row else None


def list_hosts(group: str | None = None, search: str | None = None) -> list:
    conn = _get_conn()
    query = "SELECT * FROM ssh_hosts WHERE 1=1"
    params = []
    if group:
        query += " AND group_name = ?"
        params.append(group)
    if search:
        query += " AND (name LIKE ? OR hostname LIKE ?)"
        params.extend([f"%{search}%", f"%{search}%"])
    query += " ORDER BY is_favorite DESC, name ASC"
    rows = conn.execute(query, params).fetchall()
    return [_row_to_dict(r) for r in rows]


def update_host(host_id: str, data: dict) -> dict | None:
    conn = _get_conn()
    existing = get_host(host_id)
    if not existing:
        return None
    fields = []
    values = []
    for key in ("name", "hostname", "port", "username", "group_name", "tags",
                "is_favorite", "key_id", "auth_type", "password"):
        if key in data:
            fields.append(f"{key} = ?")
            if key == "tags":
                values.append(json.dumps(data[key]))
            elif key == "is_favorite":
                values.append(1 if data[key] else 0)
            else:
                values.append(data[key])
    if not fields:
        return existing
    fields.append("updated_at = ?")
    values.append(datetime.utcnow().isoformat())
    values.append(host_id)
    conn.execute(f"UPDATE ssh_hosts SET {', '.join(fields)} WHERE id = ?", values)
    conn.commit()
    return get_host(host_id)


def delete_host(host_id: str) -> bool:
    conn = _get_conn()
    cursor = conn.execute("DELETE FROM ssh_hosts WHERE id = ?", (host_id,))
    conn.commit()
    return cursor.rowcount > 0


# ========== Key CRUD ==========

def create_key(data: dict) -> dict:
    conn = _get_conn()
    key_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()
    conn.execute(
        """INSERT INTO ssh_keys (id, name, type, public_key, private_key_encrypted,
           fingerprint, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            key_id, data["name"], data["type"], data["public_key"],
            data.get("private_key_encrypted"), data.get("fingerprint"),
            data.get("created_by"), now,
        ),
    )
    conn.commit()
    return get_key(key_id)


def get_key(key_id: str) -> dict | None:
    conn = _get_conn()
    row = conn.execute("SELECT * FROM ssh_keys WHERE id = ?", (key_id,)).fetchone()
    return _row_to_dict(row) if row else None


def list_keys() -> list:
    conn = _get_conn()
    rows = conn.execute("SELECT * FROM ssh_keys ORDER BY created_at DESC").fetchall()
    return [_row_to_dict(r) for r in rows]


def delete_key(key_id: str) -> bool:
    conn = _get_conn()
    cursor = conn.execute("DELETE FROM ssh_keys WHERE id = ?", (key_id,))
    conn.commit()
    return cursor.rowcount > 0


# ========== Session ==========

def create_session(host_id: str, user_id: str | None = None) -> str:
    conn = _get_conn()
    session_id = str(uuid.uuid4())
    conn.execute(
        "INSERT INTO ssh_sessions (id, host_id, user_id) VALUES (?, ?, ?)",
        (session_id, host_id, user_id),
    )
    conn.commit()
    return session_id


def end_session(session_id: str, command_count: int = 0):
    conn = _get_conn()
    now = datetime.utcnow().isoformat()
    row = conn.execute(
        "SELECT started_at FROM ssh_sessions WHERE id = ?", (session_id,)
    ).fetchone()
    if row:
        started = datetime.fromisoformat(row["started_at"])
        duration = int((datetime.utcnow() - started).total_seconds())
        conn.execute(
            "UPDATE ssh_sessions SET ended_at = ?, duration = ?, command_count = ? WHERE id = ?",
            (now, duration, command_count, session_id),
        )
        conn.commit()


def _row_to_dict(row) -> dict:
    d = dict(row)
    if "tags" in d and d["tags"]:
        try:
            d["tags"] = json.loads(d["tags"])
        except (json.JSONDecodeError, TypeError):
            d["tags"] = []
    if "is_favorite" in d:
        d["is_favorite"] = bool(d["is_favorite"])
    return d


# ========== Audit Log ==========

def log_audit(host_id: str | None, action: str, target: str | None = None, detail: str | None = None):
    conn = _get_conn()
    log_id = str(uuid.uuid4())
    conn.execute(
        """INSERT INTO ssh_audit_logs (id, host_id, action, target, detail, created_at)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (log_id, host_id, action, target, detail, datetime.utcnow().isoformat()),
    )
    conn.commit()


def list_audit_logs(host_id: str | None = None, limit: int = 100) -> list:
    conn = _get_conn()
    if host_id:
        rows = conn.execute(
            "SELECT * FROM ssh_audit_logs WHERE host_id = ? ORDER BY created_at DESC LIMIT ?",
            (host_id, limit),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM ssh_audit_logs ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [_row_to_dict(r) for r in rows]
