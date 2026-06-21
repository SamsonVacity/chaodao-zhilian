#!/bin/bash
# ============================================================================
# PlotPilot 数据库 Schema 迁移脚本
# 用法: bash scripts/migrate-schema.sh [host] [port] [db] [user]
# 默认: 192.168.31.168:5433/superlink
# ============================================================================

set -euo pipefail

HOST="${1:-192.168.31.168}"
PORT="${2:-5433}"
DB="${3:-superlink}"
USER="${4:-postgres}"

SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA_FILE="$SCRIPT_DIR/plotpilot-postgresql-schema.sql"
PGVECTOR_FILE="$SCRIPT_DIR/sql/pgvector-migration.sql"

echo "============================================"
echo " PlotPilot DB Migration"
echo " Target: ${HOST}:${PORT}/${DB}"
echo " User:   ${USER}"
echo "============================================"

read -sp "PostgreSQL password for ${USER}: " PGPASSWORD
export PGPASSWORD
echo ""

echo ""
echo "[1/2] Applying pgvector extension..."
psql -h "$HOST" -p "$PORT" -U "$USER" -d "$DB" -f "$PGVECTOR_FILE" || {
  echo "WARNING: pgvector extension setup may require superuser. Continuing..."
}

echo ""
echo "[2/2] Applying main schema..."
psql -h "$HOST" -p "$PORT" -U "$USER" -d "$DB" -f "$SCHEMA_FILE"

echo ""
echo "============================================"
echo " Migration completed successfully!"
echo "============================================"

unset PGPASSWORD
