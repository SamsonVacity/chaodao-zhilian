#!/bin/bash
# 超导智联 - 一键部署脚本 (docker compose)
# 用法: bash deploy.sh [all|backend|frontend|models|metrics|meme|verify]

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE="${1:-all}"

# 从环境变量读取 sudo 密码（优先级：环境变量 > .env 文件）
if [ -z "$DEPLOY_SUDO_PASSWORD" ] && [ -f "$PROJECT_DIR/.env" ]; then
    source "$PROJECT_DIR/.env"
fi
SUDO_PASSWORD="${DEPLOY_SUDO_PASSWORD:?请设置 DEPLOY_SUDO_PASSWORD 环境变量或在 .env 中配置}"
ADMIN_USERNAME="${ADMIN_USERNAME:-samson}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:?请设置 ADMIN_PASSWORD 环境变量或在 .env 中配置}"

# 生产服务器同时存在两份 Compose：
#   docker-compose.yml         开发用（端口映射、Swagger 开放、无生产环境变量）
#   docker-compose.deploy.yml  生产用（host 网络、NODE_ENV=production、令牌 env_file）
# 本脚本只做部署，必须统一走 deploy 配置，否则会把生产容器重建为开发配置。
CLOUD_TARGET="${CLOUD_DEPLOY_HOST:-ubuntu@YOUR_DEPLOY_HOST}"
COMPOSE_FILE_ARG=""
if [ -f "$PROJECT_DIR/docker-compose.deploy.yml" ]; then
    COMPOSE_FILE_ARG="-f \"$PROJECT_DIR/docker-compose.deploy.yml\""
fi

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
    # 未配置真实云服务器时不要拿占位符去 ssh，否则会挂住并使整个部署以 255 退出。
    if [[ "$CLOUD_TARGET" == *YOUR_DEPLOY_HOST* ]]; then
        warn "未配置 CLOUD_DEPLOY_HOST，跳过云服务器 nginx 同步"
        return
    fi
    log "同步 nginx 配置到云服务器..."
    # 提取本机 nginx.conf 中的端口映射，同步到云服务器
    ssh $CLOUD_TARGET "sudo cp /etc/nginx/sites-enabled/superlink /etc/nginx/sites-enabled/superlink.bak 2>/dev/null || true"
    scp "$PROJECT_DIR/nginx.conf" $CLOUD_TARGET:/tmp/cdzl-nginx.conf 2>/dev/null
    ssh $CLOUD_TARGET "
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

