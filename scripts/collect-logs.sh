#!/bin/bash
# 日志收集脚本 — 收集各服务日志到统一目录
# 用法: bash collect-logs.sh

set -e

LOG_DIR="/home/samson/logs/cdzl"
mkdir -p "$LOG_DIR"

DATE=$(date +%Y%m%d_%H%M%S)

echo "[$(date)] 收集 Docker 容器日志..."

# 收集各容器最近 1000 行日志
for container in cdzl-backend cdzl-models cdzl-metrics cdzl-frontend; do
    if docker ps --format '{{.Names}}' | grep -q "^${container}$"; then
        docker logs --tail 1000 "$container" > "$LOG_DIR/${container}_${DATE}.log" 2>&1
        echo "  ✓ $container → ${container}_${DATE}.log"
    else
        echo "  - $container 未运行，跳过"
    fi
done

# 清理 7 天前的日志
echo "[$(date)] 清理 7 天前的日志文件..."
find "$LOG_DIR" -name "*.log" -mtime +7 -delete

echo "[$(date)] 日志收集完成: $LOG_DIR"
ls -lh "$LOG_DIR"/*.log 2>/dev/null | tail -5
