"""跨集视觉资产共享与出图参考图自动匹配（纯本地索引，不调模型、不出图）。

解决的问题：
1. 图片提示词 / 视觉设定阶段只读单集文档，看不到前面剧集已定稿的角色/场景/道具外观与连戏锁；
2. 图片提示词文档里的 `- 参考：`、分镜里的 `- 出场设定：` / `- 图片提示词项：` / `PLAN-` 槽位
   只是文本，出图时不会被自动拿来垫图，导致重复生产、长相漂移；
3. 跨集复用靠手工搬图，且没有「沿用已有成图、自动绑定不重出」的通道。

约定（全部向后兼容，缺省字段时按既有文本特征回退匹配）：
- 视觉设定条目：`## <人物|造型|地点|道具> · <名称>` + `- 外观特征：` / `- 本集状态：` / `- 连戏锁：`。
- 图片提示词条目新增可选字段（不影响官方 checker）：
  - `- 设定：人物「沈默」`（可多个，用 `、` 分隔）：显式指明对应视觉设定条目；
  - `- 沿用图片：剧集/EP001/制作成果/images/xxx.png` 或 `- 沿用：IMG-旧编号`：本条直接沿用已有成图，
    系统自动写入绑定（reuse_auto=True），批量出图与一键补缺图自动跳过，不花出图钱；
  - `- 基准图：IMG-本体编号`（或 `- 参考：` 里写 IMG-编号/真实路径）：变体/换装/状态图出图时自动垫本体设定图。
"""

from __future__ import annotations

import datetime
import pathlib
import re
from typing import Any, Dict, Iterable, List, Optional, Tuple

CATEGORY_ALIAS = {
    "人物": "人物", "角色": "人物",
    "造型": "造型",
    "地点": "地点", "场景": "地点",
    "道具": "道具",
}
ROLE_BY_CAT = {"人物": "角色", "造型": "角色", "地点": "场景", "道具": "道具"}

_IMG_PATH_RE = re.compile(r"[A-Za-z0-9_./\\\-\u4e00-\u9fa5（）()]+\.(?:png|jpg|jpeg|webp)", re.I)
_IMG_ID_RE = re.compile(r"\bIMG-[A-Za-z0-9-]+")
_SHOT_ID_RE = re.compile(r"\bSHOT-[A-Za-z0-9-]+")
_PLAN_TARGET_RE = re.compile(r"PLAN-[A-Z0-9-]+[^·\n]*·\s*(IMG-[A-Za-z0-9-]+|SHOT-[A-Za-z0-9-]+)")
_ASSET_PAIR_RE = re.compile(r"(人物|角色|造型|地点|场景|道具)\s*[「\"]([^」\"]+)[」\"]")
_H2_ASSET_RE = re.compile(r"^(人物|角色|造型|地点|场景|道具)\s*[·•:：\-—]?\s*(.+?)\s*$")
_ENTRY_ID_RE = re.compile(r"^((?:IMG|SHOT)-[A-Za-z0-9-]+)\s*(?:[·•]\s*(.*))?$")
_LOCK_ID_RE = re.compile(r"\bLOCK-[A-Za-z0-9_-]+")


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _clean_name(s: str) -> str:
    return (s or "").strip().strip("`").strip("《》「」\"' ").strip()


def _iter_h2(text: str) -> Iterable[Tuple[str, str]]:
    """按二级标题切块，返回 (标题, 正文)；遇到一级标题结束上一块。"""
    head: Optional[str] = None
    buf: List[str] = []
    for ln in (text or "").splitlines():
        if ln.startswith("## "):
            if head is not None:
                yield head, "\n".join(buf)
            head, buf = ln[3:].strip(), []
        elif ln.startswith("# ") and not ln.startswith("##"):
            if head is not None:
                yield head, "\n".join(buf)
                head, buf = None, []
        elif head is not None:
            buf.append(ln)
    if head is not None:
        yield head, "\n".join(buf)


def _fields(body: str) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for ln in (body or "").splitlines():
        m = re.match(r"^\s*[-*]\s*([^：:（(\n]{1,12})[：:]\s*(.*?)\s*$", ln)
        if not m:
            continue
        k, v = m.group(1).strip(), m.group(2).strip()
        if k == "连戏锁":
            out.setdefault("连戏锁列表", []).append(v)
        else:
            out[k] = v
    return out


def _quote_section(body: str, keyword: str) -> str:
    in_sec = False
    out: List[str] = []
    for ln in (body or "").splitlines():
        if ln.startswith("### "):
            if in_sec and out:
                break
            in_sec = keyword in ln[4:]
            continue
        if ln.startswith("## ") or ln.startswith("# "):
            in_sec = False
        if in_sec:
            m = re.match(r"^\s{0,3}>\s?(.*)$", ln)
            if m:
                out.append(m.group(1).rstrip())
            elif out and not ln.strip():
                out.append("")
            elif out:
                break
    return "\n".join(out).strip()


