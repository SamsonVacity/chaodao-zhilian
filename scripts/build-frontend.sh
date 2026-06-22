#!/bin/bash
set -e
cd "$HOME/Project Development/超导智联"
source .env
echo "$DEPLOY_SUDO_PASSWORD" | sudo -S docker compose --project-name cdzl build --no-cache frontend
echo "$DEPLOY_SUDO_PASSWORD" | sudo -S docker compose --project-name cdzl up -d frontend
echo "=== 前端容器状态 ==="
docker ps --format 'table {{.Names}}\t{{.Status}}' | grep -E 'cdzl-frontend|NAMES'
