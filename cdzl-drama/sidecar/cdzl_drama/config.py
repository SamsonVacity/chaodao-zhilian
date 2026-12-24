"""运行配置：环境变量为基线，LLM 部分可被运行时覆盖（授权下发时写入）。"""

import json
import os
import pathlib
import re
import threading


def _expand(value: str) -> str:
    return os.path.expanduser(os.path.expandvars(value))


_UNSET = object()


def _opt_int(value) -> "int | None":
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _opt_float(value) -> float:
    try:
        f = float(value)
        return f if f >= 0 else 0.0
    except (TypeError, ValueError):
        return 0.0


# 模型配置项对应的环境变量名
_LLM_ENV_NAMES = {
    "llm_base_url": "DRAMA_LLM_BASE_URL",
    "llm_api_key": "DRAMA_LLM_API_KEY",
    "llm_model": "DRAMA_LLM_MODEL",
    "llm_provider": "DRAMA_LLM_PROVIDER",
    "llm_max_tokens": "DRAMA_LLM_MAX_TOKENS",
    "llm_timeout": "DRAMA_LLM_TIMEOUT",
    "llm_temperature": "DRAMA_LLM_TEMPERATURE",
    "llm_reasoning_effort": "DRAMA_LLM_REASONING_EFFORT",
}


def _env_llm_keys() -> set:
    """环境变量里真正设置了值的模型配置项（空串不算设置）。"""
    return {k for k, name in _LLM_ENV_NAMES.items() if os.getenv(name, "").strip()}


def _stage_id(stage) -> str:
    """Stage 对象 / 阶段 id / None 都能吃。"""
    if stage is None:
        return ""
    if isinstance(stage, str):
        return stage.strip()
    return str(getattr(stage, "id", "") or "")


