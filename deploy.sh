#!/bin/bash
# 超导智联 - 一键部署脚本 (docker-compose)
# 用法: bash deploy.sh [all|backend|frontend|models|metrics|verify]

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE="${1:-all}"

# 从环境变量读取 sudo 密码（优先级：环境变量 > .env 文件）
if [ -z "$DEPLOY_SUDO_PASSWORD" ] && [ -f "$PROJECT_DIR/.env" ]; then
    source "$PROJECT_DIR/.env"
fi
SUDO_PASSWORD="${DEPLOY_SUDO_PASSWORD:?请设置 DEPLOY_SUDO_PASSWORD 环境变量或在 .env 中配置}"

# 颜色
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[✓]${NC} $1"; }
warn() { echo -e "${YELLOW}[!]${NC} $1"; }
err()  { echo -e "${RED}[✗]${NC} $1"; }

# ===== 云服务器同步 =====

sync_cloud_nginx() {
    log "同步 nginx 配置到云服务器..."
    # 提取本机 nginx.conf 中的端口映射，同步到云服务器
    ssh ubuntu@YOUR_DEPLOY_HOST "sudo cp /etc/nginx/sites-enabled/superlink /etc/nginx/sites-enabled/superlink.bak 2>/dev/null || true"
    scp "$PROJECT_DIR/nginx.conf" ubuntu@YOUR_DEPLOY_HOST:/tmp/cdzl-nginx.conf 2>/dev/null
    ssh ubuntu@YOUR_DEPLOY_HOST "
        # 从本机 nginx.conf 提取 models 代理端口
        MODELS_PORT=\$(grep -oP 'proxy_pass http://127.0.0.1:\K[0-9]+(?=/api/v1/models)' /tmp/cdzl-nginx.conf || echo '18003')
        # 从本机 nginx.conf 提取 ws/ssh 代理端口
        WSSH_PORT=\$(grep -oP 'proxy_pass http://127.0.0.1:\K[0-9]+(?=.*ws/ssh)' /tmp/cdzl-nginx.conf || grep -A1 'location /ws/ssh' /tmp/cdzl-nginx.conf | grep proxy_pass | grep -oP '[0-9]+(?=;)' || echo '18004')
        # 更新云服务器配置 - models
        sudo sed -i \"s|proxy_pass http://YOUR_HOST_IP:[0-9]*/api/v1/models/;|proxy_pass http://YOUR_HOST_IP:\$MODELS_PORT/api/v1/models/;|\" /etc/nginx/sites-enabled/superlink
        # 更新云服务器配置 - ws/ssh
        sudo sed -i \"s|proxy_pass http://YOUR_HOST_IP:[0-9]*;.*# ws/ssh|proxy_pass http://YOUR_HOST_IP:\$WSSH_PORT;  # ws/ssh|\" /etc/nginx/sites-enabled/superlink 2>/dev/null
        grep -q 'ws/ssh' /etc/nginx/sites-enabled/superlink && grep -A1 'ws/ssh' /etc/nginx/sites-enabled/superlink | grep -q '18004' || sudo sed -i '/location \/ws\/ssh/,/proxy_pass/{s|proxy_pass http://YOUR_HOST_IP:[0-9]*;|proxy_pass http://YOUR_HOST_IP:\$WSSH_PORT;|}' /etc/nginx/sites-enabled/superlink
        sudo nginx -t && sudo systemctl reload nginx
        rm -f /tmp/cdzl-nginx.conf
    " 2>/dev/null && log "云服务器 nginx 已同步" || warn "云服务器同步失败，请手动检查"
}

# ===== 本地构建 =====
build_frontend() {
    log "构建前端..."
    cd "$PROJECT_DIR/cdzl-frontend"
    npm run build 2>&1 | tail -1
    log "前端构建完成 ($(date '+%H:%M:%S'))"
}

# ===== Docker Compose 部署 =====
deploy_backend() {
    log "构建并重启 backend..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c 'cd "'"$PROJECT_DIR"'" && docker stop cdzl-backend 2>/dev/null || true && docker rm cdzl-backend 2>/dev/null || true && docker-compose build backend && docker-compose up -d backend'
    log "backend 已重启"
}

deploy_frontend() {
    log "构建并重启 frontend..."
    build_frontend
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c 'cd "'"$PROJECT_DIR"'" && docker stop cdzl-frontend 2>/dev/null || true && docker rm cdzl-frontend 2>/dev/null || true && docker-compose up -d frontend'
    log "frontend 已重启"
}

deploy_models() {
    log "构建并重启 models..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c 'cd "'"$PROJECT_DIR"'" && docker stop cdzl-models 2>/dev/null || true && docker rm cdzl-models 2>/dev/null || true && docker-compose build models && docker-compose up -d models'
    log "models 已重启"
}

deploy_metrics() {
    log "构建并重启 metrics..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c 'cd "'"$PROJECT_DIR"'" && docker stop cdzl-metrics 2>/dev/null || true && docker rm cdzl-metrics 2>/dev/null || true && docker-compose build metrics && docker-compose up -d metrics'
    log "metrics 已重启"
}



# ===== 验证 =====
verify() {
    log "验证服务..."
    sleep 3

    local all_ok=true

    # Backend (18002)
    local be_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 \
        http://127.0.0.1:18002/api/v1/auth/login \
        -X POST -H "Content-Type: application/json" \
        -d '{"username":"samson","password":"***REDACTED***"}' 2>&1)
    if [ "$be_status" = "200" ] || [ "$be_status" = "401" ]; then
        log "Backend (18002): ✅ 正常"
    else
        err "Backend (18002): ❌ HTTP $be_status"
        all_ok=false
    fi

    # Frontend (18000)
    local fe_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 http://127.0.0.1:18000/ 2>&1)
    if [ "$fe_status" = "200" ]; then
        log "Frontend (18000): ✅ 正常"
    else
        err "Frontend (18000): ❌ HTTP $fe_status"
        all_ok=false
    fi

    # 容器状态
    log "容器状态:"
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep cdzl

    if [ "$all_ok" = true ]; then
        log "全部服务正常 ✅"
    else
        err "有服务异常，请检查日志: docker logs <容器名>"
    fi
}

# ===== Git 推送 =====
git_push() {
    cd "$PROJECT_DIR"
    if [ -n "$(git status --porcelain)" ]; then
        log "推送代码到 GitHub..."
        git add -A
        git commit -m "deploy: $(date '+%Y-%m-%d %H:%M')" 2>&1
        git push 2>&1
        log "代码已推送"
    else
        log "无新变更，跳过 git push"
    fi
}

# ===== 主流程 =====
echo ""
echo "=============================="
echo "  超导智联 部署脚本"
echo "  目标: $SERVICE"
echo "  时间: $(date '+%Y-%m-%d %H:%M:%S')"
echo "=============================="
echo ""

case "$SERVICE" in
    all)
        deploy_backend
        deploy_frontend
        deploy_models
        deploy_metrics
        verify
        sync_cloud_nginx
        ;;
    backend)
        deploy_backend
        verify
        ;;
    frontend)
        deploy_frontend
        verify
        ;;
    models)
        deploy_models
        verify
        ;;
    metrics)
        deploy_metrics
        verify
        ;;

    verify)
        verify
        ;;
    push)
        git_push
        ;;
    cloud)
        sync_cloud_nginx
        ;;
    *)
        err "未知参数: $SERVICE"
        echo "用法: bash deploy.sh [all|backend|frontend|models|metrics|verify|push|cloud]"
        exit 1
        ;;
esac

echo ""
log "部署完成 $(date '+%Y-%m-%d %H:%M:%S')"