def _read_doc_if_real(proj, ep: str, doc_name: str) -> str:
    from .project import EPISODE_DIR, is_skeleton_text

    p = proj.path / EPISODE_DIR / ep / doc_name
    if not p.is_file():
        return ""
    try:
        text = p.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    if is_skeleton_text(text):
        return ""
    return text


def _all_ep_ids(proj) -> List[str]:
    from .project import EPISODE_DIR

    eps = {str(e) for e in (proj.episodes() or []) if e}
    root = proj.path / EPISODE_DIR
    if root.is_dir():
        for d in root.iterdir():
            if d.is_dir() and re.fullmatch(r"EP\d+", d.name):
                eps.add(d.name)
    return sorted(eps)


def _project_rel_image(proj, raw_path: str) -> Optional[str]:
    """把文档里写的相对图片路径解析成安全的项目相对路径（必须在项目内且文件存在）。"""
    s = (raw_path or "").strip().strip("`").strip("「」《》").replace("\\", "/")
    if not s or s.lower().startswith(("http://", "https://")):
        return None
    root = proj.path.resolve()
    try:
        p = (root / s).resolve()
        if not p.is_relative_to(root) or not p.is_file():
            return None
        return p.relative_to(root).as_posix()
    except Exception:
        return None


def _paths_in_text(proj, text: str) -> List[str]:
    out: List[str] = []
    for m in _IMG_PATH_RE.finditer(text or ""):
        rel = _project_rel_image(proj, m.group(0))
        if rel and rel not in out:
            out.append(rel)
    return out


# ---------------------------------------------------------------------------
# 文档解析
# ---------------------------------------------------------------------------


def parse_asset_entries(text: str, ep: str) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for head, body in _iter_h2(text):
        m = _H2_ASSET_RE.match(head)
        if not m:
            continue
        cat = CATEGORY_ALIAS.get(m.group(1), m.group(1))
        name = _clean_name(m.group(2))
        if not name or len(name) > 40:
            continue
        f = _fields(body)
        locks = f.get("连戏锁列表") or []
        lock_text = "\n".join(locks)
        img_ids = list(dict.fromkeys(
            _IMG_ID_RE.findall(lock_text) + _IMG_ID_RE.findall(f.get("图片提示词项") or "")
        ))
        lock_summaries = []
        for lk in locks:
            lid = _LOCK_ID_RE.search(lk)
            kw = ""
            km = re.search(r"锁定词[：:]\s*(.+)$", lk)
            if km:
                kw = km.group(1).strip().rstrip("）)")[:160]
            if lid:
                lock_summaries.append(f"{lid.group(0)}" + (f"（{kw}）" if kw else ""))
        out.append({
            "ep": ep,
            "cat": cat,
            "name": name,
            "key": f"{cat}「{name}」",
            "role": ROLE_BY_CAT.get(cat, "角色"),
            "appearance": (f.get("外观特征") or "").strip(),
            "state": (f.get("本集状态") or "").strip(),
            "prompt_name": (f.get("提示词名称") or "").strip(),
            "img_ids": img_ids,
            "locks_summary": "、".join(lock_summaries),
        })
    return out


def _declared_cats(raw: str) -> List[Tuple[str, str]]:
    out: List[Tuple[str, str]] = []
    for cat_s, name_s in _ASSET_PAIR_RE.findall(raw or ""):
        pair = (CATEGORY_ALIAS.get(cat_s, cat_s), _clean_name(name_s))
        if pair[1] and pair not in out:
            out.append(pair)
    return out


def parse_img_entries(text: str, ep: str) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for head, body in _iter_h2(text):
        m = _ENTRY_ID_RE.match(head)
        if not m or not m.group(1).startswith("IMG-"):
            continue
        sid, name = m.group(1), (m.group(2) or "").strip()
        f = _fields(body)
        prompt = ""
        for sec_name in ("可复制提示词", "提示词"):
            prompt = _quote_section(body, sec_name)
            if prompt:
                break
        ref_text = "；".join(x for x in (
            f.get("参考") or "", f.get("基准图") or "", f.get("参考底图") or "",
        ) if x)
        reuse_target = (f.get("沿用图片") or f.get("沿用") or "").strip().strip("`").strip()
        declared_raw = (f.get("设定") or f.get("对应设定") or "").strip()
        base_ids = [x for x in dict.fromkeys(_IMG_ID_RE.findall(ref_text)) if x != sid]
        ref_shot_ids = list(dict.fromkeys(_SHOT_ID_RE.findall(ref_text)))
        ref_paths = _paths_in_text_from_str(ref_text)
        ref_field_raw = (f.get("参考") or "").strip()
        out.append({
            "ep": ep,
            "id": sid,
            "name": name or sid,
            "title": f"{sid} · {name}" if name else sid,
            "prompt": prompt,
            "fields": f,
            "reuse_target": reuse_target,
            "declared_raw": declared_raw,
            "declared_cats": _declared_cats(declared_raw),
            "base_img_ids": base_ids,
            "ref_shot_ids": ref_shot_ids,
            "ref_raw_paths": ref_paths,
            "ref_text": ref_text,
            # 明确写「参考：无（纯文生图）」且没给基准图时，尊重纯文生图意愿
            "explicit_no_ref": ref_field_raw.startswith("无") and not (f.get("基准图") or "").strip(),
            "text_blob": f"{name} {f.get('用途') or ''} {declared_raw}",
        })
    return out


