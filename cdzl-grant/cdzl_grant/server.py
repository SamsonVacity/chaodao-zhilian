"""授权下发代理的 HTTP 服务端。零依赖（标准库 http.server）。

只监听回环地址，供 cdzl-models（同机容器，host 网络）调用。
"""

import json
import os
import pathlib
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import granter

# 鉴权：与 cdzl-models 共享一个密钥（环境变量注入）。
# 留空则不鉴权（仅适合本机单用户调试），生产必须配置。
AUTH_TOKEN = os.getenv("GRANT_AUTH_TOKEN", "")


class GrantHandler(BaseHTTPRequestHandler):
    server_version = "cdzl-grant/1.0"

    # ---------- 工具 ----------

    def _json(self, payload, status: int = 200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _err(self, code: int, message: str):
        self._json({"ok": False, "error": message}, status=code)

    def _body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8", "replace"))
        except json.JSONDecodeError:
            return {}

    def _authorized(self) -> bool:
        if not AUTH_TOKEN:
            return True
        header = self.headers.get("Authorization") or ""
        if not header.startswith("Bearer "):
            return False
        return header[7:].strip() == AUTH_TOKEN

    # ---------- 路由 ----------

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        seg = [urllib.parse.unquote(s) for s in parsed.path.split("/") if s]
        try:
            # 健康检查不含敏感信息，免鉴权方便探活
            if seg == ["api", "health"]:
                return self._json({"ok": True, "service": "cdzl-grant"})
            if not self._authorized():
                return self._err(401, "未授权")
            if seg == ["api", "targets"]:
                return self._json({"ok": True, "targets": granter.list_targets()})
            if seg == ["api", "llm-config"]:
                res = granter.drama_llm_config()
                return self._json(res, 200 if res.get("ok") else 400)
            if seg == ["api", "status"]:
                return self._json(granter.status())
            if len(seg) == 3 and seg[:2] == ["api", "status"]:
                res = granter.status(seg[2])
                return self._json(res, 200 if res.get("ok") else 404)
            return self._err(404, "未知路径")
        except Exception as e:  # noqa: BLE001
            return self._err(500, str(e)[:300])

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        seg = [urllib.parse.unquote(s) for s in parsed.path.split("/") if s]
        try:
            if not self._authorized():
                return self._err(401, "未授权")
            if seg == ["api", "apply"]:
                body = self._body()
                target = (body.get("target") or "").strip()
                values = body.get("values") or {}
                if not target:
                    return self._err(400, "缺少 target")
                if not isinstance(values, dict):
                    return self._err(400, "values 必须是对象")
                res = granter.apply(target, {k: str(v) for k, v in values.items()})
                return self._json(res, 200 if res.get("ok") else 400)
            if seg == ["api", "llm-patch"]:
                body = self._body()
                values = body.get("values")
                if not isinstance(values, dict) or not values:
                    return self._err(400, "缺少 values 对象")
                res = granter.llm_patch(values)
                return self._json(res, 200 if res.get("ok") else 400)
            if seg == ["api", "revoke"]:
                body = self._body()
                target = (body.get("target") or "").strip()
                if not target:
                    return self._err(400, "缺少 target")
                res = granter.revoke(target)
                return self._json(res, 200 if res.get("ok") else 400)
            return self._err(404, "未知路径")
        except Exception as e:  # noqa: BLE001
            return self._err(500, str(e)[:300])

    def log_message(self, fmt, *args):
        sys.stderr.write(
            "%s - %s\n" % (self.address_string(), fmt % args)
        )


def main():
    host = os.getenv("GRANT_HOST", "127.0.0.1")
    port = int(os.getenv("GRANT_PORT", "8791"))
    server = ThreadingHTTPServer((host, port), GrantHandler)
    sys.stderr.write(f"cdzl-grant listening on {host}:{port}\n")
    sys.stderr.flush()
    server.serve_forever()


if __name__ == "__main__":
    main()
