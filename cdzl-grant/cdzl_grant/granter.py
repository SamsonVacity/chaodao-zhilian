"""授权下发：把「超导智联模型网关」的令牌写入目标应用，并让其生效。

为什么需要这个代理：
  - cdzl-models 跑在容器里，看不到宿主机 /home/samson、/opt 下的文件
  - 也无权重启宿主机上的 systemd 服务与 docker 容器
  - 所以下发动作必须由宿主机侧的执行者来做

执行者 = 本进程（systemd 常驻在 .88 上），cdzl-models 通过 HTTP 调用本进程。

安全约束：
  - 只认 TARGETS 里登记的目标，绝不接受调用方传入任意文件路径
  - 写文件前强制备份
  - 撤销授权时恢复备份而不是「删掉整个文件」
"""

import json
import os
import pathlib
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional

BACKUP_DIR = pathlib.Path(
    os.getenv("GRANT_BACKUP_DIR", "/home/samson/grant-backups")
).expanduser()

# 授权记录：target -> { applied_at, model, base_url, backup }
STATE_FILE = pathlib.Path(
    os.getenv("GRANT_STATE_FILE", "/home/samson/grant-state.json")
).expanduser()

_state_lock = threading.RLock()


# --------------------------------------------------------------------------
# 目标登记册
# --------------------------------------------------------------------------
# env 模式：写 .env 文件（KEY=VALUE 追加/覆盖），然后重启指定服务
# api  模式：调用目标自身提供的运行时配置接口（不重启，秒级生效）
TARGETS: Dict[str, Dict[str, Any]] = {
    "drama-workshop": {
        "label": "短剧工坊",
        "mode": "api",
        # 短剧工坊的 LLM 配置由 sidecar 运行时热更新，不需要重启服务
        "endpoint": "http://127.0.0.1:8790/api/llm/config",
        "health": "http://127.0.0.1:8790/api/llm/probe",
        # 源字段 -> 目标侧字段名
        "fields": {
            "base_url": "llm_base_url",
            "api_key": "llm_api_key",
            "model": "llm_model",
            "provider": "llm_provider",
            "max_tokens": "llm_max_tokens",
        },
        "desc": "短剧工坊的 AI 生成（走网关令牌，密钥不落在应用侧）",
    },
    "plotpilot": {
        "label": "墨枢 PlotPilot",
        "mode": "env",
        "env_file": "/opt/plotpilot/.env",
        # 【关键】必须用 compose up -d --force-recreate，不能用 docker restart。
        # docker restart 只重启容器进程，不重新读取 env_file，
        # 结果是新写的 OPENAI_* 配置根本没进容器 —— 看起来授权成功了，实际没生效。
        "restart": [
            "docker", "compose", "-f", "/opt/plotpilot/compose.yml",
            "up", "-d", "--force-recreate", "plotpilot",
        ],
        "fields": {
            "api_key": "OPENAI_API_KEY",
            "base_url": "OPENAI_BASE_URL",
            "model": "OPENAI_MODEL",
        },
        "desc": "PlotPilot 的 OpenAI 兼容接入",
    },
}


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _read_state() -> Dict[str, Any]:
    if not STATE_FILE.exists():
        return {}
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _write_state(state: Dict[str, Any]) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(STATE_FILE)


# --------------------------------------------------------------------------
# .env 读写
# --------------------------------------------------------------------------

def _parse_env(path: pathlib.Path) -> List[str]:
    if not path.exists():
        return []
    return path.read_text(encoding="utf-8", errors="replace").splitlines()


def _upsert_env(path: pathlib.Path, updates: Dict[str, str]) -> List[str]:
    """把 updates 写进 env 文件。已存在的键就地替换（保留注释行与顺序），
    不存在的键追加到末尾。返回被改动的键名。"""
    lines = _parse_env(path)
    remaining = dict(updates)
    out: List[str] = []

    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            key = stripped.split("=", 1)[0].strip()
            if key in remaining:
                out.append(f"{key}={remaining.pop(key)}")
                continue
        out.append(line)

    for key, value in remaining.items():
        out.append(f"{key}={value}")

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(out) + "\n", encoding="utf-8")
    return list(updates.keys())


