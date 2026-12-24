"""回收站：清单（含文件型条目）、恢复（项目/分集/文档）、彻底删除与清空。

安全原则：
- 所有条目名都必须是回收站根目录下的直接子项（禁分隔符、`..`、软链越界）；
- 恢复默认不覆盖原位置已有文件；用户显式确认 overwrite=true 时，被替换的旧文件
  会先移入回收站备份（复用 _to_trash / archive），不在恢复动作里物理销毁任何数据；
- 彻底删除（purge / empty）只在回收站目录内执行，必须 confirm=true。
"""
from __future__ import annotations

import datetime
import json
import os
import pathlib
import re
import shutil
from typing import Optional

from .project import EPISODE_DIR, META_FILE, Project, project_dir, projects_dir, trash_dir
from .stages import BY_ID

_DOC_TAG_RE = re.compile(r"^(EP[A-Za-z0-9-]{1,32})_([a-z][a-z0-9-]*)$")
_EP_TAG_RE = re.compile(r"^EP[A-Za-z0-9-]{1,32}$")


class TrashError(Exception):
    """回收站业务错误，code 作为 HTTP 状态码。"""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


def _safe_stat(child: pathlib.Path) -> tuple:
    if child.is_symlink():
        return 0, 0
    if child.is_file():
        try:
            return 1, child.stat().st_size
        except OSError:
            return 1, 0
    if not child.is_dir():
        return 0, 0
    count = 0
    size = 0
    root_real = child.resolve()
    for p in child.rglob("*"):
        if p.is_symlink():
            continue
        try:
            rp = p.resolve()
            if root_real not in rp.parents or not rp.is_file():
                continue
            count += 1
            size += rp.stat().st_size
        except OSError:
            continue
    return count, size


def _parse_name(name: str) -> tuple:
    """拆 `{pid}__{tag}__{stamp}`（兼容 stamp 后带 `_n` 后缀）。"""
    pid, tag, stamp = "", name, ""
    if "__" in name:
        head, rest = name.split("__", 1)
        if "__" in rest:
            pid = head
            tag, stamp = rest.rsplit("__", 1)
        else:
            pid, tag = head, rest
    return pid, tag, stamp


def _project_title_from_dir(path: pathlib.Path) -> str:
    mp = path / META_FILE
    if mp.is_file():
        try:
            data = json.loads(mp.read_text(encoding="utf-8"))
            if data.get("title"):
                return str(data["title"])
        except Exception:  # noqa: BLE001
            pass
    return ""


def _active_project_title(pid: str) -> str:
    if not pid:
        return ""
    try:
        proj = Project.load(pid)
        return str(proj.meta.get("title") or "")
    except Exception:  # noqa: BLE001
        return ""


