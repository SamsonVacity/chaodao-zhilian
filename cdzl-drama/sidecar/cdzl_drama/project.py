"""项目：直接复用 drama-skills 官方的 project_tool.py 建项目、官方 checker 做门禁。

一条原则：**不重新实现它的规则**。
  drama-skills 的价值有一半在那 60 多条确定性校验里（跨文档 ID 引用、
  连戏锁语法、场景与镜头的对应关系）。自己仿写一遍，等于把这份价值打折。
  所以这里用 subprocess 调它的脚本，只在它不可用时降级到内置结构检查。
"""

import datetime
import json
import logging
import pathlib
import re
import secrets
import shutil
import subprocess
import sys
from typing import Dict, List, Optional, Tuple

from . import lint, llm, skills
from .config import config
from .stages import BY_ID, STAGES, Stage, deps_satisfied, stage_states

# 已经报过警的 key——states()/block_reason() 每次轮询都会调，如果 impact 或
# episode_map 模块坏了，每次 log 会刷屏；完全不 log 则故障永远不可见。
_WARNED: set = set()


def _warn_once(key: str, exc: BaseException) -> None:
    """静默吞错只允许发生一次，并且必须留下痕迹（摸排 P1-6）。"""
    if key in _WARNED:
        return
    _WARNED.add(key)
    logging.getLogger(__name__).warning(
        "跳过 %s（该功能已降级，其余不受影响）：%s: %s", key, type(exc).__name__, exc)


EPISODE_DIR = "剧集"
HISTORY_DIR = ".cdzl-history"
HISTORY_KEEP = 30
HIST_ID = re.compile(r"^\d{8}-\d{6}-\d{3}(?:-\d+)?$")
META_FILE = ".cdzl-drama.json"
META_STEM = "short-drama"
VIDEO_TARGET_MODELS = (
    "generic", "minimax-h3", "seedance-2.0", "seedance-2.5", "wan-3.0", "kling-4.0", "magi-2",
)
# 官方输出两种前缀：`分镜.md: ...` 与 `MOTION-EP001-001: ...`
ERROR_LINE = re.compile(
    r"^(ERROR|WARNING)\s*[:：]\s*(?:([^\s:：]+?\.md|[A-Z][A-Z0-9]+-[A-Z0-9-]+)\s*[:：]\s*)?(.*)$"
)
PLACEHOLDER = re.compile(
    r"(?:TODO|FIXME|TBD|待补充|待填写|待补全|待定|占位符|占位内容|占位文本|占位标记|[（(\[【]占位[）)\]】])"
)

# 官方 creator_markdown_check.py 的 REQUIRED_DOCUMENTS（与其保持一致）。
# 只用来告诉前端「哪些文档还没写，所以相关规则没核对」——不参与判定。
OFFICIAL_DOCUMENTS = ("剧本.md", "视觉设定.md", "图片提示词.md", "分镜.md", "视频提示词.md")

# `### 可复制提示词` / `### 首帧提示词` / `### 尾帧提示词`：官方 checker 规定小节内
# 只能有顶格以 `>` 开头的引用块，到下一个标题（任意级别）为止。
_COPYABLE_SECTION_RE = re.compile(
    r"^###[ \t\u3000]+(?:可复制提示词|首帧提示词|尾帧提示词)[ \t\u3000]*$",
    re.MULTILINE,
)
_MD_HEADING_RE = re.compile(r"^#{1,6}[ \t\u3000]+", re.MULTILINE)


def strip_copyable_intruders(text: str) -> Tuple[str, int]:
    """清掉可复制提示词小节内的非 `>` 非空行，返回 (清理后的文本, 删除行数)。

    模型常在小节末尾顺手加 `---` 分隔线或备注，官方 checker 会因此判定
    「整块不算引用块」。这里按官方规则做确定性格式清理：只保留 `>` 开头的行
    与空行，其余行删掉；不改动小节之外的任何内容。
    """
    if not text or (
        "可复制提示词" not in text and "首帧提示词" not in text and "尾帧提示词" not in text
    ):
        return text, 0
    out: List[str] = []
    removed = 0
    pos = 0
    for m in _COPYABLE_SECTION_RE.finditer(text):
        if m.start() < pos:
            continue
        line_end = text.find("\n", m.end())
        body_start = len(text) if line_end == -1 else line_end + 1
        out.append(text[pos:body_start])
        nxt = _MD_HEADING_RE.search(text, body_start)
        body_end = nxt.start() if nxt else len(text)
        for line in text[body_start:body_end].splitlines(keepends=True):
            core = line.rstrip("\r\n")
            if not core.strip() or core.startswith(">"):
                out.append(line)
            else:
                removed += 1
        pos = body_end
    if not removed:
        return text, 0
    out.append(text[pos:])
    return "".join(out), removed


_UNSHOT_NONE_LINE_RE = re.compile(
    r"^\s*(?:[-*+]\s*)?未拍场次\s*[：:]\s*无(?:\s*[（(][^）)\n]*[）)]|\s*[—–-][^\n]*)?\s*[。.]?\s*$"
)


def strip_empty_unshot(text: str) -> Tuple[str, int]:
    """删除 `未拍场次：无（……）` 这类占位行，返回 (文本, 删除行数)。

    官方 checker 规定：没有未拍场次时整行不写；只要出现「未拍场次」就必须写
    `<场景ID>（理由：……）`。模型很喜欢写「无（三场全覆盖）」，这里确定性删掉。
    """
    if not text or "未拍场次" not in text:
        return text, 0
    out: List[str] = []
    removed = 0
    for line in text.splitlines(keepends=True):
        core = line.rstrip("\r\n")
        if _UNSHOT_NONE_LINE_RE.match(core):
            removed += 1
            continue
        out.append(line)
    if not removed:
        return text, 0
    return "".join(out), removed


# 骨架行：标题 `# ...`、空字段 `- 制作形态：`、空列表项 `- `
_SKELETON_FIELD = re.compile(r"^[-*+]\s*[^：:]{1,24}[：:]\s*$")
_SKELETON_BULLET = re.compile(r"^[-*+]\s*$")


def official_parse_failed(available: bool, official: dict, parsed) -> bool:
    """官方 checker 非零退出却没有产出任何可解析的 ERROR/WARN 条目（或输出 Traceback/JSON 解析错）。

    这类失败说明文档结构崩到让官方解析器本身读不动，属于「4 个硬触发信号」之一。
    """
    if not available or not official:
        return False
    out = str(official.get("out") or "")
    if "Traceback (most recent call last)" in out or "json.decoder.JSONDecodeError" in out:
        return True
    code = int(official.get("code") or 0)
    if code == 0:
        return False
    issues = getattr(parsed, "issues", None) or []
    return not issues and not (official.get("errors") or [])


def is_skeleton_text(text: str) -> bool:
    """文档是不是「还没写」的骨架/空壳。

    官方 project_tool.py scaffold-episode 会给每集预建 5 份文档：
        # EP001
        <!-- 待补全：按 `## EP001-SC001 …` 编写本集场次、动作与台词 -->
    它们有几十上百字，但是一个字的内容都没有。以前按「非空 = 有草稿」处理，
    新项目一建完看板就显示 5 个「有草稿」，流水线还会弹出「已有 N 字内容」的
    覆盖确认 —— 全是假的。去注释、去标题、去空字段行之后什么都不剩，就算空壳。
    注意：带 TODO/待补充 的真实草稿不算空壳（那是写了一半，门禁该报占位）。
    """
    raw = (text or "").strip()
    if not raw:
        return True
    body = re.sub(r"<!--.*?-->", "", raw, flags=re.S)
    for line in body.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if _SKELETON_FIELD.match(line) or _SKELETON_BULLET.match(line):
            continue
        return False
    return True
ID_PREFIX_STAGE = (
    ("SHOT-", "storyboard"),
    ("MOTION-", "video-prompts"),
    ("MUSIC-", "video-prompts"),
    ("GROUP-", "video-prompts"),
    ("IMG-", "image-prompts"),
    ("LOCK-", "assets"),
)


def _stage_of(ref: Optional[str]) -> Optional[str]:
    """把一条校验错误归到阶段：按文档名或按编号前缀（SHOT-/MOTION-/IMG-/SC）。"""
    if not ref:
        return None
    if ref.endswith(".md"):
        for s in STAGES:
            if s.doc == ref:
                return s.id
        return None
    for prefix, sid in ID_PREFIX_STAGE:
        if ref.startswith(prefix):
            return sid
    if re.match(r"^EP\d+-SC\d+", ref):
        return "write"
    return None


def _now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _stamp() -> str:
    """回收目录用的时间戳：秒级，够区分同一天内的两次删除。"""
    return datetime.datetime.now().strftime("%Y%m%d-%H%M%S")


def projects_dir() -> pathlib.Path:
    from .workspace_scope import current_workspace
    return current_workspace().projects


def project_dir(pid: str) -> pathlib.Path:
    if not pid or pid in ('.', '..') or any(ch in pid for ch in '/\\:\x00'):
        raise FileNotFoundError('非法的项目 id')
    root = projects_dir()
    path = root / pid
    if path.is_symlink() or path.resolve().parent != root:
        raise FileNotFoundError('非法的项目目录')
    return path


def trash_dir() -> pathlib.Path:
    from .workspace_scope import current_workspace
    return current_workspace().trash


def _slug() -> str:
    return datetime.datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2)


class DramaToolError(RuntimeError):
    pass


