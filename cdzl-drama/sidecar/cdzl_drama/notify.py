"""通知推送：任务到终态时回调主后端的 /api/v1/notifications/internal。

sidecar 不存任何用户数据，唯一对外动作就是「替某个用户把一条消息送进
铃铛」。所以这里只做一件事：把事件 POST 给主后端，由后端落库并实时推送。

设计约束：
  - 尽力而为：推送失败只打印，绝不影响拆解主流程（通知丢了可以再看到状态页，
    拆解不能因为通知失败而中断）。
  - 失败关闭：CDZL_INTERNAL_TOKEN 没配置时静默跳过 —— 与后端的失败关闭
    对应，宁可没有通知，也不能让一个不设防的通道开着。
  - 环境变量：
      CDZL_BACKEND_URL     主后端地址（默认 http://127.0.0.1:18002）
      CDZL_INTERNAL_TOKEN  与后端 INTERNAL_NOTIFY_TOKEN 一致的共享令牌
"""

from __future__ import annotations

import json
import os
import threading
import urllib.request

BACKEND_URL = os.environ.get("CDZL_BACKEND_URL", "http://127.0.0.1:18002").rstrip("/")
INTERNAL_TOKEN = os.environ.get("CDZL_INTERNAL_TOKEN", "")


def push(
    user_id: str,
    *,
    type: str,
    title: str,
    body: str = "",
    link: str = "",
    level: str = "info",
    meta: dict | None = None,
    dedupe_key: str | None = None,
) -> None:
    """异步推一条通知。user_id 或令牌缺失时直接跳过。"""
    if not user_id or not INTERNAL_TOKEN:
        return

    payload = {
        "userId": str(user_id),
        "category": "task",
        "type": type,
        "level": level,
        "title": title[:200],
        "body": body[:2000],
        "link": link[:500],
        "meta": meta or {},
        "dedupeKey": dedupe_key,
    }

    def _send() -> None:
        try:
            req = urllib.request.Request(
                f"{BACKEND_URL}/api/v1/notifications/internal",
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "x-cdzl-internal-token": INTERNAL_TOKEN,
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                resp.read()
        except Exception as e:  # noqa: BLE001
            print(f"[notify] 推送失败（不影响主流程）: {e}")

    threading.Thread(target=_send, daemon=True, name="notify-push").start()