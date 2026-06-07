"""
数据库连接探测器
"""
import socket
import time


def _check_port(host, port, timeout=3):
    """TCP 端口连通性检测"""
    if not host:
        return False, "Host not configured"
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(timeout)
        result = sock.connect_ex((host, port))
        sock.close()
        return result == 0, "Connected" if result == 0 else f"Connection refused (port {port})"
    except socket.timeout:
        return False, "Connection timeout"
    except Exception as e:
        return False, str(e)


def _check_postgresql(host, port, user, password):
    if not host:
        return {"status": "unconfigured", "error": "Host not set"}
    ok, msg = _check_port(host, port)
    if not ok:
        return {"status": "disconnected", "error": msg}
    if not password:
        return {"status": "connected", "connections": "N/A"}
    try:
        import psycopg2
        conn = psycopg2.connect(host=host, port=port, user=user, password=password,
                                connect_timeout=3, database="postgres")
        cur = conn.cursor()
        cur.execute("SELECT count(*) FROM pg_stat_activity WHERE datname IS NOT NULL")
        count = cur.fetchone()[0]
        cur.execute("SELECT datname FROM pg_database WHERE datistemplate = false")
        dbs = [r[0] for r in cur.fetchall()]
        cur.close()
        conn.close()
        return {"status": "connected", "connections": count, "dbs": dbs}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)}


def _check_mysql(host, port, user, password):
    if not host:
        return {"status": "unconfigured", "error": "Host not set"}
    ok, msg = _check_port(host, port)
    if not ok:
        return {"status": "disconnected", "error": msg}
    if not password:
        return {"status": "connected", "connections": "N/A"}
    try:
        import pymysql
        conn = pymysql.connect(host=host, port=port, user=user, password=password,
                               connect_timeout=3)
        cur = conn.cursor()
        cur.execute("SHOW STATUS WHERE Variable_name = 'Threads_connected'")
        count = int(cur.fetchone()[1])
        cur.execute("SHOW DATABASES")
        dbs = [r[0] for r in cur.fetchall() if r[0] not in ('information_schema', 'performance_schema', 'mysql', 'sys')]
        cur.close()
        conn.close()
        return {"status": "connected", "connections": count, "dbs": dbs}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)}


def _check_redis(host, port, password):
    if not host:
        return {"status": "unconfigured", "error": "Host not set"}
    ok, msg = _check_port(host, port)
    if not ok:
        return {"status": "disconnected", "error": msg}
    try:
        import redis
        r = redis.Redis(host=host, port=port, password=password or None,
                        socket_timeout=3, decode_responses=True)
        info = r.info("clients")
        return {"status": "connected", "connections": info.get("connected_clients", "N/A")}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)}


def _check_mongodb(host, port, user, password):
    if not host:
        return {"status": "unconfigured", "error": "Host not set"}
    ok, msg = _check_port(host, port)
    if not ok:
        return {"status": "disconnected", "error": msg}
    try:
        from pymongo import MongoClient
        uri = f"mongodb://{user}:{password}@{host}:{port}" if user else f"mongodb://{host}:{port}"
        client = MongoClient(uri, serverSelectionTimeoutMS=3000)
        info = client.admin.command("serverStatus")
        dbs = client.list_database_names()
        client.close()
        return {"status": "connected", "connections": info.get("connections", {}).get("current", "N/A"), "dbs": dbs}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)}


def probe_databases(config_list):
    results = []
    for cfg in config_list:
        db_type = cfg.get("type", "").lower()
        host = cfg.get("host", "")
        port = cfg.get("port", 0)
        user = cfg.get("user", "")
        password = cfg.get("password", "")

        if db_type == "postgresql":
            info = _check_postgresql(host, port, user, password)
        elif db_type == "mysql":
            info = _check_mysql(host, port, user, password)
        elif db_type == "redis":
            info = _check_redis(host, port, password)
        elif db_type == "mongodb":
            info = _check_mongodb(host, port, user, password)
        else:
            info = {"status": "unknown", "error": f"Unsupported type: {db_type}"}

        results.append({
            "type": db_type,
            "host": host,
            "port": port,
            **info,
        })
    return results