def _paths_in_text_from_str(text: str) -> List[str]:
    return [m.group(0) for m in _IMG_PATH_RE.finditer(text or "") if not m.group(0).lower().startswith("http")]


def parse_shot_entries(text: str, ep: str) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for head, body in _iter_h2(text):
        m = _ENTRY_ID_RE.match(head)
        if not m or not m.group(1).startswith("SHOT-"):
            continue
        sid, name = m.group(1), (m.group(2) or "").strip()
        f = _fields(body)
        app_raw = f.get("出场设定") or ""
        pairs = _declared_cats(app_raw)
        input_ref = f.get("输入参考图") or ""
        plan_targets = list(dict.fromkeys(_PLAN_TARGET_RE.findall(input_ref)))
        img_items = list(dict.fromkeys(_IMG_ID_RE.findall(f.get("图片提示词项") or "")))
        # 输入参考图里直接写 REF-... 或 IMG-... 也收（PLAN 已单独提取）
        ref_ids = [x for x in dict.fromkeys(_IMG_ID_RE.findall(input_ref)) if x not in img_items]
        out.append({
            "ep": ep,
            "id": sid,
            "name": name or sid,
            "fields": f,
            "asset_pairs": pairs,
            "img_item_ids": img_items,
            "plan_targets": plan_targets,
            "input_ref_ids": ref_ids,
            "input_ref_raw_paths": _paths_in_text_from_str(input_ref),
            "first_prompt": _quote_section(body, "首帧"),
            "tail_prompt": _quote_section(body, "尾帧"),
        })
    return out


# ---------------------------------------------------------------------------
# 全剧索引
# ---------------------------------------------------------------------------