class Project:
    def __init__(self, path: pathlib.Path, meta: dict) -> None:
        self.path = path
        self.meta = meta

    # ---------- 官方工具 ----------

    @staticmethod
    def tool_script(name: str) -> Optional[pathlib.Path]:
        root = skills.skills_root()
        p = root / "short-drama" / "scripts" / name
        return p if p.is_file() else None

    def label_beats(self, episode: str) -> bool:
        """给节拍补 intent / emotion：**模型只贴标签，不改边界**。

        为什么这么分：边界是**结构问题**（场次、动作段、说话人切换——`beat_split`
        用规则切，机检得住）；intent/emotion 是**理解问题**（只有模型判得了）。
        反过来让模型划线，会出现"把戏切碎/切丢且无法机检"。

        没接模型、返回看不懂、超时——一律保持空，由 `BT-004` 报 warning，
        **不阻断主流程**（节拍的结构价值不依赖这两个字段）。
        """
        if not config.llm_configured:
            return False
        target = self.ep_dir(episode) / "节拍.json"
        if not target.is_file():
            return False
        try:
            doc = json.loads(target.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False

        scenes = [s for s in doc.get("scenes", []) if isinstance(s, dict)]
        pending = [(si, bi, b) for si, s in enumerate(scenes)
                   for bi, b in enumerate(s.get("beats") or [])
                   if isinstance(b, dict) and (not b.get("intent") or not b.get("emotion"))]
        if not pending:
            return True
        # 待填集合只存 (场序, 拍序)：元素是含 dict 的 tuple，不能直接进 set（dict 不可哈希）。
        pending_keys = {(si, bi) for si, bi, _b in pending}

        try:
            source = self.doc_path(BY_ID["write"], episode).read_text(encoding="utf-8")
        except OSError:
            return False

        listing = []
        for si, s in enumerate(scenes):
            listing.append(f"场次 {s.get('scene_id')}")
            for bi, b in enumerate(s.get("beats") or []):
                if not isinstance(b, dict):
                    continue
                flag = "（待填）" if (si, bi) in pending_keys else ""
                speakers = "、".join(b.get("speakers") or []) or "无"
                listing.append(f"  {b.get('beat_id')} 开端={b.get('open')} 说话人={speakers}{flag}")

        prompt = (
            "下面是短剧剧本和它已切好的节拍。请为**标了「（待填）」的节拍**各填两个字段：\n"
            "- intent：一句话说清这个节拍里角色在做什么（动作，不是情绪）\n"
            "- emotion：一句话说清情绪走向（如「麻木 → 松动」）\n\n"
            "只输出 JSON，格式：{\"B01\": {\"intent\": \"…\", \"emotion\": \"…\"}, …}，"
            "不要解释，不要改节拍边界，不要给没标待填的节拍。\n\n"
            f"## 剧本\n{source}\n\n## 节拍\n" + "\n".join(listing)
        )
        try:
            raw = llm.complete([{"role": "user", "content": prompt}],
                               stage=BY_ID["write"], tag=f"beats:{episode}")
        except Exception:  # noqa: BLE001 — 模型不可用时静默降级，BT-004 兜底
            return False

        filled = _extract_json_object(raw)
        if not isinstance(filled, dict):
            return False
        changed = False
        for _si, _bi, b in pending:
            item = filled.get(str(b.get("beat_id")))
            if not isinstance(item, dict):
                continue
            for key in ("intent", "emotion"):
                value = item.get(key)
                if isinstance(value, str) and value.strip() and not b.get(key):
                    b[key] = value.strip()
                    changed = True
        if changed:
            try:
                target.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n",
                                  encoding="utf-8")
            except OSError:
                return False
        return changed

    def _skill_script(self, skill: str, script: str) -> Optional[pathlib.Path]:
        """定位任意技能下的脚本（`_run_tool` 只认 short-drama/scripts，不够用）。"""
        path = skills.skills_root() / skill / "scripts" / script
        return path if path.is_file() else None

    def split_beats(self, episode: str) -> Optional[dict]:
        """write 过门禁后切节拍 → `剧集/<EP>/节拍.json`。

        这是 write 的**副产物**：结构切分不调模型（边界由规则切），
        产出的节拍号是下游 `storyboard` 认领、`director` 锚点的共同地基。
        **失败不阻断主流程**——切不出节拍只是少一层对账，剧本照样能往下走。
        """
        script = self._skill_script("short-drama-write", "beat_split.py")
        if script is None:
            return None
        source = self.doc_path(BY_ID["write"], episode)
        if not source.is_file():
            return None
        proc = subprocess.run(
            [sys.executable, str(script), "--script", str(source), "--episode", episode],
            capture_output=True, timeout=60,
            cwd=str(self.path) if self.path.is_dir() else None,
        )
        out = (proc.stdout + proc.stderr).decode("utf-8", "replace").strip()
        target = source.parent / "节拍.json"
        if not target.is_file():
            return {"ok": False, "output": out}
        try:
            return json.loads(target.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"ok": False, "output": out}

    def _run_tool(self, script: str, args: List[str]) -> Tuple[int, str]:
        path = self.tool_script(script)
        if path is None:
            raise DramaToolError(
                f"找不到官方脚本 {script}，请确认 {skills.skills_root()}/short-drama/scripts 存在"
            )
        proc = subprocess.run(
            [sys.executable, str(path), *args],
            capture_output=True,
            timeout=300,
            cwd=str(self.path) if self.path.is_dir() else None,
        )
        out = (proc.stdout + proc.stderr).decode("utf-8", "replace").strip()
        return proc.returncode, out

    # ---------- 生命周期 ----------

    @classmethod
    def create(cls, title: str, brief: Optional[dict] = None) -> "Project":
        path = project_dir(_slug())
        brief = dict(brief or {})
        brief["prompt_language"] = "zh-CN"
        args = ["--title", title]
        if brief.get("language"):
            args += ["--language", brief["language"]]
        args += ["--prompt-language", "zh-CN"]
        if brief.get("aspect_ratio"):
            args += ["--aspect-ratio", brief["aspect_ratio"]]
        if brief.get("episode_count"):
            args += ["--episode-count", str(brief["episode_count"])]
        if brief.get("target_seconds"):
            args += ["--target-seconds", str(brief["target_seconds"])]

        path.mkdir(parents=True, exist_ok=False)
        tool = cls(path, {"id": path.name})
        code, out = tool._run_tool("project_tool.py", ["init", str(path), *args])
        if code != 0:
            # init 失败要把刚建的空目录收掉。
            # 否则用户传错一个参数（比如把语言写成"中文"而不是 zh-CN），
            # 就会在项目根目录留下一个空壳目录 —— 列表里看不见（没有五件套），
            # 但它占着名字、也让人以为"项目建了却没出现"。
            try:
                shutil.rmtree(path, ignore_errors=True)
            except Exception as _exc:  # noqa: BLE001
                _warn_once("rmtree(init失败清理)", _exc)
            raise DramaToolError(f"官方 init 失败：{out[:400]}")

        (path / "素材库").mkdir(exist_ok=True)
        (path / "导出").mkdir(exist_ok=True)
        meta = {
            "id": path.name,
            "title": title,
            "brief": brief,
            "created": _now(),
            "updated": _now(),
            "episodes": {},
            "comfy": {"mapping": {}},
        }
        proj = cls(path, meta)
        proj.save()
        proj.scaffold("EP001")
        return proj

    @classmethod
    def load(cls, pid: str) -> "Project":
        path = project_dir(pid)
        if not (path / f"{META_STEM}.json").is_file():
            raise FileNotFoundError(f"项目 {pid} 不存在")
        meta_file = path / META_FILE
        meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.is_file() else {}
        meta.setdefault("id", path.name)
        meta.setdefault("episodes", {})
        meta.setdefault("comfy", {"mapping": {}})
        if not meta.get("title"):
            meta["title"] = json.loads(
                (path / f"{META_STEM}.json").read_text(encoding="utf-8")
            ).get("title", path.name)
        return cls(path, meta)

    @classmethod
    def list_all(cls) -> List[dict]:
        root = projects_dir()
        if not root.is_dir():
            return []
        out = []
        for child in sorted(root.iterdir(), reverse=True):
            if child.is_symlink() or not child.is_dir():
                continue
            try:
                proj = cls.load(child.name)
            except Exception:  # noqa: BLE001
                continue
            eps = proj.episodes()
            out.append(
                {
                    "id": child.name,
                    "title": proj.meta.get("title", child.name),
                    "created": proj.meta.get("created", ""),
                    "episodes": eps,
                    "progress": proj.progress(),
                }
            )
        return out

    def save(self) -> None:
        self.meta["updated"] = _now()
        (self.path / META_FILE).write_text(
            json.dumps(self.meta, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    def scaffold(self, episode: str, title: Optional[str] = None) -> dict:
        args = [str(self.path), episode]
        if title:
            args = [str(self.path), episode, "--title", title]
        code, out = self._run_tool("project_tool.py", ["scaffold-episode", *args])
        payload = {}
        try:
            payload = json.loads(out.splitlines()[-1]) if out else {}
        except (json.JSONDecodeError, IndexError):
            payload = {"raw": out[:400]}
        self.meta["episodes"].setdefault(episode, {})
        self.save()
        return {"code": code, **payload}

    # ---------- 分集与文档 ----------

    def episodes(self) -> List[str]:
        root = self.path / EPISODE_DIR
        if not root.is_dir():
            return []
        return sorted(p.name for p in root.iterdir() if p.is_dir() and p.name.startswith("EP"))

    def ep_dir(self, episode: str) -> pathlib.Path:
        return self.path / EPISODE_DIR / episode

    def doc_rel(self, stage: Stage, episode: str) -> str:
        """文档相对项目根的路径（书级共享阶段落在项目开发/source-analysis/ 下）。"""
        if stage.book_rel:
            return stage.book_rel
        return f"{EPISODE_DIR}/{episode}/{stage.doc}"

    def doc_path(self, stage: Stage, episode: str) -> pathlib.Path:
        # 书级共享阶段（原著分析）：所有集共用一份，写在项目开发/source-analysis/ 下
        if stage.book_rel:
            return self.path / stage.book_rel
        return self.ep_dir(episode) / stage.doc

    def read_doc(self, stage: Stage, episode: str) -> str:
        p = self.doc_path(stage, episode)
        if p.is_file():
            return p.read_text(encoding="utf-8")
        if not stage.book_rel:
            return ""
        # 老项目兼容：旧版「原著分析」写在 剧集/EPxxx/原著分析.md。
        # 共享文件还没有时回退到旧位置（先看本集，再看任一已有旧稿的集）。
        old = self.ep_dir(episode) / stage.doc
        if old.is_file():
            return old.read_text(encoding="utf-8")
        try:
            if (self.path / EPISODE_DIR).is_dir():
                for d in sorted((self.path / EPISODE_DIR).iterdir()):
                    if not d.is_dir():
                        continue
                    f = d / stage.doc
                    if f.is_file():
                        return f.read_text(encoding="utf-8")
        except OSError:
            pass
        return ""

    def write_doc(self, stage: Stage, episode: str, text: str) -> None:
        # 故事开发的产出末尾可能带 `<<<EPISODE_MAP_JSONL>>>` 区块：拆出来先暂存到 _work，
        # 等 gate() 通过后才提交覆盖正式 episode-map.jsonl，正文里不留机器标记。
        if stage.id == "develop":
            from . import episode_map as _emap
            text, map_text = _emap.split_output(text)
            _emap.stage_candidate_map(self, map_text)
        p = self.doc_path(stage, episode)
        if stage.book_rel:
            p.parent.mkdir(parents=True, exist_ok=True)
        else:
            self.ep_dir(episode).mkdir(parents=True, exist_ok=True)
        old = p.read_text(encoding="utf-8") if p.is_file() else ""
        # 覆盖前先把旧内容存一份版本快照：改坏了能对比、能回滚
        if old.strip() and old != text:
            self._snapshot_doc(stage, episode, old)
        p.write_text(text, encoding="utf-8")
        ep = self.meta["episodes"].setdefault(episode, {})
        ep.setdefault(stage.id, {})
        ep[stage.id]["updated"] = _now()
        if ep[stage.id].get("status") != "passed":
            ep[stage.id]["status"] = "draft"
        self.save()

    # ---------- 文档版本历史（每次覆盖前自动快照） ----------

    def _hist_dir(self, stage: Stage, episode: str) -> pathlib.Path:
        return self.path / HISTORY_DIR / episode / stage.id

    def _snapshot_doc(self, stage: Stage, episode: str, text: str) -> Optional[str]:
        if not (text or "").strip():
            return None
        d = self._hist_dir(stage, episode)
        d.mkdir(parents=True, exist_ok=True)
        now = datetime.datetime.now()
        base = now.strftime("%Y%m%d-%H%M%S-") + f"{now.microsecond // 1000:03d}"
        vid, n = base, 1
        while (d / f"{vid}.md").exists():
            vid = f"{base}-{n}"
            n += 1
        (d / f"{vid}.md").write_text(text, encoding="utf-8")
        # 只留最近 HISTORY_KEEP 份，避免长篇项目无限涨
        files = sorted(f for f in d.glob("*.md") if HIST_ID.match(f.stem))
        if len(files) > HISTORY_KEEP:
            for old in files[:-HISTORY_KEEP]:
                try:
                    old.unlink()
                except OSError:
                    pass
        return vid

    def list_versions(self, stage: Stage, episode: str) -> list:
        d = self._hist_dir(stage, episode)
        out = []
        if d.is_dir():
            for f in sorted(d.glob("*.md"), reverse=True):
                if not HIST_ID.match(f.stem):
                    continue
                try:
                    st = f.stat()
                    chars = len(f.read_text(encoding="utf-8"))
                except OSError:
                    continue
                out.append({
                    "id": f.stem,
                    "chars": chars,
                    "size": st.st_size,
                    "mtime": st.st_mtime,
                    "at": datetime.datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
                })
        return out

    def _version_path(self, stage: Stage, episode: str, vid: str) -> pathlib.Path:
        vid = (vid or "").strip()
        if not HIST_ID.match(vid):
            raise DramaToolError("版本号不合法")
        return self._hist_dir(stage, episode) / f"{vid}.md"

    def read_version(self, stage: Stage, episode: str, vid: str) -> str:
        p = self._version_path(stage, episode, vid)
        if not p.is_file():
            raise FileNotFoundError(f"版本不存在：{vid}")
        return p.read_text(encoding="utf-8")

    def restore_version(self, stage: Stage, episode: str, vid: str) -> dict:
        text = self.read_version(stage, episode, vid)
        self.write_doc(stage, episode, text)  # 覆盖前会把当前内容再存一份快照
        return {"ok": True, "stage": stage.id, "ep": episode, "id": vid, "chars": len(text)}

    def doc_chars(self, stage: Stage, episode: str) -> int:
        """文档的有效字数：骨架/纯占位注释按 0 算。"""
        text = self.read_doc(stage, episode)
        return 0 if is_skeleton_text(text) else len(text.strip())

    def docs_present(self, episode: str) -> Dict[str, int]:
        return {
            s.doc: len(text)
            for s in STAGES
            for text in [self.read_doc(s, episode)]
            if text.strip() and not is_skeleton_text(text)
        }

    # ---------- 更新与删除（软删除，可恢复） ----------

    def update_meta(self, patch: dict) -> dict:
        """改剧名 / 简报。只开放这两个字段。

        id、created、episodes 由系统维护，交给前端传等于把状态机交给浏览器。
        """
        applied: dict = {}
        if "title" in patch and patch["title"] is not None:
            title = str(patch["title"]).strip()
            if not title:
                raise DramaToolError("剧名不能为空")
            applied["title"] = title
        if "brief" in patch and patch["brief"] is not None:
            incoming = patch["brief"] if isinstance(patch["brief"], dict) else {}
            previous = dict(self.meta.get("brief") or {})
            brief = dict(previous)
            for k, v in incoming.items():
                if v is None:
                    continue
                if k == "target_video_model":
                    vm = str(v or "generic").strip() or "generic"
                    if vm not in VIDEO_TARGET_MODELS:
                        raise DramaToolError(
                            f"不支持的目标视频模型：{vm}（可选：{'、'.join(VIDEO_TARGET_MODELS)}）"
                        )
                    brief["target_video_model"] = vm
                    continue
                brief[str(k)] = str(v)
            applied["brief"] = brief
            if brief.get("aspect_ratio") and brief.get("aspect_ratio") != previous.get("aspect_ratio"):
                # 官方清单 short-drama.json 的 format.aspect_ratio 才是规则 / 看板认的画幅；
                # 只改 .cdzl-drama.json 的 brief 会让两处长期不一致（同步结果只回给调用方，不写进 meta）。
                if self._sync_manifest_aspect_ratio(brief["aspect_ratio"]):
                    applied["manifest_aspect_ratio"] = brief["aspect_ratio"]
            if "target_video_model" in brief and (
                brief.get("target_video_model") != previous.get("target_video_model")
                or incoming.get("target_video_model") is not None
            ):
                vm_target = str(brief.get("target_video_model") or "generic")
                if self._sync_manifest_video_model(vm_target):
                    applied["manifest_video_model"] = vm_target
        if not applied:
            return {}
        self.meta.update({
            k: v for k, v in applied.items()
            if k not in ("manifest_aspect_ratio", "manifest_video_model")
        })
        self.save()
        return applied

    def record_manual_edit(self, stage_id: str, episode: str) -> None:
        """记录一次人工在界面保存文档的干预，供成本质量周报按周/按集统计（自本版起累计）。"""
        log = self.meta.get("manual_edit_log")
        if not isinstance(log, list):
            log = self.meta["manual_edit_log"] = []
        log.append({"at": _now(), "stage": stage_id, "ep": episode})
        del log[:-2000]
        rec = self.meta.setdefault("episodes", {}).setdefault(episode, {}).setdefault(stage_id, {})
        if isinstance(rec, dict):
            rec["manual_edits"] = int(rec.get("manual_edits") or 0) + 1
        self.save()

    def _sync_manifest_aspect_ratio(self, ratio: str) -> bool:
        """把 brief.aspect_ratio 同步进 short-drama.json 的 format.aspect_ratio。

        清单缺失 / 损坏时不硬造文件（官方规则会把它当无清单项目处理），
        返回是否真的改了文件。
        """
        p = self.path / f"{META_STEM}.json"
        if not p.is_file():
            return False
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False
        if not isinstance(data, dict):
            return False
        fmt = data.get("format")
        if not isinstance(fmt, dict):
            fmt = {}
            data["format"] = fmt
        if fmt.get("aspect_ratio") == ratio:
            return False
        fmt["aspect_ratio"] = ratio
        try:
            p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        except OSError:
            return False
        return True

    def _sync_manifest_video_model(self, target: str) -> bool:
        """把目标视频模型同步进 short-drama.json 的 production_profile.choices（官方模型卡读取处）。

        status 必须置为 accepted，prompt_language('video') 与官方 checker 才会读取
        choices.video_prompt_language；切回 generic 时清理 H3 专属残留字段。
        """
        p = self.path / f"{META_STEM}.json"
        if not p.is_file():
            return False
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False
        if not isinstance(data, dict):
            return False
        fmt = dict(data.get("format")) if isinstance(data.get("format"), dict) else {}
        fmt["prompt_language"] = "zh-CN"
        data["format"] = fmt
        general_lang = "zh-CN"

        auth = data.get("creator_authority")
        if not isinstance(auth, dict):
            auth = {}
            data["creator_authority"] = auth
        prof = auth.get("production_profile")
        if not isinstance(prof, dict):
            prof = {}
            auth["production_profile"] = prof
        prof["status"] = "accepted"
        choices = dict(prof.get("choices")) if isinstance(prof.get("choices"), dict) else {}

        if target == "generic":
            choices["target_video_model"] = "generic"
            choices["video_prompt_dialect"] = "generic"
            choices["video_prompt_language"] = general_lang
            for k in ("native_duration_seconds", "audio_generation", "supported_generation_modes"):
                choices.pop(k, None)
        elif target == "minimax-h3":
            choices.update({
                "target_video_model": "minimax-h3",
                "video_prompt_dialect": "minimax-h3",
                "video_prompt_language": "zh-CN",
                "native_duration_seconds": {"min": 4, "max": 15},
                "supported_generation_modes": ["text", "first_frame", "first_last_frame", "reference"],
                "audio_generation": "same_pass",
            })
        else:
            choices["target_video_model"] = target
            choices["video_prompt_dialect"] = target
            choices["video_prompt_language"] = general_lang
            for k in ("native_duration_seconds", "audio_generation", "supported_generation_modes"):
                choices.pop(k, None)
        prof["choices"] = choices
        try:
            p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        except OSError:
            return False
        return True

    def target_video_model(self) -> str:
        """当前项目目标视频模型（generic / minimax-h3 / ...），供 build_prompt 与 gate 使用。"""
        manifest = self._manifest()
        auth = manifest.get("creator_authority")
        prof = auth.get("production_profile") if isinstance(auth, dict) else None
        choices = prof.get("choices") if isinstance(prof, dict) else None
        vm = choices.get("target_video_model") if isinstance(choices, dict) else None
        if isinstance(vm, str) and vm.strip() in VIDEO_TARGET_MODELS:
            return vm.strip()
        brief = self.meta.get("brief") if isinstance(self.meta.get("brief"), dict) else {}
        bvm = brief.get("target_video_model")
        if isinstance(bvm, str) and bvm.strip() in VIDEO_TARGET_MODELS:
            return bvm.strip()
        return "generic"

    def _to_trash(self, path: pathlib.Path, tag: str) -> pathlib.Path:
        """把一个路径移进回收目录，返回它的新位置。"""
        root = trash_dir()
        root.mkdir(parents=True, exist_ok=True)
        dest = root / f"{self.meta.get('id', 'unknown')}__{tag}__{_stamp()}"
        # 同一秒内删两次同名的东西时，别把上一次覆盖掉
        n = 1
        while dest.exists():
            dest = root / f"{self.meta.get('id', 'unknown')}__{tag}__{_stamp()}_{n}"
            n += 1
        shutil.move(str(path), str(dest))
        return dest

    def delete_doc(self, stage: Stage, episode: str) -> dict:
        """删掉某集某阶段的产出文档，文件进回收目录（可人工找回）。"""
        p = self.doc_path(stage, episode)
        existed = p.is_file()
        size = p.stat().st_size if existed else 0
        dest = ""
        if existed:
            dest = str(self._to_trash(p, f"{episode}_{stage.id}"))
        ep = self.meta.get("episodes", {}).get(episode, {})
        if isinstance(ep, dict):
            ep.pop(stage.id, None)
        self.save()
        return {
            "removed": existed,
            "bytes": size,
            "doc": stage.doc,
            "episode": episode,
            "trash": dest,
        }

    def delete_episode(self, episode: str) -> dict:
        """删掉整集（目录进回收目录）。分集是创作单位，删了要能找回来。"""
        d = self.ep_dir(episode)
        if not d.is_dir():
            raise FileNotFoundError(f"分集 {episode} 不存在")
        files = [p for p in d.rglob("*") if p.is_file()]
        size = sum(p.stat().st_size for p in files)
        dest = self._to_trash(d, episode)
        self.meta.get("episodes", {}).pop(episode, None)
        self.save()
        return {
            "removed": True,
            "files": len(files),
            "bytes": size,
            "episode": episode,
            "trash": str(dest),
        }

    def archive(self) -> dict:
        """整项目软删除：项目目录整体移进回收目录。

        不做 rm -rf：短剧项目里有原创手稿、分镜、素材，误删一次就没了。
        移到回收目录后人工 mv 回去即可恢复。
        """
        dest = self._to_trash(self.path, "project")
        return {"removed": True, "trash": str(dest)}

    # ---------- 阶段状态 ----------

    def passed(self, episode: str) -> set:
        eps = self.meta.get("episodes") or {}
        ep = eps.get(episode, {})
        out = {sid for sid, st in ep.items() if isinstance(st, dict) and st.get("status") == "passed"}
        # 书级共享阶段（原著分析）：整本书只做一份，任意一集通过且共享文档在，
        # 其余集直接继承「已通过」（否则 EP002 会被逼着重做一遍原著分析）。
        for s in STAGES:
            if not s.book_rel or s.id in out:
                continue
            any_passed = any(
                isinstance(v, dict) and isinstance(v.get(s.id), dict)
                and v[s.id].get("status") == "passed"
                for v in eps.values()
            )
            if any_passed and self.doc_chars(s, episode) > 0:
                out.add(s.id)
        return out

    def states(self, episode: str) -> dict:
        out = stage_states(
            self.passed(episode),
            self.docs_present(episode),
            analyze_required=self.source_extract_started(),
            breakdown_required=self.has_benchmark_material(),
        )
        # 影响传播：已通过但输入哈希变了（或本稿被改过）→ 标 stale（需重跑）。
        # `passed()` 不变，下游 `can_run` 的依赖检查不会被硬锁。
        try:
            from . import impact as _impact
            ev = _impact.evaluate(self, episode)
            for sid in ev.get("stale") or []:
                if out.get(sid) == "passed":
                    out[sid] = "stale"
        except Exception as _exc:  # noqa: BLE001
            # 静默吞错会让「上游改了却不提示重跑」永远查不到——首次记一条
            _warn_once("impact(stale 检测)", _exc)
        # ready 却跑不了：block_reason 不进状态机，导轨会指着一个「点不动」的阶段，
        # 用户按导轨的下一步点过去发现灰按钮——摸排实测 analyze 就是 ready + 不可跑。
        # 降级为 locked，让导轨和按钮说同一句话。
        for s in STAGES:
            if out.get(s.id) == "ready" and self.block_reason(s, episode):
                out[s.id] = "locked"
        return out

    def can_run(self, stage: Stage, episode: str) -> bool:
        if self.block_reason(stage, episode):
            return False
        passed = self.passed(episode)
        if stage.id == "develop" and "analyze" not in passed and self.source_extract_started():
            # 有原著拆解时，原著分析是开发的前置（拆解的唯一消费者就是它）
            return False
        if stage.id == "develop" and "breakdown" not in passed and self.has_benchmark_material():
            # 有对标素材时，对标拆解是故事开发的前置；没有素材则不卡开发
            return False
        return deps_satisfied(stage, passed)

    def source_extract_started(self) -> bool:
        """是否导入了原著并至少拆出 1 章逐章提取。

        只做轻量目录检查，不解析大索引：states / plan / can_run 每次开跑前都会问它。
        有索引、且 chapters/ 下有 ch-<数字>-extract.md 才算 —— 与官方 coverage() 同口径。
        """
        from . import scan

        try:
            sa = self.path / scan.SOURCE_DIR
            ch = sa / scan.SOURCE_CHAPTERS_DIR
            if not (sa / scan.SOURCE_INDEX).is_file() or not ch.is_dir():
                return False
            for p in ch.iterdir():
                name = p.name
                if name.startswith("ch-") and name.endswith("-extract.md"):
                    if name[3 : -len("-extract.md")].isdigit():
                        return True
            return False
        except OSError:
            return False

    # 对标素材目录（官方技能约定 输入/对标/<REF-ID>/，另兼容项目根下的 对标/）。
    # 注意：小说原文常放在顶层 输入/*.txt，所以绝不能把顶层「输入/」当成对标目录！
    BENCHMARK_DIRS = (("输入", "对标"), ("对标",))
    BENCHMARK_EXTS = {".md", ".txt", ".srt", ".vtt"}

    def benchmark_files(self) -> List[pathlib.Path]:
        """项目内真实存在的对标文本/字幕素材（.md/.txt/.srt/.vtt，非空且非隐藏文件）。"""
        out: List[pathlib.Path] = []
        seen = set()
        try:
            for parts in self.BENCHMARK_DIRS:
                root = self.path.joinpath(*parts)
                if not root.is_dir():
                    continue
                for p in sorted(root.rglob("*")):
                    if not p.is_file() or p.suffix.lower() not in self.BENCHMARK_EXTS:
                        continue
                    rel_parts = p.relative_to(self.path).parts
                    if any(part.startswith(".") or part.startswith("_") for part in rel_parts):
                        continue
                    rp = p.resolve()
                    if rp in seen or p.stat().st_size == 0:
                        continue
                    seen.add(rp)
                    out.append(p)
        except OSError:
            return []
        return out[:60]

    def has_benchmark_material(self) -> bool:
        """是否有可用的对标素材（只看轻量目录与文件大小，不读正文，供 can_run/plan 高频调用）。"""
        for p in self.benchmark_files():
            try:
                if p.stat().st_size >= 20:
                    return True
            except OSError:
                continue
        return False

    def benchmark_context(self) -> Tuple[str, dict]:
        """把对标素材正文拼成提示词注入块，预算按 config.context_budget 分配。"""
        files = self.benchmark_files()
        budget = int(getattr(config, "context_budget", 60000) or 60000)
        blocks: List[str] = []
        used = 0
        included = 0
        for p in files:
            if used >= budget:
                break
            try:
                text = p.read_text(encoding="utf-8", errors="replace").strip()
            except OSError:
                continue
            if not text:
                continue
            remain = budget - used
            rel = p.relative_to(self.path).as_posix()
            if len(text) > remain:
                half = max(1000, (remain - 120) // 2)
                text = text[:half] + "\n…（素材过长，中略）…\n" + text[-half:]
            block = f"### 对标素材：{rel}\n{text}"
            blocks.append(block)
            used += len(text)
            included += 1
        stats = {"benchmark_files": included, "benchmark_chars": used}
        return "\n\n".join(blocks), stats

    def source_summary(self) -> Optional[dict]:
        """项目里原著的拆解汇总（没导入可用的原著返回 None）。

        scan 依赖本模块，这里只能延迟导入，否则两边循环引用。
        """
        try:
            from . import scan

            src = scan.scan_source(self.path, with_chapters=False)
        except Exception:  # noqa: BLE001
            return None
        return src if src.get("state") == "ready" else None

    def block_reason(self, stage: Stage, episode: str) -> Optional[str]:
        """依赖之外，这一阶段还因为什么不能跑。能跑返回 None。

        规则（滚动分集窗口）：
        1. 没导入原著、或导入了原著却一章都没拆时，不让跑「原著分析」；
        2. 导入了原著却一章都没拆时，也不让跑「故事开发」（零原文无法划定任何章节区间）；
        3. 本集在地图里的区间还有未拆章时不让跑该集「故事开发 / 分集剧本」；
        4. 滚动地图尚未覆盖到本集、且区间末尾之后没有新拆章节时，提示先补拆再延展地图；
        5. 写剧本时若地图尚无本集区间，不让模型脱离地图硬写。
        """
        if stage.id in ("develop", "write"):
            try:
                from . import episode_map as _emap

                if _emap.load_novel_seqs(self.path) is not None:
                    done_set = _emap._done_seqs(self)
                    label = "写本集大纲" if stage.id == "develop" else "写剧本"
                    if stage.id == "develop" and not done_set:
                        src = self.source_summary()
                        name = (src or {}).get("source_name") or "已导入原著"
                        return (
                            f"项目已导入原著《{name}》，但还没有拆解任何章节。滚动分集规划必须依据已拆原文划定区间，"
                            "请先到「原著」页拆解前几章（至少第 1 章），再跑「故事开发」。"
                        )
                    prog = _emap.episode_range_progress(self, episode)
                    if prog is not None:
                        if prog.get("start") is None or prog.get("end") is None:
                            return (
                                f"{episode} 在分集地图里还没有原著章节区间（chapter_range）。"
                                "请到「原著」页的分集地图补填该集区间，或重跑「故事开发」生成带区间的地图。"
                            )
                        missing = prog.get("missing") or []
                        if missing:
                            shown = "、".join(f"ch-{n}" for n in missing[:8])
                            return (
                                f"{episode} 对应原著第 {prog['start']}–{prog['end']} 章，"
                                f"其中 {len(missing)} 章还没拆解（{shown}{'…' if len(missing) > 8 else ''}）。"
                                f"{label}需要本集区间的逐章提取，请先一键拆解本集所需章节。"
                            )
                    else:
                        if stage.id == "write":
                            mst = _emap.status(self)
                            if mst.get("present") and mst.get("valid"):
                                last_ids = mst.get("episode_ids") or []
                                return (
                                    f"{episode} 尚未纳入滚动分集地图（当前已规划到 {last_ids[-1] if last_ids else '空'}）。"
                                    "请先在「原著」页确认本集区间已拆解，再跑「故事开发」滚动延展地图后再写剧本。"
                                )
                            return (
                                "分集地图尚未生成或校验未通过，无法确定本集原著区间。"
                                "请先通过「故事开发」产出合法分集地图后再写剧本。"
                            )
                        # develop：本集不在地图里，检查是否有新拆原文可供向后延展
                        mst = _emap.status(self)
                        if mst.get("present") and mst.get("valid"):
                            items = mst.get("items") or []
                            last_end = max([it["end"] for it in items if it.get("end") is not None] or [0])
                            max_done = max(done_set) if done_set else 0
                            planned = _emap._planned_count(self)
                            cnt = int(mst.get("episode_count") or 0)
                            if max_done <= last_end or (planned > 0 and cnt >= planned):
                                last_id = (mst.get("episode_ids") or ["EP001"])[-1]
                                plan_note = "（已达简报计划集数）" if planned > 0 and cnt >= planned else ""
                                return (
                                    f"滚动分集地图当前规划到 {last_id}（覆盖至第 {last_end} 章）{plan_note}，"
                                    f"第 {last_end + 1} 章起还没有新拆的原文能支撑 {episode}。"
                                    "请先到「原著」页补拆后续章节，再跑「故事开发」向后延展地图区间。"
                                )
            except Exception as _exc:  # noqa: BLE001
                # 静默吞错会让「该锁的原著拦截不生效」永远查不到——首次记一条
                _warn_once("episode_map(原著拦截)", _exc)
            # 有原著拆解时，原著分析是开发的前置（拆解的唯一消费者就是它）。
            # 这条原本只写在 can_run 里——**灰按钮零解释**，用户只知道点不动。
            # 挪进 block_reason，让「为什么灰」和「按钮状态」由同一处产生。
            if (stage.id == "develop" and "analyze" not in self.passed(episode)
                    and self.source_extract_started()):
                return ("项目已导入并拆解了原著，「原著分析」是「故事开发」的前置——"
                        "先跑原著分析把已拆章节读成结构化结论，再回来做故事开发。")
            return None
        if stage.id != "analyze":
            return None
        src = self.source_summary()
        if not src:
            return (
                "项目还没有导入原著。原著分析只读「逐章拆解」提取，没有原著只能凭剧名编；"
                "需要改编分析请到「原著」页导入小说并先拆解前几章，纯原创项目直接跳过本阶段跑「故事开发」。"
            )
        if src.get("done"):
            return None
        name = src.get("source_name") or "未命名"
        return (
            f"项目里导入了原著《{name}》（{src.get('chapter_count', 0)} 章），但还没有拆解任何一章。"
            "先到「原著」页拆解（至少拆开头的几章），再跑原著分析。"
        )

    def episode_extract_context(self, episode: str, budget: int = 20000) -> Tuple[str, dict]:
        """本集 `chapter_range` 对应的逐章提取：只喂本集区间，禁止透支后章剧情。

        每章按预算分配上限（超长截断保留首尾），保证区间内每一章都不被整章丢掉。
        """
        stats = {"ep_extract_count": 0, "ep_extract_chars": 0, "ep_extract_missing": []}
        try:
            from . import episode_map as _emap

            if _emap.load_novel_seqs(self.path) is None:
                return "", stats
            sp = _emap.episode_span(self, episode)
        except Exception:  # noqa: BLE001
            return "", stats
        if not sp:
            return "", stats
        lo, hi = sp
        ch_dir = self.path / "项目开发" / "source-analysis" / "chapters"
        texts: List[Tuple[int, str]] = []
        missing: List[int] = []
        for n in range(lo, hi + 1):
            p = ch_dir / f"ch-{n}-extract.md"
            t = ""
            try:
                if p.is_file():
                    t = p.read_text(encoding="utf-8", errors="replace").strip()
            except OSError:
                t = ""
            if t:
                texts.append((n, t))
            else:
                missing.append(n)
        stats["ep_extract_count"] = len(texts)
        stats["ep_extract_missing"] = missing[:30]
        if not texts:
            return "", stats
        per = max(1000, budget // max(1, len(texts)))
        parts: List[str] = []
        total = 0
        for n, t in texts:
            if len(t) > per:
                t = t[: int(per * 0.8)] + "\n…（本章提取略中段）…\n" + t[-int(per * 0.2):]
            parts.append(f"### ch-{n} 逐章提取\n{t}")
            total += len(t)
        stats["ep_extract_chars"] = total
        head = [
            f"## 本集原著区间素材（{episode} → 第 {lo}–{hi} 章 / ch-{lo}–ch-{hi}）",
            f"本集改编自原著 ch-{lo}–ch-{hi}，共 {hi - lo + 1} 章；区间已拆 {len(texts)} 章，"
            f"下面是这 {len(texts)} 章的逐章提取。",
            f"【严格区间约束】剧情事件、人物关系推进、伏笔埋设与回收、爽点兑现只能取自 ch-{lo}–ch-{hi} 区间；"
            f"**严禁透支第 {hi + 1} 章及以后的内容**（后面章节的反转、底牌揭晓、人物新能力或冲突升级不得提前写进本集），"
            "也不要把相邻集区间的高潮挪到本集。",
        ]
        if missing:
            head.append(
                f"注意：ch-{'、ch-'.join(str(n) for n in missing[:12])} 尚未拆解，"
                "其具体情节未知；若上方大纲与该区间的未拆章有关，不要编造与大纲冲突的细节。"
            )
        return "\n".join(head) + "\n\n" + "\n\n".join(parts), stats

    def extract_context(self) -> Tuple[str, dict]:
        """「原著分析」要读的逐章提取，以及这次注入了哪些章。

        原著分析读的不是原文（一本几百万字塞不进上下文），而是逐章提取
        `chapters/ch-N-extract.md` —— 概要、情节点、载体记录都在里面。
        提取总量超过预算时**沿全书均匀取样**（首尾必取），而不是只取开头：
        只看开头会让「分集候选」全是前几十章的内容，后面的剧情被当成不存在。

        返回 (注入文本, 统计)。统计给提示词预览用，让用户看得见这一步读了多少章。
        """
        stats = {
            "extract_done": 0, "extract_total": 0, "extract_count": 0,
            "extract_chars": 0, "extract_sampled": False,
        }
        try:
            from . import scan

            src = scan.scan_source(self.path, with_chapters=True)
        except Exception:  # noqa: BLE001
            return "", stats
        if src.get("state") != "ready":
            return "", stats
        done = [c for c in src.get("chapters") or [] if c.get("done")]
        stats["extract_done"] = len(done)
        stats["extract_total"] = src.get("chapter_count", 0)
        if not done:
            return "", stats

        budget = max(4000, int(config.extract_budget))
        texts: List[Tuple[dict, str]] = []
        for c in sorted(done, key=lambda x: x["seq"]):
            path = self.path / scan.SOURCE_DIR / scan.SOURCE_CHAPTERS_DIR / f"ch-{c['seq']}-extract.md"
            try:
                text = path.read_text(encoding="utf-8", errors="replace").strip()
            except OSError:
                continue
            if text:
                texts.append((c, text))
        if not texts:
            return "", stats

        total = sum(len(t) for _, t in texts)
        chosen = texts
        if total > budget:
            # 均匀取样：在「首尾必取」的前提下找最多的章数，使总长不超过预算。
            # 至少保留第一章；首尾两章合起来都超预算时，也只留第一章。
            best = texts[:1]
            for k in range(2, len(texts) + 1):
                picked = [texts[round(i * (len(texts) - 1) / (k - 1))] for i in range(k)]
                if sum(len(t) for _, t in picked) <= budget:
                    best = picked
                else:
                    break
            chosen = best
            stats["extract_sampled"] = True

        seqs = [c["seq"] for c, _ in chosen]
        chars = sum(len(t) for _, t in chosen)
        stats["extract_count"] = len(chosen)
        stats["extract_chars"] = chars
        head = (
            f"## 原著拆解（逐章提取）\n"
            f"全书共 {stats['extract_total']} 章，已拆 {stats['extract_done']} 章；"
            f"下面是其中 {len(chosen)} 章的提取（章号：{'、'.join(str(s) for s in seqs[:12])}"
            f"{'…' if len(seqs) > 12 else ''}），共 {chars} 字。"
        )
        if len(chosen) < len(texts):
            head += (
                "这些章沿全书均匀取样，没有注入的章同样已拆解，只是受长度预算所限没有带进来；"
                "结论只依据这里的章节，没读到的地方不要当作剧情不存在。"
            )
        if stats["extract_done"] < stats["extract_total"]:
            head += (
                f"另有 {stats['extract_total'] - stats['extract_done']} 章还没拆解，"
                "涉及它们的判断要注明「待补拆后确认」。"
            )
        parts = [head] + [
            f"### 原著拆解：ch-{c['seq']} {c.get('title') or ''}".rstrip() + f"\n{text}"
            for c, text in chosen
        ]
        return "\n\n".join(parts), stats

    def book_context(self, budget: int = 12000) -> Tuple[str, dict]:
        """书级汇总产物（项目开发/source-analysis/）：供原著分析与故事开发读取。

        这些文件由「全书汇总」生成（story-units / characters / world /
        adaptation-value / episode-candidates.jsonl）；没有生成时返回空串，
        不占提示词预算，也不拦阶段（是否先跑全书汇总是创作者的选择）。
        """
        from .scan import SOURCE_DIR

        names = (
            "story-units.md", "characters.md", "world.md",
            "adaptation-value.md", "episode-candidates.jsonl",
        )
        base = self.path / SOURCE_DIR
        found: List[Tuple[str, str]] = []
        for name in names:
            p = base / name
            try:
                if p.is_file():
                    text = p.read_text(encoding="utf-8", errors="replace").strip()
                    if text:
                        found.append((name, text))
            except OSError:
                continue
        stats = {"book_files": [n for n, _ in found], "book_chars": 0}
        if not found:
            return "", stats
        out = ["## 原著书级汇总（整本书的拆解证据，跨集共享）"]
        share = max(1200, budget // len(found))
        for name, text in found:
            if len(text) > share:
                text = text[: int(share * 0.8)] + "\n…（中间略）…\n" + text[-int(share * 0.2):]
            out.append(f"### {name}\n{text}")
        stats["book_chars"] = sum(len(x) for x in out)
        return "\n\n".join(out), stats

    def map_context(self, budget: int = 6000) -> Tuple[str, dict]:
        """当前分集地图（只注入合法解析的完整 JSON 行，绝不按字符硬切出半截 JSON）。"""
        from . import episode_map as _emap

        p = _emap.map_path(self.path)
        stats = {"episode_map_chars": 0, "episode_map_count": 0}
        try:
            if not p.is_file():
                return "", stats
            raw = p.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return "", stats
        records, problems = _emap._iter_records(raw)
        if not records and problems:
            return "", stats
        lines: List[str] = []
        total = 0
        truncated = False
        for r in records:
            ln = json.dumps(r, ensure_ascii=False)
            if lines and total + len(ln) + 1 > budget:
                truncated = True
                break
            lines.append(ln)
            total += len(ln) + 1
        stats["episode_map_count"] = len(lines)
        text = "\n".join(lines)
        if truncated:
            text += f"\n（分集地图共 {len(records)} 集，其余 {len(records) - len(lines)} 集因预算未展开）"
        if problems:
            text += f"\n（注意：旧地图文件含 {len(problems)} 行非法 JSON，本次仅供参考，门禁要求输出修正后的完整地图）"
        stats["episode_map_chars"] = len(text)
        return f"## 当前分集地图（{_emap.MAP_REL}）\n{text}", stats

    def progress(self) -> dict:
        eps = self.episodes()
        done = sum(len(self.passed(e)) for e in eps)
        return {"episodes": len(eps), "passed": done, "total": len(eps) * len(STAGES)}

    def mark_running(self, stage: Stage, episode: str) -> None:
        self.meta["episodes"].setdefault(episode, {}).setdefault(stage.id, {})["status"] = "running"
        self.save()

    def mark_idle(self, episode: str) -> int:
        """把本集残留为 running 的阶段状态复位为 draft（异常中断/客户端断开收尾用）。

        返回复位的阶段数。已通过或已 draft 的阶段不动。
        """
        ep = (self.meta.get("episodes") or {}).get(episode) or {}
        n = 0
        for rec in ep.values():
            if isinstance(rec, dict) and rec.get("status") == "running":
                rec["status"] = "draft"
                n += 1
        if n:
            self.save()
        return n

    # ---------- 门禁：官方 checker ----------

    def official_gate(self, episode: str, partial: bool = True) -> dict:
        """调官方 checker。

        默认带 ``--partial``，这是必须的：官方 ``validate_documents`` 第一件事就是
        「缺文档且非 partial 就直接返回一句缺少创作文档」，后面几十条跨文档规则
        一条都不跑。短剧是逐阶段推进的，前八个阶段里五份文档几乎都不全 ——
        不带 partial，等于让那 2767 行校验在绝大多数时候空转。

        实测（只写了剧本 + 视觉设定，剧本里场景标题格式写错）：
            不带 --partial → 1 条「缺少创作文档」，写错的场景标题没被抓出来
            带   --partial → 2 条真实错误

        partial 的语义是「缺文档相关的规则跳过，不算通过也不算失败」，不会因为
        文档没写全而误报，所以对已有阶段只有增益。
        """
        args = [str(self.ep_dir(episode)), "--project-root", str(self.path)]
        if partial:
            args.append("--partial")
        code, out = self._run_tool("creator_markdown_check.py", args)
        errors, warnings = [], []
        for line in out.splitlines():
            m = ERROR_LINE.match(line.strip())
            if not m:
                continue
            level, doc, msg = m.groups()
            item = {"doc": doc or "（整集）", "message": msg}
            (errors if level == "ERROR" else warnings).append(item)
        missing = [
            name for name in OFFICIAL_DOCUMENTS
            if not (self.ep_dir(episode) / name).is_file()
        ]
        return {"ok": code == 0 and not errors, "code": code, "errors": errors,
                "warnings": warnings, "raw": out[-1500:], "out": out,
                "missing": missing, "partial": partial}

    def target_seconds(self) -> Optional[float]:
        """单集目标时长（秒）。

        brief 里的值是字符串（保存时统一 str()），取不到或不合法就返回 None ——
        没有目标就不做 ±10% 校验，宁可不拦也不能拿0 去当分母。
        """
        raw = (self.meta.get("brief") or {}).get("target_seconds")
        try:
            value = float(raw)
        except (TypeError, ValueError):
            return None
        return value if value > 0 else None

    def gate(self, stage: Stage, episode: str) -> dict:
        """门禁 = 官方 checker 为准；官方脚本缺席时才降级到内置结构检查。

        为什么以官方为准：它的规则覆盖跨文档契约（场景↔镜头↔视频条目↔连戏锁），
        这些关系内置检查无从判断。服务再叠一层自己的阈值，只会在正常的短集上误报。

        三路合一，输出结构化问题单（``issues``）：

        1. 官方 checker（带 ``--partial``，否则文档没写全时它会短路，见
           ``official_gate`` 的说明）；
        2. sidecar 自有规则（``lint.lint``）—— 导演定调 / 审查这两份文档官方不认识；
        3. 本文件结构检查（``_structural_checks``）—— 必要小节与编号数量。

        只有 ``level == "blocker"`` 会拦门禁；warning 照旧只提示，不挡推进。
        """
        # 文档根本不存在 / 是空的，一律不算通过。
        # 官方 checker 只核对"已存在的文档之间"的契约，缺一份它不会报错，
        # 于是没动过的可选阶段（比如对标拆解）会被记成 passed，
        # 仪表盘上就出现"已通过但一个字都没有"的矛盾态。
        if is_skeleton_text(self.read_doc(stage, episode)):
            if stage.id == "develop":
                try:
                    from . import episode_map as _emap
                    _emap.clear_candidate_map(self)
                except Exception as _exc:  # noqa: BLE001
                    _warn_once("clear_candidate_map", _exc)
            ep = self.meta["episodes"].setdefault(episode, {})
            ep.setdefault(stage.id, {})
            empty_issue = lint.Issue(
                id="GN-002", level="blocker", source="sidecar", doc=stage.doc,
                stage=stage.id, message=f"{stage.doc} 还是空的",
                fix="先让本阶段产出正文，再跑门禁",
            ).to_dict()
            missing = [
                name for name in OFFICIAL_DOCUMENTS
                if not (self.ep_dir(episode) / name).is_file()
            ]
            ep[stage.id].update(
                {
                    "status": "draft",
                    "gate": {
                        "ok": False,
                        "reasons": [f"{stage.doc} 还是空的"],
                        "blocked_by": [],
                        "warnings": [],
                        "issues": [empty_issue],
                        "missing": missing,
                        "source": "internal",
                        "at": _now(),
                    },
                }
            )
            self.save()
            return {
                "ok": False,
                "reasons": [f"{stage.doc} 还是空的"],
                "blocked_by": [],
                "warnings": [],
                "issues": [empty_issue],
                "missing": missing,
                "official": {"available": True, "code": 0, "errors": 0, "partial": True},
            }

        try:
            official = self.official_gate(episode)
            available = True
        except DramaToolError:
            official = {"ok": True, "code": 0, "errors": [], "warnings": [],
                        "raw": "", "out": "", "missing": list(OFFICIAL_DOCUMENTS),
                        "partial": True}
            available = False

        # 官方报错 → 结构化问题单，再按阶段分成「本阶段的」和「其它文档的」。
        # 归属判断用消息里的文档名 / 条目 ID 前缀，与 scan.attribute 同一套口径。
        parsed = lint.parse_official(official["out"], _stage_of) if available else lint.LintResult()
        mine_issues = [i for i in parsed.issues if i.stage == stage.id]
        other_issues = [i for i in parsed.issues if i.stage != stage.id]

        # 新阶段（导演定调 / 审查）不在官方 checker 的已知文档表里，
        # required_sections / 条目数必须由 sidecar 自己始终检查，不能只在兜底分支跑。
        own = lint.lint(stage.id, self.read_doc(stage, episode), stage.doc,
                        target_seconds=self.target_seconds())
        own.issues.extend(self._structural_checks(stage, episode))
        # 故事开发：分集地图（集 ↔ 原著章节区间）进同一个门禁 —— 官方 check-map +
        # 区间不越界 / 不重叠 / 与计划集数一致；不通过就不算阶段通过。
        if stage.id == "develop":
            try:
                from . import episode_map as _emap
                own.issues.extend(_emap.gate_issues(self))
            except Exception as e:  # noqa: BLE001
                own.issues.append(lint.Issue(
                    id="GN-040", level="blocker", source="sidecar", doc=stage.doc,
                    stage="develop", message=f"分集地图校验出错：{e}",
                    fix="检查 项目开发/source-analysis/episode-map.jsonl 是否可读",
                ))
        if stage.id == "video-prompts" and "## MUSIC-" in self.read_doc(stage, episode):
            # 新版《视频提示词.md》不附 MUSIC-*；只有旧稿里还留着 MUSIC-* 时才做兼容格式提示（warning）。
            try:
                from . import music_prompts as _music
                own.issues.extend(_music.check(
                    self.read_doc(stage, episode),
                    self.read_doc(BY_ID["storyboard"], episode),
                ))
            except Exception as _exc:  # noqa: BLE001
                _warn_once("music_prompts检查", _exc)
        if stage.id == "music":
            # 全剧配乐（项目级《配乐方案.md》）：五类曲库 lint 提示（warning，不拦通过）
            try:
                from . import music_prompts as _music
                own.issues.extend(_music.check(self.read_doc(stage, episode), book=True))
            except Exception as _exc:  # noqa: BLE001
                _warn_once("music_prompts书级检查", _exc)
        if stage.id == "music-cue":
            # 配乐落位（集级《配乐落位.md》）：曲目/镜头引用完整性 + 时长/重叠/覆盖自洽性。
            # 曲库或分镜缺失时对应检查自动降级跳过，不把可选阶段卡死。
            try:
                from . import music_cue as _cue
                own.issues.extend(_cue.check(
                    self.read_doc(stage, episode),
                    self.read_doc(BY_ID["music"], episode),
                    self.read_doc(BY_ID["storyboard"], episode),
                ))
            except Exception as _exc:  # noqa: BLE001
                _warn_once("music_cue检查", _exc)
        if stage.id in ("storyboard", "video-prompts") and self.target_video_model() == "minimax-h3":
            # H3 单次生成区间 4–15s：超过 15s 的 SHOT 给温和提示（warning，不拦门禁）
            try:
                from . import lint as _lint
                sb_text = self.read_doc(BY_ID["storyboard"], episode)
                if stage.id == "video-prompts":
                    sb_text += "\n" + self.read_doc(stage, episode)
                seen_long = set()
                for eid, body in _lint._split_entries(sb_text):
                    if not eid.startswith("SHOT-") or eid in seen_long:
                        continue
                    secs = _lint._entry_seconds(body)
                    if secs is not None and secs > 15:
                        seen_long.add(eid)
                        own.issues.append(_lint.Issue(
                            id="H3-001", level="warning", source="sidecar", doc="分镜.md", ref=eid,
                            message=f"目标视频模型已选 MiniMax H3（单次上限 15s），但 {eid} 时长为 {secs:g}s",
                            fix="送生 H3 前建议把该镜拆成 ≤15s 的镜头，或用多次续接/拆段生成后剪辑拼接",
                            stage=stage.id,
                        ))
            except Exception as _exc:  # noqa: BLE001
                _warn_once("H3时长检查", _exc)
        seen = {(i.id, i.doc, i.ref, i.message) for i in mine_issues}
        for i in own.issues:
            key = (i.id, i.doc, i.ref, i.message)
            if key not in seen:
                seen.add(key)
                mine_issues.append(i)

        # 只有 blocker 拦门禁；warning 照旧只提示，不挡推进。
        reasons = lint.texts([i for i in mine_issues if i.level == "blocker"])
        ok = not reasons
        warn_list = [f"{e['doc']}：{e['message']}" for e in official["warnings"]][:8]
        warn_list += lint.texts([i for i in mine_issues if i.level != "blocker"])
        others = lint.texts([i for i in other_issues if i.level == "blocker"])
        try:
            from . import memory
            chk = memory.check_consistency(self, episode)
            mem_warn = [
                f"记忆：{x['title']}（{x['detail']}）"
                for x in chk["items"]
                if not x["ok"] and x["level"] == "error"
            ]
            warn_list = (warn_list + mem_warn)[:10]
        except Exception as _exc:  # noqa: BLE001
            _warn_once("记忆一致性检查", _exc)

        # 故事开发：分集地图先过门禁再提交覆盖正式文件。候选校验在 gate_issues 已跑过；
        # 提交若异常则回退门禁结论，且无论成败都清掉候选暂存，避免后续手动重检误读旧候选。
        if stage.id == "develop":
            from . import episode_map as _emap
            try:
                if ok:
                    _emap.commit_candidate_map(self)
            except Exception as e:  # noqa: BLE001
                ok = False
                msg = f"分集地图提交失败（已保留原地图）：{e}"
                reasons.append(msg)
                mine_issues.append(lint.Issue(
                    id="GN-041", level="blocker", source="sidecar", doc=stage.doc,
                    stage=stage.id, message=msg, fix="检查磁盘权限或地图区间后重跑「故事开发」",
                ))
            finally:
                _emap.clear_candidate_map(self)

        ep = self.meta["episodes"].setdefault(episode, {})
        ep.setdefault(stage.id, {})
        # 结构化问题单落盘：刷新页面后还能看到同一份问题单，不必重跑门禁。
        issues_dump = [i.to_dict() for i in (mine_issues + other_issues)][:60]
        # blocked_by 的字符串与 issues 里的 other_issues 是**同一批错误**——
        # 前端把两者都塞进「其它文档」，同一条会列两遍（摸排实测：OFF-6c566c
        # 既作为结构化 issue、又作为 blocked_by 字符串出现）。已进 issues 的不再重复；
        # 只保留溢出60 条之外的，老项目没有 issues 字段时它仍是唯一兜底。
        _covered = {str(d.get("message") or "") for d in issues_dump}
        blocked_by = [t for t in others
                      if not any(m and t.endswith(m) for m in _covered)][:8]
        ep[stage.id].update(
            {
                "status": "passed" if ok else "draft",
                "gate": {
                    "ok": ok,
                    "reasons": reasons,
                    "blocked_by": blocked_by,
                    "warnings": warn_list,
                    "issues": issues_dump,
                    "missing": official.get("missing") or [],
                    "source": "official" if available else "internal",
                    "at": _now(),
                },
            }
        )
        if ok:
            # 影响传播基线：记下本次通过时直接上游文档与自身文档的内容哈希。
            # 之后上游内容哈希变了，impact.evaluate 会把本阶段标为 stale。
            try:
                from . import impact as _impact
                ep[stage.id]["input_hashes"] = {
                    d: _impact.sha_text(self.read_doc(BY_ID[d], episode))
                    for d in stage.deps if d in BY_ID
                }
                ep[stage.id]["own_hash"] = _impact.sha_text(self.read_doc(stage, episode))
            except Exception as _exc:  # noqa: BLE001
                _warn_once("input_hashes基线(stale检测)", _exc)
            # 分集地图区间基线：之后改本集 chapter_range 会把本集已过的阶段标 stale
            if stage.id != "analyze":
                try:
                    from . import episode_map as _emap
                    ep[stage.id]["map_span_hash"] = _emap.span_hash_for(self, episode)
                    ep[stage.id].pop("map_span_stale", None)
                    ep[stage.id].pop("map_stale_reason", None)
                except Exception as _exc:  # noqa: BLE001
                    _warn_once("map_span_hash基线", _exc)
            # 记录本次通过所用的技能版本指纹：之后 SKILL.md 换版只标「技能已换版」提醒，
            # 不自动塞进重跑计划（误报面大）。
            try:
                skill = load_skill_for(stage)
                ep[stage.id]["skill_digest"] = skill.digest() if skill is not None else ""
            except Exception as _exc:  # noqa: BLE001
                _warn_once("skill_digest记录", _exc)
            # 记录通过时的参考图绑定基线：之后换绑首帧/参考图，提示「图片已变更需复核」
            if stage.id in ("storyboard", "video-prompts"):
                try:
                    from . import images as _images
                    ep[stage.id]["image_baseline"] = _images.bound_image_digest(self, episode, stage.id)
                except Exception as _exc:  # noqa: BLE001
                    _warn_once("image_baseline记录", _exc)
        self.save()
        if ok and stage.id == "develop":
            # 分集地图通过后按地图里的集号补建缺失的分集骨架（EP002…EP00N）；
            # 只补不删，失败也不影响门禁结论。
            try:
                from . import episode_map as _emap
                _emap.ensure_episodes(self)
            except Exception as _exc:  # noqa: BLE001
                _warn_once("ensure_episodes(补建分集)", _exc)
        if ok and stage.id == "image-prompts":
            # 图片提示词过门禁后立即把「- 沿用图片」条目绑定到跨集已有成图（不复制文件、不重出图）
            try:
                from . import image_reuse as _reuse
                _reuse.sync_reuse_bindings(self, episode)
            except Exception as _exc:  # noqa: BLE001
                _warn_once("沿用设定图自动绑定", _exc)
        if ok:
            # 4 个结构化产物的轻量契约 manifest：门禁通过时同步刷新 `.cdzl-contract/<阶段>.json`
            try:
                from . import contract as _contract
                _contract.write_for_stage(self, episode, stage.id)
            except Exception as _exc:  # noqa: BLE001
                _warn_once("contract manifest写入", _exc)
        return {
            "ok": ok,
            "reasons": reasons,
            "blocked_by": blocked_by,
            "warnings": ep[stage.id]["gate"]["warnings"],
            "issues": issues_dump,
            "missing": official.get("missing") or [],
            "official": {"available": available,
                         "code": official["code"],
                         "errors": len(official["errors"]),
                         "partial": official.get("partial", True),
                         "parse_failed": official_parse_failed(available, official, parsed)},
        }

    def _structural_checks(self, stage: Stage, episode: str) -> List[lint.Issue]:
        """官方脚本管不到的本文件结构检查：必要小节与编号数量。

        官方缺席时它们是唯一的门禁；官方在跑时也仍然要跑 —— 导演定调 / 审查
        这两份文档官方根本不认识。占位内容不在这里查，交给 ``lint.lint`` 统一出
        GN-001，免得同一个问题报两条。
        """
        text = self.read_doc(stage, episode)
        out: List[lint.Issue] = []
        if not text.strip():
            return [lint.Issue(
                id="GN-002", level="blocker", source="sidecar", doc=stage.doc,
                stage=stage.id, message=f"{stage.doc} 还是空的",
                fix="先让本阶段产出正文，再跑门禁",
            )]
        if stage.required_sections:
            missing = [s for s in stage.required_sections if s not in text]
            if missing:
                out.append(lint.Issue(
                    id="GN-003", level="blocker", source="sidecar", doc=stage.doc,
                    stage=stage.id, message=f"缺少必要小节：{', '.join(missing)}",
                    fix="补上 " + "、".join(f"`## {s}`" for s in missing),
                ))
        if stage.entry_pattern:
            found = len(re.findall(stage.entry_pattern, text, re.MULTILINE))
            if found < stage.min_entries:
                out.append(lint.Issue(
                    id="GN-004", level="blocker", source="sidecar", doc=stage.doc,
                    stage=stage.id,
                    message=f"只找到 {found} 条符合格式的条目，至少需要 {stage.min_entries} 条",
                    fix=stage.entry_hint or f"按技能规定的标题格式至少写够 {stage.min_entries} 条",
                ))
        elif stage.entry_prefix:
            found = len({
                m.group(1) for m in re.finditer(r"\b([A-Z]{2,6}-[A-Za-z0-9-]+)\b", text)
                if m.group(1).startswith(stage.entry_prefix)
            })
            if found < stage.min_entries:
                out.append(lint.Issue(
                    id="GN-004", level="blocker", source="sidecar", doc=stage.doc,
                    stage=stage.id,
                    message=f"只找到 {found} 条 {stage.entry_prefix} 条目，至少需要 {stage.min_entries} 条",
                    fix=f"每条以 `## {stage.entry_prefix}...` 开头，至少写够 {stage.min_entries} 条",
                ))
        return out

    # ---------- 上下文 ----------

    def brief_text(self, episode: str) -> str:
        b = self.meta.get("brief", {})
        lines = [
            f"剧名：{self.meta.get('title', '未命名')}",
            f"当前分集：{episode}（文档目录：{EPISODE_DIR}/{episode}/）",
        ]
        for key, label in [
            ("logline", "一句话故事"),
            ("genre", "题材"), ("aspect_ratio", "画幅"), ("episode_count", "总集数"),
            ("target_seconds", "单集时长（秒）"), ("audience", "目标受众"),
            ("tone", "风格基调"), ("director_style", "导演风格"),
            ("director_notes", "导演要求"), ("notes", "额外要求"),
        ]:
            if b.get(key):
                lines.append(f"{label}：{b[key]}")
        return "\n".join(lines)

    def _manifest(self) -> dict:
        """项目清单 short-drama.json（官方规则读的就是它）；读不到返回空字典。"""
        try:
            data = json.loads((self.path / f"{META_STEM}.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _ensure_prompt_language_zh(self) -> bool:
        """把 short-drama.json 的图片/首帧与视频提示词语种同步为 zh-CN（旧项目自动纠正）。"""
        p = self.path / f"{META_STEM}.json"
        if not p.is_file():
            return False
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False
        if not isinstance(data, dict):
            return False
        changed = False
        fmt = data.get("format")
        if isinstance(fmt, dict):
            if fmt.get("prompt_language") != "zh-CN":
                fmt["prompt_language"] = "zh-CN"
                changed = True
        else:
            data["format"] = {"prompt_language": "zh-CN"}
            changed = True
        auth = data.get("creator_authority")
        prof = auth.get("production_profile") if isinstance(auth, dict) else None
        choices = prof.get("choices") if isinstance(prof, dict) else None
        if isinstance(choices, dict) and choices.get("video_prompt_language") != "zh-CN":
            choices["video_prompt_language"] = "zh-CN"
            changed = True
        if changed:
            try:
                p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            except OSError:
                return False
        return True

    def prompt_language(self, family: str = "image") -> str:
        """本阶段提示词正文统一用简体中文（zh-CN），并同步 manifest 让官方 checker 同口径。"""
        try:
            self._ensure_prompt_language_zh()
        except Exception as _exc:  # noqa: BLE001
            _warn_once("同步prompt_language中文", _exc)
        return "zh-CN"

    def memory_text(self, budget: int = 6000) -> str:
        """项目连载记忆（角色/关系/伏笔/时间线/风格锚/世界规则/待解悬念）。

        每个阶段都会读这份记忆；没有记忆文件或全空时返回空串，不占提示词预算。
        """
        try:
            from . import memory
            return memory.memory_text(self, budget)
        except Exception:  # noqa: BLE001
            return ""

    def context_for(self, stage: Stage, episode: str) -> str:
        chunks: List[Tuple[str, str]] = []
        for s in STAGES:
            if s.id not in stage.deps:
                continue
            text = self.read_doc(s, episode)
            if text.strip() and not is_skeleton_text(text):
                chunks.append((f"{EPISODE_DIR}/{episode}/{s.doc}", text))
        # 图片提示词只依赖视觉设定，但单靠视觉设定容易漏掉剧本里的戏用道具/临时场景；
        # 补充注入本集《剧本.md》供核对出场清单（不改 deps 拓扑）。
        if stage.id == "image-prompts":
            wstage = BY_ID.get("write")
            wtext = self.read_doc(wstage, episode) if wstage else ""
            if wtext.strip() and not is_skeleton_text(wtext):
                chunks.append((f"{EPISODE_DIR}/{episode}/剧本.md（核对本集出场人物/场景/道具用）", wtext))
        total = sum(len(t) for _, t in chunks) or 1
        budget = config.context_budget
        out = []
        for name, text in chunks:
            if total <= budget:
                out.append(f"### 上游文档：{name}\n{text}")
                continue
            share = max(2000, int(budget * len(text) / total))
            out.append(
                f"### 上游文档：{name}（已截断，原 {len(text)} 字）\n"
                f"{text[: int(share * 0.7)]}\n…（中略）…\n{text[-int(share * 0.3):]}"
            )
        # 节拍层：write 的副产物，必须让下游看见——分镜要按节拍号认领
        # （`- 认领节拍：B01-B03`），导演要按 intent/emotion 做锚点。
        # 看不到节拍号，SC-001/CL-* 就只能靠模型瞎猜编号。
        beats_file = self.ep_dir(episode) / "节拍.json"
        if beats_file.is_file():
            try:
                beats_text = beats_file.read_text(encoding="utf-8")
            except OSError:
                beats_text = ""
            if beats_text.strip():
                out.append(f"### 上游数据：{EPISODE_DIR}/{episode}/节拍.json\n{beats_text}")
        # 跨集视觉资产档案与全剧已确认设定图清单：保证外观跨集一致、能复用的不重画
        if stage.id in ("assets", "image-prompts", "storyboard"):
            try:
                from . import image_reuse as _reuse
                vctx = _reuse.visual_asset_context(self, episode)
                if vctx.strip():
                    out.append(vctx)
            except Exception as _exc:  # noqa: BLE001
                _warn_once("跨集视觉资产汇总注入", _exc)
        return "\n\n".join(out)


def _extract_json_object(raw: str) -> Optional[dict]:
    """从模型返回里抠出第一个 JSON 对象——容错，不猜。

    模型常在 JSON 外面包 ```json 围栏或加一句解释；抠不出就返回 None，
    由调用方降级（BT-004 继续报 warning），**绝不半解析半信**。
    """
    if not raw:
        return None
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    if fence:
        text = fence.group(1)
    start = text.find("{")
    if start < 0:
        return None
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                try:
                    obj = json.loads(text[start:i + 1])
                except ValueError:
                    return None
                return obj if isinstance(obj, dict) else None
    return None


def load_skill_for(stage: Stage):
    skill = skills.load(stage.skill)
    if skill is None:
        raise FileNotFoundError(
            f"技能 {stage.skill} 未安装。安装方式：\n"
            f"  npx skills add zenstory-ai/drama-skills -y -g\n"
            f"或把 DRAMA_SKILLS_HOME 指向已克隆的仓库 skills 目录。"
        )
    return skill


ID_RULES = {
    "write": "场景标题写成 `## EP{集号}-SC001 内|外|内外 · 地点 · 日/夜`。",
    "assets": "条目写成 `## <人物|造型|地点|道具> · <名称>`，跨镜不变的造型写 `- 连戏锁：LOCK-...`。",
    "storyboard": "每个镜头 `## SHOT-{EP}-001 · 标题`，按九列（镜号/时长/摄影角度/景别/画面内容/场景/声音/叙事目的）写成表格或字段，首帧可选 `### 首帧提示词` 段落；严格沿用导演定调.md 的风格与节奏。",
    "image-prompts": "每条 `## IMG-... · <名称>` + `- 参考：` + `### 可复制提示词`；可另加 `- 设定：`（如 `人物「沈默」`）、`- 基准图：IMG-...` 或 `- 沿用图片：<项目内图片路径>`（跨集直接沿用已有成图）。",
    "video-prompts": "每条以 `## MOTION-{EP}-001 · 标题` 开头，正文给可直接复制的视频提示词。",
    "develop": "分集地图按集列清阶段性结果与下集钩子。",
    "analyze": "给出改编价值判定与分集候选。",
    "breakdown": "按集长、镜长、对白密度、开场与集尾拆解对标剧。",
    "music": "先写 `## 音乐总纲`，再按 `## MUSIC-01 · <名称>` 顺次写全剧曲库条目（编号不带集号，覆盖主题曲/角色主题/情绪配乐/插曲/转场音乐）",
    "music-cue": "每条落位 `## CUE-{EP}-001 · <名称>` + 字段列表（镜头/时长/曲目/进出/强度/触发），"
                 "镜头区间按分镜顺序连续，曲目指向《配乐方案.md》已有的 MUSIC-* 编号。",
    "director": "至少写 `## 导演定调`（风格选择、七项视听决策、母题意象）与 `## 节奏规划`（分场情节/情感节奏与转折），再给 `## 剧本微调建议` 与 `## 分镜策略`；不要逐一写分镜表正文。",
    "review": "文首写 `- 范围：`、`- 结论：APPROVE|APPROVE_WITH_NOTES|PROVISIONAL|REVISE`、`- 复核方式：独立审稿 或 自检`；每条问题单 `## <Blocker|Major|Minor|Note> · REV-<编号> · <标题>`，逐行写 `- 位置：` `- 证据：` `- 影响：` `- 修改要求：` `- 规则：`；只指出问题，不直接改写原稿。",
}


_PENDING_NO_REF_RE = re.compile(
    r"^([ \t]*-[ \t]*输入参考图[ \t]*[：:][ \t]*)无[（(]待补参考图[^）)]*[）)][ \t]*$",
    re.MULTILINE,
)


def resolve_pending_refs_to_text2video(text: str) -> Tuple[str, int]:
    """分镜里纯 `无（待补参考图：…）` 的输入参考图声明改成 `无（文生视频）`。

    自动流水线没有实拍参考图可等：带着「待补参考图」进入视频提示词阶段，
    官方 checker 会判每条 MOTION「仍有待补参考图，不能生成最终视频提示词」。
    只改纯待补声明（已有真实 REF/PLAN 槽位的行不动）；返回 (新文本, 改动行数)。
    """
    if not text or "待补参考图" not in text:
        return text, 0
    return _PENDING_NO_REF_RE.subn(r"\1无（文生视频）", text)


def align_video_durations(text: str, storyboard_text: str) -> Tuple[str, bool]:
    """视频提示词每条 MOTION 的 `- 时长：` 对齐到对应 SHOT 的时长（分镜为准）。"""
    shot_dur: Dict[str, str] = {}
    for m in re.finditer(
        r"^##[ \t]+(SHOT-[A-Z0-9-]+)[^\n]*\n(.*?)(?=^##[ \t]|\Z)",
        storyboard_text or "", re.MULTILINE | re.DOTALL,
    ):
        dm = re.search(
            r"^[ \t]*-[ \t]*时长[ \t]*[：:][ \t]*(\d+(?:\.\d+)?)[ \t]*(?:s|秒)?",
            m.group(2), re.MULTILINE,
        )
        if dm:
            shot_dur[m.group(1)] = f"{float(dm.group(1)):g}s"
    if not shot_dur or not text:
        return text, False
    out: List[str] = []
    pos = 0
    changed = False
    for m in re.finditer(
        r"^##[ \t]+MOTION-[A-Z0-9-]+[^\n]*\n.*?(?=^##[ \t]|\Z)",
        text, re.MULTILINE | re.DOTALL,
    ):
        block = m.group(0)
        sm = re.search(r"^[ \t]*-[ \t]*分镜[ \t]*[：:][ \t]*(SHOT-[A-Z0-9-]+)", block, re.MULTILINE)
        want = shot_dur.get(sm.group(1)) if sm else None
        if not want:
            continue
        new_block, n = re.subn(
            r"^([ \t]*-[ \t]*时长[ \t]*[：:][ \t]*)\d+(?:\.\d+)?[ \t]*(?:s|秒)?",
            lambda mm: f"{mm.group(1)}{want}", block, count=1, flags=re.MULTILINE,
        )
        if n and new_block != block:
            out.append(text[pos:m.start()])
            out.append(new_block)
            pos = m.end()
            changed = True
    if not changed:
        return text, False
    out.append(text[pos:])
    return "".join(out), True


DURATION_TIERS = (5, 8, 10, 15, 20, 30)
_DURATION_LINE_RE = re.compile(
    r"^([ \t]*[-*+][ \t]*时长[ \t]*[：:][ \t]*)(\d+(?:\.\d+)?)\s*(?:s|秒)?([ \t]*)$",
    re.MULTILINE,
)


def fix_durations(text: str, target_seconds: Optional[float]) -> Tuple[str, bool]:
    """把 `- 时长：Xs` 的镜头时长修到合法档位并对齐单集目标（±10%）。

    模型经常写出 6s/9s/12s 这类档位外数值，或 8 个 5s 镜头合计 43s 对不上
    100s 目标。这里做确定性数值修复：先吸附到最近的合法档位，再逐镜上调/
    下调一档把合计拉进 [90%, 110%] 区间。只改时长数字，不动其它内容；
    返回 (新文本, 是否有改动)。无法对齐时仍保留已改成的合法档位。
    """
    matches = list(_DURATION_LINE_RE.finditer(text))
    if not matches:
        return text, False
    values = [float(m.group(2)) for m in matches]
    tiers = list(DURATION_TIERS)
    new = [min(tiers, key=lambda t: (abs(t - v), t)) for v in values]
    if target_seconds and target_seconds > 0:
        lo, hi = target_seconds * 0.9, target_seconds * 1.1
        total = sum(new)
        for _ in range(500):
            if total >= lo:
                break
            best = None
            for i, v in enumerate(new):
                idx = tiers.index(v)
                if idx + 1 < len(tiers):
                    nv = tiers[idx + 1]
                    if total + (nv - v) <= hi and (best is None or nv - v > best[0]):
                        best = (nv - v, i, nv)
            if best is None:
                break
            _, i, nv = best
            total += nv - new[i]
            new[i] = nv
        for _ in range(500):
            if total <= hi:
                break
            best = None
            for i, v in enumerate(new):
                idx = tiers.index(v)
                if idx - 1 >= 0:
                    nv = tiers[idx - 1]
                    if total - (v - nv) >= lo and (best is None or v - nv > best[0]):
                        best = (v - nv, i, nv)
            if best is None:
                break
            _, i, nv = best
            total -= new[i] - nv
            new[i] = nv
    if new == values:
        return text, False
    out = []
    pos = 0
    for m, nv in zip(matches, new):
        out.append(text[pos:m.start()])
        out.append(f"{m.group(1)}{nv:g}s{m.group(3)}")
        pos = m.end()
    out.append(text[pos:])
    return "".join(out), True


def hard_stage_rules(stage_id: str, target_seconds: Optional[float]) -> List[str]:
    """生成时写进「本次任务」的硬约束。

    brief 里虽然有目标时长字段，但埋在字段清单里模型经常忽略：分镜只写 8 个
    5s 镜头（43s）或写出 6s 的档位外时长，事后靠门禁拦。这里把硬性要求直接
    摆在任务清单里（提示词阶段另加完整性/引用块约束）。
    """
    rules: List[str] = []
    if target_seconds and target_seconds > 0:
        lo, hi = round(target_seconds * 0.9, 1), round(target_seconds * 1.1, 1)
        span = f"{lo:g}–{hi:g}s"
        if stage_id == "storyboard":
            rules += [
                f"单集时长硬约束：所有 `## SHOT-...` 的 `- 时长：` 合计必须在 {span}"
                f"（单集目标 {target_seconds:g}s）；单镜时长只能取 5/8/10/15/20/30 秒档位"
                "（禁止 6s 等档位外数值），按目标写足镜头数。",
                "场景覆盖：剧本里每个场景（EPxxx-SCxxx）都必须出现在某个镜头的 `- 来源：` 里；"
                "确实不拍的场景写入「未拍场次」并说明理由。",
            ]
        elif stage_id == "video-prompts":
            rules += [
                f"单集时长硬约束：每个 `## MOTION-...` 的 `- 时长：` 必须与对应 SHOT 完全相等且在各档位内，"
                f"全部条目合计对齐 {span}；每个 SHOT 都必须有对应的 MOTION 条目。",
            ]
    if stage_id == "music-cue":
        rules.append(
            "落位硬约束：每条 CUE 的 `- 时长：` 必须等于其 `- 镜头：` 区间内各 SHOT 时长之和；"
            "`曲目` 只能是《配乐方案.md》已有的 MUSIC-* 编号（静默条目写 `无`）；"
            "镜头区间必须真实存在于本集《分镜.md》且不与其它 CUE 重叠。"
        )
    if stage_id in ("storyboard", "video-prompts", "image-prompts"):
        rules.append(
            "完整性：写完整份文档再结束，不要写到一半停住；"
            "`### 可复制提示词`/`### 首帧提示词`/`### 尾帧提示词` 小节内只能放以 `>` 开头的引用行，"
            "不要加 `---` 分隔线或备注。"
        )
    return rules


def build_prompt(
    stage: Stage, skill, project: Project, episode: str, instruction: str
) -> Tuple[List[dict], dict]:
    """组提示词，同时把这套提示词的「构成」一起返回。

    为什么要返回统计：产出不对时，第一个要问的是「这一步到底喂了什么」——
    技能正文多少字、带了几份参考、上游产物几份、有没有被预算截断。
    这些数字不落进事件里，界面上就只能靠猜。
    """
    body = skill.body()
    refs, refs_dropped = skill.pick_references_with_report(
        budget=stage.refs_budget, prefer=stage.refs)
    system = body
    # 漫剧专用的补充技能跟着对应阶段一起进提示词（画风 / 资产卡 / 人物列 / 判分）。
    # 一个阶段只有一个主 skill，这些是第二份正文；加载不到就跳过，
    # 由 test_skill_contract 保证它们不会长期缺失。
    extra_loaded = []
    for extra_id in stage.extra_skills:
        extra = skills.load(extra_id)
        if extra is None:
            continue
        extra_loaded.append(extra_id)
        system += f"\n\n## 补充技能：{extra_id}\n{extra.body()}"
    refs_chars = 0
    refs_injected = 0
    if refs:
        listing = "\n".join(f"- {name}（{len(text)} 字）" for name, text in refs)
        system += f"\n\n## 本技能可用的参考资料\n{listing}"
        # 整份注入，不再按「前 3 个 × 7000 字符」截断。旧启发式有两个问题：
        # ① pick 阶段已按预算累计筛过，能走到这里的总和必然 ≤ 预算，截断是多余的；
        # ② 它让「列在参考资料清单里」与「真的进上下文」变成两件事——清单说有，
        #    模型实际只看到前 7000 字。装不下的在 pick 阶段就进了 refs_dropped。
        for name, text in refs:
            system += f"\n\n### 参考：{name}\n{text}"
            refs_chars += len(text)
            refs_injected += 1

    # 全剧配乐（music）不注入单集 context_for（避免把本集 节拍.json 当成全剧配乐依据），改由专属 music_ctx 注入。
    upstream = "" if stage.id == "music" else project.context_for(stage, episode)
    mem = project.memory_text()
    # 三个提示词阶段：把项目配置的「提示词正文语种」明确写给模型。
    # 不写这句，模型会跟着参考文档里的英文示例一路写英文（项目配置 zh-CN 也被无视）。
    prompt_lang = ""
    tvm = project.target_video_model() if stage.id == "video-prompts" else "generic"
    model_card_text = ""
    model_card_name = ""
    if stage.id == "video-prompts" and tvm != "generic":
        card_path = None
        sk_path = getattr(skill, "path", None)
        if sk_path is not None:
            cand = sk_path / "references" / f"{tvm}.md"
            if cand.is_file():
                card_path = cand
        if card_path is None:
            # FakeSkill / 外部技能对象没有 path 时走技能目录读取
            try:
                cand = skills.load(stage.skill).path / "references" / f"{tvm}.md"
                if cand.is_file():
                    card_path = cand
            except Exception:  # noqa: BLE001
                card_path = None
        if card_path is not None:
            try:
                model_card_text = card_path.read_text(encoding="utf-8", errors="replace")
                model_card_name = card_path.name
            except OSError:
                model_card_text = ""
    if model_card_text:
        system += (
            f"\n\n## 本剧指定目标视频模型：{tvm}（最高优先级）\n"
            f"本剧已锁定目标视频模型为 `{tvm}`。所有 MOTION / GROUP 条目的可复制提示词正文必须严格按下面这张模型卡的"
            "分段结构、素材标签、台词标记与参数上限书写；当模型卡与通用写法示例冲突时以本模型卡为准"
            "（但 `- 分镜编号`、`- 时长`、`生成方式` 等机读字段格式仍须符合 format-spec 门禁要求）。\n\n"
            f"{model_card_text}"
        )
    if stage.id in ("image-prompts", "storyboard", "video-prompts"):
        prompt_lang = project.prompt_language("video" if stage.id == "video-prompts" else "image")
        lang_note = (
            f"提示词语言（prompt_language）：{prompt_lang}（简体中文，语言硬约束）—— 本阶段 `### 可复制提示词`"
            "（分镜为 `### 首帧提示词` / `### 尾帧提示词`）正文里的画面、光影、材质、动作、运镜、声音与氛围描写"
            "必须直接用简体中文书写，不要整句或整段写英文，也不要先写英文再翻译。"
            "本条语言规则优先于上文技能规范、模型卡及参考文件里的英文示例与「默认 prompt_language: en / 用英文描写」要求："
            "英文示例只学习其信息结构与颗粒度，正文内容一律用中文重新表达，不要因为参考文件里的英文示例就改写成英文。"
            "仅机读编号与固定格式标签保留英文原样：如 SHOT-/MOTION-/REF-/PLAN- 编号、<d>、@Image1、<Picture 1>、<Subject 1>，"
            "以及模型卡规定的固定段落标签（integrated_multimodal_description、subject_definitions、summary、"
            "retention_analysis、detailed_description、overall_soundscape、non_diegetic_music）和固定枚举值"
            "（fully_preserved、partially_preserved、attribute_transfer、weak_reference、reference）；"
            "角色台词保留中文原话放进 <d>[Chinese] 台词</d>（使用该标签的格式），不要中英双语重复写两遍。"
        )
        if stage.id == "video-prompts" and tvm == "minimax-h3":
            lang_note += (
                "【MiniMax H3 专项】各固定英文段落标签后的画面、动作、运镜、环境声与主体描述全部用简体中文书写；"
                "角色台词逐字保留中文并放进 <d>[Chinese] 台词原文</d>（标签内只放语言标记与台词），前方在标签外写明说话人"
                "（含视觉设定提示词名称与固定编号 S1/S2）与中文语气语速；同框无台词正脸角色在描述里写明「嘴唇保持闭合，lips remain closed」；"
                "non_diegetic_music 无配乐时写 `non_diegetic_music: N/A`；非实拍画风要求可用中文写明「非真人实拍、非照片写实」。"
                "单次生成区间 4–15s、reference_image 最多 9 张：`- 时长：` 字段仍须等于 SHOT 时长（门禁硬校验），"
                "若上游 SHOT 超过 15s（20/30s 档），在正文末尾注明「该镜超过 H3 单段上限，送生前需按 ≤15s 拆镜或多段续接」。"
            )
    else:
        lang_note = ""
    # 原著分析读逐章提取（不是上游文档）：单独一块，统计也分开记
    extract, extract_stats = ("", {})
    if stage.id == "analyze":
        extract, extract_stats = project.extract_context()
    # 书级汇总（整本书只做一份）：原著分析与故事开发都读
    book_ctx, book_stats = ("", {})
    if stage.id in ("analyze", "develop"):
        book_ctx, book_stats = project.book_context()
    # 按本集 chapter_range 精准注入对应区间的逐章提取（develop / write 共用）
    ep_extract, ep_extract_stats = ("", {})
    if stage.id in ("develop", "write", "image-prompts"):
        ep_extract, ep_extract_stats = project.episode_extract_context(
            episode, budget=12000 if stage.id == "image-prompts" else 20000
        )

    # 故事开发：滚动窗口分集规划（generate 首次/修复建图、extend 补拆后向后延展、outline 只写本集）
    ROLLING_BATCH_CAP = 8
    map_ctx, map_stats = ("", {})
    map_need = False
    map_note = ""
    if stage.id == "develop":
        map_ctx, map_stats = project.map_context()
        from . import episode_map as _emap
        mst = _emap.status(project)
        try:
            planned = int((project.meta.get("brief") or {}).get("episode_count") or 0)
        except (TypeError, ValueError):
            planned = 0
        seqs = _emap.load_novel_seqs(project.path)
        items = mst.get("items") or []
        map_ep_ids = list(mst.get("episode_ids") or [])
        count = int(mst.get("episode_count") or 0)
        last_ep_id = map_ep_ids[-1] if map_ep_ids else ""
        last_end = max([it["end"] for it in items if it.get("end") is not None] or [0])
        done_seqs = sorted(_emap._done_seqs(project))
        max_done = max(done_seqs) if done_seqs else 0
        rem_plan = max(1, planned - count) if planned > 0 else ROLLING_BATCH_CAP
        batch_cap = max(1, min(ROLLING_BATCH_CAP, rem_plan))

        can_extend = planned <= 0 or count < planned
        has_new_source = (max_done > last_end) if seqs is not None else can_extend
        map_mode = "outline"
        if not mst.get("present") or not mst.get("valid"):
            map_mode = "generate"
        elif can_extend and has_new_source and (episode not in map_ep_ids or episode in (last_ep_id, "EP001")):
            map_mode = "extend"
        map_need = map_mode in ("generate", "extend")

        locked = _emap.locked_spans(project)
        lock_line = ""
        if locked:
            items_txt = "、".join(
                f"{k}=第{v[0]}-{v[1]}章" for k, v in sorted(locked.items())[:20]
            )
            lock_line = (
                f"【已锁定区间（已过门禁，禁止改动其 chapter_range，系统也会强制保留）：{items_txt}】"
            )
        sample = (
            '{"episode_id":"EP001","title":"本集标题","goal":"本集主角要促成的具体变化",'
            '"hook":"本集开场钩子","conflict":"对手筹码与反扑阻力","turn":"局势转折的可见动作",'
            '"climax":"本集高潮与阶段兑现/爽点","ending_hook":"集尾悬念",'
            '"handoff_state":"交接给下一集开场的现场事实","setup_payoff":["本集埋下或回收的伏笔编号与说明"],'
            '"locations":["本集场景"],"characters":["本集出场人物"],"chapter_range":"第1-5章"}'
        )
        schema_note = (
            "每行是一个合法 JSON 对象（不要数组、不要代码围栏、不要省略号、不要注释）；"
            "12 个键全部出现：字符串字段不得留空或写占位符（setup_payoff / locations / characters 为字符串数组）；"
            "hook 是本集开场钩子，climax 是本集高潮与爽点兑现，ending_hook 是集尾悬念，"
            "setup_payoff 写本集埋下或回收的伏笔编号/说明。"
        )
        tail_note = (
            "本集分集大纲正文（`分集大纲.md`）照常写，从一级标题开始，不要把上述 JSONL 当成正文内容；"
            "地图区块只供系统拆分。注意：地图**门禁通过后才写入正式文件**，若未过门禁旧地图保持不变。"
        )

        if map_mode in ("generate", "extend"):
            if seqs is not None:
                shown_done = "、".join(f"ch-{n}" for n in done_seqs[:80])
                more_done = f" 等（共 {len(done_seqs)} 章）" if len(done_seqs) > 80 else ""
                common_span_rule = (
                    f"`chapter_range` 格式如 \"第1章\" 或 \"第1-5章\"，必须在原著索引内（共 {len(seqs)} 章）且"
                    "**只能包含已拆解的章节**（系统逐章核验，混入未拆章节直接判门禁失败、拒绝落盘）；"
                    f"各集区间按集号递增、不重叠、尽量连续衔接，第一集从第 1 章起。"
                    f"剧情冲突、爽点与人物关系只能取自本批区间内的已拆逐章提取，严禁编造未读到的后续原文情节。"
                )
                if map_mode == "generate":
                    row_rule = (
                        f"本批最多输出 **{batch_cap} 行**（从 EP001 起连续递增）。"
                        f"**只规划当前已拆原文能支撑的集数**：现有已拆章节只够支撑 1 集就只输出 1 行 EP001；"
                        f"够支撑几集就输出几集（1–{batch_cap} 行均可），绝不为了凑全季 {planned or 'N'} 集而提前编后面集。"
                    )
                    span_extra = (
                        f"当前已拆解章号：{shown_done}{more_done}，最大已拆章号 ch-{max_done}。"
                        "请严格对照「本集原著区间素材 / 逐章提取」和上面的已拆章号，不要仅凭章节标题想象未拆章内容。"
                    )
                else:
                    min_rows = count
                    max_rows = count + batch_cap
                    row_rule = (
                        f"本次输出更新后的**完整地图前缀**：保留已有前 {count} 集（{map_ep_ids[0] if map_ep_ids else 'EP001'}–{last_ep_id}）"
                        f"的规划并向后延展覆盖新拆章节，总行数控制在 **{min_rows}–{max_rows} 行**（EP001–EP{max_rows:03d} 之间，集号连续递增、不得漏掉前 {count} 集）；"
                        f"新增集的 `chapter_range` 从第 {last_end + 1} 章起向后衔接，只能用到已拆最大章 ch-{max_done} 为止。"
                    )
                    span_extra = f"当前已拆章号：{shown_done}{more_done}。"
            else:
                n = min(max(1, planned or batch_cap), batch_cap)
                common_span_rule = "本项目没有导入原著，`chapter_range` 一律写空字符串 \"\"。"
                if map_mode == "generate":
                    row_rule = f"本次先规划前 {n} 集：输出正好 {n} 行（EP001 到 EP{n:03d}，集号连续递增）。"
                    span_extra = "（纯原创项目无原著区间约束，按简报与故事设定切分。）"
                else:
                    min_rows = count
                    max_rows = count + batch_cap
                    row_rule = (
                        f"本次输出完整地图前缀：保留已有前 {count} 集并向后延展，"
                        f"共输出 {min_rows}–{max_rows} 行（EP001 起连续递增，不得漏掉前 {count} 集）。"
                    )
                    span_extra = ""

            map_note_lines = []
            if mst.get("problems"):
                map_note_lines.append(
                    "【当前地图未通过门禁的原因（本次必须逐条修正）】\n- "
                    + "\n- ".join(str(p) for p in mst["problems"][:8])
                )
            if map_mode == "extend":
                map_note_lines.append(
                    f"【滚动延展分集地图】当前地图已规划 {count} 集（覆盖至第 {last_end} 章），"
                    f"现在已补拆到第 {max_done} 章，本次向后延展规划。已锁定区间不要改动。"
                )
            else:
                map_note_lines.append(
                    "【滚动分集规划：只定当前原文能支撑的前缀，不一次硬切全季】"
                    f"本项目简报全季计划 {planned or '若干'} 集。只拆了第 1 章就只给 EP001 定区间是完全正确的做法，"
                    "后续集等补拆原文后再延展地图。"
                )
            map_note_lines += [
                "【分集地图区块（本次必须输出）】",
                f"请在 `分集大纲.md` 正文末尾空一行后，按 {_emap.BEGIN} 与 {_emap.END} 标记输出地图区块。",
                row_rule,
                schema_note,
                "`chapter_range` 规则：" + common_span_rule + span_extra,
                f"格式示范（正式输出时 BEGIN/END 之间只放真实 JSON 行，不要放本说明文字）：\n{_emap.BEGIN}\n{sample}\n{_emap.END}",
                lock_line,
                tail_note,
            ]
            map_note = "\n".join(x for x in map_note_lines if x)
        else:
            cur_item = next((it for it in items if it.get("episode_id") == episode), None)
            range_line = ""
            if cur_item and cur_item.get("start") is not None:
                range_line = (
                    f"本集（{episode}）在地图中的原著区间是 {cur_item.get('chapter_range') or ''}"
                    f"（ch-{cur_item['start']}–ch-{cur_item['end']}），本集大纲严格覆盖这个区间，"
                    f"不提前写第 {int(cur_item['end']) + 1} 章之后的事件。"
                )
            map_note = "\n".join(x for x in [
                "【分集地图已存在且有效（滚动地图）】",
                "本次只写本集（" + episode + "）的分集大纲，读上面的当前分集地图、原著书级汇总与本集区间逐章提取；"
                "不要重新规划全部集数，也不要输出 <<<EPISODE_MAP_JSONL>>> 区块。",
                range_line,
                lock_line,
            ] if x)

    music_note = ""
    music_ctx = ""
    if stage.id == "video-prompts":
        from . import music_prompts as _music
        music_note = _music.vp_no_music_note()
    elif stage.id == "music":
        from . import music_prompts as _music
        music_note = _music.book_prompt_note()
        music_ctx = _music.context_for(project, episode)
    cue_note = ""
    cue_ctx = ""
    if stage.id == "music-cue":
        from . import music_cue as _cue
        cue_note = _cue.plan_note()
        cue_ctx = _cue.context_for(project, episode)

    bench_ctx, bench_stats, bench_note = "", {}, ""
    if stage.id == "breakdown":
        bench_ctx, bench_stats = project.benchmark_context()
        if bench_ctx:
            bench_note = (
                "上面「对标素材」区块是从项目对标目录读取的真实字幕/文本素材。"
                "请基于这些素材实测拆解；未从视频画面直接测量的指标（如镜头时长精确值），"
                "素材里没给就明确标为估算或待确认，不得编造与素材矛盾的数字。"
            )
        else:
            bench_note = (
                "项目「输入/对标/」或「对标/」目录下没有可注入的对标文本/字幕素材。"
                "只能依据本次任务里用户明确提供的对标信息作答；若用户也没提供，"
                "请写明需要补充哪些对标素材并给出拆解框架，严禁编造具体剧集的集长、镜长、对白密度等数据。"
            )

    asset_rule_note = ""
    if stage.id == "assets":
        asset_rule_note = "\n".join([
            "【跨集视觉设定一致性硬规则】",
            "1. 对照上方「其他剧集已建档的视觉设定」：已出场过的人物/造型/地点/道具若核心外观未变，"
            "必须**沿用原有名称、固定外观特征短语与连戏锁 LOCK 及锁定词原词**，不得另起名字或改动核心长相服装；"
            "`- 外观特征：` 仍写完整固定特征（不要只写「同前」），变化写进 `- 本集状态：`。",
            "2. 确实发生跨场持续的换装、重伤造型、场景改造时才新建 `造型` 或新状态条目，并在 `- 本集状态：` 写清相对旧状态的变化原因。",
            "3. 若某设定已有上方「全剧已确认设定图清单」里的成图，外观按那张图对应设定保持一致；不要为同造型换一套描述。",
        ])
    elif stage.id == "image-prompts":
        asset_rule_note = "\n".join([
            "【跨集复用与自动配参考图硬规则（官方格式门禁兼容写法）】",
            "1. 先对照上方「全剧已确认设定图清单」和本集剧本/视觉设定盘点："
            "**外观未变且已有成图的角色/场景/道具，不要重复创作新设定图重画**。"
            "若需要在《图片提示词.md》为本集保留该条目，写 `- 沿用图片：<清单里的已确认图片路径>`（或 `- 沿用：原IMG编号`），"
            "同时 `- 参考：无（跨集沿用既有成图）`、照常写 `### 可复制提示词`（系统会自动把已有成图绑定到本条，批量出图与一键补缺图自动跳过、零出图成本）。",
            "2. **只有新角色、新场景、新道具，或明确换装/战损/天气改造等状态变化**才写新的需出图条目。"
            "新条目建议加一行 `- 设定：人物「名称」`（或 `造型「名称」` / `地点「名称」` / `道具「名称」`）对应《视觉设定.md》条目，"
            "出图时系统会自动给同人物其它镜头挂上这张设定图。",
            "3. 换装/状态变体图若要锁定本体长相，加一行 `- 基准图：原角色板IMG编号`（系统会自动垫本体已确认角色图走图生图）。"
            "`- 参考：` 字段本身只写 `无` / `无（…）` 或严格 `REF-...` 语法，不要把 IMG 编号直接写进 `- 参考：`（会被官方门禁拒绝）。",
            "4. 条目齐全：对照本集剧本与《视觉设定.md》，为本集**所有主要出场人物、主要地点场景、关键戏用道具**及必要的新状态覆盖设定图或沿用条目（不少于门禁最低条数）。",
        ])
    elif stage.id == "storyboard":
        asset_rule_note = (
            "【首帧自动配参考图联动】`- 出场设定：` 里的名称必须与《视觉设定.md》逐字一致（含 `人物「…」`/`造型「…」`/`地点「…」`/`道具「…」`），"
            "系统出首帧时会自动按出场设定去全剧已确认设定图库匹配角色/场景/道具参考图。"
            "`- 图片提示词项：` 只填**本集**《图片提示词.md》里真实存在的 IMG 编号（跨集已有成图可在本集写 `- 沿用图片` 条目承接，或在出场设定里保持同名即可自动关联）。"
        )
    parts = [
        "## 项目简报",
        project.brief_text(episode),
        "",
        mem,
        upstream,
        ep_extract,
        book_ctx,
        extract,
        bench_ctx,
        music_ctx,
        cue_ctx,
        map_ctx,
        "",
        "## 本次任务",
        f"阶段：{stage.name}",
        f"产出文件：{project.doc_rel(stage, episode)}",
        f"编号约定：{ID_RULES.get(stage.id, '')}",
        lang_note,
        stage.hint and f"要点：{stage.hint}",
        *hard_stage_rules(stage.id, project.target_seconds()),
        asset_rule_note,
        instruction.strip() or "按技能说明完成本阶段。",
        bench_note,
        map_note,
        music_note,
        cue_note,
        "",
        f"只输出 {stage.doc} 的完整 Markdown 正文，从一级标题开始。",
        "不要写前言、解释、结语，不要包代码围栏，不要输出文件写入命令。",
    ]
    user = "\n".join(p for p in parts if p)
    stats = {
        "skill": stage.skill,
        "skill_chars": len(body),
        "extra_skills": extra_loaded,
        "refs_count": len(refs),
        # 被预算挤掉的参考文件：不报出来，「为什么这次没按规则写」就永远查不到
        "refs_dropped": refs_dropped,
        "refs_injected": refs_injected,
        "refs_chars": refs_chars,
        "upstream_count": upstream.count("### 上游文档："),
        "upstream_chars": len(upstream),
        "upstream_budget": config.context_budget,
        "memory_chars": len(mem),
        "stage_refs": list(stage.refs),
        **({"prompt_language": prompt_lang} if prompt_lang else {}),
        **({"target_video_model": tvm, "model_card": model_card_name} if stage.id == "video-prompts" else {}),
        **extract_stats,
        **book_stats,
        **ep_extract_stats,
        **bench_stats,
        **map_stats,
        **({"map_required": True} if map_need else {}),
        "prompt_chars": len(system) + len(user),
    }
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ], stats


def build_messages(stage: Stage, skill, project: Project, episode: str, instruction: str) -> List[dict]:
    """只要提示词时用这个（保持旧调用点不变）。"""
    messages, _ = build_prompt(stage, skill, project, episode, instruction)
    return messages
