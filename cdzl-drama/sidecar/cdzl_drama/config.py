"""运行配置：环境变量为基线，LLM 部分可被运行时覆盖（授权下发时写入）。"""

import json
import os
import pathlib
import threading


def _expand(value: str) -> str:
    return os.path.expanduser(os.path.expandvars(value))


class Config:
    """配置对象。

    LLM 相关字段支持两种来源，优先级从低到高：
      1. 环境变量（启动时读，systemd EnvironmentFile）
      2. 运行时覆盖文件（DRAMA_LLM_RUNTIME_FILE 指向的 JSON）

    运行时覆盖用于「超导智联模型网关下发授权」：下发动作写入 JSON 文件后
    调 /api/llm/config/reload 生效，无需重启服务。
    """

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
        # 单次生成的输出上限。外部 API 不设上限会一直生成到自然结束，
        # 纯 CPU 上 qwen3:14b 能跑 5 分钟以上，且费用不可控。
        self.llm_max_tokens = int(os.getenv("DRAMA_LLM_MAX_TOKENS", "2048"))
        # provider: local | openai | anthropic | gateway
        #   local    —— 兼容 OpenAI 协议的自建推理服务（ollama / vllm / llama.cpp）
        #   openai   —— OpenAI 官方或任何 OpenAI 兼容的外部 API
        #   anthropic—— Anthropic Messages API（Claude）
        #   gateway  —— 超导智联模型网关（OpenAI 兼容 + Bearer 令牌）
        self.llm_provider = os.getenv("DRAMA_LLM_PROVIDER", "local")
        # 运行时覆盖文件（授权下发写入）
        self.runtime_file = pathlib.Path(
            _expand(os.getenv("DRAMA_LLM_RUNTIME_FILE", ""))
        ) if os.getenv("DRAMA_LLM_RUNTIME_FILE") else None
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
        # 思考型模型（qwen3 等）把思考过程放在 reasoning 字段，content 可能为空。
        # 开启后：若 content 为空则回退用 reasoning 拼出正文。
        self.llm_fallback_reasoning = os.getenv("DRAMA_LLM_FALLBACK_REASONING", "1") != "0"

        self._lock = threading.RLock()
        # 记录运行时覆盖前后的差异来源，便于 /api/health 展示
        self.llm_source = "env"
        self._load_runtime()

    # ---------- 运行时覆盖 ----------

    def _load_runtime(self) -> None:
        """从运行时覆盖文件加载 LLM 配置。文件不存在则保持环境变量值。"""
        if not self.runtime_file:
            return
        try:
            if not self.runtime_file.exists():
                return
            data = json.loads(self.runtime_file.read_text(encoding="utf-8"))
        except Exception:
            # 覆盖文件损坏时保持原配置，不让服务起不来
            return
        if not isinstance(data, dict):
            return
        with self._lock:
            for key in ("llm_base_url", "llm_api_key", "llm_model", "llm_provider"):
                val = data.get(key)
                if isinstance(val, str) and val.strip():
                    setattr(self, key, val.strip())
            if isinstance(data.get("llm_timeout"), (int, float)):
                self.llm_timeout = int(data["llm_timeout"])
            if isinstance(data.get("llm_temperature"), (int, float)):
                self.llm_temperature = float(data["llm_temperature"])
            if isinstance(data.get("llm_max_tokens"), (int, float)):
                self.llm_max_tokens = int(data["llm_max_tokens"])
            self.llm_source = "runtime"

    def apply_runtime(self, payload: dict) -> dict:
        """应用运行时配置并落盘。返回落盘后的配置摘要（不含密钥明文）。"""
        with self._lock:
            for key in ("llm_base_url", "llm_api_key", "llm_model", "llm_provider"):
                val = payload.get(key)
                if isinstance(val, str) and val.strip():
                    setattr(self, key, val.strip())
            if isinstance(payload.get("llm_timeout"), (int, float)):
                self.llm_timeout = int(payload["llm_timeout"])
            if isinstance(payload.get("llm_temperature"), (int, float)):
                self.llm_temperature = float(payload["llm_temperature"])
            if isinstance(payload.get("llm_max_tokens"), (int, float)):
                self.llm_max_tokens = int(payload["llm_max_tokens"])
            self.llm_source = "runtime"

            if self.runtime_file:
                self.runtime_file.parent.mkdir(parents=True, exist_ok=True)
                # 原子写：先写临时文件再 rename，避免读到半截 JSON
                tmp = self.runtime_file.with_suffix(self.runtime_file.suffix + ".tmp")
                tmp.write_text(
                    json.dumps(
                        {
                            "llm_base_url": self.llm_base_url,
                            "llm_api_key": self.llm_api_key,
                            "llm_model": self.llm_model,
                            "llm_provider": self.llm_provider,
                            "llm_timeout": self.llm_timeout,
                            "llm_temperature": self.llm_temperature,
                            "llm_max_tokens": self.llm_max_tokens,
                            "updated_at": _now(),
                        },
                        ensure_ascii=False,
                        indent=2,
                    ),
                    encoding="utf-8",
                )
                tmp.replace(self.runtime_file)
                # 覆盖文件权限收紧，密钥不应对同机其他用户可读
                try:
                    self.runtime_file.chmod(0o600)
                except OSError:
                    pass
            return self.describe()

    def reset_runtime(self) -> dict:
        """清除运行时覆盖，回到环境变量基线。"""
        with self._lock:
            self.llm_base_url = os.getenv("DRAMA_LLM_BASE_URL", "http://127.0.0.1:11434/v1")
            self.llm_api_key = os.getenv("DRAMA_LLM_API_KEY", "")
            self.llm_model = os.getenv("DRAMA_LLM_MODEL", "qwen3:14b")
            self.llm_timeout = int(os.getenv("DRAMA_LLM_TIMEOUT", "600"))
            self.llm_temperature = float(os.getenv("DRAMA_LLM_TEMPERATURE", "0.7"))
            self.llm_max_tokens = int(os.getenv("DRAMA_LLM_MAX_TOKENS", "2048"))
            self.llm_provider = os.getenv("DRAMA_LLM_PROVIDER", "local")
            self.llm_source = "env"
            if self.runtime_file and self.runtime_file.exists():
                try:
                    self.runtime_file.unlink()
                except OSError:
                    pass
            return self.describe()

    def ensure(self) -> None:
        self.data_root.mkdir(parents=True, exist_ok=True)

    def describe(self) -> dict:
        return {
            "data_root": str(self.data_root),
            "skills_home": str(self.skills_home),
            "llm_base_url": self.llm_base_url,
            "llm_model": self.llm_model,
            "llm_provider": self.llm_provider,
            "llm_key_set": bool(self.llm_api_key),
            "llm_source": self.llm_source,
            "llm_timeout": self.llm_timeout,
            "llm_temperature": self.llm_temperature,
            "llm_max_tokens": self.llm_max_tokens,
            "runtime_file": str(self.runtime_file) if self.runtime_file else None,
            "gate_command": self.gate_command or None,
        }


def _now() -> str:
    import datetime

    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


config = Config()