class ProjectIndex:
    def __init__(self, proj, images_mod):
        self.proj = proj
        self.assets: List[Dict[str, Any]] = []
        self.assets_by_key: Dict[str, List[Dict[str, Any]]] = {}
        self.imgs: List[Dict[str, Any]] = []
        self.imgs_by_id: Dict[str, List[Dict[str, Any]]] = {}
        self.lock_img_to_assets: Dict[str, set] = {}
        self.bmap: Dict[str, Dict[str, Any]] = {}
        self.saved_by_rel: Dict[str, Dict[str, Any]] = {}
        self.person_names: List[str] = []
        self._person_by_asset_key: Dict[str, str] = {}
        self._confirmed_by_img: Dict[str, List[Dict[str, Any]]] = {}

        for ep in _all_ep_ids(proj):
            for a in parse_asset_entries(_read_doc_if_real(proj, ep, "视觉设定.md"), ep):
                self.assets.append(a)
                self.assets_by_key.setdefault(a["key"], []).append(a)
                if a["cat"] == "人物" and a["name"] not in self.person_names:
                    self.person_names.append(a["name"])
            for im in parse_img_entries(_read_doc_if_real(proj, ep, "图片提示词.md"), ep):
                self.imgs.append(im)
                self.imgs_by_id.setdefault(im["id"], []).append(im)

        # 先关联显式字段，再按名称兜底，建立 视觉设定资产 ↔ IMG 条目 的双向索引
        self.asset_imgs: Dict[str, List[Dict[str, Any]]] = {}
        for a in self.assets:
            linked: List[Dict[str, Any]] = []
            for im in self.imgs:
                score = self._img_asset_link_score(a, im)
                if score > 0:
                    linked.append((score, im))
            linked.sort(key=lambda x: -x[0])
            self.asset_imgs[a["key"]] = [im for _, im in linked]
        for im in self.imgs:
            for a in self.assets:
                if self._img_asset_link_score(a, im) >= 3:
                    self.lock_img_to_assets.setdefault(im["id"], set()).add(a["key"])

        # 计算人物分组（同一个人的 人物 与 造型 不重复挂两张参考图）：
        # 造型名称或外观前段包含已知人物名时归到该人物，否则按自身名称独立成组。
        person_names_sorted = sorted(self.person_names, key=lambda x: -len(x))
        for a in self.assets:
            if a["cat"] == "人物":
                grp = a["name"]
            elif a["cat"] == "造型":
                grp = ""
                for pn in person_names_sorted:
                    if len(pn) >= 2 and (pn in a["name"] or pn in (a.get("appearance") or "")[:100]):
                        grp = pn
                        break
                grp = grp or a["name"]
            else:
                grp = a["name"]
            a["person_group"] = grp
            self._person_by_asset_key[a["key"]] = grp

        for r in images_mod.list_saved(proj, "")["images"]:
            if r.get("rel"):
                self.saved_by_rel[r["rel"]] = r
        self.bmap = images_mod.bindings_map(proj) or {}

        # IMG 条目 → 已确认成图（优先 bindings 显式绑定，再回退 saved.json 同 entry_id 最新保存）
        cand: Dict[str, List[Tuple[int, str, Dict[str, Any]]]] = {}
        for b in self.bmap.values():
            base_id = str(b.get("base_id") or b.get("key") or "")
            rel = str(b.get("rel") or "")
            if not base_id.startswith("IMG-") or not rel:
                continue
            if rel not in self.saved_by_rel and not (proj.path / rel).is_file():
                continue
            ts = str(b.get("updated_at") or "")
            cand.setdefault(base_id, []).append((2, ts, {
                "rel": rel, "img_id": base_id, "ep": b.get("ep") or "",
                "title": (self.imgs_by_id.get(base_id) or [{}])[0].get("name") or base_id,
                "via": "binding",
            }))
        for r in images_mod._load_saved(proj):
            eid = str(r.get("entry_id") or "").split("#", 1)[0]
            rel = str(r.get("rel") or "")
            if not eid.startswith("IMG-") or not rel:
                continue
            if not (proj.path / rel).is_file():
                continue
            cand.setdefault(eid, []).append((1, str(r.get("saved_at") or ""), {
                "rel": rel, "img_id": eid, "ep": r.get("ep") or "",
                "title": (self.imgs_by_id.get(eid) or [{}])[0].get("name") or eid,
                "via": "saved",
            }))
        for img_id, lst in cand.items():
            lst.sort(key=lambda x: (x[0], x[1]), reverse=True)
            seen_rel = set()
            uniq = []
            for _, _, rec in lst:
                if rec["rel"] in seen_rel:
                    continue
                seen_rel.add(rec["rel"])
                uniq.append(rec)
            self._confirmed_by_img[img_id] = uniq

    def _img_asset_link_score(self, a: Dict[str, Any], im: Dict[str, Any]) -> int:
        if im["id"] in a["img_ids"]:
            return 4
        for cat, nm in im["declared_cats"]:
            if cat == a["cat"] and nm == a["name"]:
                return 3
        # `- 设定：沈默` 没写类别括号时，按名字匹配
        if im["declared_raw"]:
            toks = [t.strip() for t in re.split(r"[、，,；;\s]+", im["declared_raw"]) if t.strip()]
            if a["name"] in toks and len(a["name"]) >= 2:
                return 2
        # 标题名称包含：要求类别相容（人物名出现在「场景-xx」标题里不算强关联）
        nm = a["name"]
        if len(nm) >= 2 and nm in im["name"]:
            img_role = guess_img_role(im)
            if img_role == a["role"] or img_role is None:
                # 造型名比人物名更具体时优先；人物名匹配造型条目给中等分
                if a["cat"] == "造型" and nm in im["name"]:
                    return 3 if im["name"].strip() == nm else 2
                return 2 if a["cat"] == "人物" else 1
        return 0

    def find_asset(self, cat: str, name: str) -> Optional[Dict[str, Any]]:
        key = f"{CATEGORY_ALIAS.get(cat, cat)}「{name}」"
        lst = self.assets_by_key.get(key) or []
        return lst[-1] if lst else None

    def person_group_of(self, cat: str, name: str) -> str:
        a = self.find_asset(cat, name)
        if a:
            return self._person_by_asset_key.get(a["key"]) or a["name"]
        if cat == "人物" and name:
            # 视觉设定还没写该人物时，用人物名本身做分组，避免重复
            return name
        return name

    def confirmed_for_img(self, img_id: str) -> List[Dict[str, Any]]:
        return self._confirmed_by_img.get(img_id) or []

    def best_img_for_asset(self, cat: str, name: str) -> Optional[Dict[str, Any]]:
        """找某视觉设定条目在全剧已确认、可直接复用的一张设定图（优先跨集已定稿的正式绑定图）。"""
        candidates: List[Tuple[int, Dict[str, Any], Dict[str, Any]]] = []
        seen_rel = set()
        # 1. 精确链接的 IMG 条目（lock_img_ids / - 设定 / 标题）
        linked_keys = set()
        target_key = f"{CATEGORY_ALIAS.get(cat, cat)}「{name}」"
        for im in self.imgs:
            score = self._img_asset_link_score(
                {"cat": CATEGORY_ALIAS.get(cat, cat), "name": name, "key": target_key,
                 "role": ROLE_BY_CAT.get(CATEGORY_ALIAS.get(cat, cat), "角色"), "img_ids": []}, im,
            )
            # 没有 a['img_ids'] 反查时补查 lock 反查表
            if im["id"] in self.lock_img_to_assets and target_key in self.lock_img_to_assets[im["id"]]:
                score = max(score, 4)
            if score <= 0:
                continue
            for rec in self.confirmed_for_img(im["id"])[:1]:
                if rec["rel"] in seen_rel:
                    continue
                linked_keys.add((im["id"], rec["rel"]))
                candidates.append((score, im, rec))
        if not candidates:
            return None
        # 分高优先；同分优先 binding（已确认绑定）再按图库时间
        candidates.sort(key=lambda x: (-x[0], 1 if x[2].get("via") == "binding" else 0))
        _, im, rec = candidates[0]
        return {
            "rel": rec["rel"],
            "img_id": im["id"],
            "title": im["name"],
            "ep": im["ep"],
            "source_ep": rec.get("ep") or im["ep"],
            "role": ROLE_BY_CAT.get(CATEGORY_ALIAS.get(cat, cat), "角色"),
            "reason": f"{cat}「{name}」已有设定图（来自 {rec.get('ep') or im['ep']}）",
        }


