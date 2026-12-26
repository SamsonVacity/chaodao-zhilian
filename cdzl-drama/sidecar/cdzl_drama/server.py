"""HTTP 层：标准库 http.server，零依赖。

刻意不用 FastAPI：这服务要进 cdzl 内网，少一个依赖就少一个故障点。
真要高并发，前面还有 Spring Boot 挡着；这里是单机创作台。
"""

import datetime
import hashlib
import json
import mimetypes
import os
import pathlib
import re
import shutil
import threading
import time
import traceback
from typing import Optional
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer

from .workspace_http import WorkspaceHTTPHandler
from .project import project_dir, projects_dir
from . import cloud_upgrade, contract, cost_report, delivery, episode_map, export, gate_fix, images, impact, llm, music_cue, music_prompts, pipeline, preflight, qa, review_loop, routing, scan, skills, source_book, source_extract, source_import, translate, trash_ops, usage_stats
from .config import config
from .project import EPISODE_DIR, DramaToolError, Project, build_messages, load_skill_for, trash_dir
from .stages import BY_ID, STAGES

WEB_DIR = pathlib.Path(__file__).parent / "web"


def _trash_list() -> list:
    """回收站清单：项目 / 分集 / 单篇文档（含文件型条目）都在内。"""
    return trash_ops.list_trash()



def _start_heartbeat(handler, interval: float = 5.0, progress: Optional[dict] = None):
    """SSE 心跳：反代（nginx proxy_read_timeout / frp）按「最后一次收到字节」计时。

    模型首字可能超过一分钟（长上下文 + 推理模型），这段时间没有任何输出，
    反代就会把连接掐掉，用户看到的就是"生成到一半突然中断"或"一直转圈"。
    周期性发 SSE 注释帧（冒号开头，客户端解析器按规范忽略），不动业务协议。
    若传入 progress 共享字典，思考字数变化时顺带推一个 `event: thinking` 进度帧，
    让模型长时间思考时前端能看到「正在思考、已思考多少字」，不再像卡死。

    ★ 间隔必须**显著小于**链路上最短的 proxy_read_timeout。
    链路上最短的是云端 47 的 proxy_read_timeout=15s，
    所以心跳取 5s（3 倍余量），并且**第一帧立刻发**，
    否则「等满一个间隔才发第一帧」正好撞上超时判定。
    """
    stop = threading.Event()

    def beat():
        last_think = -1
        while True:
            payload = b": keepalive\n\n"
            if progress is not None:
                try:
                    tc = int(progress.get("thinking_chars") or 0)
                except Exception:  # noqa: BLE001
                    tc = 0
                if tc != last_think:
                    last_think = tc
                    frame = f"event: thinking\ndata: {json.dumps({'chars': tc})}\n\n".encode("utf-8")
                    payload = payload + frame
            try:
                # 单次 write 发出，避免与主线程 _sse 的分段写在 socket 缓冲里交错
                handler.wfile.write(payload)
                handler.wfile.flush()
            except Exception:  # 连接已断，没必要再喊
                return
            if stop.wait(interval):
                return

    threading.Thread(target=beat, daemon=True, name="sse-heartbeat").start()
    return stop


