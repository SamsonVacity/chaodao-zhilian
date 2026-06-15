#!/bin/bash
# PostgreSQL 自动备份脚本
# 用法: bash pg-backup.sh
# 建议通过 crontab 每天凌晨 3 点执行: 0 3 * * * bash /home/samson/scripts/pg-backup.sh

set -e

# 配置
DB_HOST="${DB_HOST:-192.168.31.168}"
DB_PORT="${DB_PORT:-5433}"
DB_USER="${DB_USER:-superlink}"
DB_NAME="${DB_NAME:-superlink}"
DB_PASSWORD="${DB_PASSWORD:-REDACTED}"
BACKUP_DIR="/home/samson/backups/postgres"
RETAIN_DAYS=7

# 创建备份目录
mkdir -p "$BACKUP_DIR"

# 生成备份文件名
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/superlink_${DATE}.sql.gz"

# 执行备份
echo "[$(date)] 开始备份 PostgreSQL..."
PGPASSWORD="$DB_PASSWORD" pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" | gzip > "$BACKUP_FILE"

if [ $? -eq 0 ]; then
    echo "[$(date)] 备份完成: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
else
    echo "[$(date)] 备份失败!"
    exit 1
fi

# 清理过期备份
echo "[$(date)] 清理 ${RETAIN_DAYS} 天前的备份..."
find "$BACKUP_DIR" -name "*.sql.gz" -mtime +${RETAIN_DAYS} -delete

# 显示当前备份
echo "[$(date)] 当前备份列表:"
ls -lh "$BACKUP_DIR"/*.sql.gz 2>/dev/null | tail -5
