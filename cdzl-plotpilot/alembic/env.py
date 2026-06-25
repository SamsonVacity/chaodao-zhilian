"""Alembic 迁移环境

从环境变量 DATABASE_URL 读取 PostgreSQL 连接字符串，
不使用 SQLAlchemy ORM（纯 raw SQL / op.create_table 迁移）。
"""
import os
import sys
from logging.config import fileConfig
from urllib.parse import quote_plus

from alembic import context
from sqlalchemy import engine_from_config, pool, create_engine

# 确保项目根目录在 sys.path 中（alembic 通常从项目根目录运行）
_this_dir = os.path.dirname(os.path.abspath(__file__))
_project_root = os.path.dirname(_this_dir)
if _project_root not in sys.path:
    sys.path.insert(0, _project_root)

config = context.config

# 从环境变量 DATABASE_URL 读取连接字符串（优先级高于 alembic.ini）
# 如果环境变量不存在，回退到 alembic.ini 中的 sqlalchemy.url
_db_url = os.environ.get("DATABASE_URL")
if _db_url:
    # asyncpg 驱动 URL → psycopg2 同步驱动 URL（Alembic 使用同步连接）
    _db_url = _db_url.replace("postgresql+asyncpg://", "postgresql://")
    _db_url = _db_url.replace("postgresql+psycopg2://", "postgresql://")
    # 存入 attributes 以绕过 configparser 插值解析（密码中可能含 %40 等编码字符）

# 日志配置
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# 不使用 SQLAlchemy ORM autogenerate（纯手写迁移脚本）
target_metadata = None


def run_migrations_offline() -> None:
    """离线模式：生成 SQL 脚本而不连接数据库"""
    url = _db_url or config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """在线模式：连接数据库执行迁移"""
    if _db_url:
        # 直接使用环境变量 URL，绕过 configparser 以避免 % 编码冲突
        connectable = create_engine(_db_url, poolclass=pool.NullPool)
    else:
        connectable = engine_from_config(
            config.get_section(config.config_ini_section, {}),
            prefix="sqlalchemy.",
            poolclass=pool.NullPool,
        )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