class Handler(WorkspaceHTTPHandler):
    server_version = "cdzl-drama/0.1"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)

    # ---------- 工具 ----------

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _err(self, code, msg):
        self._json({"error": msg}, code)

    def _bytes(self, data: bytes, ctype: str, code: int = 200, extra=None):
        self.send_response(code)
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    _THUMB_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}

    def _thumb_for(self, src: pathlib.Path, proj_dir: Optional[pathlib.Path]) -> Optional[pathlib.Path]:
        """矩阵列表用的小缩略图（≤640px WebP）。缓存键含 mtime+size，原图变更自动失效。

        缩略图放在项目内 `.cdzl-images/thumbs/`，仍在 `projects_dir()` 内，不越权；
        生成失败（如 Pillow 不可用或图损坏）返回 None，调用方回退原图。
        """
        if proj_dir is None or src.suffix.lower() not in self._THUMB_EXTS:
            return None
        try:
            from PIL import Image, ImageOps

            st = src.stat()
            rel_key = src.relative_to(proj_dir).as_posix()
            tag = hashlib.sha1(rel_key.encode("utf-8")).hexdigest()[:16]
            cache_dir = proj_dir / ".cdzl-images" / "thumbs"
            cache_dir.mkdir(parents=True, exist_ok=True)
            target = cache_dir / f"{tag}-{st.st_mtime_ns:x}-{st.st_size:x}.webp"
            if target.is_file() and target.stat().st_size > 0:
                return target
            tmp = cache_dir / f"{target.name}.{os.getpid()}.{threading.get_ident()}.tmp"
            try:
                with Image.open(src) as im:
                    im = ImageOps.exif_transpose(im)
                    resample = getattr(Image, "Resampling", Image).LANCZOS
                    im.thumbnail((640, 640), resample)
                    if im.mode not in ("RGB", "RGBA"):
                        im = im.convert("RGBA" if "transparency" in im.info else "RGB")
                    im.save(tmp, format="WEBP", quality=82, method=4)
                os.replace(tmp, target)
            finally:
                if tmp.exists():
                    try:
                        tmp.unlink()
                    except OSError:
                        pass
            # 顺手清理同一张原图的旧版本缩略图
            for old in cache_dir.glob(f"{tag}-*.webp"):
                if old != target:
                    try:
                        old.unlink()
                    except OSError:
                        pass
            return target
        except Exception:  # noqa: BLE001
            return None

    def _send_file_stream(self, path: pathlib.Path, ctype: str, status: int = 200, extra=None):
        st = path.stat()
        headers = {"Accept-Ranges": "bytes", "ETag": f'"{st.st_mtime_ns:x}-{st.st_size:x}"'}
        if ctype.startswith("image/"):
            # 允许浏览器存本地副本，每次用 ETag 轻量校验（没变就回 304，不再重传几 MB 原图）
            headers["Cache-Control"] = "private, no-cache"
        headers.update(extra or {})
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(headers.get("Content-Length", st.st_size)))
        for k, v in headers.items():
            if k != "Content-Length":
                self.send_header(k, v)
        self.end_headers()
        if status == 304:
            return
        with path.open("rb") as f:
            while True:
                chunk = f.read(256 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def _serve_media(self, path: pathlib.Path, proj_dir: Optional[pathlib.Path] = None, thumb: bool = False):
        """项目内的静态文件（图片/视频/缩略图），带最小 Range 支持。

        浏览器拖进度条和 iOS Safari 播视频都依赖 206，只返回整文件会退化成
        「先下完再播」。这里只支持单区间 bytes=start-end，够用且不会写错。
        图片支持 thumb=1 返回小缩略图，并支持 ETag 条件请求（304）。
        """
        # Only plain files below this account's project tree may be streamed.
        # Refuse linked components even if they point into another owned project.
        try:
            resolved = path.resolve(strict=True)
            resolved.relative_to(projects_dir())
        except (OSError, RuntimeError, ValueError):
            return self._err(404, "文件不存在")
        if resolved != path or not resolved.is_file():
            return self._err(404, "文件不存在")

        target = path
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if thumb and ctype.startswith("image/"):
            t = self._thumb_for(path, proj_dir)
            if t is not None:
                try:
                    t_res = t.resolve(strict=True)
                    t_res.relative_to(projects_dir())
                    if t_res == t and t.is_file():
                        target = t
                        ctype = "image/webp"
                except (OSError, RuntimeError, ValueError):
                    pass

        size = target.stat().st_size
        etag = f'"{target.stat().st_mtime_ns:x}-{target.stat().st_size:x}"'
        rng = self.headers.get("Range")
        inm = self.headers.get("If-None-Match")
        if inm and not rng and ctype.startswith("image/"):
            tags = [s.strip() for s in inm.split(",")]
            if "*" in tags or etag in tags:
                return self._send_file_stream(target, ctype, 304, {"Content-Length": 0})
        if rng and rng.startswith("bytes="):
            # 注意：rng[6:] 已经去掉了 "bytes="，正则里不能再写前缀
            m = re.match(r"(\d*)-(\d*)", rng[6:])
            if m:
                start = int(m.group(1) or 0)
                end = int(m.group(2)) if m.group(2) else size - 1
                end = min(end, size - 1)
                if start <= end:
                    chunk_len = end - start + 1
                    self.send_response(206)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(chunk_len))
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                    self.send_header("Accept-Ranges", "bytes")
                    self.send_header("ETag", etag)
                    if ctype.startswith("image/"):
                        self.send_header("Cache-Control", "private, no-cache")
                    self.end_headers()
                    with target.open("rb") as f:
                        f.seek(start)
                        remaining = chunk_len
                        while remaining > 0:
                            buf = f.read(min(256 * 1024, remaining))
                            if not buf:
                                break
                            remaining -= len(buf)
                            self.wfile.write(buf)
                    return
        return self._send_file_stream(target, ctype, 200)

    def _serve_remote_video(self, ep: str, name: str):
        """把 .188 上 ComfyUI output 里的成片代理给浏览器。

        为什么走 ComfyUI 的 /view 而不另起文件服务：.88 到 .188 之间已经有
        ssh 隧道（cdzl-comfy-tunnel），ComfyUI 的 /view 原生支持 Range（实测 206），
        浏览器能直接拖进度条，不用再维护一个只读文件服务。
        """
        if not re.match(r"^EP[0-9A-Za-z_-]+$", ep or ""):
            return self._err(400, "非法的集号")
        if not re.match(r"^[\w\u4e00-\u9fa5.\-]+$", name or "") or ".." in name:
            return self._err(400, "非法的文件名")

        # 本人目录是唯一默认读取目标。账号体系之前的成片在共享旧目录里，
        # 默认绝不回退（旧目录不分账号，回退等于让所有登录用户读到别人的旧片）；
        # 只有 DRAMA_LEGACY_VIDEO_OWNERS 显式列出的账号才允许只读回退一次。
        from .workspace_scope import current_workspace
        try:
            workspace = current_workspace()
            subdir = workspace.video_directory(config.video_subdir_prefix, ep)
        except ValueError:
            return self._err(400, "成片目录配置或集号无效")
        fallback = None
        if workspace.owner in config.legacy_video_owners:
            fallback = {'filename': name,
                        'subfolder': f'{config.video_subdir_prefix}/{ep}',
                        'type': 'output'}
        return self._stream_render(
            {'filename': name, 'subfolder': subdir, 'type': 'output'}, False, fallback)

    def _stream_render(self, location: dict, download: bool, fallback=None):
        name = location['filename']
        candidates = [location] + ([fallback] if fallback else [])
        resp = None
        for index, candidate in enumerate(candidates):
            url = f"{config.comfy_url}/view?{urllib.parse.urlencode(candidate)}"
            req = urllib.request.Request(url)
            rng = self.headers.get("Range")
            if rng:
                req.add_header("Range", rng)
            try:
                resp = urllib.request.urlopen(req, timeout=30)
                break
            except urllib.error.HTTPError as e:
                if e.code == 404 and index + 1 < len(candidates):
                    # 已授权账号：本人目录没有，再只读试一次旧目录
                    continue
                return self._err(404 if e.code == 404 else 502,
                                 f"取不到成片 {name}（ComfyUI 返回 {e.code}）")
            except Exception as e:  # noqa: BLE001
                return self._err(502, f"连不上 ComfyUI（{config.comfy_url}）：{e}")
        if resp is None:
            return self._err(404, f"取不到成片 {name}")

        try:
            self.send_response(resp.status)
            self.send_header("Content-Type", resp.headers.get("Content-Type") or "video/mp4")
            if download:
                self.send_header('Content-Disposition', f'attachment; filename="{name}"')
            if not resp.headers.get('Content-Length'):
                self.close_connection = True
                self.send_header('Connection', 'close')
            for h in ("Content-Length", "Content-Range"):
                v = resp.headers.get(h)
                if v:
                    self.send_header(h, v)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "private, no-store")
            self.end_headers()
            while True:
                chunk = resp.read(256 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass  # 用户拖进度条/关页面会主动断开，正常现象
        finally:
            resp.close()

    def _read_raw(self) -> bytes:
        """读请求体，必须支持 Transfer-Encoding: chunked。

        Spring 的 RestClient + SimpleClientHttpRequestFactory 发 JSON 时走 chunked，
        只按 Content-Length 读会拿到空体，下游表现就是「参数莫名缺失」
        （真实踩过：经 console 透传建项目一律报「剧名不能为空」，直连 sidecar 却正常）。
        """
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            chunks = []
            while True:
                line = self.rfile.readline(65536).strip()
                if not line:
                    break
                try:
                    size = int(line.split(b";")[0], 16)
                except ValueError:
                    break
                if size == 0:
                    # 吃掉 trailer 段，保证 keep-alive 连接干净
                    while True:
                        trailer = self.rfile.readline(65536)
                        if trailer in (b"\r\n", b"\n", b""):
                            break
                    break
                chunks.append(self.rfile.read(size))
                self.rfile.read(2)  # 每块结尾的 CRLF
            return b"".join(chunks)
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def _body(self) -> dict:
        raw = self._read_raw()
        if not raw.strip():
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return {}

    def _static(self, rel: str):
        path = (WEB_DIR / rel).resolve()
        if not str(path).startswith(str(WEB_DIR.resolve())) or not path.is_file():
            return self._err(404, "not found")
        data = path.read_bytes()
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text") else ""))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _sse_open(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True

    def _sse(self, event: str, data: dict):
        self.wfile.write(
            f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode("utf-8")
        )
        self.wfile.flush()

    @staticmethod
    def _scan_dir(pid: str) -> pathlib.Path:
        """项目 id 只允许单段安全字符：scan 走目录名而不是 Project.load，
        是因为看板要能看见「目录在、元数据坏了」的项目。"""
        if not re.match(r"^[\w\u4e00-\u9fa5.\-]+$", pid or "") or ".." in pid:
            raise FileNotFoundError("非法的项目 id")
        d = project_dir(pid)
        if not d.is_dir():
            raise FileNotFoundError(f"项目不存在：{pid}")
        return d

    @staticmethod
    def _ep(query: dict, proj: Project) -> str:
        """解析分集参数。

        以前这里写的是「传了 ep 但不在列表里就回退到第一集」。
        结果是：客户端拼错参数名（episode=）或传了还不存在的集时，
        门禁会把结论写到第一集上——看起来全部通过，实际一条都没记账。
        现在只要显式指定了集，就必须真实存在，否则 404。
        """
        eps = proj.episodes()
        raw = (query.get("ep") or query.get("episode") or [None])[0]
        if raw:
            if raw not in eps:
                raise FileNotFoundError(f"没有这一集：{raw}（现有：{', '.join(eps) or '无'}）")
            return raw
        if eps:
            return eps[0]
        raise FileNotFoundError("项目里还没有分集，先新建一集")

    @staticmethod
    def _stage_block_text(proj: Project, stage, episode: str) -> Optional[str]:
        """给前端按钮/提示面板看的不可跑原因：block_reason 之外，补上「需先通过 X」的具体前置名。"""
        br = proj.block_reason(stage, episode)
        if br:
            return br
        if stage.id in proj.passed(episode) or proj.can_run(stage, episode):
            return None
        analyze_required = pipeline._analyze_required(proj)
        breakdown_required = pipeline._breakdown_required(proj)
        need = [
            BY_ID[d].name for d in stage.deps
            if d not in proj.passed(episode) and (
                not BY_ID[d].optional
                or (d == "analyze" and analyze_required)
                or (d == "breakdown" and breakdown_required)
            )
        ]
        if need:
            return f"{stage.name} 需要先通过：{'、'.join(need)}"
        return None

    # ---------- 路由 ----------

    def do_GET(self):
        target = urllib.parse.urlsplit(self.path)
        if target.path in ('/api/renders', '/api/renders/video'):
            from .render_routes import render_request
            params = urllib.parse.parse_qs(target.query, keep_blank_values=True)
            return render_request(self, params, config.video_subdir_prefix,
                                  playback=target.path == '/api/renders/video')
        parsed = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(parsed.query)
        path = parsed.path
        # 中文项目名走 URL 时是 percent-encoded，必须解码后再匹配目录名
        seg = [urllib.parse.unquote(s) for s in path.split("/") if s]
        try:
            if path in ("/", "/index.html"):
                return self._static("index.html")
            if path.startswith("/static/"):
                return self._static(path[len("/static/"):])
            if path == "/api/health":
                return self._json(self._health())
            if path == "/api/projects":
                return self._json({"projects": Project.list_all()})
            if path == "/api/skills":
                return self._json(skills.available())
            if path == "/api/trash":
                return self._json({"trash": _trash_list()})
            if path == "/api/llm/config":
                # LLM 运行时配置（供超导智联授权下发查询用），不回显密钥明文
                return self._json(config.describe())
            if path == "/api/llm/probe":
                # 真实探活：对目标模型发最小推理请求（可用 ?model= 指定阶段模型）
                m_param = (q.get("model") or [""])[0].strip() or None
                return self._json(llm.probe(m_param))
            if path == "/api/llm/image-probe":
                # 图片渠道自检（查 /models，不出图、不扣费）
                return self._json(images.probe())
            # PlotPilot 里写好的小说清单（工坊「原著」页的导入入口用）
            if path == "/api/plotpilot/novels":
                return self._json(source_import.list_novels(force=(q.get("force") or [""])[0] == "1"))

            # ---------- 进度看板（只读） ----------
            if seg[:2] == ["api", "scan"]:
                # /api/scan/video 必须排在 /api/scan/{id} 前面，否则 "video" 会被当成项目 id
                if seg[2:] == ["video"]:
                    return self._serve_remote_video(
                        (q.get("ep") or [""])[0], (q.get("name") or [""])[0]
                    )
                if len(seg) == 2:
                    return self._json({
                        "projects": scan.scan_all(root=projects_dir()) if projects_dir().is_dir() else [],
                        "stages": scan.stage_defs(),
                        "root": "projects",
                        "root_exists": projects_dir().is_dir(),
                        "allow_recheck": config.allow_recheck,
                    })
                pid = seg[2]
                proj_dir = self._scan_dir(pid)
                if len(seg) == 3:
                    return self._json(scan.scan_project(proj_dir))
                if seg[3] == "files" and len(seg) == 4:
                    return self._json({"id": pid, "files": scan.file_tree(proj_dir)})
                # 原著章节目录（逐章清单）。全量扫描里只带汇总数字，这里给完整列表
                if seg[3] == "source" and len(seg) == 4:
                    sc = scan.scan_project(proj_dir)
                    src = sc.get("source") or {"state": "none"}
                    return self._json({"id": pid, **src})
                # 某一章的提取正文。章号只收数字，路径由它拼出来，不接受外部传路径
                if seg[3] == "chapter" and len(seg) == 5:
                    if not re.fullmatch(r"[0-9]{1,7}", seg[4]):
                        return self._err(400, "章号必须是数字")
                    return self._json(scan.read_source_chapter(proj_dir, int(seg[4])))
                # 某一章的原著原文（不是拆解提取）。章号同样只收数字
                if seg[3] == "original" and len(seg) == 5:
                    if not re.fullmatch(r"[0-9]{1,7}", seg[4]):
                        return self._err(400, "章号必须是数字")
                    return self._json(scan.read_original(proj_dir, int(seg[4])))
                # 逐章拆解的进度（后台线程在跑，页面轮询这里）
                if seg[3:] == ["source", "extract"] and len(seg) == 5:
                    return self._json(source_extract.status(pid, proj_dir))
                # 书级汇总（整本书的 S1 + S3–S5）：进度 / 产物
                if seg[3:] == ["source", "book"] and len(seg) == 5:
                    return self._json(source_book.status(pid, proj_dir))
                # 这本原著在 PlotPilot 里写到哪了、比导入时多出几章
                if seg[3:] == ["source", "binding"] and len(seg) == 5:
                    return self._json(source_import.binding(proj_dir))
                if seg[3] == "file" and len(seg) == 4:
                    rel = (q.get("rel") or [""])[0]
                    thumb = (q.get("thumb") or [""])[0] in ("1", "true", "yes")
                    return self._serve_media(proj_dir / scan.safe_rel(rel), proj_dir=proj_dir, thumb=thumb)
                return self._err(404, f"未知路径 {path}")

            # ---------- 连载记忆 ----------
            if seg[:2] == ["api", "projects"] and len(seg) == 4 and seg[3] == "memory":
                proj = Project.load(seg[2])
                from . import memory
                ep = (q.get("ep") or [None])[0]
                return self._json({
                    "files": memory.read_files(proj),
                    "check": memory.check_consistency(proj, ep),
                    "total_chars": sum(len(f["text"].strip()) for f in memory.read_files(proj)),
                })

            if seg[:2] == ["api", "projects"] and len(seg) >= 3:
                proj = Project.load(seg[2])
                if len(seg) == 3:
                    return self._json(self._project_view(proj, self._ep(q, proj)))
                if seg[3] == "doc" and len(seg) == 5:
                    stage = BY_ID.get(seg[4])
                    if not stage:
                        return self._err(404, "阶段不存在")
                    ep = self._ep(q, proj)
                    return self._json({"stage": stage.id, "doc": stage.doc,
                                       "path": f"{EPISODE_DIR}/{ep}/{stage.doc}",
                                       "text": proj.read_doc(stage, ep)})
                if seg[3] == "doc" and len(seg) >= 6 and seg[5] == "versions":
                    stage = BY_ID.get(seg[4])
                    if not stage:
                        return self._err(404, "阶段不存在")
                    ep = self._ep(q, proj)
                    if len(seg) == 6:
                        return self._json({"stage": stage.id, "ep": ep,
                                           "versions": proj.list_versions(stage, ep)})
                    if len(seg) == 7:
                        return self._json({"stage": stage.id, "ep": ep, "id": seg[6],
                                           "text": proj.read_version(stage, ep, seg[6])})
                    return self._err(404, f"未知路径 {path}")
                # ---------- 阶段配图：提示词条目 / 已保存图库 ----------
                if seg[3] == "images":
                    if len(seg) == 4:
                        ep = (q.get("ep") or [""])[0]
                        return self._json(images.list_saved(proj, ep))
                    if len(seg) == 5 and seg[4] == "prompts":
                        stage_id = (q.get("stage") or [""])[0] or "image-prompts"
                        ep = self._ep(q, proj)
                        return self._json(images.entries(proj, ep, stage_id))
                    if len(seg) == 5 and seg[4] == "delivery":
                        return self._json(images.delivery(proj, self._ep(q, proj)))
                    if len(seg) == 5 and seg[4] == "batch":
                        return self._json(images.batch_status(proj, (q.get("batch_id") or [""])[0]))
                    if len(seg) == 5 and seg[4] == "gen-task":
                        return self._json(images.gen_task_status(proj, self._ep(q, proj)))
                    if len(seg) == 5 and seg[4] == "candidates":
                        return self._json(images.recent_candidates(
                            proj, self._ep(q, proj), (q.get("limit") or [6])[0]))
                # 审查回环：解析 REV-* 问题单并路由到责任阶段
                if seg[3] == "review-loop" and len(seg) == 4:
                    return self._json(review_loop.summary(proj, self._ep(q, proj)))
                # 各阶段 token/耗时分位数、截断率与门禁一次通过率
                if seg[3] == "usage-stats" and len(seg) == 4:
                    return self._json(usage_stats.summary(proj))
                # 只读问答抽屉：为什么锁着 / 喂了什么 / 改了影响谁 / 上版改了什么
                if seg[3] == "qa" and len(seg) == 4:
                    return self._json(qa.overview(proj, self._ep(q, proj), (q.get("stage") or [""])[0]))
                # 4 产物轻量契约：manifest 重建 + 跨条目引用完整性分级检查
                if seg[3] == "contract-check" and len(seg) == 4:
                    return self._json(contract.report(proj, self._ep(q, proj), rebuild=True))
                # 成本质量周报 / 趋势报表（按周、按集、基线对比）
                if seg[3] == "cost-report" and len(seg) == 4:
                    return self._json(cost_report.report(proj))
                # 开工台 / 交付台汇总：跨集阶段矩阵、缺漏、未绑定图、MUSIC 缺类、契约 blocker
                if seg[3] == "delivery-report" and len(seg) == 4:
                    return self._json(delivery.report(proj))
                if seg[3] == "pack" and len(seg) == 4:
                    return self._json(self._pack(proj, self._ep(q, proj)))
                # 配乐提示词（MUSIC-* 文本条目与提示级 lint）
                if seg[3] == "music" and len(seg) == 4:
                    return self._json(music_prompts.status(proj, self._ep(q, proj)))
                # 配乐落位（CUE-* 条目 + 时间轴 + 规则引擎预排，「音乐」页落位视图用）
                if seg[3] == "music-cue" and len(seg) == 4:
                    return self._json(music_cue.status(proj, self._ep(q, proj)))
                # 流水线快照：上次跑到哪、现在计划是什么、模型来自哪
                if seg[3] == "pipeline" and len(seg) == 4:
                    return self._json(pipeline.status(proj, self._ep(q, proj)))
                # 这一步会注入什么（不调模型）：技能正文 / 参考资料 / 上游产物
                if seg[3] == "inject" and len(seg) == 5:
                    return self._json(pipeline.preview(proj, self._ep(q, proj), seg[4]))
            return self._err(404, f"未知路径 {path}")
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except images.ImageError as e:
            return self._err(e.code, str(e))
        except (source_import.SourceImportError, source_extract.SourceExtractError) as e:
            return self._err(e.code, str(e))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            return self._err(500, str(e))

    def do_POST(self):
        if urllib.parse.urlsplit(self.path).path == '/api/renders/submit':
            from .render_entry import request_render
            return request_render(self, self._body(),
                                  template_root=os.environ.get('DRAMA_APPROVED_RENDER_ROOT'),
                                  prefix=config.video_subdir_prefix, base=config.comfy_url)
        if urllib.parse.urlsplit(self.path).path == '/api/renders/reconcile':
            from .render_routes import reconcile_render
            return reconcile_render(self, self._body(), config.video_subdir_prefix, config.comfy_url)

        parsed = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(parsed.query)
        seg = [urllib.parse.unquote(s) for s in parsed.path.split("/") if s]
        try:
            # ---------- 回收站：恢复 / 清空（彻底删除走 do_DELETE） ----------
            if seg == ["api", "trash", "empty"]:
                body = self._body()
                return self._json(trash_ops.empty_trash(body.get("confirm") is True))

            if len(seg) == 4 and seg[:2] == ["api", "trash"] and seg[3] == "restore":
                body = self._body()
                return self._json(trash_ops.restore_trash(seg[2], overwrite=body.get("overwrite") is True))

            if seg[:2] == ["api", "scan"] and len(seg) == 4 and seg[3] == "recheck":
                if not config.allow_recheck:
                    return self._err(403, "服务端已禁用复核（DRAMA_ALLOW_RECHECK=0）")
                proj_dir = self._scan_dir(seg[2])
                ep = (q.get("ep") or [""])[0]
                if not ep:
                    return self._err(400, "需要指定 ep，例如 ?ep=EP001")
                return self._json(scan.recheck(proj_dir, ep))

            # ---------- 原著导入（PlotPilot 同步 / 外部小说分片上传） ----------
            if seg[:2] == ["api", "projects"] and len(seg) >= 5 and seg[3] == "source":
                # 先把请求体读完再校验项目：早退不读 body 会让 keep-alive 连接上下一个请求串包
                body = self._body()
                proj_dir = self._scan_dir(seg[2])
                if seg[4] == "upload":
                    return self._json(source_import.upload_chunk(seg[2], proj_dir, body))
                if seg[4] == "import-plotpilot":
                    return self._json(source_import.import_plotpilot(seg[2], proj_dir, body))
                # 逐章拆解：开始（后台跑）/ 停止
                if seg[4] == "extract" and len(seg) == 5:
                    return self._json(source_extract.start(seg[2], proj_dir, body))
                if seg[4] == "extract" and len(seg) == 6 and seg[5] == "stop":
                    return self._json({"ok": source_extract.stop(seg[2]),
                                       "running": source_extract.is_running(seg[2])})
                # 全书汇总：开始（后台跑）/ 停止
                if seg[4] == "book" and len(seg) == 5:
                    return self._json(source_book.start(seg[2], proj_dir, body))
                if seg[4] == "book" and len(seg) == 6 and seg[5] == "stop":
                    return self._json({"ok": source_book.stop(seg[2]),
                                       "running": source_book.is_running(seg[2])})

            if seg == ["api", "projects"]:
                body = self._body()
                title = (body.get("title") or "").strip()
                if not title:
                    return self._err(400, "剧名不能为空")
                proj = Project.create(title, body.get("brief") or {})
                return self._json({"id": proj.meta["id"],
                                   "project": self._project_view(proj, proj.episodes()[0])})

            # 本地优先 / 质量优先路由预设：预览（apply=false）或整表套用（apply=true）
            if seg == ["api", "llm", "route-presets"]:
                try:
                    return self._json(routing.preview_or_apply(self._body()))
                except ValueError as e:
                    return self._err(400, str(e))

            # ---------- 图片渠道测试出图（全局模型设置用，纯内存预览） ----------
            if seg == ["api", "llm", "image-test"]:
                body = self._body()
                return self._json(images.test_image(str(body.get("prompt") or "")))

            if seg[:2] == ["api", "projects"] and len(seg) >= 4:
                proj = Project.load(seg[2])
                action = seg[3]

                # 分集地图：手动改某集原著区间（锁定集需 unlock=true）/ 解锁锁定区间
                if action == "episode-map" and len(seg) == 5 and seg[4] == "range":
                    body = self._body()
                    res = episode_map.update_episode_range(
                        proj,
                        str(body.get("episode_id") or ""),
                        str(body.get("chapter_range") or ""),
                        unlock=body.get("unlock") is True,
                    )
                    res["map"] = res.get("status")
                    return self._json(res)
                if action == "episode-map" and len(seg) == 5 and seg[4] == "unlock":
                    body = self._body()
                    res = episode_map.unlock_ranges(
                        proj,
                        episode_id=body.get("episode_id") or None,
                        all_flag=body.get("all") is True,
                    )
                    res["map"] = res.get("status")
                    return self._json(res)

                # 开跑前体检（只读：探活、依赖、输出上限、耗时估算）
                if action == "preflight" and len(seg) == 4:
                    body = self._body()
                    t0 = time.time()
                    res = preflight.check(proj, self._ep(q, proj), body)
                    res["preflight_ms"] = int((time.time() - t0) * 1000)
                    return self._json(res)
                if action == "images" and len(seg) == 5 and seg[4] == "bind":
                    body = self._body()
                    ep = self._ep(q, proj)
                    return self._json(images.bind_saved(
                        proj, ep, str(body.get("key") or body.get("entry_id") or ""),
                        str(body.get("rel") or ""),
                    ))
                if action == "episodes":
                    body = self._body()
                    ep = (body.get("episode") or "").strip()
                    if not ep:
                        return self._err(400, "分集号不能为空，例如 EP002")
                    return self._json(proj.scaffold(ep, body.get("title")))

                if action == "run" and len(seg) == 5:
                    return self._run_stage(proj, seg[4], self._ep(q, proj), self._body())
                # ---------- 文档版本历史：恢复某一版（覆盖前仍会自动快照当前版） ----------
                if (action == "doc" and len(seg) == 8 and seg[5] == "versions"
                        and seg[7] == "restore"):
                    stage = BY_ID.get(seg[4])
                    if not stage:
                        return self._err(404, "阶段不存在")
                    ep = self._ep(q, proj)
                    return self._json(proj.restore_version(stage, ep, seg[6]))
                # ---------- 阶段配图：生成 1–3 张候选 / 批量后台出图 / 确认保存 / 打包 ----------
                if action == "images" and len(seg) == 5 and seg[4] == "batch":
                    body = self._body()
                    ep = self._ep(q, proj)
                    return self._json(images.start_batch(
                        proj, ep, body.get("keys"), body.get("count", 1),
                        seed=body.get("seed"),
                        style_suffix=str(body.get("style_suffix") or "") if "style_suffix" in body else None,
                        ref_rel=str(body.get("ref_rel") or ""),
                        ref_rels=body.get("ref_rels"),
                        ref_roles=body.get("ref_roles"),
                        auto_ref=bool(body.get("auto_ref", True)),
                    ))
                if action == "images" and len(seg) == 5 and seg[4] == "local-dir":
                    body = self._body()
                    return self._json(images.set_local_dir_settings(
                        proj, body.get("local_dir"),
                        body.get("mirror_candidates"), body.get("mirror_confirmed"),
                    ))
                if action == "images" and len(seg) == 5 and seg[4] == "batch-stop":
                    body = self._body()
                    return self._json(images.stop_batch(proj))
                if action == "images" and len(seg) == 5 and seg[4] == "pack-zip":
                    body = self._body()
                    if body.get("all_episodes"):
                        return self._json(delivery.pack_all_images_zip(proj))
                    ep = self._ep(q, proj)
                    return self._json(images.pack_saved_zip(proj, ep))
                if action == "images" and len(seg) == 5 and seg[4] == "generate":
                    body = self._body()
                    ep = self._ep(q, proj)
                    return self._json(images.generate(
                        proj, ep, str(body.get("stage") or "image-prompts"),
                        str(body.get("prompt") or ""), str(body.get("entry_id") or ""),
                        count=body.get("count", images.PER_BATCH),
                        seed=body.get("seed"),
                        style_suffix=str(body.get("style_suffix") or "") if "style_suffix" in body else None,
                        ref_rel=str(body.get("ref_rel") or ""),
                        ref_rels=body.get("ref_rels"),
                        ref_roles=body.get("ref_roles"),
                        auto_ref=bool(body.get("auto_ref", False)),
                        entry_key=str(body.get("entry_key") or ""),
                    ))
                if action == "images" and len(seg) == 5 and seg[4] == "generate-async":
                    body = self._body()
                    ep = self._ep(q, proj)
                    return self._json(images.start_gen_task(
                        proj, ep, str(body.get("stage") or "image-prompts"),
                        str(body.get("prompt") or ""), str(body.get("entry_id") or ""),
                        count=body.get("count", 1),
                        seed=body.get("seed"),
                        style_suffix=str(body.get("style_suffix") or "") if "style_suffix" in body else None,
                        ref_rel=str(body.get("ref_rel") or ""),
                        ref_rels=body.get("ref_rels"),
                        ref_roles=body.get("ref_roles"),
                        auto_ref=bool(body.get("auto_ref", False)),
                        entry_key=str(body.get("entry_key") or ""),
                    ))
                if action == "images" and len(seg) == 5 and seg[4] == "confirm":
                    body = self._body()
                    ep = self._ep(q, proj)
                    try:
                        idx = int(body.get("index"))
                    except (TypeError, ValueError):
                        return self._err(400, "缺少候选序号 index")
                    return self._json(images.confirm(
                        proj, ep, str(body.get("gen_id") or ""), idx,
                        str(body.get("entry_id") or ""), str(body.get("stage") or ""),
                        str(body.get("prompt") or ""),
                    ))
                # ---------- 流水线编排（逐步确认 / 一键跑本集） ----------
                if action == "pipeline" and len(seg) == 5 and seg[4] == "run":
                    ep = self._ep(q, proj)
                    pid = proj.meta.get("id", "")
                    # 先占坑再开流：两条并发只能有一条成，另一条明确 409
                    # （不能等 SSE 头都发出去了再说"正在跑"）
                    if pipeline.busy(pid, ep):
                        return self._err(409, f"{ep} 已经有一条流水线在跑，先停止或等它跑完")
                    if gate_fix.is_fixing(pid, ep):
                        return self._err(409, f"{ep} 正在做 AI 门禁修复，等修复完成后再启动流水线")
                    return self._run_pipeline(proj, ep, self._body())
                if action == "pipeline" and len(seg) == 5 and seg[4] == "stop":
                    ep = self._ep(q, proj)
                    pid = proj.meta.get("id", "")
                    ok = pipeline.stop(pid, ep)
                    return self._json({"ok": ok, "ep": ep,
                                       "running": pipeline.is_running(pid, ep)})
                if action == "gate" and len(seg) == 6 and seg[5] == "fix":
                    # 门禁卡住 → 让 AI 按问题单改一版再重跑门禁（单轮，不谎报通过）。
                    # 走 SSE + 心跳：修复要模型重写整份文档，可能几分钟，普通 JSON
                    # 请求会被链路上 15s 的 proxy_read_timeout 掐断。
                    stage = BY_ID.get(seg[4])
                    if not stage:
                        return self._err(404, "阶段不存在")
                    ep = self._ep(q, proj)
                    pid = proj.meta.get("id", "")
                    if pipeline.busy(pid, ep):
                        return self._err(409, f"{ep} 正在跑流水线，先停止或等它跑完再修")
                    # 先占互斥锁再开 SSE：重复点击直接 409，不会两个线程并发改写同一篇文档
                    if not gate_fix.try_begin_fix(pid, ep):
                        return self._err(409, f"{ep} 已有一个 AI 修复正在运行，请等它完成（可在正文区看实时进度），不要重复点击")
                    try:
                        body = self._body()
                    except Exception:
                        gate_fix.end_fix(pid, ep)
                        raise
                    try:
                        return self._run_gate_fix(proj, stage, ep, body)
                    finally:
                        gate_fix.end_fix(pid, ep)
                if action == "gate" and len(seg) == 5:
                    stage = BY_ID.get(seg[4])
                    if not stage:
                        return self._err(404, "阶段不存在")
                    return self._json(proj.gate(stage, self._ep(q, proj)))
                # ---------- 英文提示词按需中文翻译（SSE，只回给界面看，不改文档） ----------
                if action == "translate" and len(seg) == 4:
                    ep = (q.get("ep") or [""])[0]
                    return self._run_translate(proj, ep, self._body())
                # ---------- 连载记忆：检查 / 从文档同步 ----------
                if action == "memory" and len(seg) == 5 and seg[4] == "check":
                    from . import memory
                    ep = (q.get("ep") or [None])[0]
                    return self._json(memory.check_consistency(proj, ep))
                if action == "memory" and len(seg) == 5 and seg[4] == "sync":
                    from . import memory
                    ep = (q.get("ep") or [None])[0]
                    res = memory.sync_from_docs(proj, ep)
                    return self._json({**res, "files": memory.read_files(proj),
                                       "check": memory.check_consistency(proj, ep)})
                if action == "export":
                    return self._export(proj, self._ep(q, proj), self._body())
                if action == "comfy" and len(seg) == 5 and seg[4] == "mapping":
                    body = self._body()
                    proj.meta.setdefault("comfy", {})["mapping"] = body.get("mapping") or {}
                    proj.save()
                    return self._json({"ok": True, "mapping": proj.meta["comfy"]["mapping"]})
                if action == "comfy" and len(seg) == 5 and seg[4] == "template":
                    wf = self._body().get("workflow")
                    if not isinstance(wf, dict):
                        return self._err(400, "workflow 必须是 API 格式 JSON 对象")
                    (proj.path / "模板.json").write_text(
                        json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8"
                    )
                    return self._json({"ok": True, "nodes": sorted(wf.keys())[:40]})
            return self._err(404, f"未知路径 {parsed.path}")
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except images.ImageError as e:
            return self._err(e.code, str(e))
        except (source_import.SourceImportError, source_extract.SourceExtractError,
                source_book.SourceBookError, episode_map.MapEditError, trash_ops.TrashError) as e:
            return self._err(e.code, str(e))
        except DramaToolError as e:
            # 官方脚本缺失 / 执行失败属于「服务端能力不可用」，不是请求写错了
            return self._err(503, str(e))
        except llm.LLMError as e:
            return self._err(502, str(e))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            return self._err(500, str(e))

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(parsed.query)
        seg = [urllib.parse.unquote(s) for s in parsed.path.split("/") if s]
        try:
            # 写入 LLM 运行时配置（授权下发用）。落盘 + 内存立即生效，无需重启。
            if seg == ["api", "llm", "config"]:
                return self._json({"ok": True, "config": config.apply_runtime(self._body())})

            # 阶段级模型/上限 + 图片模型 + 云端增强/备用渠道设置（界面「模型与图片设置」保存）
            if seg == ["api", "llm", "stages"]:
                body = self._body()
                kw = {
                    "models": body.get("stage_models"),
                    "max_tokens": body.get("stage_max_tokens"),
                    "image_model": body.get("image_model"),
                    "image_size": body.get("image_size"),
                    "image_base_url": body.get("image_base_url"),
                    "cloud_allow": body.get("cloud_allow") if isinstance(body.get("cloud_allow"), bool) else None,
                    "cloud_mode": body.get("cloud_mode") if isinstance(body.get("cloud_mode"), str) else None,
                    "cloud_model": body.get("cloud_model") if isinstance(body.get("cloud_model"), str) else None,
                    "cloud_base_url": body.get("cloud_base_url") if isinstance(body.get("cloud_base_url"), str) else None,
                    "image_style_suffix": body.get("image_style_suffix") if isinstance(body.get("image_style_suffix"), str) else None,
                    "llm_backup_base_url": body.get("llm_backup_base_url") if isinstance(body.get("llm_backup_base_url"), str) else None,
                    "llm_backup_model": body.get("llm_backup_model") if isinstance(body.get("llm_backup_model"), str) else None,
                    "llm_failover": body.get("llm_failover") if isinstance(body.get("llm_failover"), bool) else None,
                    "cloud_api_key": body.get("cloud_api_key") if isinstance(body.get("cloud_api_key"), str) else None,
                    "llm_backup_api_key": body.get("llm_backup_api_key") if isinstance(body.get("llm_backup_api_key"), str) else None,
                    "cloud_price_in": body.get("cloud_price_in") if isinstance(body.get("cloud_price_in"), (int, float)) and not isinstance(body.get("cloud_price_in"), bool) else None,
                    "cloud_price_out": body.get("cloud_price_out") if isinstance(body.get("cloud_price_out"), (int, float)) and not isinstance(body.get("cloud_price_out"), bool) else None,
                }
                if "image_seed" in body:
                    kw["image_seed"] = body.get("image_seed")
                return self._json({"ok": True, "config": config.set_stage_settings(**kw)})

            # 改项目元信息（剧名 / 简报）
            if seg[:2] == ["api", "projects"] and len(seg) == 3:
                proj = Project.load(seg[2])
                applied = proj.update_meta(self._body())
                return self._json({"ok": True, "applied": applied,
                                   "project": self._project_view(proj, self._ep(q, proj))})

            if seg[:2] == ["api", "projects"] and len(seg) == 5 and seg[3] == "doc":
                proj = Project.load(seg[2])
                stage = BY_ID.get(seg[4])
                if not stage:
                    return self._err(404, "阶段不存在")
                ep = self._ep(q, proj)
                proj.write_doc(stage, ep, self._body().get("text") or "")
                try:
                    proj.record_manual_edit(stage.id, ep)
                except Exception:  # noqa: BLE001
                    pass
                return self._json({"ok": True, "chars": proj.doc_chars(stage, ep)})

            # 保存某一封记忆文件（key 或中文文件名均可）
            if seg[:2] == ["api", "projects"] and len(seg) == 5 and seg[3] == "memory":
                proj = Project.load(seg[2])
                from . import memory
                out = memory.write_file(proj, seg[4], self._body().get("text") or "")
                return self._json(out)
            return self._err(404, "未知路径")
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except DramaToolError as e:
            return self._err(400, str(e))

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(parsed.query)
        seg = [urllib.parse.unquote(s) for s in parsed.path.split("/") if s]
        try:
            # 彻底删除回收站里的单项（永久删除，必须 confirm=true）
            if len(seg) == 3 and seg[:2] == ["api", "trash"]:
                body = self._body()
                return self._json(trash_ops.purge_trash(seg[2], confirm=body.get("confirm") is True))

            # 删整项目：必须显式 confirm=true，避免误点直接蒸发一个项目
            if seg[:2] == ["api", "projects"] and len(seg) == 3:
                body = self._body()
                if not body.get("confirm"):
                    return self._err(400, "删除项目需要 confirm=true 二次确认")
                proj = Project.load(seg[2])
                out = proj.archive()
                return self._json({"ok": True, **out})

            # 撤销授权：清除 LLM 运行时覆盖，回到环境变量基线
            if seg == ["api", "llm", "config"]:
                return self._json({"ok": True, "config": config.reset_runtime()})

            # 删整集
            if seg[:2] == ["api", "projects"] and len(seg) == 5 and seg[3] == "episodes":
                proj = Project.load(seg[2])
                return self._json({"ok": True, **proj.delete_episode(seg[4])})

            # 删某集某阶段的文档
            if seg[:2] == ["api", "projects"] and len(seg) == 5 and seg[3] == "doc":
                proj = Project.load(seg[2])
                stage = BY_ID.get(seg[4])
                if not stage:
                    return self._err(404, "阶段不存在")
                return self._json({"ok": True, **proj.delete_doc(stage, self._ep(q, proj))})

            return self._err(404, f"未知路径 {parsed.path}")
        except trash_ops.TrashError as e:
            return self._err(e.code, str(e))
        except FileNotFoundError as e:
            return self._err(404, str(e))
        except DramaToolError as e:
            return self._err(400, str(e))
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            return self._err(500, str(e))

    # ---------- 业务 ----------

    def _health(self):
        avail = skills.available()
        needed = {s.skill: bool(avail["skills"].get(s.skill)) for s in STAGES}
        tools = sorted(
            p.name for p in (skills.skills_root() / "short-drama" / "scripts").glob("*.py")
        ) if (skills.skills_root() / "short-drama" / "scripts").is_dir() else []
        return {
            "ok": True,
            "config": config.describe(),
            "skills_root": avail["root"],
            "skills": needed,
            "missing": [k for k, v in needed.items() if not v],
            "official_tools": tools,
            "stages": [
                {"id": s.id, "name": s.name, "doc": s.doc, "deps": s.deps,
                 "optional": s.optional, "hint": s.hint}
                for s in STAGES
            ],
        }

    def _project_view(self, proj: Project, episode: str) -> dict:
        states = proj.states(episode)
        eps = proj.episodes()
        # 按（阶段, 技能指纹）聚合的门禁通过率：换 SKILL.md 前后一比就知道有没有用。
        # 数据来自 episodes[ep]["steps"]，只有流水线真跑过才非空。
        from . import scan as _scan
        src_scan = None
        src_one = None
        try:
            src_one = _scan.scan_source(proj.path, with_chapters=False)
            src_scan = src_one if src_one.get("state") != "none" else None
        except Exception:  # noqa: BLE001
            src_scan = None
        try:
            _ev = impact.evaluate(proj, episode)
            imp_details = _ev.get("details") or {}
            _by_id = {s.id: s.name for s in STAGES}
            stale_summary = {
                "count": len(_ev["stale"]),
                "stale": _ev["stale"],
                "upstream_stale": _ev["upstream_stale"],
                "skill_stale": _ev.get("skill_stale") or [],
                "image_changed": _ev.get("image_changed") or [],
                "items": [
                    {"stage": sid, "name": _by_id.get(sid, sid),
                     "upstream_changed": bool(imp_details[sid]["upstream_changed"]),
                     "own_modified": bool(imp_details[sid]["own_modified"]),
                     "changed_deps": imp_details[sid]["changed_deps"],
                     "reasons": imp_details[sid]["reasons"]}
                    for sid in _ev["stale"] if sid in imp_details
                ],
            }
        except Exception:  # noqa: BLE001
            stale_summary = {"count": 0, "stale": [], "upstream_stale": [], "items": []}
            imp_details = {}
        try:
            music_summary = music_prompts.status(proj, episode)
        except Exception:  # noqa: BLE001
            music_summary = {"ep": episode, "count": 0, "entries": [], "issues": [], "missing_kinds": []}
        return {
            "id": proj.meta["id"],
            "title": proj.meta["title"],
            "brief": proj.meta.get("brief", {}),
            "target_video_model": proj.target_video_model(),
            "source": src_scan,
            "source_estimate": _scan.estimate_source_range(
                proj.path, proj.meta.get("brief"), src=src_one
            ) if src_scan else None,
            # 书级汇总产物与分集地图状态：工作台提示条 / 集数变更确认弹窗用
            "source_book": source_book.brief_status(proj.path),
            "episode_map": episode_map.status(proj),
            "created": proj.meta.get("created"),
            "updated": proj.meta.get("updated"),
            "episode": episode,
            "episodes": eps,
            "states": states,
            "stale": stale_summary,
            "music": music_summary,
            "stages": [
                {
                    "id": s.id, "name": s.name, "doc": s.doc, "deps": s.deps,
                    "optional": s.optional, "hint": s.hint,
                    "status": states.get(s.id),
                    "can_run": proj.can_run(s, episode),
                    # 不可跑原因（含「需先通过：对标拆解/原著分析」），给前端按钮 tooltip 与提示面板直接展示
                    "block_reason": self._stage_block_text(proj, s, episode),
                    "chars": proj.doc_chars(s, episode),
                    "gate": proj.meta.get("episodes", {}).get(episode, {}).get(s.id, {}).get("gate"),
                    "stale": bool((imp_details.get(s.id) or {}).get("stale")),
                    "upstream_stale": bool((imp_details.get(s.id) or {}).get("upstream_changed")),
                    "stale_reasons": (imp_details.get(s.id) or {}).get("reasons") or [],
                    "skill_stale": bool((imp_details.get(s.id) or {}).get("skill_changed")),
                    "skill_stale_reasons": (imp_details.get(s.id) or {}).get("skill_reasons") or [],
                    "image_changed": bool((imp_details.get(s.id) or {}).get("image_changed")),
                }
                for s in STAGES
            ],
            "comfy": proj.meta.get("comfy", {}),
            "has_template": (proj.path / "模板.json").is_file(),
            "progress": proj.progress(),
            "skill_stats": _scan.skill_gate_stats(proj.meta.get("episodes") or {}),
        }

    def _run_stage(self, proj: Project, sid: str, episode: str, body: dict):
        stage = BY_ID.get(sid)
        if not stage:
            return self._err(404, "阶段不存在")
        if not proj.can_run(stage, episode):
            reason = self._stage_block_text(proj, stage, episode)
            if reason:
                return self._err(409, reason)
            analyze_required = pipeline._analyze_required(proj)
            breakdown_required = pipeline._breakdown_required(proj)
            need = [
                BY_ID[d].name for d in stage.deps
                if d not in proj.passed(episode) and (
                    not BY_ID[d].optional
                    or (d == "analyze" and analyze_required)
                    or (d == "breakdown" and breakdown_required)
                )
            ]
            return self._err(409, (
                f"{stage.name} 需要先通过：{'、'.join(need)}"
                if need else f"{stage.name} 当前不能运行（上游还没通过）"
            ))

        self._sse_open()
        stop_beat = _start_heartbeat(self, config.sse_heartbeat)
        try:
            try:
                skill = load_skill_for(stage)
            except FileNotFoundError as e:
                return self._sse("error", {"message": str(e)})

            messages = build_messages(stage, skill, proj, episode, body.get("instruction") or "")
            proj.mark_running(stage, episode)
            chunks = []
            try:
                for delta in llm.stream(messages, stage=stage,
                                       tag=llm.usage_tag(proj.meta.get("id", ""), stage, episode)):
                    chunks.append(delta)
                    self._sse("delta", {"text": delta})
            except llm.LLMError as e:
                return self._sse("error", {"message": str(e)})
            except Exception as e:  # noqa: BLE001
                traceback.print_exc()
                return self._sse("error", {"message": f"生成中断：{e}"})

            text = "".join(chunks).strip()
            if text.startswith("```"):
                text = "\n".join(text.splitlines()[1:])
                if text.rstrip().endswith("```"):
                    text = text.rstrip()[:-3]
            if not text:
                return self._sse("error", {"message": "模型返回空内容，检查模型是否支持长上下文"})
            proj.write_doc(stage, episode, text)
            gate = proj.gate(stage, episode)
            if gate.get("ok"):
                pipeline.after_stage_pass(proj, stage, episode)
            self._sse("done", {"chars": len(text), "gate": gate,
                               "episodes": proj.episodes()})
        finally:
            stop_beat.set()
            try:
                proj.mark_idle(episode)
            except Exception:  # noqa: BLE001
                pass

    def _run_gate_fix(self, proj: Project, stage, episode: str, body: dict):
        """门禁卡住后的 AI 修复（SSE）：心跳保活 + 实时 delta / fix_progress，修完发 fix_done / error。"""
        self._sse_open()
        stop_beat = _start_heartbeat(self, config.sse_heartbeat)
        disconnected = threading.Event()

        def _push(event: str, data: dict) -> None:
            if disconnected.is_set():
                raise BrokenPipeError("client disconnected")
            self._sse(event, data)

        try:
            try:
                eb = body.get("extra_blockers")
                res = gate_fix.fix(
                    proj, stage, episode, str(body.get("instruction") or ""),
                    extra_blockers=eb if isinstance(eb, list) else None,
                    use_cloud=bool(body.get("use_cloud")),
                    upgrade_reason=str(body.get("upgrade_reason") or ""),
                    on_delta=lambda d: _push("delta", {"text": d, "kind": "gate_fix"}),
                    on_event=_push,
                )
            except (BrokenPipeError, ConnectionResetError):
                disconnected.set()
                raise
            except (gate_fix.GateFixError, llm.LLMError) as e:
                return self._sse("error", {"message": str(e)})
            if not disconnected.is_set():
                self._sse("fix_done", res)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            try:
                self._sse("error", {"message": f"AI 修复失败：{e}"})
            except Exception:  # noqa: BLE001
                pass
        finally:
            stop_beat.set()

    def _run_translate(self, proj: Project, episode: str, body: dict):
        """单条提示词英译中（SSE）：心跳保活，边译边发 delta，结束发 done / error。"""
        self._sse_open()
        stop_beat = _start_heartbeat(self, config.sse_heartbeat)
        try:
            tag = llm.usage_tag(proj.meta.get("id", ""), "translate", episode)
            chunks = []
            started = time.time()
            think_state = {"chars": 0, "last": 0.0, "sent": 0}

            def _send_think():
                think_state["last"] = time.time()
                think_state["sent"] = think_state["chars"]
                self._sse("thinking", {
                    "chars": think_state["chars"],
                    "elapsed": int(time.time() - started),
                })

            def _on_think(piece: str):
                think_state["chars"] += len(piece or "")
                # 第一次思考立即回报，之后最多每 1.2s 发一次进度，避免刷爆 SSE
                if time.time() - think_state["last"] >= 1.2:
                    try:
                        _send_think()
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        pass

            try:
                for delta in translate.translate_stream(
                    str(body.get("text") or ""), tag=tag, on_reasoning=_on_think
                ):
                    chunks.append(delta)
                    self._sse("delta", {"text": delta})
            except (translate.TranslateError, llm.LLMError) as e:
                return self._sse("error", {"message": str(e)})
            if think_state["chars"] > think_state["sent"]:
                try:
                    _send_think()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
            if llm.finish_reason() == "length":
                return self._sse("error", {"message": "译文输出达到上限被截断，请分段翻译或重试"})
            out = "".join(chunks).strip()
            if not out:
                return self._sse("error", {"message": "模型没有返回译文"})
            self._sse("done", {"text": out, "target": "zh-CN"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            try:
                self._sse("error", {"message": f"翻译失败：{e}"})
            except Exception:  # noqa: BLE001
                pass
        finally:
            stop_beat.set()

    def _run_pipeline(self, proj: Project, episode: str, body: dict):
        """流水线 SSE：逐个阶段推进，边跑边把事件写回浏览器。

        和 _run_stage 的区别：这里一次请求可能跨多个阶段（auto 模式），
        所以每一步都单独发 step_start / step_done，前端能看见"现在在第几步"。
        停止由 pipeline.stop() 置位，迭代到下一个 chunk 就退出 ——
        半截正文不落盘，避免把残稿当成草稿继续往下游喂。
        """
        self._sse_open()
        progress: dict = {"thinking_chars": 0}
        stop_beat = _start_heartbeat(self, config.sse_heartbeat, progress=progress)
        gen = None
        try:
            mode = (body.get("mode") or "step").lower()
            raw_stages = body.get("stages")
            stage_list = (
                [str(x) for x in raw_stages if isinstance(x, str) and x.strip()]
                if isinstance(raw_stages, list)
                else None
            )
            gen = pipeline.run(
                proj,
                episode,
                mode=mode,
                instruction=body.get("instruction") or "",
                stage_id=(body.get("stage") or None),
                include_optional=bool(body.get("include_optional")),
                overwrite=bool(body.get("overwrite")),
                all_episodes=bool(body.get("all_episodes")),
                stages=stage_list or None,
                use_cloud=bool(body.get("use_cloud")),
                upgrade_reason=str(body.get("upgrade_reason") or ""),
                progress=progress,
                batch_episodes=(
                    [str(x).strip().upper() for x in body.get("batch_episodes")
                     if isinstance(x, str) and str(x).strip()]
                    if isinstance(body.get("batch_episodes"), list)
                    else None
                ),
            )
            for event, payload in gen:
                self._sse(event, payload)
        except (BrokenPipeError, ConnectionResetError):
            # 用户关页面 / 网关断开：请求停止，别让模型继续白跑
            pipeline.stop(proj.meta.get("id", ""), episode)
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            try:
                self._sse("error", {"message": f"流水线中断：{e}"})
            except Exception:  # noqa: BLE001
                pass
        finally:
            # 主动关闭生成器，让 pipeline.run 的 finally 立即执行并收尾状态
            if gen is not None:
                try:
                    gen.close()
                except Exception:  # noqa: BLE001
                    pass
            stop_beat.set()

    def _pack(self, proj: Project, episode: str) -> dict:
        pack = export.build_pack(
            proj, episode,
            proj.read_doc(BY_ID["image-prompts"], episode),
            proj.read_doc(BY_ID["video-prompts"], episode),
            proj.read_doc(BY_ID["storyboard"], episode),
            proj.read_doc(BY_ID["assets"], episode),
        )
        # 配乐是贯穿全剧的全局资产：导出包 music 统一携带项目级《配乐方案.md》的全剧曲库。
        # 全剧方案尚未建立时，回退使用旧版《视频提示词.md》里内嵌的 MUSIC-* 条目（兼容老项目导出）。
        all_v = pack.get("videos") or []
        legacy_v = []
        for v in all_v:
            if str(v.get("id", "")).startswith("MUSIC-"):
                for k in ("orphan", "first_frame", "shot_name"):
                    v.pop(k, None)
                legacy_v.append(v)
        pack["videos"] = [v for v in all_v if not str(v.get("id", "")).startswith("MUSIC-")]

        book_ms = music_prompts.status(proj, episode)
        if book_ms.get("exists") and book_ms.get("entries"):
            pack["music"] = [{
                "id": e["id"], "name": e["title"], "title": e["title"], "kind": "music",
                "music_kind": e["kind"], "usage": e["usage"], "range": e["usage"],
                "role": e["role"], "mood": e["mood"], "forbid": e["forbid"],
                "prompt": e["prompt"],
                "fields": {
                    "类型": e["kind"], "使用时机": e["usage"], "剧情作用": e["role"],
                    "情绪与乐器": e["mood"], "禁用": e["forbid"],
                },
                "refs": [], "shots": e.get("shots") or [],
                "scope": "project", "doc_rel": music_prompts.DOC_REL,
            } for e in book_ms["entries"]]
            pack["music_source"] = "book"
        else:
            parsed_by_id = {m["id"]: m for m in music_prompts.parse(
                proj.read_doc(BY_ID["video-prompts"], episode))}
            for v in legacy_v:
                m = parsed_by_id.get(v.get("id")) or {}
                v["music_kind"] = m.get("kind") or ""
                v["usage"] = m.get("usage") or ""
                v["role"] = m.get("role") or ""
                v["mood"] = m.get("mood") or ""
                v["forbid"] = m.get("forbid") or ""
            pack["music"] = legacy_v
            pack["music_source"] = "episode_legacy" if legacy_v else "none"
        pack["counts"]["videos"] = len(pack["videos"])
        pack["counts"]["music"] = len(pack["music"])
        # 配乐落位（CUE-*）：本集曲库→镜头映射随包附带，剪辑照表对位；
        # 未生成时给空数组 + none，消费方（交付台/导出）按需渲染，不影响既有 music 逻辑。
        cue_st = music_cue.status(proj, episode)
        if cue_st.get("exists") and cue_st.get("entries"):
            pack["music_cues"] = [{
                "id": e["id"], "name": e["title"], "title": e["title"], "kind": "music-cue",
                "music_kind": e.get("music_kind") or "",
                "usage": e["shot_field"], "range": e["shot_field"],
                "role": e["trigger"], "mood": e["inout"], "forbid": e["intensity"],
                "prompt": "", "music": e["music"], "music_title": e.get("music_title") or "",
                "fields": {
                    "镜头": e["shot_field"], "时长": f"{e['duration']:g}s" if e["duration"] is not None else "",
                    "曲目": e["music_field"], "进出": e["inout"], "强度": e["intensity"], "触发": e["trigger"],
                },
                "shots": e["shots"], "scope": "episode",
                "doc_rel": cue_st.get("doc", ""),
            } for e in cue_st["entries"]]
            pack["music_cue_source"] = "cue"
        else:
            pack["music_cues"] = []
            pack["music_cue_source"] = "none"
        pack["counts"]["music_cues"] = len(pack["music_cues"])
        # 把已确认/人工绑定的图片带进提示词包（仅文本与图片，不含视频）
        bmap = images.bindings_map(proj, episode)
        by_base = {}
        for b in bmap.values():
            by_base.setdefault(b.get("base_id"), {})[b.get("part")] = b
        for img in pack.get("images") or []:
            b = (bmap.get(f"{episode}|{images._norm_key(img['id'])}")
                 or (by_base.get(img["id"], {}) or {}).get("image"))
            if b and b.get("rel"):
                img["saved_image"] = {"rel": b["rel"], "updated_at": b.get("updated_at")}
        for shot in pack.get("shots") or []:
            smap = by_base.get(shot["id"], {}) or {}
            for part, field in (("first", "first_frame_image"), ("tail", "tail_frame_image")):
                b = smap.get(part)
                if b and b.get("rel"):
                    shot[field] = {"rel": b["rel"], "key": b.get("key")}
        pack["bound_images"] = [
            {"key": b.get("key"), "base_id": b.get("base_id"), "part": b.get("part"),
             "rel": b.get("rel"), "entry_id": b.get("entry_id")}
            for b in sorted(bmap.values(), key=lambda x: (x.get("base_id") or "", x.get("part") or ""))
            if b.get("rel")
        ]
        # 附 4 产物契约 manifest 清单与引用完整性分级结果（不改动 gate 判定）
        try:
            crep = contract.report(proj, episode, rebuild=True)
            pack["manifest"] = {
                "dir": crep.get("manifest_dir"),
                "files": crep.get("manifests"),
            }
            pack["contract_check"] = {
                "ok": crep.get("ok"),
                "counts": crep.get("counts"),
                "first_frame_coverage": crep.get("first_frame_coverage"),
                "blockers": crep.get("blockers"),
                "warnings": crep.get("warnings"),
            }
        except Exception as e:  # noqa: BLE001
            pack["manifest"] = None
            pack["contract_check"] = {"ok": False, "error": str(e)}
        return pack

    def _export_one(self, proj: Project, episode: str, body: dict) -> dict:
        pack = self._pack(proj, episode)
        out_dir = proj.path / "导出" / episode
        out_dir.mkdir(parents=True, exist_ok=True)
        # 已绑定的图片一并复制到导出目录 images/ 下，方便整包取走
        copied_images = []
        for item in pack.get("bound_images") or []:
            rel = item.get("rel") or ""
            src = (proj.path / rel)
            try:
                src = src.resolve()
                if not str(src).startswith(str(proj.path.resolve()) + os.sep) or not src.is_file():
                    continue
                dst_dir = out_dir / "images"
                dst_dir.mkdir(parents=True, exist_ok=True)
                dst = dst_dir / src.name
                shutil.copy2(src, dst)
                item["export_rel"] = f"images/{src.name}"
                copied_images.append(item["export_rel"])
            except OSError:
                continue
        (out_dir / "prompt-pack.json").write_text(
            json.dumps(pack, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        manifest_payload = {
            "episode": episode,
            "generated_at": __import__("datetime").datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "files": (pack.get("manifest") or {}).get("files"),
            "check": pack.get("contract_check"),
        }
        (out_dir / "contract-manifest.json").write_text(
            json.dumps(manifest_payload, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        written, unmapped = [], []
        injected_images = 0
        template_path = proj.path / "模板.json"
        if template_path.is_file() and body.get("render_workflows", True):
            template = json.loads(template_path.read_text(encoding="utf-8"))
            mapping = proj.meta.get("comfy", {}).get("mapping", {})
            size = body.get("size") or {"width": 720, "height": 1280}
            # 已确认/绑定图片的导出相对路径索引：条目 ID → 导出目录下的 images/<文件名>
            img_export_by_id = {}
            export_rel_by_src = {b.get("rel"): b.get("export_rel") for b in (pack.get("bound_images") or []) if b.get("export_rel")}

            def _export_img_rel(b_rel: str) -> str:
                return export_rel_by_src.get(b_rel) or ("images/" + pathlib.PurePosixPath(b_rel).name)

            for img_e in pack.get("images") or []:
                b_rel = (img_e.get("saved_image") or {}).get("rel") or ""
                if b_rel:
                    img_export_by_id[img_e["id"]] = _export_img_rel(b_rel)
            for shot_e in pack.get("shots") or []:
                f_rel = (shot_e.get("first_frame_image") or {}).get("rel") or ""
                if f_rel:
                    img_export_by_id[shot_e["id"]] = _export_img_rel(f_rel)

            for entry in pack["images"] + [v for v in pack["videos"] if not str(v.get("id", "")).startswith("MUSIC-")]:
                wf, missed = export.render(
                    template, entry, mapping, size,
                    extra_negative=body.get("negative") or "",
                )
                # 把真实已绑定图片写进模板的 image 节点（覆盖原先用 REF- 槽位号占位的情况）
                bound_img = img_export_by_id.get(entry["id"])
                if not bound_img and entry.get("source_shot"):
                    m_shot = re.search(r"SHOT-[A-Za-z0-9-]+", str(entry.get("source_shot")))
                    if m_shot:
                        bound_img = img_export_by_id.get(m_shot.group(0))
                if bound_img:
                    wf2 = json.loads(json.dumps(wf))
                    target_node = mapping.get("image") or export.DEFAULT_MAPPING.get("image", "10.inputs.image")
                    if export._set_path(wf2, target_node, bound_img):
                        wf = wf2
                        injected_images += 1
                name = export.filename_for(entry)
                (out_dir / name).write_text(
                    json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                written.append(name)
                unmapped.extend(missed)

        return {
            "ok": True,
            "episode": episode,
            "dir": str(out_dir),
            "counts": pack["counts"],
            "bound_images": len(pack.get("bound_images") or []),
            "images_copied": sorted(set(copied_images)),
            "workflows": written,
            "image_injected_workflows": injected_images,
            "unmapped": sorted(set(unmapped)),
            "orphan_videos": [v["id"] for v in pack["videos"] if v.get("orphan") and not str(v.get("id", "")).startswith("MUSIC-")],
            "contract_ok": (pack.get("contract_check") or {}).get("ok"),
            "contract_blockers": len((pack.get("contract_check") or {}).get("blockers") or []),
            "contract_warnings": len((pack.get("contract_check") or {}).get("warnings") or []),
            "note": None if written else "未渲染工作流：先上传 API 格式的 ComfyUI 模板",
        }

    def _export(self, proj: Project, episode: str, body: dict):
        # all_episodes=true：一次把每一集都导到 导出/<EP>/（交付前不用逐集点）
        if body.get("all_episodes"):
            results = []
            for ep in proj.episodes():
                try:
                    results.append(self._export_one(proj, ep, body))
                except Exception as e:  # noqa: BLE001
                    results.append({"ok": False, "episode": ep, "error": str(e)})
            zip_rel = None
            if body.get("zip") or body.get("pack_zip"):
                import zipfile
                zdir = proj.path / "导出"
                zdir.mkdir(parents=True, exist_ok=True)
                zname = "prompt-packs-all.zip"
                zpath = zdir / zname
                with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as zf:
                    for ep in proj.episodes():
                        ed = zdir / ep
                        if not ed.is_dir():
                            continue
                        for fp in sorted(ed.rglob("*")):
                            if fp.is_file():
                                zf.write(fp, f"{ep}/{fp.relative_to(ed).as_posix()}")
                    # 附全季汇总清单与质检总览
                    summary = {
                        "project": proj.meta.get("title"),
                        "exported_episodes": [r.get("episode") for r in results if r.get("ok")],
                        "results": [
                            {k: r.get(k) for k in ("episode", "ok", "counts", "contract_ok", "contract_blockers", "contract_warnings", "error")}
                            for r in results
                        ],
                    }
                    zf.writestr("delivery-summary.json", json.dumps(summary, ensure_ascii=False, indent=2))
                zip_rel = f"导出/{zname}"
            return self._json({
                "ok": True,
                "all_episodes": True,
                "episodes": len(results),
                "results": results,
                "zip_rel": zip_rel,
            })
        res = self._export_one(proj, episode, body)
        if body.get("zip") or body.get("pack_zip"):
            import zipfile
            ed = proj.path / "导出" / episode
            zname = f"{episode}-prompt-pack.zip"
            zpath = ed.parent / zname
            with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as zf:
                for fp in sorted(ed.rglob("*")):
                    if fp.is_file():
                        zf.write(fp, f"{episode}/{fp.relative_to(ed).as_posix()}")
            res["zip_rel"] = f"导出/{zname}"
        return self._json(res)


def serve():
    config.ensure()
    # Never place the account store inside a directory scanned by legacy tools.
    legacy = config.data_root.resolve()
    base = pathlib.Path(os.environ.get('DRAMA_WORKSPACE_ROOT') or legacy.parent / 'accounts').resolve()
    if (base == legacy or legacy in base.parents or base in legacy.parents
            or base == (legacy.parent / 'trash').resolve()):
        raise RuntimeError('DRAMA_WORKSPACE_ROOT must be separate from legacy storage')
    Handler.workspace_base = base
    Handler.workspace_service_key = os.environ.get('DRAMA_SERVICE_KEY', '')
    if not re.fullmatch(r'[!-~]{32,256}', Handler.workspace_service_key):
        raise RuntimeError('DRAMA_SERVICE_KEY is missing or invalid')
    httpd = ThreadingHTTPServer((config.host, config.port), Handler)
    avail = skills.available()
    tools = (skills.skills_root() / "short-drama" / "scripts")
    print(f"cdzl-drama sidecar  http://{config.host}:{config.port}")
    print(f"  项目目录  {config.data_root}")
    # workspace 根与项目目录是**两个不同的根**（DRAMA_WORKSPACE_ROOT 或
    # data_root 的同级 accounts/）。只打印项目目录的话，按 data_root 手工建的
    # 项目 HTTP 侧永远 404，且没有任何提示指向根不一致——摸排时自己就踩了这个。
    print(f"  工作区根  {base}" + ("（与项目目录不同，按 data_root 建的项目这里看不到）"
                                   if base != legacy else ""))
    print(f"  技能目录  {avail['root']}（{len(avail['skills'])} 个）")
    print(f"  官方工具  {'已就绪' if tools.is_dir() else '缺失 → 门禁降级'}")
    if not avail["skills"]:
        print("  ⚠ 未发现技能： npx skills add zenstory-ai/drama-skills -y -g")
    if config.llm_configured:
        print(f"  模型      {config.llm_base_url}  {config.llm_model}")
    else:
        print("  模型      未接入模型")
    httpd.serve_forever()
