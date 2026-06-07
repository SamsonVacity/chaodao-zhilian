#!/usr/bin/env python3
"""
cdzl-metricspost — 指标采集 & 推送脚本
可部署在云服务器或 NAS 上，定时采集系统指标并 POST 到 cdzl-metrics

用法:
  python3 metricspost.py                                    # 云服务器模式
  ROLE=nas METRICS_URL=http://localhost:18004 python3 metricspost.py  # NAS 模式

环境变量:
  METRICS_URL    — cdzl-metrics 服务地址（默认 http://localhost:18004）
  PUSH_INTERVAL  — 推送间隔秒数（默认 5）
  SOURCE_NAME    — 来源标识（默认 cdzl-metricspost）
  HOST_NAME      — 主机名（默认自动获取）
  ROLE           — 角色：cloud（默认）或 nas
  DB_CONFIG      — NAS 模式下的数据库配置 JSON，见下方示例
"""

import os
import sys
import time
import json
import socket
import urllib.request
import urllib.error

# ── 配置 ──────────────────────────────────────────────
METRICS_URL = os.getenv("METRICS_URL", "http://localhost:18004")
PUSH_INTERVAL = int(os.getenv("PUSH_INTERVAL", "5"))
SOURCE_NAME = os.getenv("SOURCE_NAME", "cdzl-metricspost")
HOST_NAME = os.getenv("HOST_NAME", socket.gethostname())
ROLE = os.getenv("ROLE", "cloud")

INGEST_URL = f"{METRICS_URL}/v1/ingest"

# 数据库配置（NAS 模式）
# 示例 DB_CONFIG='[{"type":"postgresql","host":"192.168.31.168","port":5433,"user":"superlink","password":"xxx"}]'
DB_CONFIG_RAW = os.getenv("DB_CONFIG", "[]")

# ── 采集器（纯 /proc，零依赖）────────────────────────

def read_cpu():
    try:
        with open("/proc/stat") as f:
            line = f.readline()
        parts = line.split()
        vals = [int(x) for x in parts[1:9]]
        idle = vals[3] + vals[4]
        total = sum(vals)
        return idle, total
    except Exception:
        return 0, 0


def calc_cpu_usage(prev_idle, prev_total, curr_idle, curr_total):
    d_idle = curr_idle - prev_idle
    d_total = curr_total - prev_total
    if d_total == 0:
        return 0.0
    return round((1 - d_idle / d_total) * 100, 1)


def get_load():
    try:
        load = os.getloadavg()
        return {"load1": round(load[0], 2), "load5": round(load[1], 2), "load15": round(load[2], 2)}
    except Exception:
        return {"load1": 0, "load5": 0, "load15": 0}


def get_cores():
    return os.cpu_count() or 1


def get_memory():
    try:
        info = {}
        with open("/proc/meminfo") as f:
            for line in f:
                parts = line.split(":")
                if len(parts) == 2:
                    key = parts[0].strip()
                    val = parts[1].strip().split()[0]
                    info[key] = int(val) * 1024
        total = info.get("MemTotal", 0)
        available = info.get("MemAvailable", info.get("MemFree", 0))
        used = total - available
        percent = round(used / total * 100, 1) if total > 0 else 0
        return {"total": total, "used": used, "percent": percent}
    except Exception:
        return {"total": 0, "used": 0, "percent": 0}


def get_disk(path="/"):
    try:
        st = os.statvfs(path)
        total = st.f_blocks * st.f_frsize
        free = st.f_bfree * st.f_frsize
        used = total - free
        percent = round(used / total * 100, 1) if total > 0 else 0
        return {"total": total, "used": used, "percent": percent}
    except Exception:
        return {"total": 0, "used": 0, "percent": 0}


_prev_net = {"ts": 0, "sent": 0, "recv": 0}


def get_network():
    global _prev_net
    try:
        total_sent = 0
        total_recv = 0
        with open("/proc/net/dev") as f:
            for line in f:
                if ":" not in line:
                    continue
                iface, data = line.split(":")
                iface = iface.strip()
                if iface == "lo":
                    continue
                parts = data.split()
                total_recv += int(parts[0])
                total_sent += int(parts[8])
        now = time.time()
        dt = now - _prev_net["ts"] if _prev_net["ts"] else 1
        up_speed = int((total_sent - _prev_net["sent"]) / dt) if dt > 0 else 0
        down_speed = int((total_recv - _prev_net["recv"]) / dt) if dt > 0 else 0
        _prev_net = {"ts": now, "sent": total_sent, "recv": total_recv}
        return {
            "bytes_sent": total_sent,
            "bytes_recv": total_recv,
            "up_speed": max(0, up_speed),
            "down_speed": max(0, down_speed),
        }
    except Exception:
        return {"bytes_sent": 0, "bytes_recv": 0, "up_speed": 0, "down_speed": 0}