def guess_img_role(im: Dict[str, Any]) -> Optional[str]:
    if im.get("declared_cats"):
        cat = im["declared_cats"][0][0]
        return ROLE_BY_CAT.get(cat)
    blob = im.get("text_blob") or ""
    if re.search(r"场景|地点|空镜|内景|外景|布景", blob):
        return "场景"
    if re.search(r"道具|信物|物件|武器|法器", blob):
        return "道具"
    if re.search(r"角色|人物|造型|服装|头像|立绘|三视图|定妆|状态图", blob):
        return "角色"
    return None


# ---------------------------------------------------------------------------
# 单条目的自动参考图计算
# ---------------------------------------------------------------------------


def _role_of_img_entry(im: Optional[Dict[str, Any]], fallback: str = "角色") -> str:
    if not im:
        return fallback
    r = guess_img_role(im)
    return r or fallback


def _slot_role_from_usage(slot_text: str) -> str:
    m = re.search(r"用途[：:]\s*([^；;（）]+)", slot_text or "")
    u = m.group(1) if m else ""
    if "起始帧" in u:
        return "首帧"
    if any(k in u for k in ("空间布局", "构图")):
        return "场景"
    if any(k in u for k in ("外貌", "造型状态", "主体")):
        return "角色"
    return "底图"


def _dedup_push(lst: List[Dict[str, Any]], rel: str, role: str, reason: str) -> None:
    if not rel:
        return
    for x in lst:
        if x["rel"] == rel:
            return
    lst.append({"rel": rel, "role": role if role in ("底图", "首帧", "角色", "场景", "道具") else "底图", "reason": reason})


def _trim_shot_refs(cands: List[Dict[str, Any]], max_refs: int) -> List[Dict[str, Any]]:
    """从候选里挑最多 max_refs 张：保持优先级顺序，若超出上限尽量给场景留 1 个位置。"""
    if len(cands) <= max_refs:
        return cands
    chosen = list(cands[: max_refs - 1])
    if not any(x["role"] == "场景" for x in chosen):
        scene = next((x for x in cands[max_refs - 1:] if x["role"] == "场景"), None)
        if scene is not None:
            chosen.append(scene)
        else:
            chosen.append(cands[max_refs - 1])
    else:
        chosen.append(cands[max_refs - 1])
    return [c for c in cands if c in chosen][:max_refs]


