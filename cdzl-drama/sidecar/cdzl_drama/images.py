"""阶段配图：从《图片提示词.md》/《分镜.md》抽条目 → 一次生成 3 张候选 →
人工对比后确认保存到 剧集/<EP>/制作成果/images/。

为什么候选不直接落正式产出：出图要花钱、图也不一定合用。
候选放项目内 `.cdzl-images/candidates/<gen_id>/`（隐藏目录，不混进项目文件清单），
只有点「确认保存」才复制到官方约定目录 制作成果/images/；
点「重新生成」直接再开一批候选，旧候选留着不占正式目录。

不直接调用供应商：统一走模型网关的 OpenAI 兼容 `/v1/images/generations`，
鉴权与计费都在网关；地址与密钥默认沿用 LLM 的（DRAMA_IMAGE_* 可单独覆盖）。
"""

import base64
import concurrent.futures
import datetime
import json
import pathlib
import re
import secrets
import shutil
import threading
import time
import urllib.error
import urllib.request
import zipfile
from typing import List, Optional

from . import llm
from .config import config
from .project import EPISODE_DIR, Project

# 阶段 → 从哪份文档的哪种小节里找提示词
IMAGE_STAGE_DOC = {
    "image-prompts": ("图片提示词.md", "IMG-"),
    "storyboard": ("分镜.md", "SHOT-"),
}

CAND_ROOT = ".cdzl-images/candidates"
SAVED_INDEX = ".cdzl-images/saved.json"
BINDINGS_INDEX = ".cdzl-images/bindings.json"
SAVED_DIR = "制作成果/images"
IMAGE_SETTINGS = ".cdzl-images/settings.json"
# 禁止直接选作落盘根目录的系统路径（其子目录也不允许写伪文件系统）
LOCAL_DIR_EXACT_FORBID = {"/", "/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/var", "/root", "/opt", "/boot", "/home"}
LOCAL_DIR_PREFIX_FORBID = ("/proc", "/sys", "/dev")
PER_BATCH = 3
MAX_REF_IMAGES = 4
IMG_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".gif")

_ENTRY_HEAD = re.compile(r"^##\s+((?:IMG|SHOT)-[A-Za-z0-9-]+)\s*(?:[·•]\s*)?(.*?)\s*$")
_SEC_HEAD = re.compile(r"^###\s+(.+?)\s*$")
_QUOTE = re.compile(r"^\s{0,3}>\s?(.*)$")
_GEN_ID = re.compile(r"^\d{8}-\d{6}-[0-9a-f]{4}$")


class ImageError(RuntimeError):
    def __init__(self, message: str, code: int = 502):
        super().__init__(message)
        self.code = code


class MultiRefUnsupportedError(ImageError):
    """上游拒绝多参考图输入（400/422），调用方可降级为单底图重试。"""


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _ensure_ep(proj: Project, ep: str) -> str:
    ep = (ep or "").strip()
    if not ep or ep not in proj.episodes():
        raise ImageError(f"没有这一集：{ep or '（空）'}", 400)
    return ep


def _sanitize_name(value: str, fallback: str = "image") -> str:
    s = re.sub(r"[^\w\u4e00-\u9fa5.-]+", "-", (value or "").strip())
    s = s.strip(".-")
    return (s or fallback)[:80]


# ---------- 文档条目解析 ----------


def _blocks(text: str) -> list:
    """把文档按 `## IMG-... / SHOT-... · 名称` 切成条目，再按 ### 小节存行。"""
    out = []
    cur = None
    sec = None
    for ln in (text or "").splitlines():
        m = _ENTRY_HEAD.match(ln)
        if m:
            cur = {"id": m.group(1), "title": m.group(2).strip(), "sections": {}}
            sec = None
            out.append(cur)
            continue
        if ln.startswith("## "):
            cur = None
            sec = None
            continue
        if cur is None:
            continue
        m2 = _SEC_HEAD.match(ln)
        if m2:
            sec = m2.group(1).strip()
            cur["sections"].setdefault(sec, [])
            continue
        if sec is not None:
            cur["sections"][sec].append(ln)
    return out


def _quote_block(lines: list) -> str:
    """小节里只认顶格 `>` 引用块（格式规范要求「只放顶格引用块」）。"""
    out = []
    for ln in lines:
        m = _QUOTE.match(ln)
        if m:
            out.append(m.group(1).rstrip())
        elif out and not ln.strip():
            out.append("")
        elif out:
            break
    return "\n".join(out).strip()


def parse_entries(stage_id: str, text: str) -> list:
    """从阶段文档抽出可出图的条目。

    - image-prompts：`## IMG-... · 名称` + `### 可复制提示词`
    - storyboard：`## SHOT-... · 名称` + `### 首帧提示词`（有 `### 尾帧提示词` 时也单列）
    返回每一项 {id, key, label, name, part, prompt}；key 在批次里唯一。
    """
    entries = []
    for b in _blocks(text):
        sid, name = b["id"], b["title"]
        if stage_id == "image-prompts" and sid.startswith("IMG-"):
            prompt = ""
            for sec, lines in b["sections"].items():
                if "提示词" in sec:
                    prompt = _quote_block(lines)
                    if prompt:
                        break
            if prompt:
                entries.append({
                    "id": sid, "key": sid,
                    "label": f"{sid} · {name}" if name else sid,
                    "name": name, "part": "prompt", "prompt": prompt,
                })
        elif stage_id == "storyboard" and sid.startswith("SHOT-"):
            first = ""
            tail = ""
            for sec, lines in b["sections"].items():
                if "首帧" in sec and not first:
                    first = _quote_block(lines)
                elif "尾帧" in sec and not tail:
                    tail = _quote_block(lines)
            if first:
                entries.append({
                    "id": sid, "key": f"{sid}#first",
                    "label": f"{sid} · {name} · 首帧" if name else f"{sid} · 首帧",
                    "name": name, "part": "first", "prompt": first,
                })
            if tail:
                entries.append({
                    "id": sid, "key": f"{sid}#tail",
                    "label": f"{sid} · {name} · 尾帧" if name else f"{sid} · 尾帧",
                    "name": name, "part": "tail", "prompt": tail,
                })
    return entries


def entries(proj: Project, ep: str, stage_id: str) -> dict:
    stage_id = (stage_id or "image-prompts").strip()
    if stage_id not in IMAGE_STAGE_DOC:
        raise ImageError(f"这个阶段不支持出图：{stage_id}（只支持 image-prompts / storyboard）", 400)
    ep = _ensure_ep(proj, ep)
    doc_name = IMAGE_STAGE_DOC[stage_id][0]
    doc_path = proj.path / EPISODE_DIR / ep / doc_name
    text = doc_path.read_text(encoding="utf-8") if doc_path.is_file() else ""
    items = parse_entries(stage_id, text)

    # 图片提示词里声明「- 沿用图片：… / - 沿用：IMG-…」的条目，先同步零成本绑定再读绑定表
    if stage_id == "image-prompts" and text.strip():
        try:
            from . import image_reuse as _reuse
            _reuse.sync_reuse_bindings(proj, ep)
        except Exception:
            pass

    bmap = _bindings_map(proj, ep)
    parsed_map = {}
    index = None
    if items and text.strip():
        try:
            from . import image_reuse as _reuse
            if stage_id == "image-prompts":
                parsed_map = {x["id"]: x for x in _reuse.parse_img_entries(text, ep)}
            else:
                parsed_map = {x["id"]: x for x in _reuse.parse_shot_entries(text, ep)}
            if parsed_map:
                index = _reuse.build_index(proj)
        except Exception:
            parsed_map, index = {}, None

    for it in items:
        b = _lookup_binding(bmap, ep, it.get("key") or "", it.get("id") or "", it.get("part") or "")
        it["bound"] = b
        it["reused"] = bool(b and (b.get("reuse_auto") or b.get("reused_from_ep")))
        it["auto_refs"] = []
        if index is not None and it.get("id") in parsed_map:
            try:
                it["auto_refs"] = _reuse.auto_refs_for_parsed(
                    proj, index, stage_id, parsed_map[it["id"]], part=it.get("part") or "first",
                )
            except Exception:
                it["auto_refs"] = []
    return {
        "stage": stage_id,
        "doc": doc_name,
        "ep": ep,
        "image_configured": config.image_configured,
        "entries": items,
    }