def get_docker():
    """通过 Docker socket 获取容器信息"""
    import http.client
    import json as _json
    sock_path = "/var/run/docker.sock"
    try:
        conn = http.client.HTTPConnection("localhost")
        conn.sock = __import__("socket").socket(__import__("socket").AF_UNIX, __import__("socket").SOCK_STREAM)
        conn.sock.connect(sock_path)
        conn.request("GET", "/containers/json?all=true")
        resp = conn.getresponse()
        data = _json.loads(resp.read())
        conn.close()

        containers = []
        running = 0
        stopped = 0
        for c in data:
            state = c.get("State", "unknown")
            if state == "running":
                running += 1
            else:
                stopped += 1
            containers.append({
                "name": (c.get("Names", [""])[0]).lstrip("/"),
                "status": state,
                "image": c.get("Image", ""),
                "ports": "",
                "uptime": "",
            })

        return {
            "total": len(data),
            "running": running,
            "stopped": stopped,
            "containers": containers,
        }
    except FileNotFoundError:
        return {"total": 0, "running": 0, "stopped": 0, "containers": [], "error": "Docker socket not found"}
    except Exception as e:
        return {"total": 0, "running": 0, "stopped": 0, "containers": [], "error": str(e)[:60]}


# ── 数据库探测（NAS 模式，按需 import）───────────────

def _check_port(host, port, timeout=3):
    import socket as sock_mod
    try:
        s = sock_mod.socket(sock_mod.AF_INET, sock_mod.SOCK_STREAM)
        s.settimeout(timeout)
        result = s.connect_ex((host, port))
        s.close()
        return result == 0
    except Exception:
        return False


def probe_postgresql(cfg):
    host, port, user, password = cfg["host"], cfg["port"], cfg.get("user", ""), cfg.get("password", "")
    if not _check_port(host, port):
        return {"status": "disconnected", "error": "Connection refused"}
    try:
        import psycopg2
        conn = psycopg2.connect(host=host, port=port, user=user, password=password,
                                connect_timeout=3, database="postgres")
        cur = conn.cursor()
        cur.execute("SELECT count(*) FROM pg_stat_activity WHERE datname IS NOT NULL")
        count = cur.fetchone()[0]
        cur.close()
        conn.close()
        return {"status": "connected", "connections": count}
    except ImportError:
        return {"status": "connected", "connections": "N/A", "note": "psycopg2 not installed"}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)[:80]}


def probe_mysql(cfg):
    host, port, user, password = cfg["host"], cfg["port"], cfg.get("user", ""), cfg.get("password", "")
    if not _check_port(host, port):
        return {"status": "disconnected", "error": "Connection refused"}
    try:
        import pymysql
        conn = pymysql.connect(host=host, port=port, user=user, password=password, connect_timeout=3)
        cur = conn.cursor()
        cur.execute("SHOW STATUS WHERE Variable_name = 'Threads_connected'")
        count = int(cur.fetchone()[1])
        cur.close()
        conn.close()
        return {"status": "connected", "connections": count}
    except ImportError:
        return {"status": "connected", "connections": "N/A", "note": "pymysql not installed"}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)[:80]}


def probe_redis(cfg):
    host, port, password = cfg["host"], cfg["port"], cfg.get("password", "")
    if not _check_port(host, port):
        return {"status": "disconnected", "error": "Connection refused"}
    try:
        import redis
        r = redis.Redis(host=host, port=port, password=password or None, socket_timeout=3, decode_responses=True)
        info = r.info("clients")
        return {"status": "connected", "connections": info.get("connected_clients", "N/A")}
    except ImportError:
        return {"status": "connected", "connections": "N/A", "note": "redis-py not installed"}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)[:80]}