def _describe(child: pathlib.Path) -> Optional[dict]:
    if child.is_symlink():
        return None
    if not child.is_dir() and not child.is_file():
        return None
    name = child.name
    pid, tag, stamp = _parse_name(name)
    files_count, size = _safe_stat(child)
    mtime = datetime.datetime.fromtimestamp(child.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")

    item = {
        "name": name,
        "path": name,
        "pid": pid,
        "tag": tag,
        "deleted_at": stamp,
        "files": files_count,
        "bytes": size,
        "mtime": mtime,
        "kind": "other",
        "title": "",
        "project_title": "",
        "episode": "",
        "stage": "",
        "stage_name": "",
        "label": tag or name,
        "restorable": False,
    }

    # 1. 整项目目录：里面有 .cdzl-drama.json
    if child.is_dir() and (child / META_FILE).is_file():
        title = _project_title_from_dir(child) or pid
        item.update({
            "kind": "project",
            "title": title,
            "project_title": title,
            "label": f"《{title}》",
            "restorable": True,
        })
        return item

    # 2. 单篇文档文件：tag = {episode}_{stage.id}
    m = _DOC_TAG_RE.match(tag or "")
    if m and m.group(2) in BY_ID:
        ep, sid = m.group(1), m.group(2)
        st = BY_ID[sid]
        ptitle = _active_project_title(pid)
        item.update({
            "kind": "doc",
            "episode": ep,
            "stage": sid,
            "stage_name": st.name,
            "title": st.doc,
            "project_title": ptitle,
            "label": f"{ep} · {st.name}（{st.doc}）",
            "restorable": True,
        })
        return item

    # 3. 分集目录：tag 为 EPxxx 且是目录
    if child.is_dir() and _EP_TAG_RE.match(tag or ""):
        ptitle = _active_project_title(pid)
        item.update({
            "kind": "episode",
            "episode": tag,
            "project_title": ptitle,
            "title": f"分集 {tag}",
            "label": f"分集 {tag}",
            "restorable": True,
        })
        return item

    # 兼容极早期直接放在回收站里的 .md 文件（名字即原文件名）
    if child.is_file() and name.endswith(".md") and pid:
        item["project_title"] = _active_project_title(pid)
    return item


def list_trash() -> list:
    """回收站清单：目录和文件都列出（旧版只列目录，漏掉了单篇文档）。"""
    root = trash_dir()
    if not root.is_dir():
        return []
    out = []
    children = sorted(root.iterdir(), key=lambda p: (p.stat().st_mtime if p.exists() else 0), reverse=True)
    for child in children:
        item = _describe(child)
        if item is not None:
            out.append(item)
    return out


def _entry_path(name: str) -> pathlib.Path:
    if not name or not isinstance(name, str):
        raise TrashError(400, "缺少回收项名称")
    if name in (".", "..") or any(ch in name for ch in ("/", "\\", "\x00", ":")):
        raise TrashError(400, "非法的回收项名称")
    root = trash_dir()
    child = root / name
    try:
        resolved = child.resolve()
    except OSError as exc:
        raise TrashError(400, "回收项路径无效") from exc
    if resolved.parent != root.resolve():
        raise TrashError(400, "回收项越界")
    if child.is_symlink() or not (child.exists()):
        raise TrashError(404, "回收项不存在或已被处理")
    return child


def _within(path: pathlib.Path, root: pathlib.Path) -> bool:
    rp, rr = path.resolve(), root.resolve()
    return rp == rr or os.path.commonpath([str(rp), str(rr)]) == str(rr)


def _load_source_project(pid: str) -> Project:
    if not pid:
        raise TrashError(409, "回收项缺少项目 ID，无法确定恢复目标，请手动移回或彻底删除")
    try:
        return Project.load(pid)
    except Exception as exc:  # noqa: BLE001
        raise TrashError(
            409, f"原项目 {pid} 不在当前项目列表中（可能也已删除或属于其他账号），请先恢复该项目后再恢复此条目"
        ) from exc


def _mark_draft(proj: Project, episode: str, stage_id: str) -> None:
    """恢复出的阶段状态置为 draft：不冒充已通过，也不留 running，由下次门禁/重跑确认。"""
    eps = proj.meta.setdefault("episodes", {})
    rec = eps.setdefault(episode, {})
    prev = rec.get(stage_id) if isinstance(rec.get(stage_id), dict) else {}
    rec[stage_id] = {
        **prev,
        "status": "draft",
        "restored_from_trash": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    rec.pop("running", None)
    proj.save()


def restore_trash(name: str, overwrite: bool = False) -> dict:
    child = _entry_path(name)
    item = _describe(child)
    if not item or not item.get("restorable"):
        raise TrashError(400, "该回收项类型不支持自动恢复，如需找回请联系管理员手动移回，或直接彻底删除")
    kind = item["kind"]
    pid = item["pid"]

    # ---- 整项目恢复 ----
    if kind == "project":
        try:
            target = project_dir(pid)
        except FileNotFoundError as exc:
            raise TrashError(400, "回收项对应的项目 ID 非法") from exc
        replaced_into_trash = False
        if target.exists():
            if not overwrite:
                raise TrashError(409, f"已存在相同项目 ID（{pid}）的项目，为避免覆盖未恢复")
            # 不物理删现有项目：先把它归档进回收站备份
            Project.load(pid).archive()
            replaced_into_trash = True
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(child), str(target))
        meta_file = target / META_FILE
        if meta_file.is_file():
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            if meta.get("id") != target.name:
                meta["id"] = target.name
                meta_file.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        return {
            "ok": True,
            "restored": True,
            "kind": kind,
            "id": pid,
            "pid": pid,
            "target": pid,
            "replaced_into_trash": replaced_into_trash,
            "message": f"项目《{item['title']}》已恢复",
        }

    # ---- 分集 / 文档恢复都依赖原项目还在 ----
    proj = _load_source_project(pid)

    if kind == "episode":
        ep = item["episode"]
        if not _EP_TAG_RE.match(ep):
            raise TrashError(400, "分集编号非法")
        ep_root = proj.path / EPISODE_DIR
        target = proj.ep_dir(ep)
        if not _within(target, ep_root):
            raise TrashError(400, "分集恢复路径越界")
        replaced_into_trash = False
        if target.exists():
            if not overwrite:
                raise TrashError(409, f"原位置已存在分集 {ep}，为避免覆盖未恢复")
            proj._to_trash(target, ep)
            replaced_into_trash = True
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(child), str(target))
        eps = proj.meta.setdefault("episodes", {})
        if not isinstance(eps.get(ep), dict):
            eps[ep] = {}
        for sid, rec in list(eps[ep].items()):
            if isinstance(rec, dict) and rec.get("status") == "running":
                rec["status"] = "draft"
        proj.save()
        return {
            "ok": True,
            "restored": True,
            "kind": kind,
            "pid": pid,
            "episode": ep,
            "target": f"{EPISODE_DIR}/{ep}",
            "replaced_into_trash": replaced_into_trash,
            "message": f"分集 {ep} 已恢复到《{proj.meta.get('title', pid)}》",
        }

    # doc
    ep, sid = item["episode"], item["stage"]
    stage = BY_ID.get(sid)
    if not stage:
        raise TrashError(404, "对应阶段不存在")
    target = proj.doc_path(stage, ep)
    if not _within(target, proj.path):
        raise TrashError(400, "文档恢复路径越界")
    replaced_into_trash = False
    if target.exists():
        if not overwrite:
            raise TrashError(409, f"原位置已存在「{stage.doc}」，为避免覆盖未恢复")
        if target.is_dir() or target.is_symlink():
            raise TrashError(409, "原位置已有同名目录或链接，未覆盖")
        proj._to_trash(target, f"{ep}_{sid}")
        replaced_into_trash = True
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(child), str(target))
    _mark_draft(proj, ep, sid)
    return {
        "ok": True,
        "restored": True,
        "kind": kind,
        "pid": pid,
        "episode": ep,
        "stage": sid,
        "target": proj.doc_rel(stage, ep),
        "replaced_into_trash": replaced_into_trash,
        "message": f"已恢复 {ep} 的「{stage.name}」",
    }


