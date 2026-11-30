"""运行配置：全部走环境变量，不落盘任何密钥。"""

import os
import pathlib


def _expand(value: str) -> str:
    return os.path.expanduser(os.path.expandvars(value))


class Config:
    def __init__(self) -> None:
        # 项目数据根目录（每个项目一个子目录，内含中文五件套）
        self.data_root = pathlib.Path(
            _expand(os.getenv("DRAMA_DATA_ROOT", "~/.cdzl-drama/projects"))
        )
        # drama-skills 安装位置：可以是仓库根，也可以是 ~/.claude/skills
        self.skills_home = pathlib.Path(
            _expand(os.getenv("DRAMA_SKILLS_HOME", "~/.claude/skills"))
        )
        # 兼容两种布局：<home>/skills/<name>/SKILL.md 与 <home>/<name>/SKILL.md
        self.llm_base_url = os.getenv("DRAMA_LLM_BASE_URL", "http://127.0.0.1:11434/v1")
        self.llm_api_key = os.getenv("DRAMA_LLM_API_KEY", "")
        self.llm_model = os.getenv("DRAMA_LLM_MODEL", "qwen3:14b")
        self.llm_timeout = int(os.getenv("DRAMA_LLM_TIMEOUT", "600"))
        self.llm_temperature = float(os.getenv("DRAMA_LLM_TEMPERATURE", "0.7"))
        self.host = os.getenv("DRAMA_HOST", "127.0.0.1")
        self.port = int(os.getenv("DRAMA_PORT", "8790"))
        # 上游文档注入预算（字符），超出后头尾截断
        self.context_budget = int(os.getenv("DRAMA_CONTEXT_BUDGET", "60000"))
        # 可选：外部门禁脚本（例如 drama-skills 的 creator_markdown_check.py）
        self.gate_command = os.getenv("DRAMA_GATE_CMD", "").strip()

        # ---------- 进度看板（只读扫描） ----------
        # 成片正文在 .188 的 ComfyUI output 下，.88 到 .188 之间有 ssh 隧道
        # （cdzl-comfy-tunnel），所以不另起文件服务，直接走 ComfyUI 的 /view。
        # 兼容看板时期的旧变量名 DASH_*，免得部署时漏改变量导致视频静默消失。
        self.comfy_url = (
            os.getenv("DRAMA_COMFY_URL") or os.getenv("DASH_COMFY_URL") or "http://127.0.0.1:8188"
        ).rstrip("/")
        self.video_subdir_prefix = (
            os.getenv("DRAMA_VIDEO_SUBDIR") or os.getenv("DASH_VIDEO_SUBDIR_PREFIX") or "drama"
        ).strip("/")
        # 页面上的「复核」会调官方 checker（只读，但会建官方锁文件）
        self.allow_recheck = os.getenv("DRAMA_ALLOW_RECHECK", "1") != "0"
        # SSE 心跳间隔（秒）：必须显著小于链路上最短的 proxy_read_timeout，
        # 云端 47 是 15s，所以默认取 5s 留 3 倍余量。
        self.sse_heartbeat = float(os.getenv("DRAMA_SSE_HEARTBEAT", "5"))

    def ensure(self) -> None:
        self.data_root.mkdir(parents=True, exist_ok=True)

    def describe(self) -> dict:
        return {
            "data_root": str(self.data_root),
            "skills_home": str(self.skills_home),
            "llm_base_url": self.llm_base_url,
            "llm_model": self.llm_model,
            "llm_key_set": bool(self.llm_api_key),
            "gate_command": self.gate_command or None,
        }


config = Config()