def auto_refs_for_shot(proj, index: ProjectIndex, shot: Dict[str, Any], part: str = "first",
                       max_refs: int = 4) -> List[Dict[str, Any]]:
    sid = shot["id"]
    cands: List[Dict[str, Any]] = []

    # 尾帧优先挂本镜已绑定首帧（保持同一画面连续）
    if part == "tail":
        first_b = index.bmap.get(f"{shot['ep']}|{sid}#first")
        if first_b and first_b.get("rel") and (proj.path / first_b["rel"]).is_file():
            _dedup_push(cands, first_b["rel"], "首帧", f"{sid} 已确认首帧（保持首尾画面一致）")

    # 1) `- 输入参考图：` 里的真实 REF 图片路径
    for raw in shot.get("input_ref_raw_paths") or []:
        rel = _project_rel_image(proj, raw)
        if rel:
            _dedup_push(cands, rel, _slot_role_from_usage(jsonish_slot(shot, raw)), f"分镜显式指定参考图")

    # 2) PLAN 指向的 IMG / SHOT 槽位 + 输入参考图里直接写的 IMG/SHOT 编号
    targets = list(shot.get("plan_targets") or []) + [x for x in (shot.get("input_ref_ids") or []) if x not in shot.get("plan_targets")]
    for tid in targets:
        tid = str(tid).strip()
        if tid.startswith("SHOT-"):
            b = index.bmap.get(f"{shot['ep']}|{tid}#first")
            if not b:
                # 跨集镜头编号引用
                hit = next((bb for bb in index.bmap.values() if bb.get("base_id") == tid and bb.get("part") == "first"), None)
                b = hit
            if b and b.get("rel") and (proj.path / b["rel"]).is_file():
                _dedup_push(cands, b["rel"], "首帧", f"{tid} 已确认首帧复用")
        elif tid.startswith("IMG-"):
            recs = index.confirmed_for_img(tid)
            if recs:
                im = (index.imgs_by_id.get(tid) or [None])[0]
                _dedup_push(cands, recs[0]["rel"], _role_of_img_entry(im), f"{tid} 已确认设定图")

    # 3) `- 图片提示词项：` 明确指定的 IMG 条目
    for iid in shot.get("img_item_ids") or []:
        recs = index.confirmed_for_img(iid)
        if recs:
            im = (index.imgs_by_id.get(iid) or [None])[0]
            _dedup_push(cands, recs[0]["rel"], _role_of_img_entry(im), f"{iid} 图片提示词项已出图")

    # 4) `- 出场设定：` 人物/造型 → 场景 → 道具：同一个人只挂一张（造型优先于人物基础板）
    chars: List[Dict[str, Any]] = []
    char_groups: Dict[str, Dict[str, Any]] = {}
    char_group_prio: Dict[str, int] = {}
    scenes: List[Dict[str, Any]] = []
    props: List[Dict[str, Any]] = []
    for cat, name in shot.get("asset_pairs") or []:
        info = index.best_img_for_asset(cat, name)
        if not info:
            continue
        if cat in ("人物", "造型"):
            grp = index.person_group_of(cat, name)
            prio = 2 if cat == "造型" else 1  # 造型带服装细节，优先于基础人物板
            if grp not in char_groups or prio > char_group_prio.get(grp, 0):
                char_groups[grp] = info
                char_group_prio[grp] = prio
        elif cat == "地点":
            scenes.append(info)
        elif cat == "道具":
            props.append(info)
    # 保持人物在 出场设定 里首次出现的顺序
    for cat, name in shot.get("asset_pairs") or []:
        if cat in ("人物", "造型"):
            grp = index.person_group_of(cat, name)
            info = char_groups.get(grp)
            if info and info not in chars:
                chars.append(info)

    ordered = chars + scenes + props
    if len(chars) >= max_refs and scenes:
        # 人太多时，至少给场景留最后一个槽位（最多保留 max_refs-1 个角色）
        ordered = chars[: max_refs - 1] + scenes[:1]
    for info in ordered:
        _dedup_push(cands, info["rel"], info["role"], info["reason"])

    return _trim_shot_refs(cands, max_refs)


def jsonish_slot(shot: Dict[str, Any], raw_path: str) -> str:
    txt = shot.get("fields", {}).get("输入参考图") or ""
    idx = txt.find(raw_path)
    if idx < 0:
        return ""
    return txt[max(0, idx - 40): idx + len(raw_path) + 80]


def auto_refs_for_img(proj, index: ProjectIndex, im: Dict[str, Any],
                      max_refs: int = 4) -> List[Dict[str, Any]]:
    cands: List[Dict[str, Any]] = []
    own_b = index.bmap.get(f"{im['ep']}|{im['id']}")
    own_rel = (own_b or {}).get("rel") or ""

    # 1) 显式写进 `- 参考：` / `- 基准图：` 的真实图片路径或 IMG/SHOT 编号
    for raw in im.get("ref_raw_paths") or []:
        rel = _project_rel_image(proj, raw)
        if rel:
            _dedup_push(cands, rel, _slot_role_from_usage(im.get("ref_text") or ""), f"{im['id']} 指定参考底图")
    for bid in im.get("base_img_ids") or []:
        recs = index.confirmed_for_img(bid)
        if recs:
            bim = (index.imgs_by_id.get(bid) or [None])[0]
            _dedup_push(cands, recs[0]["rel"], _role_of_img_entry(bim), f"{bid} 基准设定图（保持本体外观）")
    for sid in im.get("ref_shot_ids") or []:
        b = index.bmap.get(f"{im['ep']}|{sid}#first")
        if b and b.get("rel") and (proj.path / b["rel"]).is_file():
            _dedup_push(cands, b["rel"], "底图", f"{sid} 镜头参考图")

    if im.get("explicit_no_ref") and not cands:
        return []

    # 2) 换装/状态/视角变体图：自动挂本体人物/造型已有成图，防止脸和衣服重画漂移
    linked_assets: List[Dict[str, Any]] = []
    for cat, nm in im.get("declared_cats") or []:
        a = index.find_asset(cat, nm)
        if a:
            linked_assets.append(a)
    if not linked_assets and im.get("name"):
        for a in index.assets:
            if a["ep"] == im["ep"] and len(a["name"]) >= 2 and a["name"] in im["name"] and a["cat"] in ("人物", "造型"):
                linked_assets.append(a)
    # 只挂「本体外观基准」，排除本条自己已绑定的同一张图（除非用户显式写了基准图）
    seen_groups = set()
    for a in linked_assets:
        if a["cat"] not in ("人物", "造型"):
            continue
        grp = a.get("person_group") or a["name"]
        if grp in seen_groups:
            continue
        seen_groups.add(grp)
        base_info = index.best_img_for_asset(a["cat"], a["name"])
        if base_info and base_info["rel"] != own_rel:
            _dedup_push(cands, base_info["rel"], "角色", f"{a['cat']}「{a['name']}」本体设定图锚点")
        elif base_info and base_info["rel"] == own_rel and im.get("base_img_ids"):
            _dedup_push(cands, base_info["rel"], "角色", f"{a['cat']}「{a['name']}」本体设定图锚点")

    # 变体图如果本身还是场景/道具新状态图，也尝试挂同场景/道具旧图
    if not cands and (guess_img_role(im) in ("场景", "道具")) and not im.get("explicit_no_ref"):
        for a in index.assets:
            if a["ep"] == im["ep"] and a["cat"] in ("地点", "道具") and len(a["name"]) >= 2 and a["name"] in im["name"]:
                base_info = index.best_img_for_asset(a["cat"], a["name"])
                if base_info and base_info["rel"] != own_rel:
                    _dedup_push(cands, base_info["rel"], a["role"], f"{a['cat']}「{a['name']}」已有场景/道具图锚点")
                    break

    return cands[:max_refs]