def _backup(path: pathlib.Path, tag: str) -> Optional[pathlib.Path]:
    if not path.exists():
        return None
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    dest = BACKUP_DIR / f"{path.name}.{stamp}.{tag}.bak"
    shutil.copy2(path, dest)
    # 只留最近 20 份，避免无限增长
    backups = sorted(
        BACKUP_DIR.glob(f"{path.name}.*.bak"), key=lambda p: p.stat().st_mtime, reverse=True
    )
    for old in backups[20:]:
        try:
            old.unlink()
        except OSError:
            pass
    return dest


def _restore(path: pathlib.Path, backup: pathlib.Path) -> bool:
    try:
        shutil.copy2(backup, path)
        return True
    except OSError:
        return False


# --------------------------------------------------------------------------
# 生效动作
# --------------------------------------------------------------------------

def _run(cmd: List[str], timeout: int = 120) -> Dict[str, Any]:
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=timeout, check=False
        )
        return {
            "ok": proc.returncode == 0,
            "code": proc.returncode,
            "stdout": (proc.stdout or "")[-800:],
            "stderr": (proc.stderr or "")[-800:],
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "code": -1, "stdout": "", "stderr": f"命令超时（{timeout}s）"}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "code": -1, "stdout": "", "stderr": str(e)[:400]}


def _http_json(
    url: str, payload: Optional[dict] = None, timeout: int = 20, method: str = ""
) -> Dict[str, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    if not method:
        method = "POST" if data is not None else "GET"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            try:
                return {"ok": True, "status": resp.status, "body": json.loads(raw)}
            except json.JSONDecodeError:
                return {"ok": True, "status": resp.status, "body": raw[:500]}
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:300]
        return {"ok": False, "status": e.code, "error": body}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)[:300]}


def _build_payload(fields: Dict[str, str], values: Dict[str, str]) -> Dict[str, str]:
    """把源字段（base_url/api_key/model/provider）按映射转成目标侧字段名。"""
    payload: Dict[str, str] = {}
    for source_key, target_key in fields.items():
        val = values.get(source_key)
        if val:
            payload[target_key] = val
    return payload


def _apply_api_mode(
    target: Dict[str, Any], fields: Dict[str, str], values: Dict[str, str]
) -> Dict[str, Any]:
    """API 模式：调目标自身的配置接口（PUT），秒级生效。"""
    payload = _build_payload(fields, values)
    if not payload:
        return {"ok": False, "error": "没有可下发的字段"}
    endpoint = target.get("endpoint")
    if not endpoint:
        return {"ok": False, "error": "目标未配置 endpoint"}
    result = _http_json(endpoint, payload, method="PUT")
    if not result.get("ok"):
        return {"ok": False, "error": result.get("error") or f"HTTP {result.get('status')}"}
    return {"ok": True, "endpoint": endpoint, "applied": sorted(payload.keys())}


def _apply_env_mode(
    target: Dict[str, Any], fields: Dict[str, str], values: Dict[str, str]
) -> Dict[str, Any]:
    """ENV 模式：写 .env 文件 + 重启服务。"""
    env_file = pathlib.Path(target["env_file"])
    backup = _backup(env_file, "before")
    updates = _build_payload(fields, values)
    if not updates:
        return {"ok": False, "error": "没有可下发的字段"}

    try:
        changed = _upsert_env(env_file, updates)
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"写配置失败：{e}"}

    result: Dict[str, Any] = {"ok": True, "changed": sorted(changed), "env_file": str(env_file)}
    if backup:
        result["backup"] = str(backup)
    if target.get("restart"):
        rr = _run(list(target["restart"]))
        result["restart"] = rr
        if not rr.get("ok"):
            result["ok"] = False
            result["error"] = f"重启失败：{rr.get('stderr') or rr.get('stdout')}"
    return result


def _health_of(target: Dict[str, Any]) -> Dict[str, Any]:
    url = target.get("health")
    if not url:
        return {"ok": True, "note": "该目标未定义健康检查"}
    res = _http_json(url, timeout=20)
    return {"ok": bool(res.get("ok")), "detail": res.get("body") or res.get("error")}


