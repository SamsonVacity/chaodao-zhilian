#!/bin/bash
# 同步 nginx.conf 到云服务器
# 用法: bash sync-nginx.sh

set -e

REMOTE="root@YOUR_DEPLOY_HOST"
SSH_KEY="$HOME/.ssh/taobei_ed25519"
LOCAL_CONF="$(cd "$(dirname "$0")" && pwd)/nginx.conf"
REMOTE_CONF="/etc/nginx/sites-enabled/superlink"

echo "📡 同步 nginx.conf 到云服务器..."

# 先备份
ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$REMOTE" "sudo cp $REMOTE_CONF ${REMOTE_CONF}.bak" 2>/dev/null

# 读取本地 nginx.conf，提取 location 块，生成云服务器格式
# 云服务器的 nginx 需要转发到 Tailscale IP
ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$REMOTE" "sudo cat > $REMOTE_CONF" << 'REMOTESERVER'
server {
    server_name www.cdzl.cloud cdzl.cloud;

    # PlotPilot API 转发
    location /plotpilot/api/ {
        proxy_pass http://YOUR_HOST_IP:18005/plotpilot/api/;
        proxy_redirect /plotpilot/api/ /plotpilot/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 审计 WebSocket
    location /audit/ {
        proxy_pass http://YOUR_HOST_IP:18002/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Drama Workshop 短剧工坊
    location /drama/ {
        proxy_pass http://YOUR_HOST_IP:3300/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSSH 静态资源（/ssh/ 路径）
    location /ssh/ {
        proxy_pass http://YOUR_HOST_IP:3400/ssh/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSSH 终端
    location /webssh/ {
        proxy_pass http://YOUR_HOST_IP:3400/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # PlotPilot 墨枢 — 前端 SPA 和 API 统一由内网 nginx 18000 处理
    location /plotpilot/ {
        proxy_pass http://YOUR_HOST_IP:18000/plotpilot/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # AI 模型管理服务
    location /api/v1/models/ {
        proxy_pass http://YOUR_HOST_IP:18003/api/v1/models/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 前端（Web UI）
    location / {
        proxy_pass http://YOUR_HOST_IP:18000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 后端 API
    location /api/ {
        proxy_pass http://YOUR_HOST_IP:18002;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # admin-api/auth → backend（9000）
    location /admin-api/auth/ {
        proxy_pass http://YOUR_HOST_IP:18002/api/v1/auth/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # admin-api → admin-backend（3100）
    location /admin-api/ {
        proxy_pass http://YOUR_HOST_IP:18002/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # AI 助手（WebSocket + HTTP）
    location /admin/ai-assistant {
        proxy_pass http://YOUR_HOST_IP:18000/admin/ai-assistant/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # 仪表盘 API
    location /metrics-api/ {
        proxy_pass http://YOUR_HOST_IP:18004/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Socket.IO（后端 WebSocket）
    location /socket.io/ {
        proxy_pass http://YOUR_HOST_IP:18002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # WebSocket SSH 终端管理
    location /ws/ssh {
        proxy_pass http://YOUR_HOST_IP:18004;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/www.cdzl.cloud/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.cdzl.cloud/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
}

server {
    if ($host = cdzl.cloud) {
        return 301 https://$host$request_uri;
    }
    if ($host = www.cdzl.cloud) {
        return 301 https://$host$request_uri;
    }
    listen 80;
    server_name www.cdzl.cloud cdzl.cloud;
    return 404;
}
REMOTESERVER

# 测试配置
ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$REMOTE" "sudo nginx -t" && \
ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$REMOTE" "sudo systemctl reload nginx" && \
echo "✅ nginx 配置已同步并重载" || \
echo "❌ 配置测试失败，已回滚"
