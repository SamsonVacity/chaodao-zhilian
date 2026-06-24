#!/bin/bash
# ============================================================================
# cdzl-engine 健康检查脚本
# ============================================================================
set -euo pipefail

HOST="${HOST:-localhost}"
PORT="${PORT:-18006}"
TIMEOUT="${TIMEOUT:-10}"

echo "=========================================="
echo " cdzl-engine 健康检查"
echo " 目标: http://${HOST}:${PORT}"
echo "=========================================="
echo ""

# ─── 进程检查 ───
echo "[1/4] 进程状态..."
PID=$(pgrep -f "uvicorn main:app" 2>/dev/null || echo "")
if [ -n "$PID" ]; then
    echo "  ✅ 运行中 (PID: $PID)"
else
    echo "  ⚠️  未检测到运行进程"
fi

# ─── HTTP 健康端点 ───
echo "[2/4] HTTP 健康检查..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time "$TIMEOUT" "http://${HOST}:${PORT}/health" 2>/dev/null || echo "000")
if [ "$HTTP_CODE" = "200" ]; then
    echo "  ✅ /health 返回 200"
else
    echo "  ❌ /health 返回 $HTTP_CODE"
fi

# ─── 根路径检查 ───
echo "[3/4] 根路径..."
ROOT_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time "$TIMEOUT" "http://${HOST}:${PORT}/" 2>/dev/null || echo "000")
if [ "$ROOT_CODE" = "200" ]; then
    echo "  ✅ / 返回 200"
else
    echo "  ⚠️  / 返回 $ROOT_CODE"
fi

# ─── LLM 连通性 ───
echo "[4/4] LLM API 连通性..."
LLM_BASE="${LLM_API_BASE:-https://api.openai.com/v1}"
LLM_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "$LLM_BASE/models" 2>/dev/null || echo "000")
if [ "$LLM_CODE" = "200" ]; then
    echo "  ✅ LLM API 可访问"
else
    echo "  ⚠️  LLM API 不可达 ($LLM_CODE)"
fi

echo ""
echo "=========================================="
echo " 检查完成"
echo "=========================================="