def purge_trash(name: str, confirm: bool = False) -> dict:
    """彻底删除回收站里的某一项（不可恢复）。"""
    if confirm is not True:
        raise TrashError(400, "彻底删除不可恢复，需要 confirm=true 确认")
    child = _entry_path(name)
    _, size = _safe_stat(child)
    if child.is_dir() and not child.is_symlink():
        shutil.rmtree(str(child))
    else:
        child.unlink()
    return {"ok": True, "purged": True, "name": name, "bytes": size}


def empty_trash(confirm: bool = False) -> dict:
    """清空当前用户自己的回收站（只清当前 workspace 目录，绝不跨账号）。"""
    if confirm is not True:
        raise TrashError(400, "清空回收站不可恢复，需要 confirm=true 确认")
    root = trash_dir()
    if not root.is_dir():
        return {"ok": True, "purged": 0, "bytes": 0, "errors": []}
    purged = 0
    freed = 0
    errors = []
    for child in list(root.iterdir()):
        try:
            item = _describe(child)
            if child.is_symlink() or (child.is_dir() is False and child.is_file() is False):
                continue
            freed += (item or {}).get("bytes", 0)
            if child.is_dir() and not child.is_symlink():
                shutil.rmtree(str(child))
            else:
                child.unlink()
            purged += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{child.name}: {exc}")
    return {"ok": not errors, "purged": purged, "bytes": freed, "errors": errors}