sync_frontend_cloud() {
    if [[ "$CLOUD_TARGET" == *YOUR_DEPLOY_HOST* ]]; then
        warn "未配置 CLOUD_DEPLOY_HOST，跳过云服务器前端同步"
        return
    fi
    log "同步前端静态文件到云服务器..."
    local TMPDIR=$(mktemp -d)
    echo "$SUDO_PASSWORD" | sudo -S docker cp cdzl-frontend:/usr/share/nginx/html/ "$TMPDIR/frontend-dist" 2>/dev/null
    if [ ! -d "$TMPDIR/frontend-dist" ]; then
        warn "Docker 容器不存在，跳过前端文件同步"
        rm -rf "$TMPDIR"
        return
    fi
    rsync -avz --no-perms --no-owner --no-group "$TMPDIR/frontend-dist/" $CLOUD_TARGET:/tmp/frontend-dist-new/ 2>/dev/null
    ssh $CLOUD_TARGET "echo '$SUDO_PASSWORD' | sudo -S bash -c '
        rm -rf /home/ubuntu/superlink/frontend/dist/*
        cp -r /tmp/frontend-dist-new/* /home/ubuntu/superlink/frontend/dist/
        chown -R www-data:www-data /home/ubuntu/superlink/frontend/dist/
        rm -rf /tmp/frontend-dist-new
    '" 2>/dev/null && log "前端静态文件已同步到云服务器" || warn "前端文件同步失败，请手动检查"
    rm -rf "$TMPDIR"
}

# ===== Docker Compose 部署 =====
deploy_backend() {
    log "构建并重启 backend..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c "cd '$PROJECT_DIR' && (docker stop cdzl-backend 2>/dev/null || true) && (docker rm cdzl-backend 2>/dev/null || true) && docker compose --project-name cdzl $COMPOSE_FILE_ARG build backend && docker compose --project-name cdzl $COMPOSE_FILE_ARG up -d backend"
    log "backend 已重启"
}

deploy_frontend() {
    log "构建并重启 frontend..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c "cd '$PROJECT_DIR' && (docker stop cdzl-frontend 2>/dev/null || true) && (docker rm cdzl-frontend 2>/dev/null || true) && docker compose --project-name cdzl $COMPOSE_FILE_ARG build frontend && docker compose --project-name cdzl $COMPOSE_FILE_ARG up -d frontend"
    log "frontend 已重启"
    sync_frontend_cloud
}

deploy_models() {
    log "构建并重启 models..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c "cd '$PROJECT_DIR' && (docker stop cdzl-models 2>/dev/null || true) && (docker rm cdzl-models 2>/dev/null || true) && docker compose --project-name cdzl $COMPOSE_FILE_ARG build models && docker compose --project-name cdzl $COMPOSE_FILE_ARG up -d models"
    log "models 已重启"
}

deploy_metrics() {
    log "构建并重启 metrics..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c "cd '$PROJECT_DIR' && (docker stop cdzl-metrics 2>/dev/null || true) && (docker rm cdzl-metrics 2>/dev/null || true) && docker compose --project-name cdzl $COMPOSE_FILE_ARG build metrics && docker compose --project-name cdzl $COMPOSE_FILE_ARG up -d metrics"
    log "metrics 已重启"
}

deploy_meme() {
    log "拉取并启动表情渲染引擎..."
    cd "$PROJECT_DIR"
    echo "$SUDO_PASSWORD" | sudo -S bash -c "cd '$PROJECT_DIR' && docker compose --project-name cdzl $COMPOSE_FILE_ARG pull meme && docker compose --project-name cdzl $COMPOSE_FILE_ARG up -d --no-deps meme"
    log "meme 已启动"
}


# ===== 验证 =====
verify() {
    log "验证服务..."
    sleep 3

    local all_ok=true

    # Backend (18002)：Nest 冷启动常需 10s 以上，固定 sleep 3 会误报失败。
    local be_status=""
    for _ in $(seq 1 15); do
        be_status=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 2 --max-time 3 \
            http://127.0.0.1:18002/api/v1/auth/login \
            -X POST -H "Content-Type: application/json" \
            -d "{\"username\":\"$ADMIN_USERNAME\",\"password\":\"$ADMIN_PASSWORD\"}" 2>&1)
        if [ "$be_status" = "200" ] || [ "$be_status" = "401" ]; then break; fi
        sleep 2
    done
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

# ===== 自动生成并发布系统公告 =====
publish_announcement() {
    log "正在生成系统公告..."
    
    cd "$PROJECT_DIR"
    
    # 获取最近的 tag
    local last_tag=$(git describe --tags --abbrev=0 2>/dev/null || echo "")
    local range="${last_tag:+$last_tag..}HEAD"
    
    # 读取 git commit
    local commits=$(git log $range --pretty=format:"%s" --no-merges 2>/dev/null)
    local commit_count=$(echo "$commits" | grep -c . 2>/dev/null || echo "0")
    
    if [ "$commit_count" -eq 0 ]; then
        log "没有新的提交，跳过公告生成"
        return
    fi
    
    log "检测到 $commit_count 条新提交"
    
    # 从 git tag 读取版本号（优先，配合 GitHub Release 联动）
    local version=$(git describe --tags --abbrev=0 2>/dev/null || echo "")
    
    # 生成正式文案
    local title="系统更新公告"
    local content="亲爱的用户，超导智联已完成最新升级：\n\n"
    
    # 分类提交
    local has_feat=false
    local has_fix=false
    local has_refactor=false
    local feat_list=""
    local fix_list=""
    local refactor_list=""
    
    while IFS= read -r line; do
        if echo "$line" | grep -qE "^feat[:(]"; then
            has_feat=true
            local desc=$(echo "$line" | sed 's/^feat[:( ]*//' | sed 's/`[^`]*`//g' | sed 's/#[0-9]*//g' | sed 's/(.*)//g' | xargs)
            feat_list="$feat_list\n✦ $desc"
        elif echo "$line" | grep -qE "^fix[:(]"; then
            has_fix=true
            local desc=$(echo "$line" | sed 's/^fix[:( ]*//' | sed 's/`[^`]*`//g' | sed 's/#[0-9]*//g' | sed 's/(.*)//g' | xargs)
            fix_list="$fix_list\n✦ $desc"
        elif echo "$line" | grep -qE "^refactor[:(]"; then
            has_refactor=true
            local desc=$(echo "$line" | sed 's/^refactor[:( ]*//' | sed 's/`[^`]*`//g' | sed 's/#[0-9]*//g' | sed 's/(.*)//g' | xargs)
            refactor_list="$refactor_list\n✦ $desc"
        fi
    done <<< "$commits"
    
    if [ "$has_feat" = true ]; then
        content="${content}**【新功能】**\n${feat_list}\n\n"
    fi
    if [ "$has_fix" = true ]; then
        content="${content}**【问题修复】**\n${fix_list}\n\n"
    fi
    if [ "$has_refactor" = true ]; then
        content="${content}**【优化改进】**\n${refactor_list}\n\n"
    fi
    
    content="${content}感谢您的使用与支持！"
    
    # 获取管理员 token（使用配置的管理员账号登录）
    local login_resp=$(curl -s -X POST http://127.0.0.1:18002/api/v1/auth/login \
        -H "Content-Type: application/json" \
        -d "{\"username\":\"$ADMIN_USERNAME\",\"password\":\"$ADMIN_PASSWORD\"}" 2>/dev/null)
    local token=$(echo "$login_resp" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{const j=JSON.parse(d);console.log(j.data?.accessToken||j.accessToken||'')}catch{console.log('')}})" 2>/dev/null)
    
    if [ -z "$token" ]; then
        warn "无法获取管理员 token，跳过自动发布公告"
        return
    fi
    
    # 调用 API 创建公告
    local payload=$(node -e "
        console.log(JSON.stringify({
            title: '$title',
            content: $(echo -e "$content" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.stringify(d)))"),
            version: '$version',
            type: 'update',
            commitRange: '$range'
        }))
    " 2>/dev/null)
    
    local api_resp=$(curl -s -X POST http://127.0.0.1:18002/api/v1/announcements/admin \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $token" \
        -d "$payload" 2>/dev/null)
    
    if echo "$api_resp" | grep -q '"id"'; then
        log "系统公告已自动发布 ✅"
    else
        warn "公告发布可能失败: $api_resp"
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
        deploy_meme
        deploy_backend
        deploy_frontend
        deploy_models
        deploy_metrics
        verify
        publish_announcement
        sync_cloud_nginx
        ;;
    backend)
        deploy_backend
        verify
        publish_announcement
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
    meme)
        deploy_meme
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
        echo "用法: bash deploy.sh [all|backend|frontend|models|metrics|meme|verify|push|cloud]"
        exit 1
        ;;
esac

echo ""
log "部署完成 $(date '+%Y-%m-%d %H:%M:%S')"