def _parse_stage_map(raw) -> dict:
    """环境变量里的阶段覆盖：JSON 优先，退化为 "write=8192,develop=4096"。

    退化写法是给 systemd EnvironmentFile 手改用的 —— 在那里面塞带引号的
    JSON 很容易被 shell 吃掉引号，写 k=v 更不容易出错。
    """
    if raw is None:
        return {}
    if isinstance(raw, dict):
        return raw
    if not isinstance(raw, str) or not raw.strip():
        return {}
    text = raw.strip()
    if text.startswith("{"):
        try:
            data = json.loads(text)
            return data if isinstance(data, dict) else {}
        except json.JSONDecodeError:
            return {}
    out = {}
    for pair in text.split(","):
        if "=" not in pair:
            continue
        k, v = pair.split("=", 1)
        if k.strip() and v.strip():
            out[k.strip()] = v.strip()
    return out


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
        # drama-skills 安装位置。默认用仓库自带的 cdzl-drama/skills/——
        # 上游12个 short-drama* 技能 + 本项目自建的 short-drama-director 与增强
        # references，已随代码入库。不再默认指向 ~/.claude/skills（本机不存在）
        # 或临时解压目录（会被清理）：那两种都可能让流水线找不到 SKILL.md。
        repo_skills = pathlib.Path(__file__).resolve().parent.parent.parent / "skills"
        self.skills_home = pathlib.Path(
            _expand(os.getenv("DRAMA_SKILLS_HOME", str(repo_skills)))
        )
        # 兼容两种布局：<home>/skills/<name>/SKILL.md 与 <home>/<name>/SKILL.md
        # 未配置时留空：不再假装存在本地 Ollama；llm_configured=False → 前端显示「未接入模型」。
        self.llm_base_url = os.getenv("DRAMA_LLM_BASE_URL", "").strip()
        self.llm_api_key = os.getenv("DRAMA_LLM_API_KEY", "").strip()
        self.llm_model = os.getenv("DRAMA_LLM_MODEL", "").strip()
        self.llm_timeout = int(os.getenv("DRAMA_LLM_TIMEOUT", "600"))
        self.llm_temperature = float(os.getenv("DRAMA_LLM_TEMPERATURE", "0.7"))
        # 单次生成的输出上限。外部 API 不设上限会一直生成到自然结束，
        # 纯 CPU 上 qwen3:14b 能跑 5 分钟以上，且费用不可控。
        self.llm_max_tokens = int(os.getenv("DRAMA_LLM_MAX_TOKENS", "2048"))
        # ---------- 阶段级覆盖 ----------
        # 「哪个阶段用哪个模型、输出上限多少」与全局默认解耦：
        #   剧本一集要 3000～8000 字，全局 2048 会被截在中间；
        #   分析/提示词是结构化产出，4096 足够，给多了只会灌水。
        # 优先级：运行时覆盖文件 > 环境变量 > 阶段自带建议 > 全局默认。
        # 环境变量写 JSON：DRAMA_LLM_STAGE_MODELS={"write":"qwen3:32b"}
        #                 DRAMA_LLM_STAGE_MAX_TOKENS={"write":8192}
        self.llm_stage_models: dict = {}
        self.llm_stage_max_tokens: dict = {}
        # 硬上限：>0 时对最终生效值做 min()，防手抖写出 200000 把费用跑飞
        self.llm_max_tokens_cap = int(os.getenv("DRAMA_LLM_MAX_TOKENS_CAP", "0"))
        # provider: local | openai | anthropic | gateway
        #   local    —— 兼容 OpenAI 协议的自建推理服务（ollama / vllm / llama.cpp）
        #   openai   —— OpenAI 官方或任何 OpenAI 兼容的外部 API
        #   anthropic—— Anthropic Messages API（Claude）
        #   gateway  —— 超导智联模型网关（OpenAI 兼容 + Bearer 令牌）
        self.llm_provider = (os.getenv("DRAMA_LLM_PROVIDER", "openai").strip() or "openai")
        # 思考型模型的思考强度：none | low | high | xhigh；留空 = 不传，走上游默认。
        # Qwen4 这类模型默认 high，思考会吃光 4096 的输出上限，正文还没开始写就
        # finish_reason=length，拆解/分析的自检必挂 —— 所以允许显式压到 none/low。
        self.llm_reasoning_effort = os.getenv("DRAMA_LLM_REASONING_EFFORT", "").strip().lower()
        # 运行时覆盖文件（授权下发写入）
        self.runtime_file = pathlib.Path(
            _expand(os.getenv("DRAMA_LLM_RUNTIME_FILE", ""))
        ) if os.getenv("DRAMA_LLM_RUNTIME_FILE") else None
        self.host = os.getenv("DRAMA_HOST", "127.0.0.1")
        self.port = int(os.getenv("DRAMA_PORT", "8790"))
        # 上游文档注入预算（字符），超出后头尾截断
        self.context_budget = int(os.getenv("DRAMA_CONTEXT_BUDGET", "60000"))
        # 原著分析读逐章提取的预算（字符）。超出后沿全书均匀取样，首尾必取
        self.extract_budget = int(os.getenv("DRAMA_EXTRACT_BUDGET", "60000"))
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
        # 账号目录契约之前的成片躺在共享旧目录里。旧目录不分账号，任何登录用户
        # 都可能读到别人的旧片，所以默认绝不回退；只有显式列出的账号（管理员的
        # 历史资产）才允许在本人目录 404 之后只读回退一次。
        self.legacy_video_owners = {
            owner.strip()
            for owner in os.getenv("DRAMA_LEGACY_VIDEO_OWNERS", "").split(",")
            if owner.strip()
        }
        # 页面上的「复核」会调官方 checker（只读，但会建官方锁文件）
        self.allow_recheck = os.getenv("DRAMA_ALLOW_RECHECK", "1") != "0"
        # PlotPilot 写好的小说（本机 8005，无需鉴权）。工坊「原著」页从这里拉章节目录与正文，
        # 拉不到不影响其它功能，所以解析失败也只表现为导入按钮报错。
        self.plotpilot_url = (
            os.getenv("DRAMA_PLOTPILOT_URL") or "http://127.0.0.1:8005/api/v1"
        ).rstrip("/")
        # SSE 心跳间隔（秒）：必须显著小于链路上最短的 proxy_read_timeout，
        # 云端 47 是 15s，所以默认取 5s 留 3 倍余量。
        self.sse_heartbeat = float(os.getenv("DRAMA_SSE_HEARTBEAT", "5"))
        # 思考型模型（qwen3 等）把思考过程放在 reasoning 字段，content 可能为空。
        # 开启后：若 content 为空则回退用 reasoning 拼出正文。
        self.llm_fallback_reasoning = os.getenv("DRAMA_LLM_FALLBACK_REASONING", "1") != "0"

        # ---------- 图片生成（阶段配图，只做文生图） ----------
        # 默认沿用上面 LLM 的网关地址与密钥；图片模型单独命名（网关里 type=image 的模型）。
        # 没配置图片模型时不出图，界面显示「未配置图片模型」，不假装能用。
        self.image_model = os.getenv("DRAMA_IMAGE_MODEL", "").strip()
        self.image_base_url = os.getenv("DRAMA_IMAGE_BASE_URL", "").strip()
        self.image_api_key = os.getenv("DRAMA_IMAGE_API_KEY", "").strip()
        # 四槽位令牌绑定元信息（本地/云端 × 文本/图片各绑了哪个 token_id、model），
        # 只存 token_id / 名称 / 模型名等非密钥信息，密钥仍在上方各 api_key 字段里。
        self.model_bindings: dict = {}
        self.image_size = os.getenv("DRAMA_IMAGE_SIZE", "1024x1024").strip() or "1024x1024"
        self.image_seed = _opt_int(os.getenv("DRAMA_IMAGE_SEED", ""))
        self.image_style_suffix = os.getenv("DRAMA_IMAGE_STYLE_SUFFIX", "").strip()

        # ---------- 云端强模型质量升级（默认关闭，不自动切） ----------
        # cloud_allow=False：即便本地反复失败，也只给升级建议、绝不发云端请求；
        # cloud_mode='ask'（默认）：允许升级后也要用户在界面上确认才发；'auto'：4 个硬信号触发自动切。
        self.cloud_allow = os.getenv("DRAMA_CLOUD_ALLOW", "0") == "1"
        cm = (os.getenv("DRAMA_CLOUD_MODE", "ask") or "ask").strip().lower()
        self.cloud_mode = cm if cm in ("ask", "auto") else "ask"
        self.cloud_model = os.getenv("DRAMA_CLOUD_MODEL", "").strip()
        # 缺省沿用文本网关（所有请求仍走网关单一出口），可单独指定其它 OpenAI 兼容地址
        self.cloud_base_url = os.getenv("DRAMA_CLOUD_BASE_URL", "").strip()
        self.cloud_api_key = os.getenv("DRAMA_CLOUD_API_KEY", "").strip()

        # ---------- 传输层备用渠道（只在超时/连接失败/5xx 降级，内容质量问题不切） ----------
        self.llm_backup_base_url = os.getenv("DRAMA_LLM_BACKUP_BASE_URL", "").strip()
        self.llm_backup_api_key = os.getenv("DRAMA_LLM_BACKUP_API_KEY", "").strip()
        self.llm_backup_model = os.getenv("DRAMA_LLM_BACKUP_MODEL", "").strip()
        self.llm_failover = os.getenv("DRAMA_LLM_FAILOVER", "1") != "0"
        # 周报估算单价（元 / 百万 tokens）：默认 0 表示未填单价，报表返回 est_cost=None 不虚报 ¥0
        self.cloud_price_in = _opt_float(os.getenv("DRAMA_CLOUD_PRICE_IN", "0"))
        self.cloud_price_out = _opt_float(os.getenv("DRAMA_CLOUD_PRICE_OUT", "0"))

        self._lock = threading.RLock()
        # 记录运行时覆盖前后的差异来源，便于 /api/health 展示
        self.llm_source = "env"
        # 环境变量里真正设置了值的模型配置项。没设置的那些，生效的就是代码默认值 ——
        # 以前一律报成「环境变量」，其实服务器上可能一项都没配，排查时会被误导。
        self.llm_env_keys = _env_llm_keys()
        self._apply_stage_overrides(
            {
                "llm_stage_models": os.getenv("DRAMA_LLM_STAGE_MODELS", ""),
                "llm_stage_max_tokens": os.getenv("DRAMA_LLM_STAGE_MAX_TOKENS", ""),
            },
            from_env=True,
        )
        self._load_runtime()

    # ---------- 阶段级覆盖 ----------

    def _apply_stage_overrides(self, data: dict, from_env: bool = False) -> None:
        """把 {阶段id: 值} 形式的覆盖并进内存。

        环境变量那一路是字符串（JSON，或者手写 "write=8192,develop=4096"），
        运行时文件那一路已经是对象；两种入口在这里统一成 dict。
        解析失败一律忽略而不是抛异常：配置写错不该让服务起不来。
        """
        for key, target, cast in (
            ("llm_stage_models", self.llm_stage_models, "str"),
            ("llm_stage_max_tokens", self.llm_stage_max_tokens, "int"),
        ):
            raw = data.get(key)
            parsed = _parse_stage_map(raw) if from_env else raw
            if not isinstance(parsed, dict):
                continue
            for stage_id, val in parsed.items():
                if not isinstance(stage_id, str) or not stage_id.strip():
                    continue
                if cast == "str":
                    if isinstance(val, str) and val.strip():
                        target[stage_id.strip()] = val.strip()
                else:
                    try:
                        num = int(float(val))
                    except (TypeError, ValueError):
                        continue
                    if num > 0:
                        target[stage_id.strip()] = num

    def model_for(self, stage=None) -> str:
        """这一阶段该用哪个模型。stage 可以是 Stage 对象，也可以是阶段 id。"""
        sid = _stage_id(stage)
        if sid and sid in self.llm_stage_models:
            return self.llm_stage_models[sid]
        own = getattr(stage, "model", None)
        return own or self.llm_model

    def max_tokens_for(self, stage=None) -> int:
        """这一阶段的输出上限，按「覆盖 > 阶段建议 > 全局」取值，再过硬上限。"""
        sid = _stage_id(stage)
        if sid and sid in self.llm_stage_max_tokens:
            val = int(self.llm_stage_max_tokens[sid])
        else:
            val = getattr(stage, "max_tokens", None) or self.llm_max_tokens
            val = int(val)
        if self.llm_max_tokens_cap > 0:
            val = min(val, self.llm_max_tokens_cap)
        return max(val, 256)

    @property
    def llm_configured(self) -> bool:
        """是否已接入模型（base_url 与 model 都有值）；未接入时不发请求、界面显示未接入。"""
        return bool((self.llm_base_url or "").strip() and (self.llm_model or "").strip())

    def source_for(self, stage=None) -> str:
        """这一阶段用的**模型**来自哪一层，前端据此显示「网关授权 / 环境变量 / 阶段指定 / 默认配置」。

        只看模型，不看输出上限：8 个阶段都带输出上限的建议值，但不带模型。
        以前只要阶段带建议上限就标成 stage，于是「模型明明来自环境变量或网关授权」
        也显示成「阶段默认」，授权成功了也看不出来。"""
        sid = _stage_id(stage)
        if sid and sid in self.llm_stage_models:
            return "runtime" if self.llm_source == "runtime" else "env-stage"
        if getattr(stage, "model", None):
            return "stage"
        if self.llm_source == "runtime":
            return "runtime"
        return "env" if "llm_model" in self.llm_env_keys else "default"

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
            if isinstance(data.get("llm_reasoning_effort"), str):
                self.llm_reasoning_effort = data["llm_reasoning_effort"].strip().lower()
            if isinstance(data.get("llm_max_tokens"), (int, float)):
                self.llm_max_tokens = int(data["llm_max_tokens"])
            if data.get("clear_stage_models") is True:
                self.llm_stage_models = {}
            self._apply_stage_overrides(data)
            # 图片生成配置：image_model 允许写空串（表示清掉图片模型）
            if isinstance(data.get("image_model"), str):
                self.image_model = data["image_model"].strip()
            if isinstance(data.get("image_base_url"), str):
                self.image_base_url = data["image_base_url"].strip()
            if isinstance(data.get("image_api_key"), str):
                self.image_api_key = data["image_api_key"].strip()
            if isinstance(data.get("model_bindings"), dict):
                self.model_bindings = dict(data["model_bindings"])
            if isinstance(data.get("image_size"), str) and data["image_size"].strip():
                self.image_size = data["image_size"].strip()
            self._apply_cloud_extra(data)
            self.llm_source = "runtime"

    def _apply_cloud_extra(self, payload: dict) -> None:
        """云端增强 / 传输层备用渠道 / 图片增强的可选运行时字段（可空值清除覆盖）。"""
        if isinstance(payload.get("cloud_allow"), bool):
            self.cloud_allow = payload["cloud_allow"]
        if isinstance(payload.get("cloud_mode"), str):
            cm = payload["cloud_mode"].strip().lower()
            if cm in ("ask", "auto"):
                self.cloud_mode = cm
        for key in ("cloud_model", "cloud_base_url", "llm_backup_base_url", "llm_backup_model"):
            if isinstance(payload.get(key), str):
                setattr(self, key, payload[key].strip())
        for key in ("cloud_api_key", "llm_backup_api_key"):
            # 显式传空串 = 清除该槽位密钥（回退用主网关密钥）；未传（None）= 不动
            val = payload.get(key)
            if isinstance(val, str):
                setattr(self, key, val.strip())
        if isinstance(payload.get("llm_failover"), bool):
            self.llm_failover = payload["llm_failover"]
        for pkey in ("cloud_price_in", "cloud_price_out"):
            pval = payload.get(pkey)
            if isinstance(pval, (int, float)) and not isinstance(pval, bool) and pval >= 0:
                setattr(self, pkey, float(pval))
        if "image_seed" in payload and payload["image_seed"] is not _UNSET:
            self.image_seed = _opt_int(payload["image_seed"])
        if isinstance(payload.get("image_style_suffix"), str):
            self.image_style_suffix = payload["image_style_suffix"].strip()

    def _cloud_extra_snapshot(self) -> dict:
        return {
            "cloud_allow": self.cloud_allow,
            "cloud_mode": self.cloud_mode,
            "cloud_model": self.cloud_model,
            "cloud_base_url": self.cloud_base_url,
            "cloud_api_key": self.cloud_api_key,
            "llm_backup_base_url": self.llm_backup_base_url,
            "llm_backup_api_key": self.llm_backup_api_key,
            "llm_backup_model": self.llm_backup_model,
            "llm_failover": self.llm_failover,
            "image_seed": self.image_seed,
            "image_style_suffix": self.image_style_suffix,
            "cloud_price_in": self.cloud_price_in,
            "cloud_price_out": self.cloud_price_out,
        }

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
            if isinstance(payload.get("llm_reasoning_effort"), str):
                self.llm_reasoning_effort = payload["llm_reasoning_effort"].strip().lower()
            if isinstance(payload.get("llm_max_tokens"), (int, float)):
                self.llm_max_tokens = int(payload["llm_max_tokens"])
            if isinstance(payload.get("llm_max_tokens_cap"), (int, float)):
                self.llm_max_tokens_cap = max(int(payload["llm_max_tokens_cap"]), 0)
            if payload.get("clear_stage_models") is True:
                self.llm_stage_models = {}
            self._apply_stage_overrides(payload)
            # 图片生成配置：不在授权下发的字段里，但允许阶段配置接口一并写入
            if isinstance(payload.get("image_model"), str):
                self.image_model = payload["image_model"].strip()
            # 图片接口地址允许传空串清除覆盖（回到跟随文本模型网关）
            if isinstance(payload.get("image_base_url"), str):
                self.image_base_url = payload["image_base_url"].strip()
            val_key = payload.get("image_api_key")
            if isinstance(val_key, str):
                self.image_api_key = val_key.strip()
            if isinstance(payload.get("model_bindings"), dict):
                self.model_bindings = dict(payload["model_bindings"])
            if isinstance(payload.get("image_size"), str) and payload["image_size"].strip():
                self.image_size = payload["image_size"].strip()
            self._apply_cloud_extra(payload)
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
                            "llm_reasoning_effort": self.llm_reasoning_effort,
                            "llm_max_tokens": self.llm_max_tokens,
                            "llm_max_tokens_cap": self.llm_max_tokens_cap,
                            # 阶段级覆盖也落盘：授权下发改了某阶段的模型，
                            # 重启后不该悄悄退回全局默认
                            "llm_stage_models": self.llm_stage_models,
                            "llm_stage_max_tokens": self.llm_stage_max_tokens,
                            "image_model": self.image_model,
                            "image_base_url": self.image_base_url,
                            "image_api_key": self.image_api_key,
                            "image_size": self.image_size,
                            "model_bindings": self.model_bindings,
                            **self._cloud_extra_snapshot(),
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
            self.llm_base_url = os.getenv("DRAMA_LLM_BASE_URL", "").strip()
            self.llm_api_key = os.getenv("DRAMA_LLM_API_KEY", "").strip()
            self.llm_model = os.getenv("DRAMA_LLM_MODEL", "").strip()
            self.llm_timeout = int(os.getenv("DRAMA_LLM_TIMEOUT", "600"))
            self.llm_temperature = float(os.getenv("DRAMA_LLM_TEMPERATURE", "0.7"))
            self.llm_reasoning_effort = os.getenv("DRAMA_LLM_REASONING_EFFORT", "").strip().lower()
            self.llm_max_tokens = int(os.getenv("DRAMA_LLM_MAX_TOKENS", "2048"))
            self.llm_provider = (os.getenv("DRAMA_LLM_PROVIDER", "openai").strip() or "openai")
            # 阶段级覆盖回到环境变量那一层（环境变量里也可能写了覆盖）
            self.llm_stage_models = {}
            self.llm_stage_max_tokens = {}
            self._apply_stage_overrides(
                {
                    "llm_stage_models": os.getenv("DRAMA_LLM_STAGE_MODELS", ""),
                    "llm_stage_max_tokens": os.getenv("DRAMA_LLM_STAGE_MAX_TOKENS", ""),
                },
                from_env=True,
            )
            self.llm_source = "env"
            self.llm_env_keys = _env_llm_keys()
            self.image_model = os.getenv("DRAMA_IMAGE_MODEL", "").strip()
            self.image_base_url = os.getenv("DRAMA_IMAGE_BASE_URL", "").strip()
            self.image_api_key = os.getenv("DRAMA_IMAGE_API_KEY", "").strip()
            self.model_bindings = {}
            self.image_size = os.getenv("DRAMA_IMAGE_SIZE", "1024x1024").strip() or "1024x1024"
            self.image_seed = _opt_int(os.getenv("DRAMA_IMAGE_SEED", ""))
            self.image_style_suffix = os.getenv("DRAMA_IMAGE_STYLE_SUFFIX", "").strip()
            self.cloud_allow = os.getenv("DRAMA_CLOUD_ALLOW", "0") == "1"
            cm = (os.getenv("DRAMA_CLOUD_MODE", "ask") or "ask").strip().lower()
            self.cloud_mode = cm if cm in ("ask", "auto") else "ask"
            self.cloud_model = os.getenv("DRAMA_CLOUD_MODEL", "").strip()
            self.cloud_base_url = os.getenv("DRAMA_CLOUD_BASE_URL", "").strip()
            self.cloud_api_key = os.getenv("DRAMA_CLOUD_API_KEY", "").strip()
            self.llm_backup_base_url = os.getenv("DRAMA_LLM_BACKUP_BASE_URL", "").strip()
            self.llm_backup_api_key = os.getenv("DRAMA_LLM_BACKUP_API_KEY", "").strip()
            self.llm_backup_model = os.getenv("DRAMA_LLM_BACKUP_MODEL", "").strip()
            self.llm_failover = os.getenv("DRAMA_LLM_FAILOVER", "1") != "0"
            self.cloud_price_in = _opt_float(os.getenv("DRAMA_CLOUD_PRICE_IN", "0"))
            self.cloud_price_out = _opt_float(os.getenv("DRAMA_CLOUD_PRICE_OUT", "0"))
            if self.runtime_file and self.runtime_file.exists():
                try:
                    self.runtime_file.unlink()
                except OSError:
                    pass
            return self.describe()

    @property
    def image_configured(self) -> bool:
        """图片生成是否可用：图片模型名 + 接口地址 + 密钥三者都要有。"""
        return bool(
            self.image_model.strip()
            and (self.image_base_url or self.llm_base_url).strip()
            and (self.image_api_key or self.llm_api_key).strip()
        )

    def effective_image_base(self) -> str:
        return (self.image_base_url or self.llm_base_url or "").strip().rstrip("/")

    def effective_image_key(self) -> str:
        return (self.image_api_key or self.llm_api_key or "").strip()

    def set_stage_settings(
        self,
        models=None,
        max_tokens=None,
        image_model=None,
        image_size=None,
        image_base_url=None,
        cloud_allow=None,
        cloud_mode=None,
        cloud_model=None,
        cloud_base_url=None,
        image_seed=_UNSET,
        image_style_suffix=None,
        llm_backup_base_url=None,
        llm_backup_model=None,
        llm_failover=None,
        cloud_api_key=None,
        llm_backup_api_key=None,
        cloud_price_in=None,
        cloud_price_out=None,
    ) -> dict:
        """整表替换阶段级模型/上限（界面「模型与图片设置」保存用）。

        与授权下发（apply_runtime）的区别：这里传空表 = 清掉全部阶段覆盖，
        回到「跟全局默认」；另外可同时设置图片模型与尺寸。
        """
        try:
            from .stages import EXTRACT_STAGE, STAGES
            valid = {s.id for s in [*STAGES, EXTRACT_STAGE]} | {"translate"}
        except Exception:  # noqa: BLE001
            valid = {"translate"}
        clean_models = {}
        if isinstance(models, dict):
            for k, v in models.items():
                if isinstance(k, str) and k.strip() in valid and isinstance(v, str) and v.strip():
                    clean_models[k.strip()] = v.strip()
        clean_tokens = {}
        if isinstance(max_tokens, dict):
            for k, v in max_tokens.items():
                if isinstance(k, str) and k.strip() in valid:
                    try:
                        n = int(float(v))
                    except (TypeError, ValueError):
                        continue
                    if n > 0:
                        clean_tokens[k.strip()] = n
        # 只有显式传入 dict 才整表替换（传空表 = 清覆盖）；传 None 表示本次不动这一项，
        # 防止只改 cloud_allow 这类部分保存把用户已配的阶段模型覆盖冲掉。
        payload: dict = {}
        if isinstance(models, dict):
            payload["llm_stage_models"] = clean_models
            with self._lock:
                self.llm_stage_models = {}
        if isinstance(max_tokens, dict):
            payload["llm_stage_max_tokens"] = clean_tokens
            with self._lock:
                self.llm_stage_max_tokens = {}
        if isinstance(image_model, str):
            payload["image_model"] = image_model.strip()
        if isinstance(image_size, str) and image_size.strip():
            sz = image_size.strip().lower()
            if re.match(r"^\d{2,4}x\d{2,4}$", sz):
                payload["image_size"] = sz
        if isinstance(image_base_url, str):
            payload["image_base_url"] = image_base_url.strip()
        if isinstance(cloud_allow, bool):
            payload["cloud_allow"] = cloud_allow
        if isinstance(cloud_mode, str):
            payload["cloud_mode"] = cloud_mode
        if isinstance(cloud_model, str):
            payload["cloud_model"] = cloud_model.strip()
        if isinstance(cloud_base_url, str):
            payload["cloud_base_url"] = cloud_base_url.strip()
        if image_seed is not _UNSET:
            payload["image_seed"] = image_seed
        if isinstance(image_style_suffix, str):
            payload["image_style_suffix"] = image_style_suffix.strip()
        if isinstance(llm_backup_base_url, str):
            payload["llm_backup_base_url"] = llm_backup_base_url.strip()
        if isinstance(llm_backup_model, str):
            payload["llm_backup_model"] = llm_backup_model.strip()
        if isinstance(llm_failover, bool):
            payload["llm_failover"] = llm_failover
        # 密钥留空 = 不修改原密钥（_apply_cloud_extra 只收非空字符串）
        if isinstance(cloud_api_key, str) and cloud_api_key.strip():
            payload["cloud_api_key"] = cloud_api_key.strip()
        if isinstance(llm_backup_api_key, str) and llm_backup_api_key.strip():
            payload["llm_backup_api_key"] = llm_backup_api_key.strip()
        for pkey, pval in (("cloud_price_in", cloud_price_in), ("cloud_price_out", cloud_price_out)):
            if isinstance(pval, (int, float)) and not isinstance(pval, bool) and pval >= 0:
                payload[pkey] = float(pval)
        return self.apply_runtime(payload)

    def ensure(self) -> None:
        self.data_root.mkdir(parents=True, exist_ok=True)

    def describe(self) -> dict:
        return {
            "data_root": str(self.data_root),
            "skills_home": str(self.skills_home),
            "llm_configured": self.llm_configured,
            "llm_base_url": self.llm_base_url,
            "llm_model": self.llm_model,
            "llm_provider": self.llm_provider,
            "llm_key_set": bool(self.llm_api_key),
            "llm_source": self.llm_source,
            # 环境变量里设置过的模型配置项；不在这个名单里的，生效的就是代码默认值
            "llm_env_keys": sorted(self.llm_env_keys),
            # 仍在用代码默认值的配置项（密钥不列，它有没有设置由 llm_key_set 说明）。
            # 运行时授权生效时，所有值都来自授权下发，这里为空。
            "llm_defaults": []
            if self.llm_source == "runtime"
            else sorted(k for k in _LLM_ENV_NAMES if k not in self.llm_env_keys and k != "llm_api_key"),
            "llm_timeout": self.llm_timeout,
            "llm_temperature": self.llm_temperature,
            "llm_reasoning_effort": self.llm_reasoning_effort,
            "llm_max_tokens": self.llm_max_tokens,
            "llm_max_tokens_cap": self.llm_max_tokens_cap,
            "llm_stage_models": dict(self.llm_stage_models),
            "llm_stage_max_tokens": dict(self.llm_stage_max_tokens),
            "model_bindings": dict(self.model_bindings or {}),
            # 每个阶段最终生效什么，一次给全：前端不用自己算优先级，
            # 排查「为什么这步只出了 800 字」也能直接看这里
            "llm_stages": self.stage_table(),
            # 图片生成（阶段配图）：不回显密钥
            "image_model": self.image_model,
            "image_size": self.image_size,
            "image_base_url": self.image_base_url or self.llm_base_url,
            "image_base_url_override": self.image_base_url,
            "image_key_set": bool(self.image_api_key or self.llm_api_key),
            "image_configured": self.image_configured,
            "image_env_model": os.getenv("DRAMA_IMAGE_MODEL", "").strip(),
            "image_seed": self.image_seed,
            "image_style_suffix": self.image_style_suffix,
            # 云端增强与备用渠道（不回显密钥明文）
            "cloud_allow": self.cloud_allow,
            "cloud_mode": self.cloud_mode,
            "cloud_model": self.cloud_model,
            "cloud_model_effective": self.cloud_model or self.llm_model,
            "cloud_base_url": self.cloud_base_url or self.llm_base_url,
            "cloud_base_url_override": self.cloud_base_url,
            "cloud_key_set": bool(self.cloud_api_key or self.llm_api_key),
            "llm_backup_base_url": self.llm_backup_base_url,
            "llm_backup_model": self.llm_backup_model,
            "llm_backup_key_set": bool(self.llm_backup_api_key or self.llm_api_key),
            "llm_failover": self.llm_failover,
            "cloud_price_in": self.cloud_price_in,
            "cloud_price_out": self.cloud_price_out,
            "runtime_file": str(self.runtime_file) if self.runtime_file else None,
            "gate_command": self.gate_command or None,
        }

    def stage_table(self) -> dict:
        """每个阶段生效的模型与上限（含来源），供 /api/llm/config 与流水线快照复用。"""
        try:
            from .stages import EXTRACT_STAGE, STAGES  # 延迟导入，避免 config ↔ stages 循环
        except Exception:  # noqa: BLE001
            return {}
        rows = {
            s.id: {
                "name": s.name,
                "model": self.model_for(s),
                "max_tokens": self.max_tokens_for(s),
                "source": self.source_for(s),
            }
            for s in [*STAGES, EXTRACT_STAGE]
        }
        # 翻译也支持独立小模型别名覆盖（translate.py 传 id='translate' 读 model_for）
        from types import SimpleNamespace
        tr = SimpleNamespace(id="translate", model=None, max_tokens=4096)
        rows["translate"] = {
            "name": "提示词翻译",
            "model": self.model_for(tr),
            "max_tokens": self.max_tokens_for(tr),
            "source": self.source_for(tr),
        }
        return rows


def _now() -> str:
    import datetime

    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


config = Config()
