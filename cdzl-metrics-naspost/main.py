"""
cdzl-metrics-post — 轻量级指标采集 + 推送端
部署在云服务器 / NAS 上，定时 POST 指标到中心 cdzl-metrics

环境变量：
  ROLE           — cloud 或 nas（默认 cloud）
  CENTRAL_URL    — 中心 cdzl-metrics 地址（默认 http://localhost:18004）
  INTERVAL       — 采集间隔秒数（默认 10）
  HOST_NAME      — 主机标识名（默认 hostname）
  DISK_PATH      — 磁盘监控路径（默认 /）
  DOCKER_ENABLED — 是否采集 Docker 容器信息（默认 true）
  DB_ENABLED     — 是否探测数据库（仅 nas 角色，默认 false）
  PG_HOST/PORT/USER/PASSWORD — PostgreSQL 连接信息
  MYSQL_HOST/PORT/USER/PASSWORD — MySQL 连接信息
  REDIS_HOST/PORT/PASSWORD — Redis 连接信息
"""

import os
import sys
import time
import socket
import logging
import requests
import psutil

# ─── 配置 ────────────────────────────────────────────────────────────

ROLE = os.getenv("ROLE", "cloud").lower()
CENTRAL_URL = os.getenv("CENTRAL_URL", "http://localhost:18004").rstrip("/")
INTERVAL = int(os.getenv("INTERVAL", "10"))
HOST_NAME = os.getenv("HOST_NAME", socket.gethostname())
DISK_PATH = os.getenv("DISK_PATH", "/")
DOCKER_ENABLED = os.getenv("DOCKER_ENABLED", "true").lower() in ("true", "1", "yes")
DB_ENABLED = os.getenv("DB_ENABLED", "false").lower() in ("true", "1", "yes")
PROCESS_ENABLED = os.getenv("PROCESS_ENABLED", "false").lower() in ("true", "1", "yes")
PROCESS_KEYWORDS = os.getenv("PROCESS_KEYWORDS", "cdzl,superlink,node,python,uvicorn,nest,nginx").split(",")
API_KEY = os.getenv("METRICS_API_KEY", "")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("metrics-post")

# ─── 系统指标采集 ──────────────────────────────────────────────────

_prev_net = {"ts": 0, "sent": 0, "recv": 0}


def collect_cpu():
    usage = psutil.cpu_percent(interval=0.1)
    load = os.getloadavg() if hasattr(os, "getloadavg") else (0, 0, 0)
    return {
        "usage": round(usage, 1),
        "load1": round(load[0], 2),
        "load5": round(load[1], 2),
        "load15": round(load[2], 2),
        "cores": psutil.cpu_count(logical=True),
    }


def collect_memory():
    m = psutil.virtual_memory()
    return {
        "total": m.total,
        "used": m.used,
        "percent": round(m.percent, 1),
    }


def collect_disk():
    d = psutil.disk_usage(DISK_PATH)
    return {
        "total": d.total,
        "used": d.used,
        "percent": round(d.percent, 1),
    }


def collect_network():
    global _prev_net
    c = psutil.net_io_counters()
    now = time.time()
    dt = now - _prev_net["ts"] if _prev_net["ts"] else 1
    up = (c.bytes_sent - _prev_net["sent"]) / dt if dt > 0 else 0
    down = (c.bytes_recv - _prev_net["recv"]) / dt if dt > 0 else 0
    _prev_net = {"ts": now, "sent": c.bytes_sent, "recv": c.bytes_recv}
    return {
        "bytes_sent": c.bytes_sent,
        "bytes_recv": c.bytes_recv,
        "up_speed": int(up),
        "down_speed": int(down),
    }


# ─── Docker 容器采集 ────────────────────────────────────────────────

def collect_docker():
    if not DOCKER_ENABLED:
        return {}
    try:
        import subprocess, json
        r = subprocess.run(
            ["docker", "ps", "--format", '{"name":"{{.Names}}","status":"{{.Status}}","image":"{{.Image}}","ports":"{{.Ports}}"}'],
            capture_output=True, text=True, timeout=5,
        )
        if r.returncode != 0:
            return {"error": "docker ps failed"}
        containers = []
        for line in r.stdout.strip().split("\n"):
            if line.strip():
                containers.append(json.loads(line))
        return {"count": len(containers), "containers": containers}
    except FileNotFoundError:
        return {"error": "docker not installed"}
    except Exception as e:
        return {"error": str(e)}


# ─── 数据库探测（NAS 角色） ────────────────────────────────────────

def probe_pg(host, port, user, password):
    try:
        import psycopg2
        conn = psycopg2.connect(host=host, port=port, user=user, password=password, dbname="superlink", connect_timeout=3)
        cur = conn.cursor()
        cur.execute("SELECT count(*) FROM pg_stat_activity")
        conns = cur.fetchone()[0]
        cur.execute("SELECT pg_database_size('superlink')")
        size = cur.fetchone()[0]
        conn.close()
        return {"type": "postgresql", "status": "online", "connections": conns, "size_bytes": size}
    except Exception as e:
        return {"type": "postgresql", "status": "error", "error": str(e)}