def probe_mongodb(cfg):
    host, port, user, password = cfg["host"], cfg["port"], cfg.get("user", ""), cfg.get("password", "")
    if not _check_port(host, port):
        return {"status": "disconnected", "error": "Connection refused"}
    try:
        from pymongo import MongoClient
        uri = f"mongodb://{user}:{password}@{host}:{port}" if user else f"mongodb://{host}:{port}"
        client = MongoClient(uri, serverSelectionTimeoutMS=3000)
        info = client.admin.command("serverStatus")
        client.close()
        return {"status": "connected", "connections": info.get("connections", {}).get("current", "N/A")}
    except ImportError:
        return {"status": "connected", "connections": "N/A", "note": "pymongo not installed"}
    except Exception as e:
        return {"status": "connected", "connections": "N/A", "note": str(e)[:80]}


def probe_databases():
    """探测所有配置的数据库"""
    try:
        configs = json.loads(DB_CONFIG_RAW)
    except json.JSONDecodeError:
        return []

    results = []
    for cfg in configs:
        db_type = cfg.get("type", "").lower()
        if db_type == "postgresql":
            info = probe_postgresql(cfg)
        elif db_type == "mysql":
            info = probe_mysql(cfg)
        elif db_type == "redis":
            info = probe_redis(cfg)
        elif db_type == "mongodb":
            info = probe_mongodb(cfg)
        else:
            info = {"status": "unknown"}

        results.append({
            "type": db_type,
            "host": cfg.get("host", ""),
            "port": cfg.get("port", 0),
            **info,
        })
    return results


# ── 推送 ──────────────────────────────────────────────

def push_metrics(cpu_usage, load, memory, disk, network, databases=None, docker=None):
    payload = {
        "role": ROLE,
        "source": SOURCE_NAME,
        "host": HOST_NAME,
        "timestamp": time.time(),
        "cpu": {"usage": cpu_usage, "cores": get_cores(), **load},
        "memory": memory,
        "disk": disk,
        "network": network,
    }
    if databases is not None:
        payload["databases"] = databases
    if docker is not None:
        payload["docker"] = docker

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(INGEST_URL, data=data, headers={"Content-Type": "application/json"}, method="POST")

    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            body = json.loads(resp.read())
            return body.get("ok", False)
    except Exception as e:
        print(f"[!] 推送错误: {e}", file=sys.stderr)
        return False


# ── 主循环 ────────────────────────────────────────────

def main():
    print(f"cdzl-metricspost 启动")
    print(f"  角色: {ROLE}")
    print(f"  目标: {INGEST_URL}")
    print(f"  间隔: {PUSH_INTERVAL}s")
    print(f"  主机: {HOST_NAME}")
    if ROLE == "nas":
        try:
            dbs = json.loads(DB_CONFIG_RAW)
            print(f"  数据库: {len(dbs)} 个配置")
        except Exception:
            print(f"  数据库: 无配置")
    print()

    prev_idle, prev_total = read_cpu()
    time.sleep(1)

    success_count = 0
    fail_count = 0

    while True:
        try:
            curr_idle, curr_total = read_cpu()
            cpu_usage = calc_cpu_usage(prev_idle, prev_total, curr_idle, curr_total)
            prev_idle, prev_total = curr_idle, curr_total

            load = get_load()
            memory = get_memory()
            disk = get_disk("/")
            network = get_network()

            # NAS 模式：同时探测数据库
            databases = None
            if ROLE == "nas":
                databases = probe_databases()

            # Docker 容器信息（如果 Docker socket 可用）
            docker = get_docker()

            ok = push_metrics(cpu_usage, load, memory, disk, network, databases, docker)
            if ok:
                success_count += 1
                status = "✓"
            else:
                fail_count += 1
                status = "✗"

            extra = ""
            if databases:
                db_ok = sum(1 for d in databases if d.get("status") == "connected")
                extra = f" db={db_ok}/{len(databases)}"

            print(
                f"{status} cpu={cpu_usage}% mem={memory['percent']}% "
                f"disk={disk['percent']}% "
                f"net↑{network['up_speed']} ↓{network['down_speed']}{extra} "
                f"ok={success_count} fail={fail_count}",
                flush=True,
            )

        except KeyboardInterrupt:
            print("\n停止推送")
            break
        except Exception as e:
            print(f"[!] 异常: {e}", file=sys.stderr)

        time.sleep(PUSH_INTERVAL)


if __name__ == "__main__":
    main()
