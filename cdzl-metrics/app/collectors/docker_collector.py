"""
Docker 容器采集器
优化：container.stats() 非常慢（每个容器~1.5s），改为后台线程定时刷新缓存
"""
import docker
from docker.errors import DockerException
import time
import threading

_client = None
# 缓存：避免每次请求都调用 container.stats()（该调用非常慢）
_cache = {"data": None, "ts": 0}
_CACHE_TTL = 60  # 秒（延长到60s，减少阻塞频率）
_refreshing = False  # 防止并发刷新



def _get_client():
    global _client
    if _client is None:
        try:
            _client = docker.DockerClient(base_url="unix:///var/run/docker.sock")
        except DockerException:
            pass
    return _client


def _fetch_stats():
    """获取所有容器信息（带缓存，避免频繁调用 Docker stats API）"""
    now = time.time()
    if _cache["data"] is not None and (now - _cache["ts"]) < _CACHE_TTL:
        return _cache["data"]

    client = _get_client()
    if client is None:
        result = {"total": 0, "running": 0, "stopped": 0, "containers": [], "error": "Docker daemon not available"}
        _cache["data"] = result
        _cache["ts"] = now
        return result
    try:
        containers = client.containers.list(all=True)
        result = []
        running = 0
        stopped = 0
        for c in containers:
            status = c.status  # running, exited, paused, restarting
            if status == "running":
                running += 1
            else:
                stopped += 1
            ports = ""
            if c.ports:
                port_list = []
                for k, v in c.ports.items():
                    if v:
                        for p in v:
                            port_list.append(f"{p.get('HostPort','')}:{k.split('/')[0]}")
                ports = ", ".join(port_list)

            # 只对 running 容器调用 stats()，且只调用一次
            cpu_val = 0
            mem_val = 0
            mem_limit = 0
            if status == "running":
                try:
                    stats = c.stats(stream=False)
                    cpu_val = _calc_cpu(stats)
                    mem_val = _calc_memory(stats)
                    mem_limit = _calc_memory_limit(stats)
                except Exception:
                    pass

            result.append({
                "name": c.name,
                "status": "running" if status == "running" else "stopped",
                "ports": ports,
                "image": c.image.tags[0] if c.image.tags else str(c.image.short_id),
                "uptime": _get_uptime(c),
                "cpu": cpu_val,
                "memory": mem_val,
                "memLimit": mem_limit,
            })
        output = {
            "total": len(containers),
            "running": running,
            "stopped": stopped,
            "containers": result,
        }
        _cache["data"] = output
        _cache["ts"] = now
        return output
    except Exception as e:
        result = {"total": 0, "running": 0, "stopped": 0, "containers": [], "error": str(e)}
        _cache["data"] = result
        _cache["ts"] = now
        return result


def _background_refresh():
    """后台线程刷新缓存"""
    global _refreshing
    if _refreshing:
        return
    _refreshing = True
    try:
        _fetch_stats()
    finally:
        _refreshing = False


def get_containers():
    """获取容器列表（公开接口，带缓存 + 后台异步刷新）"""
    now = time.time()
    # 缓存有效，直接返回
    if _cache["data"] is not None and (now - _cache["ts"]) < _CACHE_TTL:
        return _cache["data"]
    # 缓存过期：先返回旧数据（如有），后台刷新
    if _cache["data"] is not None:
        threading.Thread(target=_background_refresh, daemon=True).start()
        return _cache["data"]
    # 首次请求无缓存，必须同步等待
    return _fetch_stats()


def _get_uptime(container):
    try:
        if container.status != "running":
            return "stopped"
        info = container.attrs
        started = info.get("State", {}).get("StartedAt", "")
        if started:
            from datetime import datetime, timezone
            start = datetime.fromisoformat(started.replace("Z", "+00:00"))
            delta = datetime.now(timezone.utc) - start
            days = delta.days
            hours = delta.seconds // 3600
            if days > 0:
                return f"{days}d {hours}h"
            minutes = (delta.seconds % 3600) // 60
            return f"{hours}h {minutes}m"
        return "unknown"
    except Exception:
        return "unknown"


def _calc_cpu(stats):
    """从已获取的 stats 计算 CPU 使用率 (%)"""
    cpu_stats = stats.get("cpu_stats", {})
    precpu_stats = stats.get("precpu_stats", {})
    cpu_delta = cpu_stats.get("cpu_usage", {}).get("total_usage", 0) - precpu_stats.get("cpu_usage", {}).get("total_usage", 0)
    system_delta = cpu_stats.get("system_cpu_usage", 0) - precpu_stats.get("system_cpu_usage", 0)
    num_cpus = cpu_stats.get("online_cpus", 1)
    if system_delta > 0 and cpu_delta > 0:
        return round((cpu_delta / system_delta) * num_cpus * 100, 1)
    return 0


def _calc_memory(stats):
    """从已获取的 stats 计算内存使用量 (MB)"""
    mem = stats.get("memory_stats", {})
    usage = mem.get("usage", 0) - mem.get("stats", {}).get("inactive_file", 0)
    return round(usage / 1024 / 1024, 1)


def _calc_memory_limit(stats):
    """从已获取的 stats 计算内存限制 (MB)"""
    limit = stats.get("memory_stats", {}).get("limit", 0)
    return round(limit / 1024 / 1024, 1)
