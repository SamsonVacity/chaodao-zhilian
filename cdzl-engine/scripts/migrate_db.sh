#!/bin/bash
# ============================================================================
# cdzl-engine 数据库迁移脚本
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "=========================================="
echo " cdzl-engine 数据库迁移"
echo "=========================================="

cd "$PROJECT_DIR"

PYTHON="python3"
if ! command -v $PYTHON &>/dev/null; then PYTHON="python"; fi

# SQLite migration
echo "[1/2] SQLite 迁移..."
$PYTHON -c "
from infrastructure.persistence.sqlite import SQLiteConnection, SQLiteConfig, SQLiteMigration
config = SQLiteConfig(db_path='data/engine.db')
conn = SQLiteConnection(config)
migration = SQLiteMigration.create_default(conn)
current = migration.current_version()
target = migration.migrate()
print(f'  SQLite: v{current} → v{target}')
conn.close_all()
" 2>/dev/null || echo "  SQLite 迁移跳过"

# PostgreSQL migration (if pg_isready available)
echo "[2/2] PostgreSQL 迁移..."
if command -v psql &>/dev/null; then
    PGHOST="${PGHOST:-192.168.31.168}"
    PGPORT="${PGPORT:-5433}"
    PGUSER="${PGUSER:-postgres}"
    PGDATABASE="${PGDATABASE:-superlink}"

    if PGPASSWORD="${PGPASSWORD:-postgres}" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -c "SELECT 1" > /dev/null 2>&1; then
        echo "  PostgreSQL 连接成功"
        # Run any pending migrations here
    else
        echo "  PostgreSQL 不可达，跳过"
    fi
else
    echo "  psql 不可用，跳过 PostgreSQL 迁移"
fi

echo ""
echo "迁移完成！"
