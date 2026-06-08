"""
Docker 容器采集器
"""
import docker
from docker.errors import DockerException

_client = None


def _get_client():
    global _client
    if _client is None:
        try:
            _client = docker.DockerClient(base_url="unix:///var/run/docker.sock")
        except DockerException:
            pass
    return _client


def get_containers():
    client = _get_client()
    if client is None:
        return {"total": 0, "running": 0, "stopped": 0, "containers": [], "error": "Docker daemon not available"}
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
            result.append({
                "name": c.name,
                "status": "running" if status == "running" else "stopped",
                "ports": ports,
                "image": c.image.tags[0] if c.image.tags else str(c.image.short_id),
                "uptime": _get_uptime(c),
                "cpu": _get_cpu(c) if status == "running" else 0,
                "memory": _get_memory(c) if status == "running" else 0,
                "memLimit": _get_memory_limit(c) if status == "running" else 0,
            })
        return {
            "total": len(containers),
            "running": running,
            "stopped": stopped,
            "containers": result,
        }
    except Exception as e:
        return {"total": 0, "running": 0, "stopped": 0, "containers": [], "error": str(e)}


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


def _get_cpu(container):
    """获取容器 CPU 使用率 (%)"""
    try:
        stats = container.stats(stream=False)
        cpu_stats = stats.get("cpu_stats", {})
        precpu_stats = stats.get("precpu_stats", {})
        cpu_delta = cpu_stats.get("cpu_usage", {}).get("total_usage", 0) - precpu_stats.get("cpu_usage", {}).get("total_usage", 0)
        system_delta = cpu_stats.get("system_cpu_usage", 0) - precpu_stats.get("system_cpu_usage", 0)
        num_cpus = cpu_stats.get("online_cpus", 1)
        if system_delta > 0 and cpu_delta > 0:
            return round((cpu_delta / system_delta) * num_cpus * 100, 1)
        return 0
    except Exception:
        return 0


def _get_memory(container):
    """获取容器内存使用量 (MB)"""
    try:
        stats = container.stats(stream=False)
        mem = stats.get("memory_stats", {})
        usage = mem.get("usage", 0) - mem.get("stats", {}).get("inactive_file", 0)
        return round(usage / 1024 / 1024, 1)
    except Exception:
        return 0


def _get_memory_limit(container):
    """获取容器内存限制 (MB)"""
    try:
        stats = container.stats(stream=False)
        limit = stats.get("memory_stats", {}).get("limit", 0)
        return round(limit / 1024 / 1024, 1)
    except Exception:
        return 0
