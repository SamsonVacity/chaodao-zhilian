"""
系统指标采集器 — CPU / 内存 / 磁盘 / 网络
"""
import os
import time
import psutil

_prev_net = {"ts": 0, "sent": 0, "recv": 0}


def get_cpu():
    usage = psutil.cpu_percent(interval=0.1)
    load = os.getloadavg() if hasattr(os, "getloadavg") else (0, 0, 0)
    cores = psutil.cpu_count(logical=True)
    return {
        "usage": round(usage, 1),
        "load1": round(load[0], 2),
        "load5": round(load[1], 2),
        "load15": round(load[2], 2),
        "cores": cores,
    }


def get_memory():
    m = psutil.virtual_memory()
    return {
        "total": m.total,
        "used": m.used,
        "percent": round(m.percent, 1),
    }


def get_disk(path="/"):
    d = psutil.disk_usage(path)
    return {
        "total": d.total,
        "used": d.used,
        "percent": round(d.percent, 1),
    }


def get_network():
    global _prev_net
    c = psutil.net_io_counters()
    now = time.time()
    dt = now - _prev_net["ts"] if _prev_net["ts"] else 1
    up_speed = (c.bytes_sent - _prev_net["sent"]) / dt if dt > 0 else 0
    down_speed = (c.bytes_recv - _prev_net["recv"]) / dt if dt > 0 else 0
    _prev_net = {"ts": now, "sent": c.bytes_sent, "recv": c.bytes_recv}
    return {
        "bytes_sent": c.bytes_sent,
        "bytes_recv": c.bytes_recv,
        "up_speed": int(up_speed),
        "down_speed": int(down_speed),
    }