# ---------- 参考绑定：条目 ↔ 已确认图片 ----------


def _key_parts(key: str, part: str = "") -> tuple:
    """`SHOT-xxx#tail` → (`SHOT-xxx`, `tail`)；`SHOT-xxx` 默认首帧；`IMG-xxx` 为 `image`。"""
    k = (key or "").strip()
    p = part or ""
    base = k
    if "#" in k:
        base, p = k.split("#", 1)
        p = p.strip() or "first"
    elif k.startswith("SHOT-"):
        p = p or "first"
    else:
        p = p or "image"
    return base, p


def _norm_key(key: str) -> str:
    base, p = _key_parts(key)
    if base.startswith("SHOT-") and p in ("first", "tail"):
        return f"{base}#{p}"
    return base


def _load_bindings(proj: Project) -> dict:
    data = _read_json(proj.path / BINDINGS_INDEX, {})
    if isinstance(data, dict) and isinstance(data.get("items"), dict):
        return data["items"]
    return {}


def _save_bindings(proj: Project, items: dict) -> None:
    _write_json(proj.path / BINDINGS_INDEX, {"version": 1, "items": items})


def _bindings_map(proj: Project, ep: str = "") -> dict:
    items = _load_bindings(proj)
    return {
        k: v for k, v in items.items()
        if isinstance(v, dict) and (not ep or v.get("ep") == ep)
    }


def _lookup_binding(bmap: dict, ep: str, key: str, entry_id: str = "", part: str = ""):
    for cand in (key, _norm_key(key)):
        hit = bmap.get(f"{ep}|{cand}") if cand else None
        if hit:
            return hit
    base, p = _key_parts(key or entry_id, part)
    if base:
        return bmap.get(f"{ep}|{_norm_key(base + '#' + p if base.startswith('SHOT-') else base)}")
    return None


def _record_binding(proj: Project, ep: str, key: str, rec: dict) -> dict:
    k = _norm_key(key)
    items = _load_bindings(proj)
    b = {
        "key": k,
        "entry_id": key,
        "base_id": _key_parts(key)[0],
        "part": _key_parts(key)[1],
        "ep": ep,
        "stage": rec.get("stage") or "",
        "rel": rec.get("rel") or "",
        "prompt": rec.get("prompt") or "",
        "gen_id": rec.get("gen_id") or "",
        "seed": rec.get("seed"),
        "updated_at": _now(),
    }
    items[f"{ep}|{k}"] = b
    _save_bindings(proj, items)
    return b


def bind_saved(proj: Project, ep: str, key: str, rel: str = "") -> dict:
    """把图库里一张已保存的图指定为某条目的参考绑定；`rel` 为空表示解绑。"""
    ep = _ensure_ep(proj, ep)
    key = (key or "").strip()
    if not (key.startswith("IMG-") or key.startswith("SHOT-")):
        raise ImageError("绑定目标必须是 IMG-* 或 SHOT-* 条目编号", 400)
    k = _norm_key(key)
    items = _load_bindings(proj)
    bkey = f"{ep}|{k}"
    rel = (rel or "").strip()
    if not rel:
        existed = bkey in items
        items.pop(bkey, None)
        _save_bindings(proj, items)
        return {"ok": True, "removed": existed, "key": k}
    # rel 支持全剧图库（其它剧集已确认保存或放进 制作成果/images 的真实图片），实现跨集直接绑定复用
    pool = list_saved(proj, "")["images"]
    rec = next((r for r in pool if r.get("rel") == rel), None)
    if not rec:
        raise ImageError("这张图不在全剧图库里（请先确认保存或放进 制作成果/images）", 404)
    b = _record_binding(proj, ep, key, rec)
    if rec.get("ep") and rec.get("ep") != ep:
        b["reused_from_ep"] = rec.get("ep")
        items[bkey] = b
        _save_bindings(proj, items)
    return {"ok": True, "binding": b}


def bindings_map(proj: Project, ep: str = "") -> dict:
    """本集（或全项目）条目绑定表：`{"<ep>|<norm_key>": binding}`。"""
    return _bindings_map(proj, ep)


# ---------- 探活与测试出图 ----------


