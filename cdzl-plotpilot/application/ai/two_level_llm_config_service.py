"""两级 LLM 配置服务（多用户改造 Phase 4）

实现 admin 全局默认 + 用户可选覆盖的两级配置模型：
- llm_config 表：管理员全局配置（单行表，id=1）
- user_llm_config 表：用户个人覆盖（按 user_id 唯一）

解析逻辑：优先读 user 级配置，字段为 null 则 fallback 到 system 级。

前端 API 端点：
- GET/PUT /api/v1/plot/settings/llm/system     (admin)
- GET/PUT /api/v1/plot/settings/llm/user       (user)
- POST /api/v1/plot/settings/llm/user/reset    (user)
"""
import json
import logging
from typing import Optional, Dict, Any
from datetime import datetime

from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)


class LLMSystemConfig(BaseModel):
    """系统级 LLM 配置（管理员设定，全局默认）"""
    writing_model: str = Field("", description="写作主力模型")
    system_model: str = Field("", description="系统/规划模型")
    knowledge_model: str = Field("", description="知识图谱模型")
    endpoint_mode: str = Field("unified", description="端点模式: unified | independent")
    config_json: Dict[str, Any] = Field(default_factory=dict, description="扩展配置（base_url/api_key 等）")
    updated_at: Optional[str] = None


class LLMUserOverride(BaseModel):
    """用户级 LLM 覆盖配置（可选覆盖全局默认，null 字段继承全局）"""
    user_id: str = Field(..., description="用户 ID")
    writing_model: Optional[str] = Field(None, description="覆盖写作模型（null=继承全局）")
    system_model: Optional[str] = Field(None, description="覆盖系统模型")
    knowledge_model: Optional[str] = Field(None, description="覆盖知识模型")
    temperature: Optional[float] = Field(None, description="覆盖温度")
    max_tokens: Optional[int] = Field(None, description="覆盖最大 token")
    config_json: Dict[str, Any] = Field(default_factory=dict, description="扩展覆盖配置")
    updated_at: Optional[str] = None


class LLMResolvedConfig(BaseModel):
    """解析后的最终配置（user 级覆盖 system 级，null 字段 fallback）"""
    writing_model: str = ""
    system_model: str = ""
    knowledge_model: str = ""
    temperature: float = 0.7
    max_tokens: int = 120000
    endpoint_mode: str = "unified"
    config_json: Dict[str, Any] = Field(default_factory=dict)
    source: str = "system"  # system | user | merged


