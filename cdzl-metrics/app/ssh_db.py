"""
SSH 终端模块 — PostgreSQL 持久化存储
管理主机、密钥、会话记录
"""
import os
import uuid
import json
import logging
from datetime import datetime

import psycopg2
import psycopg2.extras
from cryptography.fernet import Fernet
from app.config import ENCRYPTION_KEY, DB_CONFIG

logger = logging.getLogger("ssh_db")

_fernet = Fernet(ENCRYPTION_KEY.encode() if isinstance(ENCRYPTION_KEY, str) else ENCRYPTION_KEY)


def _encrypt(plain: str) -> str:
    """加密字符串"""
    return _fernet.encrypt(plain.encode()).decode()


def _decrypt(cipher: str) -> str:
    """解密字符串"""
    return _fernet.decrypt(cipher.encode()).decode()


def _is_encrypted(value: str) -> bool:
    """判断字符串是否已加密（Fernet token 以 gAAAAA 开头）"""
    return isinstance(value, str) and value.startswith("gAAAAA")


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
    """初始化 SSH 终端相关表"""
    with conn.cursor() as cur:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS ssh_hosts (
                id VARCHAR(36) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                hostname VARCHAR(255) NOT NULL,
                port INTEGER DEFAULT 22,
                username VARCHAR(255) NOT NULL,
                group_name VARCHAR(100) DEFAULT 'default',
                tags JSONB DEFAULT '[]',
                is_favorite BOOLEAN DEFAULT FALSE,
                key_id VARCHAR(36),
                auth_type VARCHAR(50) DEFAULT 'password',
                password TEXT,
                created_by VARCHAR(36),
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS ssh_keys (
                id VARCHAR(36) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                type VARCHAR(50) NOT NULL,
                public_key TEXT NOT NULL,
                private_key_encrypted TEXT,
                fingerprint VARCHAR(255),
                created_by VARCHAR(36),
                created_at TIMESTAMP DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS ssh_sessions (
                id VARCHAR(36) PRIMARY KEY,
                host_id VARCHAR(36) NOT NULL REFERENCES ssh_hosts(id),
                user_id VARCHAR(36),
                started_at TIMESTAMP DEFAULT NOW(),
                ended_at TIMESTAMP,
                duration INTEGER DEFAULT 0,
                command_count INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS ssh_audit_logs (
                id VARCHAR(36) PRIMARY KEY,
                host_id VARCHAR(36),
                action VARCHAR(100) NOT NULL,
                target TEXT,
                detail TEXT,
                created_at TIMESTAMP DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS ssh_known_hosts (
                id VARCHAR(36) PRIMARY KEY,
                hostname VARCHAR(255) NOT NULL,
                port INTEGER DEFAULT 22,
                key_type VARCHAR(50) NOT NULL,
                key_data TEXT NOT NULL,
                fingerprint VARCHAR(255),
                first_seen TIMESTAMP DEFAULT NOW(),
                last_seen TIMESTAMP DEFAULT NOW(),
                UNIQUE(hostname, port, key_data)
            );
        """)


# ========== Host CRUD ==========

def create_host(data: dict) -> dict:
    conn = _get_conn()
    host_id = str(uuid.uuid4())
    now = datetime.utcnow()
    password = data.get("password")
    if password and not _is_encrypted(password):
        password = _encrypt(password)
    tags = json.dumps(data.get("tags", []))
    is_favorite = data.get("is_favorite", False)

    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO ssh_hosts (id, name, hostname, port, username, group_name, tags,
               is_favorite, key_id, auth_type, password, created_by, created_at, updated_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                host_id, data["name"], data["hostname"], data.get("port", 22),
                data["username"], data.get("group_name", "default"),
                tags, is_favorite,
                data.get("key_id"), data.get("auth_type", "password"),
                password, data.get("created_by"), now, now,
            ),
        )
    return get_host(host_id)


def get_host(host_id: str) -> dict | None:
    conn = _get_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT * FROM ssh_hosts WHERE id = %s", (host_id,))
        row = cur.fetchone()
    return _row_to_dict(row) if row else None


def list_hosts(group: str | None = None, search: str | None = None) -> list:
    conn = _get_conn()
    query = "SELECT * FROM ssh_hosts WHERE 1=1"
    params = []
    if group:
        query += " AND group_name = %s"
        params.append(group)
    if search:
        query += " AND (name ILIKE %s OR hostname ILIKE %s)"
        params.extend([f"%{search}%", f"%{search}%"])
    query += " ORDER BY is_favorite DESC, name ASC"

    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(query, params)
        rows = cur.fetchall()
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
            fields.append(f"{key} = %s")
            if key == "tags":
                values.append(json.dumps(data[key]))
            elif key == "is_favorite":
                values.append(data[key])
            elif key == "password":
                val = data[key]
                if val and not _is_encrypted(val):
                    val = _encrypt(val)
                values.append(val)
            else:
                values.append(data[key])
    if not fields:
        return existing
    fields.append("updated_at = %s")
    values.append(datetime.utcnow())
    values.append(host_id)

    with conn.cursor() as cur:
        cur.execute(f"UPDATE ssh_hosts SET {', '.join(fields)} WHERE id = %s", values)
    return get_host(host_id)


def delete_host(host_id: str) -> bool:
    conn = _get_conn()
    with conn.cursor() as cur:
        cur.execute("DELETE FROM ssh_hosts WHERE id = %s", (host_id,))
        return cur.rowcount > 0


# ========== Key CRUD ==========

def create_key(data: dict) -> dict:
    conn = _get_conn()
    key_id = str(uuid.uuid4())
    now = datetime.utcnow()
    private_key = data.get("private_key_encrypted")
    if private_key and not _is_encrypted(private_key):
        private_key = _encrypt(private_key)

    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO ssh_keys (id, name, type, public_key, private_key_encrypted,
               fingerprint, created_by, created_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                key_id, data["name"], data["type"], data["public_key"],
                private_key, data.get("fingerprint"),
                data.get("created_by"), now,
            ),
        )
    return get_key(key_id)


def get_key(key_id: str) -> dict | None:
    conn = _get_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT * FROM ssh_keys WHERE id = %s", (key_id,))
        row = cur.fetchone()
    return _row_to_dict(row) if row else None


def list_keys() -> list:
    conn = _get_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("SELECT * FROM ssh_keys ORDER BY created_at DESC")
        rows = cur.fetchall()
    return [_row_to_dict(r) for r in rows]


def delete_key(key_id: str) -> bool:
    conn = _get_conn()
    with conn.cursor() as cur:
        cur.execute("DELETE FROM ssh_keys WHERE id = %s", (key_id,))
        return cur.rowcount > 0


# ========== Session ==========

def create_session(host_id: str, user_id: str | None = None) -> str:
    conn = _get_conn()
    session_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO ssh_sessions (id, host_id, user_id) VALUES (%s, %s, %s)",
            (session_id, host_id, user_id),
        )
    return session_id


def end_session(session_id: str, command_count: int = 0):
    conn = _get_conn()
    now = datetime.utcnow()
    with conn.cursor() as cur:
        cur.execute(
            "SELECT started_at FROM ssh_sessions WHERE id = %s", (session_id,)
        )
        row = cur.fetchone()
        if row:
            started = row[0]
            duration = int((datetime.utcnow() - started).total_seconds())
            cur.execute(
                "UPDATE ssh_sessions SET ended_at = %s, duration = %s, command_count = %s WHERE id = %s",
                (now, duration, command_count, session_id),
            )


def _row_to_dict(row) -> dict:
    if row is None:
        return None
    d = dict(row)
    if "tags" in d and d["tags"]:
        if isinstance(d["tags"], str):
            try:
                d["tags"] = json.loads(d["tags"])
            except (json.JSONDecodeError, TypeError):
                d["tags"] = []
        # PostgreSQL JSONB already returns dict/list, no need to parse
    if "is_favorite" in d:
        d["is_favorite"] = bool(d["is_favorite"])
    # 解密密码（不返回给外部调用者）
    if "password" in d and d["password"] and _is_encrypted(d["password"]):
        try:
            d["password"] = _decrypt(d["password"])
        except Exception:
            # 解密失败（密钥变更等），清除密码，用户需重新设置
            d["password"] = None
    return d


# ========== Audit Log ==========

def log_audit(host_id: str | None, action: str, target: str | None = None, detail: str | None = None):
    conn = _get_conn()
    log_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO ssh_audit_logs (id, host_id, action, target, detail, created_at)
               VALUES (%s, %s, %s, %s, %s, %s)""",
            (log_id, host_id, action, target, detail, datetime.utcnow()),
        )


def list_audit_logs(host_id: str | None = None, limit: int = 100) -> list:
    conn = _get_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if host_id:
            cur.execute(
                "SELECT * FROM ssh_audit_logs WHERE host_id = %s ORDER BY created_at DESC LIMIT %s",
                (host_id, limit),
            )
        else:
            cur.execute(
                "SELECT * FROM ssh_audit_logs ORDER BY created_at DESC LIMIT %s",
                (limit,),
            )
        rows = cur.fetchall()
    return [_row_to_dict(r) for r in rows]


# ========== Known Hosts ==========

def add_known_host(hostname: str, port: int, key_type: str, key_data: str, fingerprint: str) -> dict:
    """添加或更新已知主机密钥"""
    conn = _get_conn()
    now = datetime.utcnow()
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO ssh_known_hosts (id, hostname, port, key_type, key_data, fingerprint, first_seen, last_seen)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
               ON CONFLICT(hostname, port, key_data) DO UPDATE SET last_seen = %s""",
            (str(uuid.uuid4()), hostname, port, key_type, key_data, fingerprint, now, now, now),
        )


def get_known_host(hostname: str, port: int) -> list:
    """获取指定主机的所有已知密钥"""
    conn = _get_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            "SELECT * FROM ssh_known_hosts WHERE hostname = %s AND port = %s",
            (hostname, port),
        )
        rows = cur.fetchall()
    return [dict(r) for r in rows]


def remove_known_host(hostname: str, port: int, key_data: str | None = None) -> bool:
    """删除已知主机密钥"""
    conn = _get_conn()
    with conn.cursor() as cur:
        if key_data:
            cur.execute(
                "DELETE FROM ssh_known_hosts WHERE hostname = %s AND port = %s AND key_data = %s",
                (hostname, port, key_data),
            )
        else:
            cur.execute(
                "DELETE FROM ssh_known_hosts WHERE hostname = %s AND port = %s",
                (hostname, port),
            )
        return cur.rowcount > 0


def list_known_hosts(hostname: str | None = None) -> list:
    """获取已知主机列表"""
    conn = _get_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        if hostname:
            cur.execute(
                "SELECT * FROM ssh_known_hosts WHERE hostname = %s ORDER BY last_seen DESC",
                (hostname,),
            )
        else:
            cur.execute("SELECT * FROM ssh_known_hosts ORDER BY last_seen DESC")
        rows = cur.fetchall()
    return [dict(r) for r in rows]