def build_index(proj) -> ProjectIndex:
    from . import images as _images
    return ProjectIndex(proj, _images)


def auto_refs_for_parsed(proj, index: ProjectIndex, stage_id: str, parsed_entry: Dict[str, Any],
                         part: str = "first", max_refs: int = 4) -> List[Dict[str, Any]]:
    if stage_id == "storyboard" or str(parsed_entry.get("id") or "").startswith("SHOT-"):
        return auto_refs_for_shot(proj, index, parsed_entry, part=part or "first", max_refs=max_refs)
    return auto_refs_for_img(proj, index, parsed_entry, max_refs=max_refs)


def resolve_auto_refs(proj, ep: str, stage_id: str, entry_id: str) -> List[Dict[str, Any]]:
    """供 generate(auto_ref=True) 调用：按 entry_id（可为 IMG-xxx / SHOT-xxx / SHOT-xxx#first）算参考图。"""
    key = (entry_id or "").strip()
    if "#" in key:
        base_id, part = key.split("#", 1)
    else:
        base_id, part = key, "first"
    from .project import EPISODE_DIR

    if stage_id == "storyboard" or base_id.startswith("SHOT-"):
        if not base_id.startswith("SHOT-"):
            return []
        txt = proj.path / EPISODE_DIR / ep / "分镜.md"
        shots = parse_shot_entries(txt.read_text(encoding="utf-8", errors="replace") if txt.is_file() else "", ep)
        sh = next((s for s in shots if s["id"] == base_id), None)
        if not sh:
            return []
        index = build_index(proj)
        return auto_refs_for_shot(proj, index, sh, part=part or "first")

    if base_id.startswith("IMG-"):
        txt = proj.path / EPISODE_DIR / ep / "图片提示词.md"
        ims = parse_img_entries(txt.read_text(encoding="utf-8", errors="replace") if txt.is_file() else "", ep)
        im = next((x for x in ims if x["id"] == base_id), None)
        if not im:
            return []
        index = build_index(proj)
        return auto_refs_for_img(proj, index, im)
    return []


# ---------------------------------------------------------------------------
# 沿用条目自动绑定（零出图成本复用）
# ---------------------------------------------------------------------------


def resolve_reuse_target(proj, index: ProjectIndex, target: str) -> Optional[Tuple[str, str]]:
    """把 `- 沿用图片：` / `- 沿用：` 的值解析成 (项目相对路径, 来源说明)。"""
    raw = (target or "").strip().strip("`").strip()
    if not raw:
        return None, ""
    # 先按路径找
    for cand in _IMG_PATH_RE.findall(raw):
        rel = _project_rel_image(proj, cand)
        if rel:
            return rel, f"沿用已有图片文件 {rel}"
    # 再按 IMG-xxx 编号找全剧已确认绑定图
    m = _IMG_ID_RE.search(raw)
    if m:
        recs = index.confirmed_for_img(m.group(0))
        if recs:
            return recs[0]["rel"], f"沿用设定图 {m.group(0)}（原图在 {recs[0].get('ep') or '前序剧集'}）"
    return None, ""


