#!/usr/bin/env python3
"""
cdzl-metricspost — 云端服务器指标采集 & 推送脚本
部署在云服务器上，定时采集系统指标并 POST 到 cdzl-metrics

用法:
  python3 metricspost.py                          # 使用环境变量配置
  METRICS_URL=http://your-nas:18004 python3 metricspost.py

环境变量:
  METRICS_URL    — cdzl-metrics 服务地址（默认 http://localhost:18004）
  PUSH_INTERVAL  — 推送间隔秒数（默认 5）
  SOURCE_NAME    — 来源标识（默认 cdzl-metricspost）
  HOST_NAME      — 主机名（默认自动获取）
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

INGEST_URL = f"{METRICS_URL}/v1/ingest"

# ── 采集器 ────────────────────────────────────────────

def read_cpu():
    """读取 /proc/stat 计算 CPU 使用率"""
    try:
        with open("/proc/stat") as f:
            line = f.readline()
        parts = line.split()
        # user nice system idle iowait irq softirq steal
        vals = [int(x) for x in parts[1:9]]
        idle = vals[3] + vals[4]
        total = sum(vals)
        return idle, total
    except Exception:
        return 0, 0


def calc_cpu_usage(prev_idle, prev_total, curr_idle, curr_total):
    """两次采样计算 CPU 使用率"""
    d_idle = curr_idle - prev_idle
    d_total = curr_total - prev_total
    if d_total == 0:
        return 0.0
    return round((1 - d_idle / d_total) * 100, 1)


def get_load():
    """获取系统负载"""
    try:
        load = os.getloadavg()
        return {"load1": round(load[0], 2), "load5": round(load[1], 2), "load15": round(load[2], 2)}
    except Exception:
        return {"load1": 0, "load5": 0, "load15": 0}


def get_cores():
    """获取 CPU 核心数"""
    try:
        return os.cpu_count() or 1
    except Exception:
        return 1


def get_memory():
    """读取 /proc/meminfo 获取内存信息"""
    try:
        info = {}
        with open("/proc/meminfo") as f:
            for line in f:
                parts = line.split(":")
                if len(parts) == 2:
                    key = parts[0].strip()
                    val = parts[1].strip().split()[0]  # 取数值部分，忽略单位
                    info[key] = int(val) * 1024  # kB -> bytes

        total = info.get("MemTotal", 0)
        available = info.get("MemAvailable", info.get("MemFree", 0))
        used = total - available
        percent = round(used / total * 100, 1) if total > 0 else 0
        return {"total": total, "used": used, "percent": percent}
    except Exception:
        return {"total": 0, "used": 0, "percent": 0}


def get_disk(path="/"):
    """获取磁盘使用情况"""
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
    """读取 /proc/net/dev 计算网络速度"""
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


# ── 推送 ──────────────────────────────────────────────

def push_metrics(cpu_usage, load, memory, disk, network):
    """POST 指标到 cdzl-metrics"""
    payload = {
        "source": SOURCE_NAME,
        "host": HOST_NAME,
        "timestamp": time.time(),
        "cpu": {
            "usage": cpu_usage,
            "cores": get_cores(),
            **load,
        },
        "memory": memory,
        "disk": disk,
        "network": network,
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        INGEST_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            body = json.loads(resp.read())
            if body.get("ok"):
                return True
            else:
                print(f"[!] 推送失败: {body}", file=sys.stderr)
                return False
    except urllib.error.URLError as e:
        print(f"[!] 推送错误: {e}", file=sys.stderr)
        return False
    except Exception as e:
        print(f"[!] 推送异常: {e}", file=sys.stderr)
        return False


# ── 主循环 ────────────────────────────────────────────

def main():
    print(f"cdzl-metricspost 启动")
    print(f"  目标: {INGEST_URL}")
    print(f"  间隔: {PUSH_INTERVAL}s")
    print(f"  主机: {HOST_NAME}")
    print()

    # 首次采样（用于计算 CPU 使用率差值）
    prev_idle, prev_total = read_cpu()
    time.sleep(1)

    success_count = 0
    fail_count = 0

    while True:
        try:
            # 采集
            curr_idle, curr_total = read_cpu()
            cpu_usage = calc_cpu_usage(prev_idle, prev_total, curr_idle, curr_total)
            prev_idle, prev_total = curr_idle, curr_total

            load = get_load()
            memory = get_memory()
            disk = get_disk("/")
            network = get_network()

            # 推送
            ok = push_metrics(cpu_usage, load, memory, disk, network)
            if ok:
                success_count += 1
                status = "✓"
            else:
                fail_count += 1
                status = "✗"

            # 日志（单行，方便 tail）
            print(
                f"{status} cpu={cpu_usage}% mem={memory['percent']}% "
                f"disk={disk['percent']}% "
                f"net↑{network['up_speed']} ↓{network['down_speed']} "
                f"ok={success_count} fail={fail_count}",
                flush=True,
            )

        except KeyboardInterrupt:
            print("\n停止推送")
            break
        except Exception as e:
            print(f"[!] 采集异常: {e}", file=sys.stderr)

        time.sleep(PUSH_INTERVAL)


if __name__ == "__main__":
    main()
