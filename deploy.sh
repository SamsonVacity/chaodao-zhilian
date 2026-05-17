#!/bin/bash
# 超导智联 - 一键部署到生产环境 (YOUR_DEPLOY_HOST)
# 用法: ./deploy.sh

set -e

SERVER="ubuntu@YOUR_DEPLOY_HOST"
REMOTE_DIR="/home/ubuntu/superlink"
SSH_OPTS="-o StrictHostKeyChecking=no"

echo "🚀 超导智联 - 部署生产环境"
echo "============================"

# 1. 推送本地代码到 GitHub
echo ""
echo "📦 [1/6] 推送代码到 GitHub..."
git push origin master
echo "✅ 已推送"

# 2. 云服务器拉取最新代码
echo ""
echo "📥 [2/6] 云服务器拉取代码..."
ssh ${SSH_OPTS} ${SERVER} "cd ${REMOTE_DIR} && git pull origin master"
echo "✅ 代码已同步"

# 3. 构建后端（自动生成 .env）
echo ""
echo "🔧 [3/6] 构建后端（自动生成 .env）..."
ssh ${SSH_OPTS} ${SERVER} "cd ${REMOTE_DIR}/backend && test -f .env || cp .env.example .env && npm install && npm run build"
echo "✅ 后端构建完成"

# 4. 构建前端（自动生成 .env）
echo ""
echo "🎨 [4/6] 构建前端（自动生成 .env）..."
ssh ${SSH_OPTS} ${SERVER} "cd ${REMOTE_DIR}/frontend && test -f .env || cp .env.example .env && npm install && npm run build"
echo "✅ 前端构建完成"

# 5. 重启后端服务（pm2）
echo ""
echo "🔄 [5/6] 重启后端服务..."
ssh ${SSH_OPTS} ${SERVER} "pm2 restart superlink-api --update-env || pm2 start ${REMOTE_DIR}/backend/dist/main.js --name superlink-api"
echo "✅ 后端已重启"

# 6. 重载 Nginx
echo ""
echo "🌐 [6/6] 重载 Nginx..."
ssh ${SSH_OPTS} ${SERVER} "sudo nginx -t && sudo nginx -s reload"
echo "✅ Nginx 已重载"

echo ""
echo "============================"
echo "🎉 部署完成！"
echo "访问: http://YOUR_DEPLOY_HOST"