def sync_reuse_bindings(proj, ep: Optional[str] = None) -> int:
    """把图片提示词里写了 `- 沿用图片：` / `- 沿用：` 且未手工改绑的条目，自动绑定到既有成图。

    只写 bindings.json（图片文件保持原位不复制）；不覆盖用户手工绑定到其它图的条目。
    返回本次新建立/更新的沿用绑定数量。
    """
    from . import images as _images

    eps = [ep] if ep else _all_ep_ids(proj)
    items = _images._load_bindings(proj)
    changed = 0
    index: Optional[ProjectIndex] = None
    for cur_ep in eps:
        text = _read_doc_if_real(proj, cur_ep, "图片提示词.md")
        if not text:
            continue
        ims = parse_img_entries(text, cur_ep)
        if not ims:
            continue
        if index is None or any(im.get("reuse_target") for im in ims):
            index = ProjectIndex(proj, _images)
        for im in ims:
            if not im.get("reuse_target"):
                continue
            rel, reason = resolve_reuse_target(proj, index, im["reuse_target"])
            if not rel:
                continue
            bkey = f"{cur_ep}|{im['id']}"
            old = items.get(bkey)
            if isinstance(old, dict) and old.get("rel") == rel and old.get("reuse_auto"):
                continue
            if isinstance(old, dict) and old.get("rel") and not old.get("reuse_auto") and old.get("rel") != rel:
                # 用户手工绑定过别的图：尊重手工选择，不强行覆盖
                continue
            items[bkey] = {
                "key": im["id"],
                "entry_id": im["id"],
                "base_id": im["id"],
                "part": "image",
                "ep": cur_ep,
                "stage": "image-prompts",
                "rel": rel,
                "prompt": im.get("prompt") or "",
                "gen_id": "",
                "seed": None,
                "reuse_auto": True,
                "reused_from_ep": (index.saved_by_rel.get(rel) or {}).get("ep") or "",
                "reuse_reason": reason,
                "updated_at": _now(),
            }
            changed += 1
    if changed:
        _images._save_bindings(proj, items)
    return changed


# ---------------------------------------------------------------------------
# 注入提示词的「跨集视觉资产档案 + 全剧已有设定图清单」
# ---------------------------------------------------------------------------


def visual_asset_context(proj, current_ep: str) -> str:
    """给 assets / image-prompts / storyboard 注入跨集外观基准与可复用成图目录（受字符预算约束）。"""
    from . import images as _images
    from .project import is_skeleton_text

    index = ProjectIndex(proj, _images)

    # 1. 其它剧集（以及本集若已有）的视觉设定摘要：按 (cat, name) 去重，优先保留外观最完整的版本
    cur_text = _read_doc_if_real(proj, current_ep, "视觉设定.md")
    cur_names = {(a["cat"], a["name"]) for a in parse_asset_entries(cur_text, current_ep)}
    merged: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for a in index.assets:
        k = (a["cat"], a["name"])
        prev = merged.get(k)
        if prev is None or len(a["appearance"]) > len(prev["appearance"]) or a["ep"] == current_ep:
            merged[k] = a
    # 排除本集已完整写出的条目，控制长度
    other_assets = [a for k, a in merged.items() if k not in cur_names]
    other_assets.sort(key=lambda a: (a["cat"] != "人物", -len(a["appearance"])))

    sec1_lines: List[str] = []
    used1 = 0
    budget1 = 9000
    for a in other_assets:
        block_lines = [f"- {a['key']}（首见 {a['ep']}）"]
        if a["appearance"]:
            block_lines.append(f"  固定外观：{a['appearance'][:500]}")
        if a["locks_summary"]:
            block_lines.append(f"  连戏锁：{a['locks_summary']}")
        if a["state"]:
            block_lines.append(f"  最近状态（{a['ep']}）：{a['state'][:220]}")
        blk = "\n".join(block_lines)
        if used1 + len(blk) > budget1:
            break
        sec1_lines.append(blk)
        used1 += len(blk) + 1

    # 2. 全剧已确认可复用的 IMG 成图清单（跨集共享，直接可写 REF 路径引用）
    sec2_lines: List[str] = []
    used2 = 0
    budget2 = 5500
    seen_rel = set()
    # 优先列有明确绑定的设定图，按原剧集排序保证编号稳定
    for im in index.imgs:
        recs = index.confirmed_for_img(im["id"])
        if not recs:
            continue
        rec = recs[0]
        if rec["rel"] in seen_rel:
            continue
        seen_rel.add(rec["rel"])
        role = _role_of_img_entry(im, "")
        line = (
            f"- {im['id']}《{im['name']}》（原产于 {im['ep']}；类型：{role or '设定图'}）"
            f" → 已确认图片路径：{rec['rel']}"
        )
        if used2 + len(line) > budget2:
            break
        sec2_lines.append(line)
        used2 += len(line) + 1

    if not sec1_lines and not sec2_lines:
        return ""
    parts = [
        "## 全剧跨集视觉资产与已有设定图（系统汇总，必须遵守）",
        "【硬规则】同一人物/造型/地点/道具跨集不得改名、不得篡改固定外观与连戏锁锁定词；"
        "已在下方「已确认设定图清单」里的外观，后续剧集无换装/战损/场景重建等变化时**直接复用原图，不重复出图**。",
    ]
    if sec1_lines:
        parts += ["### 其他剧集已建档的视觉设定（外观未变时沿用同一套名称与固定短语）", "\n".join(sec1_lines)]
    if sec2_lines:
        parts += [
            "### 全剧已确认设定图清单（这些编号已有真实成图，可直接引用复用）",
            "\n".join(sec2_lines),
        ]
    return "\n\n".join(parts)
