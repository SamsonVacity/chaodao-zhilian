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
echo "📦 [1/5] 推送代码到 GitHub..."
git push origin master
echo "✅ 已推送"

# 2. 云服务器拉取最新代码
echo ""
echo "📥 [2/5] 云服务器拉取代码..."
ssh ${SSH_OPTS} ${SERVER} "cd ${REMOTE_DIR} && git pull origin master"
echo "✅ 代码已同步"

# 3. 构建后端
echo ""
echo "🔧 [3/5] 构建后端..."
ssh ${SSH_OPTS} ${SERVER} "cd ${REMOTE_DIR}/backend && npm install && npm run build"
echo "✅ 后端构建完成"

# 4. 构建前端
echo ""
echo "🎨 [4/5] 构建前端..."
ssh ${SSH_OPTS} ${SERVER} "cd ${REMOTE_DIR}/frontend && npm install && npm run build"
echo "✅ 前端构建完成"

# 5. 重启后端服务
echo ""
echo "🔄 [5/5] 重启后端服务..."
ssh ${SSH_OPTS} ${SERVER} "sudo pkill -f 'node.*main.js' 2>/dev/null; sleep 1; cd ${REMOTE_DIR}/backend && nohup node dist/main.js > /tmp/superlink.log 2>&1 &"
echo "✅ 后端已重启"

echo ""
echo "============================"
echo "🎉 部署完成！"
echo "访问: http://YOUR_DEPLOY_HOST"