# --------------------------------------------------------------------------
# 对外动作
# --------------------------------------------------------------------------

def list_targets() -> List[Dict[str, Any]]:
    state = _read_state()
    out = []
    for key, t in TARGETS.items():
        rec = state.get(key) or {}
        out.append(
            {
                "key": key,
                "label": t.get("label"),
                "mode": t.get("mode"),
                "desc": t.get("desc"),
                "fields": sorted(set(t.get("fields", {}).values())),
                "authorized": bool(rec),
                "applied_at": rec.get("applied_at"),
                "model": rec.get("model"),
                "base_url": rec.get("base_url"),
                # 撤销时会回滚到这份备份（首次授权之前的状态）
                "backup": rec.get("origin_backup") or rec.get("backup"),
            }
        )
    return out


def apply(target_key: str, values: Dict[str, str]) -> Dict[str, Any]:
    """下发授权：把 values（base_url / api_key / model / provider）写入目标并使其生效。"""
    if target_key not in TARGETS:
        return {"ok": False, "error": f"未知目标 {target_key}"}
    target = TARGETS[target_key]

    missing = [k for k in ("base_url", "api_key", "model") if not values.get(k)]
    if missing:
        return {"ok": False, "error": f"缺少必填项：{', '.join(missing)}"}

    with _state_lock:
        if target.get("mode") == "api":
            result = _apply_api_mode(target, target.get("fields", {}), values)
        else:
            result = _apply_env_mode(target, target.get("fields", {}), values)

    if not result.get("ok"):
        return result

    state = _read_state()
    prev = state.get(target_key) or {}
    # ★ origin_backup = 首次授权之前的那份备份。
    #   覆盖式授权（同一个目标反复授权）时，后面的备份已经是「上一次授权后」的状态，
    #   直接用它恢复只能回到上一个授权态，不是原始态。
    #   所以这里只认第一份备份，撤销时才真正回到从未授权的样子。
    origin_backup = prev.get("origin_backup") or result.get("backup")
    state[target_key] = {
        "applied_at": _now(),
        "model": values.get("model"),
        "base_url": values.get("base_url"),
        "backup": result.get("backup"),
        "origin_backup": origin_backup,
    }
    _write_state(state)

    result["health"] = _health_of(target)
    return result


def revoke(target_key: str) -> Dict[str, Any]:
    """撤销授权：API 模式复位运行时配置；ENV 模式恢复备份文件。"""
    if target_key not in TARGETS:
        return {"ok": False, "error": f"未知目标 {target_key}"}
    target = TARGETS[target_key]
    state = _read_state()
    rec = state.get(target_key) or {}

    with _state_lock:
        if target.get("mode") == "api":
            result = _http_json(target["endpoint"], None, timeout=20, method="DELETE")
            if not result.get("ok"):
                result = {"ok": False, "error": result.get("error") or "复位失败"}
            else:
                result = {"ok": True, "reset": "deleted"}
        else:
            env_file = pathlib.Path(target["env_file"])
            # ★ 优先用首次授权前的备份（origin_backup），保证撤销回到原始态
            backup = rec.get("origin_backup") or rec.get("backup")
            if backup and pathlib.Path(backup).exists():
                ok = _restore(env_file, pathlib.Path(backup))
                result = {"ok": ok, "restored": backup}
                if ok and target.get("restart"):
                    result["restart"] = _run(list(target["restart"]))
            else:
                result = {"ok": False, "error": "找不到备份文件，无法还原"}

    if result.get("ok"):
        state.pop(target_key, None)
        _write_state(state)
    return result


def status(target_key: Optional[str] = None) -> Dict[str, Any]:
    state = _read_state()
    if target_key:
        t = TARGETS.get(target_key)
        if not t:
            return {"ok": False, "error": f"未知目标 {target_key}"}
        rec = state.get(target_key) or {}
        return {
            "ok": True,
            "target": target_key,
            "label": t.get("label"),
            "authorized": bool(rec),
            "applied_at": rec.get("applied_at"),
            "model": rec.get("model"),
            "health": _health_of(t),
        }
    return {"ok": True, "targets": list_targets()}