class LLMConfigService:
    """两级 LLM 配置服务

    提供 system 级（admin）和 user 级配置的读写，
    以及最终配置解析（user 覆盖 system）。
    """

    def __init__(self, db=None):
        """初始化

        Args:
            db: DatabaseConnection 实例（SQLite，兼容原版）
                未来切换 PG 时传入 asyncpg.Pool
        """
        self.db = db

    def _get_db(self):
        """获取数据库连接（延迟初始化）"""
        if self.db is None:
            from infrastructure.persistence.database.connection import get_database
            self.db = get_database()
        return self.db

    # ============================================================
    # System 级配置（管理员）
    # ============================================================

    def get_system_config(self) -> LLMSystemConfig:
        """获取系统级 LLM 配置（管理员全局默认）"""
        db = self._get_db()
        row = db.fetch_one(
            "SELECT * FROM llm_config WHERE id = 1"
        )
        if not row:
            return LLMSystemConfig()
        return LLMSystemConfig(
            writing_model=row.get("writing_model", ""),
            system_model=row.get("system_model", ""),
            knowledge_model=row.get("knowledge_model", ""),
            endpoint_mode=row.get("endpoint_mode", "unified"),
            config_json=json.loads(row.get("config_json", "{}") or "{}"),
            updated_at=row.get("updated_at"),
        )

    def set_system_config(self, config: LLMSystemConfig) -> LLMSystemConfig:
        """设置系统级 LLM 配置（管理员专用）

        upsert 到 llm_config 表（id=1 单行）。
        """
        db = self._get_db()
        now = datetime.utcnow().isoformat()
        config_json_str = json.dumps(config.config_json, ensure_ascii=False)

        db.execute(
            """
            INSERT INTO llm_config (id, writing_model, system_model, knowledge_model,
                                    endpoint_mode, config_json, updated_at)
            VALUES (1, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                writing_model = excluded.writing_model,
                system_model = excluded.system_model,
                knowledge_model = excluded.knowledge_model,
                endpoint_mode = excluded.endpoint_mode,
                config_json = excluded.config_json,
                updated_at = excluded.updated_at
            """,
            (
                1,
                config.writing_model,
                config.system_model,
                config.knowledge_model,
                config.endpoint_mode,
                config_json_str,
                now,
            ),
        )
        db.get_connection().commit()
        logger.info("System LLM config updated by admin")
        config.updated_at = now
        return config

    # ============================================================
    # User 级配置（普通用户覆盖）
    # ============================================================

    def get_user_override(self, user_id: str) -> Optional[LLMUserOverride]:
        """获取用户级 LLM 覆盖配置"""
        db = self._get_db()
        row = db.fetch_one(
            "SELECT * FROM user_llm_config WHERE user_id = ?",
            (user_id,),
        )
        if not row:
            return None
        return LLMUserOverride(
            user_id=user_id,
            writing_model=row.get("writing_model"),
            system_model=row.get("system_model"),
            knowledge_model=row.get("knowledge_model"),
            temperature=row.get("temperature"),
            max_tokens=row.get("max_tokens"),
            config_json=json.loads(row.get("config_json", "{}") or "{}"),
            updated_at=row.get("updated_at"),
        )

    def set_user_override(self, config: LLMUserOverride) -> LLMUserOverride:
        """设置用户级 LLM 覆盖配置"""
        db = self._get_db()
        now = datetime.utcnow().isoformat()
        config_json_str = json.dumps(config.config_json, ensure_ascii=False)

        db.execute(
            """
            INSERT INTO user_llm_config (user_id, writing_model, system_model, knowledge_model,
                                         temperature, max_tokens, config_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                writing_model = excluded.writing_model,
                system_model = excluded.system_model,
                knowledge_model = excluded.knowledge_model,
                temperature = excluded.temperature,
                max_tokens = excluded.max_tokens,
                config_json = excluded.config_json,
                updated_at = excluded.updated_at
            """,
            (
                config.user_id,
                config.writing_model,
                config.system_model,
                config.knowledge_model,
                config.temperature,
                config.max_tokens,
                config_json_str,
                now,
            ),
        )
        db.get_connection().commit()
        logger.info("User LLM override updated for user=%s", config.user_id)
        config.updated_at = now
        return config

    def reset_user_override(self, user_id: str) -> None:
        """重置用户级配置（删除覆盖，回退到系统默认）"""
        db = self._get_db()
        db.execute(
            "DELETE FROM user_llm_config WHERE user_id = ?",
            (user_id,),
        )
        db.get_connection().commit()
        logger.info("User LLM override reset for user=%s", user_id)

    # ============================================================
    # 配置解析（user 覆盖 system，null 字段 fallback）
    # ============================================================

    def resolve_config(self, user_id: Optional[str] = None) -> LLMResolvedConfig:
        """解析最终生效的 LLM 配置

        优先读 user 级配置，字段为 null 则 fallback 到 system 级。

        Args:
            user_id: 用户 ID。传 None 只返回 system 级配置。

        Returns:
            LLMResolvedConfig: 合并后的最终配置
        """
        system = self.get_system_config()
        user = self.get_user_override(user_id) if user_id else None

        if user is None:
            return LLMResolvedConfig(
                writing_model=system.writing_model,
                system_model=system.system_model,
                knowledge_model=system.knowledge_model,
                temperature=0.7,
                max_tokens=120000,
                endpoint_mode=system.endpoint_mode,
                config_json=system.config_json,
                source="system",
            )

        # 合并：user 级非 null 字段覆盖 system 级
        merged_config = {**system.config_json, **user.config_json}

        result = LLMResolvedConfig(
            writing_model=user.writing_model if user.writing_model else system.writing_model,
            system_model=user.system_model if user.system_model else system.system_model,
            knowledge_model=user.knowledge_model if user.knowledge_model else system.knowledge_model,
            temperature=user.temperature if user.temperature is not None else 0.7,
            max_tokens=user.max_tokens if user.max_tokens is not None else 120000,
            endpoint_mode=system.endpoint_mode,  # endpoint_mode 只由 admin 控制
            config_json=merged_config,
            source="merged" if any([
                user.writing_model, user.system_model, user.knowledge_model,
                user.temperature is not None, user.max_tokens is not None,
            ]) else "system",
        )
        return result


# 单例
_llm_config_service: Optional[LLMConfigService] = None


def get_llm_config_service() -> LLMConfigService:
    """获取 LLM 配置服务单例"""
    global _llm_config_service
    if _llm_config_service is None:
        _llm_config_service = LLMConfigService()
    return _llm_config_service