def _fetch_models(base: str, key: str, timeout: float = 8.0) -> list:
    url = base.rstrip("/") + "/models"
    headers = {"Accept": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8", "replace"))
    arr = data.get("data") if isinstance(data, dict) else None
    return arr if isinstance(arr, list) else []


def probe() -> dict:
    """图片模型自检（不花钱出图）：查配置齐全 + 网关 /models 里能不能看到该模型。"""
    model = (config.image_model or "").strip()
    base = config.effective_image_base()
    key = config.effective_image_key()
    out = {
        "configured": config.image_configured,
        "model": model,
        "size": config.image_size,
        "base_url": base,
        "ok": False,
        "code": "",
        "found": False,
        "message": "",
        "suggestion": "",
        "image_candidates": [],
    }
    if not model or not base or not key:
        out["code"] = "no_config"
        out["message"] = "图片模型还没配齐（需要模型名、接口地址和密钥）"
        out["suggestion"] = "打开「模型与图片设置」填图片模型名后点保存；接口地址默认沿用文本模型网关。"
        return out
    try:
        arr = _fetch_models(base, key)
    except urllib.error.HTTPError as e:
        out["code"] = "http_error"
        out["message"] = f"图片接口 /models 返回 HTTP {e.code}：{_error_text(e.read())}"
        out["suggestion"] = "检查图片接口地址与密钥是否有效；令牌需在网关有读取模型列表的权限。"
        return out
    except Exception as e:  # noqa: BLE001
        out["code"] = "unreachable"
        out["message"] = f"连不上图片接口 {base}（{e}）"
        out["suggestion"] = "检查接口地址是否可访问、网关服务是否在线。"
        return out

    ids = [str(m.get("id")) for m in arr if isinstance(m, dict) and m.get("id")]
    typed_image = [
        str(m.get("id")) for m in arr
        if isinstance(m, dict) and str(m.get("type") or "").lower() in ("image", "images", "image_generation")
        and m.get("id")
    ]
    out["image_candidates"] = (typed_image or [
        i for i in ids
        if any(t in i.lower() for t in ("image", "dall-e", "flux", "seedream", "imagen", "sdxl", "stable-diffusion", "kolors", "cogview"))
    ])[:12]
    out["found"] = model in ids
    if out["found"]:
        out["ok"] = True
        out["code"] = "ok"
        out["message"] = f"网关已找到图片模型「{model}」（配置自检通过，未实际出图）。"
    else:
        out["code"] = "model_not_listed"
        out["message"] = f"配置自检连通了网关，但模型列表里没有「{model}」。"
        out["suggestion"] = (
            "多半是网关还没建该图片模型渠道，或当前令牌没被授权这个模型。"
            + (f" 列表里疑似图片模型有：{'、'.join(out['image_candidates'][:5])}" if out["image_candidates"] else "")
        )
    return out


def test_image(prompt: str = "") -> dict:
    """显式「测试出 1 张」：只调 1 次接口，纯内存回传预览，不落盘也不进正式图库。"""
    _require_ready()
    prompt = (prompt or "").strip() or (
        "Cinematic portrait lighting test, warm tungsten key light and cool rim light, clean background, high detail"
    )
    raw = _call_one(prompt, tag="drama:image-probe:test")
    ext = _ext_of(raw)
    # 纯内存回传预览，不落盘也不进项目图库（测试图只是验证渠道通不通）
    return {
        "ok": True,
        "model": config.image_model,
        "size_bytes": len(raw),
        "data_url": f"data:image/{'jpeg' if ext == '.jpg' else ext[1:]};base64," + base64.b64encode(raw).decode("ascii"),
        "message": "测试图已生成，说明图片渠道与令牌授权可用。",
    }


# ---------- 调用图片接口 ----------


def _read_json(path: pathlib.Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return default


def _write_json(path: pathlib.Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def _error_text(raw: bytes) -> str:
    text = raw.decode("utf-8", "replace").strip() if raw else ""
    try:
        data = json.loads(text)
    except (json.JSONDecodeError, ValueError):
        return text[:300]
    if isinstance(data, dict):
        # NestJS 错误体形如 {"message": "具体原因", "error": "Service Unavailable", "statusCode": 503}：
        # 必须先取 message，取 error 字符串只会拿到通用状态短语，把上游真实原因（如 429 rps exhausted）吞掉。
        msg = data.get("message")
        msg_s = ("；".join(str(x) for x in msg) if isinstance(msg, list) else str(msg or "")).strip()
        err = data.get("error")
        err_detail = ""
        if isinstance(err, dict) and err.get("message"):
            err_detail = str(err["message"]).strip()
        elif isinstance(err, str) and err.strip():
            err_detail = err.strip()
        if msg_s and err_detail:
            return (msg_s if err_detail in msg_s else f"{msg_s}（{err_detail}）")[:300]
        if msg_s:
            return msg_s[:300]
        if err_detail:
            return err_detail[:300]
    return text[:300]


# 免费/共享图片上游常见 RPS、TPM 限流，单张失败退避重试间隔（秒）；测试可 patch 成 0 加速
RETRY_SLEEPS = (4.0, 8.0)
# 多候选起跑错开间隔（秒）：避免 3 张同一毫秒并发把低 RPS 免费池直接打满
START_STAGGER_SEC = 1.2


def _is_retryable_image_error(exc: Exception) -> bool:
    """判断图片失败是否值得退避重试（限流/网关暂不可用/网络超时），参数或鉴权错误不重试。"""
    msg = str(exc or "")
    if any(w in msg for w in ("不能为空", "未配置图片接口", "无权访问", "非法路径", "不支持 /images/edits")):
        return False
    code = getattr(exc, "code", None)
    if code == 429:
        return True
    if isinstance(exc, (TimeoutError, ConnectionError)):
        return True
    low = msg.lower()
    if any(w in low for w in ("rps", "tpm", "429", "rate limit", "too many requests", "exhausted", "限流")):
        return True
    if code in (502, 503, 504):
        return True
    if "下载候选图失败" in msg or "图片接口请求失败" in msg:
        return True
    if "timed out" in low or "timeout" in low or "fetch failed" in low:
        return True
    return False


def _ext_of(raw: bytes) -> str:
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if raw.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if raw[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return ".webp"
    return ".png"


def _download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "cdzl-drama/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.read()
    except urllib.error.HTTPError as e:
        raise ImageError(f"下载候选图失败：HTTP {e.code}", 502) from None
    except Exception as e:  # noqa: BLE001
        raise ImageError(f"下载候选图失败：{e}", 502) from None


def _extract_image(data: dict) -> bytes:
    arr = data.get("data") if isinstance(data, dict) else None
    if not isinstance(arr, list) or not arr:
        raise ImageError("图片接口没有返回 data（响应里找不到候选图）", 502)
    it = arr[0] if isinstance(arr[0], dict) else {}
    if isinstance(it.get("b64_json"), str) and it["b64_json"].strip():
        try:
            return base64.b64decode(it["b64_json"])
        except Exception:  # noqa: BLE001
            raise ImageError("图片接口返回的 b64_json 无法解码", 502) from None
    url = it.get("url") or it.get("image_url")
    if isinstance(url, str) and url.strip():
        if url.startswith("data:"):
            try:
                return base64.b64decode(url.split(",", 1)[1])
            except Exception:  # noqa: BLE001
                raise ImageError("图片接口返回的 data URL 无法解码", 502) from None
        return _download(url.strip())
    raise ImageError("图片接口返回的条目里既没有 b64_json 也没有 url", 502)


def _post_image(url: str, data: bytes, headers: dict) -> bytes:
    try:
        req = urllib.request.Request(url, data=data, headers=headers)
        with urllib.request.urlopen(req, timeout=240) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as e:
        msg = _error_text(e.read())
        if e.code == 403 and "无权访问" in msg:
            msg = f"当前令牌无权访问图片模型「{config.image_model}」：{msg}（请到模型管理给令牌授权该模型）"
        elif e.code == 404 or "no available channel" in msg.lower():
            msg = f"网关上没有可用的图片模型渠道（{msg}）"
        raise ImageError(f"图片接口返回 {e.code}：{msg}", e.code) from None
    except ImageError:
        raise
    except Exception as e:  # noqa: BLE001
        raise ImageError(f"图片接口请求失败：{e}", 502) from None
    if not raw:
        raise ImageError("图片接口返回空响应", 502)
    try:
        data = json.loads(raw.decode("utf-8"))
        return _extract_image(data)
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise ImageError(f"图片接口返回的不是 JSON：{raw[:120]!r}", 502) from None


def _call_one(prompt: str, tag: str = "") -> bytes:
    """发一次纯文生图请求（保持原签名：测试与外部替换点都认 (prompt, tag)）。"""
    base = config.effective_image_base()
    key = config.effective_image_key()
    if not base:
        raise ImageError("未配置图片接口地址（模型网关地址为空）", 400)
    url = base if base.endswith("/images/generations") else base + "/images/generations"
    payload = {"model": config.image_model, "prompt": prompt, "n": 1}
    if config.image_size:
        payload["size"] = config.image_size
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    if tag:
        headers["X-CDZL-Tag"] = tag
    return _post_image(url, json.dumps(payload, ensure_ascii=False).encode("utf-8"), headers)


def _call_one_ex(
    prompt: str,
    tag: str = "",
    seed: Optional[int] = None,
    ref_bytes: Optional[bytes] = None,
    ref_name: str = "ref.png",
    ref_list: Optional[list] = None,
) -> bytes:
    """带 seed 或参考图的一次出图：无参考图走 /images/generations，有参考图走 /images/edits。

    单参考图沿用 `name="image"` 字段；多参考图（ref_list 长度 > 1）依次尝试 `image`、`image[]`
    两种多文件字段格式，若均被上游以 400/422 拒绝则抛 MultiRefUnsupportedError 供上层降级。
    """
    base = config.effective_image_base()
    key = config.effective_image_key()
    if not base:
        raise ImageError("未配置图片接口地址（模型网关地址为空）", 400)
    headers: dict = {}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    if tag:
        headers["X-CDZL-Tag"] = tag

    refs: List = []
    if ref_list:
        refs = [(rb, rn or "ref.png") for rb, rn in ref_list if rb]
    elif ref_bytes:
        refs = [(ref_bytes, ref_name or "ref.png")]

    if refs:
        url = base if base.endswith("/images/edits") else base + "/images/edits"

        def _post_edits(refs_in: list, field_name: str) -> bytes:
            boundary = "----CdzlDramaBoundary" + secrets.token_hex(8)
            parts: List[bytes] = []

            def field(name: str, val: str):
                parts.append(
                    (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{val}\r\n").encode("utf-8")
                )

            field("model", config.image_model)
            field("prompt", prompt)
            if config.image_size:
                field("size", config.image_size)
            if seed is not None:
                field("seed", str(seed))
            for i, (rb, rn) in enumerate(refs_in):
                p = pathlib.Path(rn)
                suffix = p.suffix if p.suffix.lower() in IMG_EXTS else ".png"
                stem = _sanitize_name(p.stem, "ref")
                fname = f"{stem}{suffix}" if len(refs_in) == 1 else f"{i + 1}_{stem}{suffix}"
                parts.append(
                    (
                        f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field_name}\"; filename=\"{fname}\"\r\n"
                        "Content-Type: application/octet-stream\r\n\r\n"
                    ).encode("utf-8") + rb + b"\r\n"
                )
            parts.append(f"--{boundary}--\r\n".encode("utf-8"))
            hdrs = dict(headers)
            hdrs["Content-Type"] = f"multipart/form-data; boundary={boundary}"
            return _post_image(url, b"".join(parts), hdrs)

        try:
            if len(refs) == 1:
                return _post_edits(refs, "image")
            try:
                return _post_edits(refs, "image")
            except ImageError as e1:
                if e1.code not in (400, 422):
                    raise
                try:
                    return _post_edits(refs, "image[]")
                except ImageError as e2:
                    if e2.code in (400, 422):
                        raise MultiRefUnsupportedError(
                            f"上游不支持多参考图输入（{e2}）", e2.code,
                        ) from None
                    raise
        except MultiRefUnsupportedError:
            raise
        except ImageError as e:
            if e.code in (404, 405) or "not found" in str(e).lower():
                raise ImageError(
                    f"当前图片模型「{config.image_model}」不支持 /images/edits 参考图改图，请换支持改图的模型或去掉参考底图",
                    502,
                ) from None
            if e.code in (400, 422) and "invalid arguments" in str(e).lower():
                raise ImageError(
                    f"当前图片模型「{config.image_model}」不支持参考图垫图改图（上游 /images/edits 返回 {e.code} invalid arguments，"
                    "该渠道可能仅支持纯文生图）。请换支持改图/多参考图的图片模型，或清空参考底图改用纯文生图",
                    400,
                ) from None
            raise

    payload = {"model": config.image_model, "prompt": prompt, "n": 1}
    if config.image_size:
        payload["size"] = config.image_size
    if seed is not None:
        payload["seed"] = seed
    headers["Content-Type"] = "application/json"
    url = base if base.endswith("/images/generations") else base + "/images/generations"
    return _post_image(url, json.dumps(payload, ensure_ascii=False).encode("utf-8"), headers)


def _require_ready() -> None:
    if not config.image_model.strip():
        raise ImageError(
            "未配置图片模型：请在「模型与图片设置」里填写图片模型名（网关里 type=image 的模型），"
            "或在环境变量设置 DRAMA_IMAGE_MODEL",
            400,
        )
    if not config.effective_image_base():
        raise ImageError("未配置图片接口地址（模型网关地址为空）", 400)
    if not config.effective_image_key():
        raise ImageError("未配置图片接口密钥（模型网关密钥为空）", 400)


# ---------- 生成 / 确认保存 / 图库 ----------


def _resolve_seed(seed) -> Optional[int]:
    if seed is None or seed == "":
        s = getattr(config, "image_seed", None)
        return int(s) if isinstance(s, int) and not isinstance(s, bool) else None
    try:
        return int(seed)
    except (TypeError, ValueError):
        raise ImageError("seed 必须是整数", 400)


def bound_image_digest(proj: Project, ep: str, stage_id: str) -> dict:
    """本阶段已绑定首帧/参考图的指纹表（`rel:大小:mtime_ns`），供 impact 复核用（不做大文件哈希）。"""
    bmap = _bindings_map(proj, ep)
    out: dict = {}
    for b in (bmap or {}).values():
        if not isinstance(b, dict):
            continue
        base = str(b.get("base_id") or "")
        part = str(b.get("part") or "first")
        if not base.startswith("SHOT-") or part == "tail":
            continue
        rel = str(b.get("rel") or "")
        f = proj.path / rel
        try:
            st = f.stat()
            out[base] = f"{rel}:{st.st_size}:{st.st_mtime_ns}"
        except OSError:
            out[base] = rel
    return out


_REF_ROLE_TEXT = {
    "底图": "主画面底图（构图与起手画面基准）",
    "首帧": "首帧画面基准（构图与开场站位）",
    "角色": "角色外观锚点（严格保持此人物脸型、发型与服装）",
    "场景": "场景空间锚点（保持场景布局、陈设与光影一致）",
    "道具": "道具外观锚点（保持道具形状与材质一致）",
}


def _multi_ref_anchor(roles: list, n: int) -> str:
    defaults = ["底图"] + ["角色"] * (n - 1)
    parts = []
    for i in range(n):
        r = roles[i] if i < len(roles) else defaults[i]
        parts.append(f"图{i + 1}作为{_REF_ROLE_TEXT.get(r, '参考图（保持该图关键视觉特征）')}")
    return (
        "多图参考分工（按参考图上传顺序）：" + "；".join(parts)
        + "。融合各参考图信息成一张完整画面，不要串换角色长相，不要把多张参考图的背景简单拼贴。"
    )


def _resolve_ref_items(proj: Project, ep: str, ref_rel: str, ref_rels: Optional[list],
                       ref_roles: Optional[list]) -> tuple:
    raw_list: List[str] = []
    if isinstance(ref_rels, list):
        for r in ref_rels:
            s = str(r or "").strip()
            if s and s not in raw_list:
                raw_list.append(s)
    single = (ref_rel or "").strip()
    if single and single not in raw_list:
        raw_list.append(single)
    if len(raw_list) > MAX_REF_IMAGES:
        raise ImageError(f"参考底图最多 {MAX_REF_IMAGES} 张（收到 {len(raw_list)} 张）", 400)
    pool_all = list_saved(proj, "")["images"]
    pool_ep = list_saved(proj, ep)["images"]
    allowed = {r.get("rel") for r in pool_all if r.get("rel")}
    allowed_ep = {r.get("rel") for r in pool_ep if r.get("rel")}
    root = proj.path.resolve()
    ref_items: List = []
    clean_rels: List[str] = []
    clean_roles: List[str] = []
    for idx, rel in enumerate(raw_list):
        # 单底图（旧参数 ref_rel）要求在本集图库；显式 ref_rels 列表允许跨集引用已确认设定图
        if rel not in allowed or (not isinstance(ref_rels, list) and rel not in allowed_ep):
            raise ImageError(f"参考底图不在图库里（请先确认保存或放进 制作成果/images）：{rel}", 404)
        rp = (proj.path / rel).resolve()
        if not rp.is_relative_to(root) or not rp.is_file():
            raise ImageError("参考底图文件不存在", 404)
        ref_items.append((rp.read_bytes(), rp.name))
        clean_rels.append(rel)
        if isinstance(ref_roles, list) and idx < len(ref_roles):
            clean_roles.append(str(ref_roles[idx] or "").strip()[:8])
        else:
            clean_roles.append("")
    return ref_items, clean_rels, clean_roles


def generate(proj: Project, ep: str, stage_id: str, prompt: str, entry_id: str = "",
             count: int = PER_BATCH, seed=None, style_suffix: Optional[str] = None,
             ref_rel: str = "", ref_rels: Optional[list] = None,
             ref_roles: Optional[list] = None, auto_ref: bool = False,
             entry_key: str = "") -> dict:
    """一次生成 count 张候选图（可选 1–3 张），结果放 `.cdzl-images/candidates/<gen_id>/`。

    多张各发一次 n=1 请求并发跑（最多 2 路并发，起跑错峰）；支持 1–4 张参考底图（ref_rels），
    上游不支持多参考图时自动降级为第 1 张底图重试并在 ref_fallback/ref_note 中说明。
    auto_ref=True 且未显式传 ref_rel/ref_rels 时，按条目（出场设定/图片提示词项/基准图/跨集已确认图）
    自动匹配参考图并标注参考图分工。count 限制 1–3 张。
    """
    from .project import project_dir
    from .workspace_scope import bind_job
    if proj.path != project_dir(proj.path.name) or not proj.path.is_dir():
        raise FileNotFoundError('项目不存在')
    call_one = bind_job(_call_one)

    ep = _ensure_ep(proj, ep)
    prompt = (prompt or "").strip()
    if not prompt:
        raise ImageError("提示词不能为空", 400)
    if len(prompt) > 8000:
        raise ImageError("提示词太长（超过 8000 字）", 400)
    _require_ready()

    auto_ref_used = False
    if auto_ref and not (ref_rel or (ref_rels and any(str(x or '').strip() for x in ref_rels))):
        try:
            from . import image_reuse as _reuse
            auto_list = _reuse.resolve_auto_refs(proj, ep, stage_id, entry_key or entry_id)
        except Exception:
            auto_list = []
        if auto_list:
            ref_rels = [x["rel"] for x in auto_list]
            ref_roles = [x["role"] for x in auto_list]
            auto_ref_used = True

    base_seed = _resolve_seed(seed)
    raw_suffix = getattr(config, "image_style_suffix", "") if style_suffix is None else style_suffix
    suffix = raw_suffix.strip() if isinstance(raw_suffix, str) else ""
    full_prompt = f"{prompt}, {suffix}" if suffix else prompt
    ref_items, clean_rels, clean_roles = _resolve_ref_items(proj, ep, ref_rel, ref_rels, ref_roles)
    if len(ref_items) > 1:
        full_prompt = f"{_multi_ref_anchor(clean_roles, len(ref_items))}\n{full_prompt}"
    elif len(ref_items) == 1 and clean_roles and clean_roles[0] in _REF_ROLE_TEXT:
        full_prompt = (
            f"参考图分工：图1作为{_REF_ROLE_TEXT[clean_roles[0]]}。"
            "以该图对应的外观或空间特征为准，与下方画面描述融合，不要照搬参考图无关的背景或构图。\n"
            + full_prompt
        )

    gen_id = datetime.datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2)
    cdir = proj.path / CAND_ROOT / gen_id
    if cdir.resolve() != cdir:
        raise FileNotFoundError('候选目录不可用')
    cdir.mkdir(parents=True, exist_ok=False)
    tag = llm.usage_tag(proj.meta.get("id", ""), stage_id, ep)

    try:
        n_cand = max(1, min(3, int(count or PER_BATCH)))
    except (TypeError, ValueError):
        n_cand = PER_BATCH
    items = []
    errors = []
    call_one_ex = bind_job(_call_one_ex)

    def _work_one(idx: int, prompt_text: str) -> tuple:
        # 起跑错峰，避开同一秒 RPS 窗口；限流/网络类失败按 RETRY_SLEEPS 退避重试
        stagger = min(idx, 3) * START_STAGGER_SEC
        if stagger > 0:
            time.sleep(stagger)
        cand_seed = (base_seed + idx) if base_seed is not None else None
        for attempt in range(len(RETRY_SLEEPS) + 1):
            try:
                if not ref_items and cand_seed is None:
                    return call_one(prompt_text, tag), False
                if len(ref_items) == 1:
                    rb, rn = ref_items[0]
                    return call_one_ex(prompt_text, tag, cand_seed, rb, rn), False
                if ref_items:
                    rb0, rn0 = ref_items[0]
                    try:
                        out = call_one_ex(prompt_text, tag, cand_seed, rb0, rn0, ref_list=ref_items)
                        return out, False
                    except MultiRefUnsupportedError:
                        # 上游只收单底图：退回第 1 张参考底图，保证出图可用且明确标记降级
                        return call_one_ex(prompt_text, tag, cand_seed, rb0, rn0), True
                return call_one_ex(prompt_text, tag, cand_seed, None, ""), False
            except Exception as e:  # noqa: BLE001
                if attempt >= len(RETRY_SLEEPS) or not _is_retryable_image_error(e):
                    raise
                time.sleep(RETRY_SLEEPS[attempt])
        raise ImageError("图片生成失败", 502)  # pragma: no cover

    def _submit_one(p: concurrent.futures.ThreadPoolExecutor, idx: int, prompt_text: str):
        return p.submit(_work_one, idx, prompt_text)

    with concurrent.futures.ThreadPoolExecutor(max_workers=min(n_cand, 2)) as pool:
        futs = {_submit_one(pool, i, full_prompt): i for i in range(n_cand)}
        for fut in concurrent.futures.as_completed(futs):
            idx = futs[fut]
            cand_seed = (base_seed + idx) if base_seed is not None else None
            try:
                raw, fallback_used = fut.result()
                ext = _ext_of(raw)
                fname = f"{idx}{ext}"
                (cdir / fname).write_bytes(raw)
                items.append({
                    "index": idx, "ok": True, "seed": cand_seed,
                    "rel": f"{CAND_ROOT}/{gen_id}/{fname}", "error": None,
                    "ref_fallback": bool(fallback_used),
                })
            except Exception as e:  # noqa: BLE001
                msg = str(e) if isinstance(e, ImageError) else f"{type(e).__name__}: {e}"
                items.append({"index": idx, "ok": False, "seed": cand_seed, "rel": None, "error": msg,
                              "ref_fallback": False})
                errors.append(msg)
    items.sort(key=lambda x: x["index"])
    any_fallback = any(i.get("ref_fallback") for i in items if i.get("ok"))
    ref_note = (
        f"当前图片渠道不支持 {len(ref_items)} 张参考图同时输入，本次已自动改用第 1 张底图（{clean_rels[0]}）生成；"
        "如需多图同时锁角色与场景，请换支持多参考改图的模型。"
        if any_fallback and clean_rels else ""
    )
    primary_ref = clean_rels[0] if clean_rels else ""

    meta = {
        "gen_id": gen_id,
        "stage": stage_id,
        "ep": ep,
        "entry_id": entry_id or "",
        "prompt": full_prompt,
        "raw_prompt": prompt,
        "seed": base_seed,
        "style_suffix": suffix,
        "ref_rel": primary_ref,
        "ref_rels": clean_rels,
        "ref_roles": clean_roles,
        "ref_fallback": any_fallback,
        "model": config.image_model,
        "size": config.image_size,
        "created_at": _now(),
        "items": items,
    }
    st_local = local_storage_status(proj)
    if st_local["local_dir"] and st_local["mirror_candidates"]:
        key_hint = entry_key or entry_id or "候选"
        for it in items:
            if it.get("ok") and it.get("rel"):
                lc, le = _mirror_to_local(
                    proj, ep, proj.path / it["rel"],
                    f"候选图/{gen_id}_{key_hint}",
                )
                if lc:
                    it["local_copy"] = lc
                if le:
                    it["local_copy_error"] = le
        meta["local_copy_count"] = sum(1 for it in items if it.get("local_copy"))
    _write_json(cdir / "meta.json", meta)
    if not any(i["ok"] for i in items):
        raise ImageError(errors[0] if errors else "图片生成失败（接口没有返回可用图片）", 502)
    return {
        "ok": True,
        "gen_id": gen_id,
        "stage": stage_id,
        "ep": ep,
        "entry_id": meta["entry_id"],
        "prompt": full_prompt,
        "seed": base_seed,
        "ref_rel": primary_ref,
        "ref_rels": clean_rels,
        "ref_roles": clean_roles,
        "auto_ref_used": auto_ref_used,
        "ref_fallback": any_fallback,
        "ref_note": ref_note,
        "model": meta["model"],
        "created_at": meta["created_at"],
        "local_copy_count": meta.get("local_copy_count", 0),
        "candidates": items,
    }


def _load_saved(proj: Project) -> list:
    data = _read_json(proj.path / SAVED_INDEX, [])
    return data if isinstance(data, list) else []


# ---------- 本地保存目录（服务器磁盘 / NAS 挂载目录） ----------


def _image_settings(proj: Project) -> dict:
    d = _read_json(proj.path / IMAGE_SETTINGS, {})
    return d if isinstance(d, dict) else {}


def _local_proj_label(proj: Project) -> str:
    title = str(proj.meta.get("title") or proj.meta.get("name") or "").strip()
    pid = str(proj.meta.get("id") or proj.path.name).strip()
    if title:
        return _sanitize_name(f"{title}-{pid[-6:]}", pid)
    return _sanitize_name(pid, "project")


def local_storage_status(proj: Project) -> dict:
    st = _image_settings(proj)
    raw = str(st.get("local_dir") or "").strip()
    exists = False
    writable = False
    if raw:
        try:
            p = pathlib.Path(raw)
            exists = p.is_dir()
            if exists:
                test = p / f".cdzl_write_test_{threading.get_native_id()}.tmp"
                test.write_bytes(b"ok")
                test.unlink()
                writable = True
        except Exception:
            exists = pathlib.Path(raw).is_dir()
            writable = False
    suggested = ""
    try:
        suggested = str(pathlib.Path.home() / "drama-images")
    except Exception:
        suggested = ""
    return {
        "local_dir": raw,
        "mirror_candidates": bool(st.get("mirror_candidates", True)),
        "mirror_confirmed": bool(st.get("mirror_confirmed", True)),
        "exists": exists,
        "writable": writable,
        "suggested_dir": suggested,
    }


def set_local_dir_settings(proj: Project, local_dir=None, mirror_candidates=None, mirror_confirmed=None) -> dict:
    cur = _image_settings(proj)
    if local_dir is not None:
        val = str(local_dir or "").strip()
        if not val:
            cur["local_dir"] = ""
        else:
            if val.startswith("~"):
                val = str(pathlib.Path(val).expanduser())
            if not pathlib.Path(val).is_absolute():
                raise ImageError("请填写服务器上的绝对路径目录（例如 /home/samson/drama-images 或 NAS 挂载路径），不要填相对路径", 400)
            p = pathlib.Path(val).resolve()
            ps = str(p)
            if ps in LOCAL_DIR_EXACT_FORBID or any(ps == f or ps.startswith(f + "/") for f in LOCAL_DIR_PREFIX_FORBID):
                raise ImageError(f"不允许写入系统目录：{ps}，请选普通数据目录（如 /home/samson/drama-images）", 400)
            try:
                p.mkdir(parents=True, exist_ok=True)
                test = p / f".cdzl_write_test_{threading.get_native_id()}.tmp"
                test.write_bytes(b"ok")
                test.unlink()
            except Exception as e:
                raise ImageError(f"目录不存在且无法创建，或没有写入权限：{ps}（{e}）", 400)
            cur["local_dir"] = ps
    if mirror_candidates is not None:
        cur["mirror_candidates"] = bool(mirror_candidates)
    if mirror_confirmed is not None:
        cur["mirror_confirmed"] = bool(mirror_confirmed)
    _write_json(proj.path / IMAGE_SETTINGS, cur)
    return {"ok": True, "local_storage": local_storage_status(proj)}


def _mirror_to_local(proj: Project, ep: str, src: pathlib.Path, subdir: str, fname: str = "") -> tuple:
    """把已落盘的图片复制一份到用户设置的本地目录。返回 (复制后的绝对路径, 错误信息)。失败不抛异常。"""
    st = _image_settings(proj)
    base_raw = str(st.get("local_dir") or "").strip()
    if not base_raw:
        return "", ""
    try:
        ep_part = _sanitize_name(ep or "EP001", "EP001")
        sub_part = _sanitize_name(subdir, "图片")
        dstdir = pathlib.Path(base_raw) / _local_proj_label(proj) / ep_part / sub_part
        dstdir.mkdir(parents=True, exist_ok=True)
        target = dstdir / (fname or src.name)
        shutil.copy2(str(src), str(target))
        return str(target), ""
    except Exception as e:  # noqa: BLE001
        return "", f"{type(e).__name__}: {e}"


def confirm(
    proj: Project,
    ep: str,
    gen_id: str,
    index: int,
    entry_id: str = "",
    stage: str = "",
    prompt: str = "",
) -> dict:
    """把选中的候选图复制到 `剧集/<EP>/制作成果/images/` 并登记进图库索引。"""
    ep = _ensure_ep(proj, ep)
    if not _GEN_ID.match(gen_id or ""):
        raise ImageError("候选批次号不合法", 400)
    cdir = proj.path / CAND_ROOT / gen_id
    meta = _read_json(cdir / "meta.json", None)
    if not isinstance(meta, dict):
        raise ImageError("找不到这批候选图（可能已被清理）", 404)
    items = meta.get("items") or []
    item = next((it for it in items if isinstance(it, dict) and it.get("index") == index), None)
    if not item or not item.get("ok") or not item.get("rel"):
        raise ImageError("这个候选序号没有可保存的图", 400)
    src = proj.path / item["rel"]
    if not src.is_file():
        raise ImageError("候选图文件不存在（可能已被清理）", 404)

    key = (entry_id or meta.get("entry_id") or "").strip()
    safe = _sanitize_name(key, f"gen-{gen_id[-4:]}")
    out_dir = proj.path / EPISODE_DIR / ep / SAVED_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    fname = f"{safe}_{gen_id}_{index + 1}{src.suffix.lower()}"
    dst = out_dir / fname
    shutil.copy2(src, dst)

    rel = f"{EPISODE_DIR}/{ep}/{SAVED_DIR}/{fname}"
    rec = {
        "rel": rel,
        "ep": ep,
        "stage": (stage or meta.get("stage") or "").strip(),
        "entry_id": key,
        "prompt": (prompt or meta.get("prompt") or "").strip(),
        "gen_id": gen_id,
        "index": index,
        "seed": item.get("seed", meta.get("seed")),
        "saved_at": _now(),
        "size": dst.stat().st_size,
    }
    st_local = local_storage_status(proj)
    if st_local["local_dir"] and st_local["mirror_confirmed"]:
        lc, le = _mirror_to_local(proj, ep, dst, "已确认")
        if lc:
            rec["local_copy"] = lc
        if le:
            rec["local_copy_error"] = le
    records = _load_saved(proj)
    records = [r for r in records if isinstance(r, dict) and r.get("rel") != rel]
    records.append(rec)
    _write_json(proj.path / SAVED_INDEX, records)
    bound = _record_binding(proj, ep, key, rec) if key else None
    return {
        "ok": True, "image": rec, "binding": bound,
        "local_copy": rec.get("local_copy", ""), "local_copy_error": rec.get("local_copy_error", ""),
    }


def list_saved(proj: Project, ep: str = "") -> dict:
    """图库：已确认保存的图（saved.json 索引）+ 目录里人工放进来的图。"""
    ep_filter = (ep or "").strip()
    records = [r for r in _load_saved(proj) if isinstance(r, dict) and r.get("rel")]
    seen = {r["rel"] for r in records}
    # 磁盘上还有（比如创作者手动放进 制作成果/images/ 的参考图）也列出来
    ep_root = proj.path / EPISODE_DIR
    if ep_root.is_dir():
        for epdir in sorted(ep_root.iterdir()):
            if not epdir.is_dir() or epdir.name.startswith("."):
                continue
            imgdir = epdir / SAVED_DIR
            if not imgdir.is_dir():
                continue
            for f in sorted(imgdir.iterdir()):
                if not f.is_file() or f.suffix.lower() not in IMG_EXTS:
                    continue
                rel = f"{EPISODE_DIR}/{epdir.name}/{SAVED_DIR}/{f.name}"
                if rel in seen:
                    continue
                seen.add(rel)
                records.append({
                    "rel": rel,
                    "ep": epdir.name,
                    "stage": "",
                    "entry_id": "",
                    "prompt": "",
                    "saved_at": datetime.datetime.fromtimestamp(f.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
                    "size": f.stat().st_size,
                })
    if ep_filter:
        records = [r for r in records if r.get("ep") == ep_filter]
    records.sort(key=lambda r: (r.get("saved_at") or "", r.get("rel") or ""), reverse=True)
    bmap = _bindings_map(proj, ep_filter)
    bindings = list(bmap.values())
    bindings.sort(key=lambda b: b.get("base_id") or "")
    return {"images": records, "count": len(records), "ep": ep_filter, "bindings": bindings}


# ---------- 批量出图（后台线程，存候选目录，不自动覆盖正式图库） ----------

_batch_lock = threading.Lock()
_batches: dict = {}          # batch_id -> 状态 dict
_latest_batch: dict = {}     # pid -> batch_id


def all_image_items(proj: Project, ep: str) -> dict:
    """合并两个出图阶段的可出图条目，按唯一 key 索引并带上来源阶段。"""
    out = {}
    for stage_id in ("image-prompts", "storyboard"):
        try:
            data = entries(proj, ep, stage_id)
        except Exception:  # noqa: BLE001
            continue
        for it in data.get("entries") or []:
            item = dict(it)
            item["stage_id"] = stage_id
            out[item["key"]] = item
    return out


def start_batch(proj: Project, ep: str, keys=None, count: int = 1, seed=None,
                style_suffix: Optional[str] = None, ref_rel: str = "",
                ref_rels: Optional[list] = None, ref_roles: Optional[list] = None,
                auto_ref: bool = True) -> dict:
    """启动后台批量出图。keys 为空时默认取所有尚未绑定图片的条目（先出 count 张候选）。

    auto_ref=True（默认）且未指定统一参考底图时，每条目按自身出场设定/引用槽位/跨集已确认设定图
    自动匹配最多 4 张参考图（角色/场景/道具分工）。已绑定（含跨集沿用绑定）的条目默认跳过。
    """
    from .workspace_scope import bind_job

    _require_ready()
    ep = _ensure_ep(proj, ep)
    pid = proj.meta.get("id", "")
    amap = all_image_items(proj, ep)
    try:
        n_cand = max(1, min(3, int(count or 1)))
    except (TypeError, ValueError):
        n_cand = 1

    if isinstance(keys, list) and keys:
        clean_keys = []
        for k in keys:
            ks = str(k or "").strip()
            if not ks:
                continue
            if ks not in amap:
                raise ImageError(f"找不到出图条目：{ks}（请刷新条目列表）", 404)
            if ks not in clean_keys:
                clean_keys.append(ks)
    else:
        # 默认只挑未绑定的，避免把已经配好图的镜头再花一遍钱
        clean_keys = [k for k, it in amap.items() if not it.get("bound")]
    if not clean_keys:
        raise ImageError("没有需要批量出图的条目（所选条目已绑定图片，或文档里还没有提示词条目）", 400)
    if len(clean_keys) > 200:
        raise ImageError("一次批量最多 200 个条目，请分批处理", 400)

    with _batch_lock:
        prev_id = _latest_batch.get(pid)
        prev = _batches.get(prev_id) if prev_id else None
        if prev and prev.get("status") == "running":
            raise ImageError("本集已有批量出图任务正在跑，先等它完成或点停止", 409)
        bid = datetime.datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(3)
        state = {
            "batch_id": bid, "project": pid, "ep": ep,
            "status": "running", "total": len(clean_keys), "done": 0,
            "count_per_entry": n_cand,
            "current_key": "", "current_label": "",
            "results": [], "started_at": _now(), "finished_at": "",
            "_stop": threading.Event(),
        }
        _batches[bid] = state
        _latest_batch[pid] = bid

    def _run():
        _batch_worker(bid, proj, ep, clean_keys, n_cand, amap, seed, style_suffix, ref_rel, ref_rels, ref_roles, auto_ref)

    # 捕获当前认证 workspace，后台线程内也能通过 project_dir / bind_job 的作用域校验
    scoped = bind_job(_run)
    t = threading.Thread(target=scoped, daemon=True, name=f"drama-img-batch-{bid[-6:]}")
    t.start()
    return _public_batch(state)


def _batch_worker(bid: str, proj: Project, ep: str, clean_keys: list, n_cand: int, amap: dict,
                  seed=None, style_suffix: Optional[str] = None, ref_rel: str = "",
                  ref_rels: Optional[list] = None, ref_roles: Optional[list] = None,
                  auto_ref: bool = True) -> None:
    state = _batches.get(bid)
    if state is None:
        return
    stop_ev = state["_stop"]
    for k in clean_keys:
        if stop_ev.is_set():
            state["status"] = "stopped"
            break
        it = amap.get(k) or {}
        state["current_key"] = k
        state["current_label"] = it.get("label") or k
        # SHOT 条目通过 entry_key（如 SHOT-xxx#first）区分首/尾帧，entry_id 仍保持原始编号不变
        try:
            r = generate(proj, ep, it.get("stage_id") or "image-prompts",
                         it.get("prompt") or "", entry_id=it.get("id") or "", count=n_cand,
                         seed=seed, style_suffix=style_suffix, ref_rel=ref_rel, ref_rels=ref_rels, ref_roles=ref_roles,
                         auto_ref=auto_ref, entry_key=k)
            state["results"].append({
                "key": k, "ok": True, "entry_id": it.get("id") or "",
                "label": it.get("label") or k,
                "gen_id": r.get("gen_id"), "candidates": r.get("candidates") or [],
                "stage": it.get("stage_id") or "image-prompts",
                "auto_ref_used": bool(r.get("auto_ref_used")),
                "ref_rels": r.get("ref_rels") or [],
            })
        except Exception as e:  # noqa: BLE001
            state["results"].append({
                "key": k, "ok": False, "entry_id": it.get("id") or "",
                "label": it.get("label") or k, "error": str(e), "candidates": [],
            })
        finally:
            state["done"] += 1
    if state["status"] == "running":
        ok_n = sum(1 for x in state["results"] if x.get("ok"))
        fail_n = state["done"] - ok_n
        state["status"] = "done" if fail_n == 0 else ("partial" if ok_n else "error")
    state["current_key"] = ""
    state["current_label"] = ""
    state["finished_at"] = _now()


def _public_batch(state: dict) -> dict:
    return {k: v for k, v in state.items() if not k.startswith("_")}


def batch_status(proj: Project, batch_id: str = "") -> dict:
    pid = proj.meta.get("id", "")
    with _batch_lock:
        bid = batch_id or _latest_batch.get(pid) or ""
        st = _batches.get(bid)
        if not st or st.get("project") != pid:
            return {"status": "idle", "total": 0, "done": 0, "results": []}
        return _public_batch(st)


def stop_batch(proj: Project) -> dict:
    pid = proj.meta.get("id", "")
    with _batch_lock:
        bid = _latest_batch.get(pid) or ""
        st = _batches.get(bid)
        if not st or st.get("status") != "running":
            return {"ok": False, "status": st.get("status") if st else "idle"}
        st["_stop"].set()
        return {"ok": True, "batch_id": bid}


# ---------- 单条异步出图任务（立即回执 + 前端轮询，规避网关短超时） ----------

_gen_task_lock = threading.Lock()
_gen_tasks: dict = {}       # pid -> 最近一次单条生成任务状态（同一项目同时只跑一个，避免并发限流）
TASK_STATUS_FILE = ".cdzl-images/gen-task.json"
GEN_TASK_MAX_SEC = 480      # 与前端约定的最长等待时间（8 分钟）


def _public_gen_task(state: dict) -> dict:
    out = {k: v for k, v in state.items() if not k.startswith("_")}
    now = time.time()
    start_ts = state.get("_start_ts") or now
    end_ts = state.get("_end_ts") or (now if state.get("status") == "running" else start_ts)
    out["elapsed_sec"] = max(0, int(end_ts - start_ts))
    return out


def _persist_gen_task(proj: Project, state: dict) -> None:
    try:
        _write_json(proj.path / TASK_STATUS_FILE, _public_gen_task(state))
    except OSError:
        pass


def gen_task_status(proj: Project, ep: str = "") -> dict:
    """查询最近一次单条异步出图任务；sidecar 重启导致内存任务丢失时如实标为中断。"""
    pid = proj.meta.get("id", "")
    with _gen_task_lock:
        st = _gen_tasks.get(pid)
        if st and st.get("project") == pid:
            return _public_gen_task(st)
    persisted = _read_json(proj.path / TASK_STATUS_FILE, None)
    if isinstance(persisted, dict) and persisted.get("task_id"):
        if persisted.get("status") == "running":
            persisted["status"] = "interrupted"
            persisted["error"] = persisted.get("error") or (
                "出图服务曾重启，后台任务已中断；可点重新生成，或在下方「最近候选」里找回已出的图"
            )
            try:
                _write_json(proj.path / TASK_STATUS_FILE, persisted)
            except OSError:
                pass
        return persisted
    return {"status": "idle"}


def start_gen_task(proj: Project, ep: str, stage_id: str, prompt: str, entry_id: str = "",
                   count: int = 1, seed=None, style_suffix: Optional[str] = None,
                   ref_rel: str = "", ref_rels: Optional[list] = None,
                   ref_roles: Optional[list] = None, auto_ref: bool = False,
                   entry_key: str = "") -> dict:
    """同步做完参数校验后把 generate() 放进后台线程，立即返回 running 任务回执。"""
    from .workspace_scope import bind_job

    _require_ready()
    ep = _ensure_ep(proj, ep)
    prompt = (prompt or "").strip()
    if not prompt:
        raise ImageError("提示词不能为空", 400)
    if len(prompt) > 8000:
        raise ImageError("提示词太长（超过 8000 字）", 400)
    try:
        n_cand = max(1, min(3, int(count or 1)))
    except (TypeError, ValueError):
        n_cand = 1
    pid = proj.meta.get("id", "")

    with _gen_task_lock:
        prev = _gen_tasks.get(pid)
        if prev and prev.get("status") == "running":
            raise ImageError("已有出图任务正在后台生成，请等它完成（页面会自动更新结果）", 409)
        task_id = datetime.datetime.now().strftime("%Y%m%d%H%M%S") + "-" + secrets.token_hex(3)
        state = {
            "task_id": task_id, "project": pid, "ep": ep, "stage": stage_id or "image-prompts",
            "entry_id": entry_id or "", "count": n_cand, "prompt": prompt,
            "status": "running", "created_at": _now(),
            "result": None, "error": "",
            "_start_ts": time.time(), "_end_ts": None,
        }
        _gen_tasks[pid] = state
        _persist_gen_task(proj, state)

    def _run():
        try:
            r = generate(proj, ep, state["stage"], prompt, entry_id=entry_id or "",
                         count=n_cand, seed=seed, style_suffix=style_suffix,
                         ref_rel=ref_rel, ref_rels=ref_rels, ref_roles=ref_roles, auto_ref=auto_ref,
                         entry_key=entry_key)
            with _gen_task_lock:
                state["status"] = "done"
                state["result"] = r
                state["_end_ts"] = time.time()
                _persist_gen_task(proj, state)
        except Exception as e:  # noqa: BLE001
            msg = str(e) if isinstance(e, ImageError) else f"{type(e).__name__}: {e}"
            with _gen_task_lock:
                state["status"] = "error"
                state["error"] = msg
                state["_end_ts"] = time.time()
                _persist_gen_task(proj, state)

    t = threading.Thread(target=bind_job(_run), daemon=True, name=f"drama-img-task-{task_id[-6:]}")
    t.start()
    return _public_gen_task(state)


def recent_candidates(proj: Project, ep: str = "", limit=6) -> dict:
    """列出磁盘上最近几批候选图（含尚未确认保存的），刷新页面或响应丢失后仍可找回。"""
    root = proj.path / CAND_ROOT
    out = []
    saved_recs = _load_saved(proj)
    if root.is_dir():
        for d in root.iterdir():
            if not d.is_dir() or not _GEN_ID.match(d.name):
                continue
            meta = _read_json(d / "meta.json", None)
            if not isinstance(meta, dict):
                continue
            ep_val = meta.get("ep") or ""
            if ep and ep_val and ep_val != ep:
                continue
            cand_items = meta.get("items") or []
            saved_idx = sorted({
                int(r.get("index")) for r in saved_recs
                if isinstance(r, dict) and r.get("gen_id") == d.name and r.get("index") is not None
            })
            ok_count = sum(1 for it in cand_items if isinstance(it, dict) and it.get("ok"))
            out.append({
                "gen_id": d.name,
                "stage": meta.get("stage") or "",
                "ep": ep_val,
                "entry_id": meta.get("entry_id") or "",
                "prompt": meta.get("raw_prompt") or meta.get("prompt") or "",
                "created_at": meta.get("created_at") or "",
                "ref_note": meta.get("ref_note") or "",
                "candidates": cand_items,
                "ok_count": ok_count,
                "saved_indexes": saved_idx,
            })
    out.sort(key=lambda x: x.get("gen_id") or "", reverse=True)
    try:
        n = max(1, min(20, int(limit or 6)))
    except (TypeError, ValueError):
        n = 6
    return {"items": out[:n], "ep": ep or ""}


# ---------- 图片交付汇总与打包下载 ----------


def delivery(proj: Project, ep: str) -> dict:
    """本集图片产出交付看板：绑定覆盖率、缺图清单、已确认保存数、批量出图状态。"""
    ep = _ensure_ep(proj, ep)
    amap = all_image_items(proj, ep)
    # IMG 条目 key 为 IMG-xxx，SHOT 条目 key 为 SHOT-xxx#first / #tail
    img_keys = [k for k in amap if k.startswith("IMG-")]
    shot_first_keys = [k for k in amap if k.startswith("SHOT-") and k.endswith("#first")]
    shot_tail_keys = [k for k in amap if k.startswith("SHOT-") and k.endswith("#tail")]

    def _stat(keys):
        unb = [k for k in keys if not amap[k].get("bound")]
        return {
            "total": len(keys), "bound": len(keys) - len(unb), "unbound": len(unb),
            "unbound_keys": unb[:200],
        }

    saved = list_saved(proj, ep)
    return {
        "ep": ep,
        "image_configured": bool(config.image_configured),
        "img": _stat(img_keys),
        "shot_first": _stat(shot_first_keys),
        "shot_tail": _stat(shot_tail_keys),
        "unbound_keys": [k for k in amap if not amap[k].get("bound")][:200],
        "items": [
            {
                "key": k, "id": it.get("id") or "", "label": it.get("label") or k,
                "part": it.get("part") or "", "stage_id": it.get("stage_id") or "",
                "bound": it.get("bound"), "prompt": it.get("prompt") or "",
            }
            for k, it in amap.items()
        ],
        "saved_count": saved.get("count", 0),
        "bindings_count": len(saved.get("bindings") or []),
        "batch": batch_status(proj),
        "local_storage": local_storage_status(proj),
    }


def pack_saved_zip(proj: Project, ep: str) -> dict:
    """把本集已确认保存的图片（含被绑定引用的图）打包成 zip 放到导出目录，供直接下载。"""
    ep = _ensure_ep(proj, ep)
    saved = list_saved(proj, ep).get("images") or []
    rels = []
    for r in saved:
        rel = str(r.get("rel") or "")
        if not rel:
            continue
        # 优先本集已存图；绑定里若引用了其它集同名资源也一并纳入
        if f"/{ep}/" in rel or rel in rels:
            rels.append(rel)
    for b in (list_saved(proj, ep).get("bindings") or []):
        rel = str(b.get("rel") or "")
        if rel and rel not in rels:
            rels.append(rel)

    files = []
    root = proj.path.resolve()
    for rel in rels:
        p = (proj.path / rel).resolve()
        try:
            p.relative_to(root)
        except ValueError:
            continue
        if p.is_file() and p.suffix.lower() in IMG_EXTS and p not in files:
            files.append(p)
    if not files:
        raise ImageError("本集还没有已确认保存的图片：先在配图面板确认保存至少一张图再打包", 400)

    out_dir = proj.path / "导出" / ep
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "images-confirmed.zip"
    with zipfile.ZipFile(str(out_path), "w", compression=zipfile.ZIP_DEFLATED) as zf:
        used_names = {}
        for p in files:
            name = p.name
            if name in used_names:
                used_names[name] += 1
                name = f"{p.stem}-{used_names[p.name]}{p.suffix}"
            else:
                used_names[name] = 1
            zf.write(str(p), arcname=name)
    rel_out = out_path.relative_to(proj.path).as_posix()
    return {
        "ok": True, "count": len(files), "rel": rel_out,
        "size_bytes": out_path.stat().st_size,
    }
