#!/usr/bin/env bash
#
# cdzl-pg 数据库每日备份（.88 宿主机）
#
# 安装（在 /opt/src/chaodao-zhilian 下执行）：
#   sudo install -m 755 ops/pg-backup/cdzl-pg-backup.sh /usr/local/bin/cdzl-pg-backup.sh
#   sudo install -m 644 ops/pg-backup/cdzl-pg-backup.service /etc/systemd/system/
#   sudo install -m 644 ops/pg-backup/cdzl-pg-backup.timer /etc/systemd/system/
#   sudo systemctl daemon-reload
#   sudo systemctl enable --now cdzl-pg-backup.timer
#
# 手动跑一次：  sudo systemctl start cdzl-pg-backup.service
# 查看状态：    systemctl list-timers cdzl-pg-backup.timer ; journalctl -u cdzl-pg-backup.service -n 30
#
# 恢复演练（不要直接对着线上库跑）：
#   gunzip -c /opt/pg-backup/superlink-XXXX.sql.gz > /tmp/restore.sql
#   docker exec -i cdzl-pg psql -h 127.0.0.1 -p 5433 -U superlink -d postgres \
#     -c "DROP DATABASE IF EXISTS superlink_restore;" -c "CREATE DATABASE superlink_restore;"
#   docker exec -i cdzl-pg psql -h 127.0.0.1 -p 5433 -U superlink -d superlink_restore < /tmp/restore.sql
#   docker exec cdzl-pg psql -h 127.0.0.1 -p 5433 -U superlink -d superlink_restore -c "select count(*) from information_schema.tables where table_schema='public';"
#
set -euo pipefail

CONTAINER="${PG_CONTAINER:-cdzl-pg}"
DB_USER="${PG_USER:-superlink}"
DB_NAME="${PG_DB:-superlink}"
BACKUP_DIR="${BACKUP_DIR:-/opt/pg-backup}"
KEEP_DAYS="${KEEP_DAYS:-30}"

mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d-%H%M)"
OUT="$BACKUP_DIR/${DB_NAME}-${STAMP}.sql.gz"
TMP="${OUT}.part"

# 必须带 -h 127.0.0.1 -p 5433：容器内默认走 unix socket，与 .88 上 pg 的监听配置不一致
if ! docker exec "$CONTAINER" pg_dump -h 127.0.0.1 -p 5433 -U "$DB_USER" -d "$DB_NAME" --no-owner | gzip > "$TMP"; then
  rm -f "$TMP"
  echo "[cdzl-pg-backup] pg_dump 失败" >&2
  exit 1
fi

# 校验：gzip 完整 + 非空
if ! gzip -t "$TMP" || [ "$(stat -c%s "$TMP")" -lt 1024 ]; then
  rm -f "$TMP"
  echo "[cdzl-pg-backup] 备份文件校验失败（损坏或过小）" >&2
  exit 1
fi

mv "$TMP" "$OUT"
echo "[cdzl-pg-backup] OK $OUT $(du -h "$OUT" | cut -f1)"
echo "[cdzl-pg-backup] 当前保留: $(ls -1 "$BACKUP_DIR"/${DB_NAME}-*.sql.gz 2>/dev/null | wc -l) 份"

# 清理超过 KEEP_DAYS 天的旧备份
find "$BACKUP_DIR" -maxdepth 1 -name "${DB_NAME}-*.sql.gz" -type f -mtime "+${KEEP_DAYS}" -print -delete