def probe_mysql(host, port, user, password):
    try:
        import pymysql
        conn = pymysql.connect(host=host, port=int(port), user=user, password=password, connect_timeout=3)
        cur = conn.cursor()
        cur.execute("SHOW STATUS WHERE Variable_name='Threads_connected'")
        conns = int(cur.fetchone()[1])
        conn.close()
        return {"type": "mysql", "status": "online", "connections": conns}
    except Exception as e:
        return {"type": "mysql", "status": "error", "error": str(e)}


def probe_redis(host, port, password):
    try:
        import redis
        r = redis.Redis(host=host, port=int(port), password=password or None, socket_timeout=3)
        info = r.info()
        return {"type": "redis", "status": "online", "keys": info.get("db0", {}).get("keys", 0), "memory_used": info.get("used_memory", 0)}
    except Exception as e:
        return {"type": "redis", "status": "error", "error": str(e)}


def collect_databases():
    if not DB_ENABLED:
        return []
    results = []
    pg_host = os.getenv("PG_HOST")
    if pg_host:
        results.append(probe_pg(pg_host, os.getenv("PG_PORT", "5432"), os.getenv("PG_USER", "superlink"), os.getenv("PG_PASSWORD", "")))
    mysql_host = os.getenv("MYSQL_HOST")
    if mysql_host:
        results.append(probe_mysql(mysql_host, os.getenv("MYSQL_PORT", "3306"), os.getenv("MYSQL_USER", "monitor"), os.getenv("MYSQL_PASSWORD", "")))
    redis_host = os.getenv("REDIS_HOST")
    if redis_host:
        results.append(probe_redis(redis_host, os.getenv("REDIS_PORT", "6379"), os.getenv("REDIS_PASSWORD", "")))
    return results


# ─── 推送 ─────────────────────────────────────────────────────────

def push():
    payload = {
        "role": ROLE,
        "source": "cdzl-metrics-post",
        "host": HOST_NAME,
        "timestamp": time.time(),
        "cpu": collect_cpu(),
        "memory": collect_memory(),
        "disk": collect_disk(),
        "network": collect_network(),
        "docker": collect_docker(),
        "databases": collect_databases(),
        "processes": collect_processes(),
        "services": collect_services(),
    }
    headers = {"Content-Type": "application/json"}
    if API_KEY:
        headers["X-API-Key"] = API_KEY
    try:
        r = requests.post(f"{CENTRAL_URL}/v1/ingest", json=payload, headers=headers, timeout=5)
        if r.status_code == 200:
            log.info(f"✓ pushed ({ROLE}) — cpu={payload['cpu']['usage']}% mem={payload['memory']['percent']}%")
        else:
            log.warning(f"✗ push failed: {r.status_code} {r.text[:100]}")
    except Exception as e:
        log.error(f"✗ push error: {e}")


# ─── 进程采集（云服务器） ────────────────────────────────────────

def collect_processes():
    if not PROCESS_ENABLED:
        return {}
    try:
        import subprocess, json
        r = subprocess.run(
            ["ps", "aux"],
            capture_output=True, text=True, timeout=5,
        )
        if r.returncode != 0:
            return {"error": "ps failed"}
        lines = r.stdout.strip().split("\n")
        procs = []
        for line in lines[1:]:  # skip header
            parts = line.split(None, 10)
            if len(parts) < 11:
                continue
            cmd = parts[10]
            # 过滤：只保留包含关键词的进程
            if any(kw.lower() in cmd.lower() for kw in PROCESS_KEYWORDS):
                procs.append({
                    "user": parts[0],
                    "pid": int(parts[1]),
                    "cpu": float(parts[2]),
                    "mem": float(parts[3]),
                    "command": cmd[:200],
                })
        return {"count": len(procs), "processes": procs[:50]}
    except Exception as e:
        return {"error": str(e)}


def collect_services():
    """采集 systemd 服务状态"""
    if not PROCESS_ENABLED:
        return {}
    try:
        import subprocess
        r = subprocess.run(
            ["systemctl", "list-units", "--type=service", "--state=running", "--no-pager", "--no-legend"],
            capture_output=True, text=True, timeout=5,
        )
        if r.returncode != 0:
            return {"error": "systemctl failed"}
        services = []
        for line in r.stdout.strip().split("\n"):
            parts = line.split(None, 4)
            if len(parts) >= 4:
                name = parts[0].replace(".service", "")
                if any(kw.lower() in name.lower() for kw in PROCESS_KEYWORDS):
                    services.append({
                        "name": name,
                        "load": parts[1],
                        "active": parts[2],
                        "sub": parts[3],
                    })
        return {"count": len(services), "services": services}
    except Exception as e:
        return {"error": str(e)}


# ─── 主循环 ────────────────────────────────────────────────────────

def main():
    log.info(f"cdzl-metrics-post starting — role={ROLE} central={CENTRAL_URL} interval={INTERVAL}s host={HOST_NAME}")
    log.info(f"  docker={DOCKER_ENABLED} db={DB_ENABLED} disk={DISK_PATH}")

    # 预热 CPU 采样
    psutil.cpu_percent(interval=0.1)

    while True:
        push()
        time.sleep(INTERVAL)


if __name__ == "__main__":
    main()
