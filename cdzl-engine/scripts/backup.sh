#!/bin/bash
# ============================================================================
# cdzl-engine 数据库备份脚本
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
RETENTION_DAYS="${RETENTION_DAYS:-30}"

mkdir -p "$BACKUP_DIR"

echo "=========================================="
echo " cdzl-engine 数据库备份"
echo " 时间: $(date '+%Y-%m-%d %H:%M:%S')"
echo "=========================================="

# ─── SQLite 备份 ───
SQLITE_DB="$PROJECT_DIR/data/engine.db"
if [ -f "$SQLITE_DB" ]; then
    BACKUP_FILE="$BACKUP_DIR/sqlite_engine_${TIMESTAMP}.db"
    echo "[1/2] 备份 SQLite: $SQLITE_DB → $BACKUP_FILE"
    cp "$SQLITE_DB" "$BACKUP_FILE"
    echo "  大小: $(du -h "$BACKUP_FILE" | cut -f1)"
else
    echo "[1/2] SQLite 数据库不存在: $SQLITE_DB"
fi

# ─── PostgreSQL 备份 ───
echo "[2/2] PostgreSQL 备份..."
if command -v pg_dump &>/dev/null; then
    PG_BACKUP="$BACKUP_DIR/pg_superlink_${TIMESTAMP}.sql.gz"
    PGHOST="${PGHOST:-192.168.31.168}"
    PGPORT="${PGPORT:-5433}"
    PGUSER="${PGUSER:-postgres}"
    PGDATABASE="${PGDATABASE:-superlink}"

    if PGPASSWORD="${PGPASSWORD:-postgres}" pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" | gzip > "$PG_BACKUP" 2>/dev/null; then
        echo "  备份成功: $PG_BACKUP"
        echo "  大小: $(du -h "$PG_BACKUP" | cut -f1)"
    else
        echo "  PostgreSQL 备份失败（可能连接不可用）"
    fi
else
    echo "  pg_dump 不可用，跳过 PostgreSQL 备份"
fi

# ─── 清理旧备份 ───
echo ""
echo "清理 ${RETENTION_DAYS} 天前的备份..."
DELETED=$(find "$BACKUP_DIR" -name "*.db" -o -name "*.sql.gz" -mtime +$RETENTION_DAYS -delete -print 2>/dev/null | wc -l)
echo "已清理 $DELETED 个旧备份"

echo ""
echo "=========================================="
echo " 备份完成！备份目录: $BACKUP_DIR"
echo "=========================================="
