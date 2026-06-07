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
