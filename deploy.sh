#!/bin/bash
# 超导智联 - 一键部署脚本
# 用法: bash deploy.sh [all|backend|admin|frontend]
# 默认: 部署所有服务

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE="${1:-all}"

# 颜色
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[✓]${NC} $1"; }
warn() { echo -e "${YELLOW}[!]${NC} $1"; }
err()  { echo -e "${RED}[✗]${NC} $1"; }

# ===== 1. 本地构建 =====
build_frontend() {
    log "构建前端..."
    cd "$PROJECT_DIR/frontend"
    npm run build 2>&1 | tail -1
    log "前端构建完成 ($(date '+%H:%M:%S'))"
}

build_admin_backend() {
    log "构建管理后端 (本地)..."
    cd "$PROJECT_DIR/admin-backend"
    npm run build 2>&1 | tail -1
    log "管理后端构建完成 ($(date '+%H:%M:%S'))"
}

# ===== 2. Docker 构建 & 部署 =====
deploy_backend() {
    log "重建 backend 镜像..."
    cd "$PROJECT_DIR"
    sg docker -c "docker build -t superlink-backend ./backend" 2>&1 | tail -1
    sg docker -c "docker restart backend" 2>&1
    log "backend 已重启"
}

deploy_admin_backend() {
    log "重建 admin-backend 镜像..."
    build_admin_backend
    cd "$PROJECT_DIR"
    sg docker -c "docker build -t superlink-admin ./admin-backend" 2>&1 | tail -1
    sg docker -c "docker restart admin-backend" 2>&1
    log "admin-backend 已重启"
}

deploy_frontend() {
    log "重启 frontend (nginx)..."
    build_frontend
    # nginx 挂载本地 dist，无需重建镜像，restart 即可
    sg docker -c "docker restart superlink-frontend" 2>&1
    log "frontend 已重启"
}

# ===== 3. 验证 =====
verify() {
    log "验证服务..."
    sleep 3

    local all_ok=true

    # Backend
    local be_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 \
        http://127.0.0.1:9000/api/v1/auth/login \
        -X POST -H "Content-Type: application/json" \
        -d '{"username":"samson","password":"***REDACTED***"}' 2>&1)
    if [ "$be_status" = "200" ]; then
        log "Backend (9000): ✅ 正常"
    else
        err "Backend (9000): ❌ HTTP $be_status"
        all_ok=false
    fi

    # Admin Backend
    local ab_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 \
        http://127.0.0.1:3100/api/v1/admin/auth/login \
        -X POST -H "Content-Type: application/json" \
        -d '{"username":"samson","password":"***REDACTED***"}' 2>&1)
    if [ "$ab_status" = "200" ] || [ "$ab_status" = "201" ]; then
        log "Admin Backend (3100): ✅ 正常"
    else
        err "Admin Backend (3100): ❌ HTTP $ab_status"
        all_ok=false
    fi

    # Frontend
    local fe_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 http://127.0.0.1:8080/ 2>&1)
    if [ "$fe_status" = "200" ]; then
        log "Frontend (8080): ✅ 正常"
    else
        err "Frontend (8080): ❌ HTTP $fe_status"
        all_ok=false
    fi

    # 容器内代码时间戳
    log "容器内代码时间戳:"
    sg docker -c "docker exec backend ls -la /app/dist/main.js" 2>/dev/null | awk '{print "  backend:    " $6 " " $7}'
    sg docker -c "docker exec admin-backend ls -la /app/dist/main.js" 2>/dev/null | awk '{print "  admin:      " $6 " " $7}'

    if [ "$all_ok" = true ]; then
        log "全部服务正常 ✅"
    else
        err "有服务异常，请检查日志: docker logs <容器名>"
    fi
}

# ===== 4. Git 推送 =====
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
        build_frontend
        build_admin_backend
        deploy_backend
        deploy_admin_backend
        deploy_frontend
        git_push
        verify
        ;;
    backend)
        deploy_backend
        verify
        ;;
    admin)
        deploy_admin_backend
        verify
        ;;
    frontend)
        deploy_frontend
        verify
        ;;
    verify)
        verify
        ;;
    *)
        err "未知服务: $SERVICE"
        echo "用法: bash deploy.sh [all|backend|admin|frontend|verify]"
        exit 1
        ;;
esac
