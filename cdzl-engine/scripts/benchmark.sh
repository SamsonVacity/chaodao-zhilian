#!/bin/bash
# ============================================================================
# cdzl-engine 性能基准测试脚本
# ============================================================================
set -euo pipefail

HOST="${HOST:-localhost}"
PORT="${PORT:-18006}"
ITERATIONS="${ITERATIONS:-10}"

echo "=========================================="
echo " cdzl-engine 性能基准"
echo " 目标: http://${HOST}:${PORT}"
echo " 迭代: $ITERATIONS"
echo "=========================================="
echo ""

# ─── 基准: GET /health ───
echo "━━━ GET /health ━━━"
TOTAL_MS=0
for i in $(seq 1 $ITERATIONS); do
    START=$(python3 -c "import time; print(int(time.time()*1000))" 2>/dev/null || python -c "import time; print(int(time.time()*1000))")
    curl -s "http://${HOST}:${PORT}/health" > /dev/null
    END=$(python3 -c "import time; print(int(time.time()*1000))" 2>/dev/null || python -c "import time; print(int(time.time()*1000))")
    ELAPSED=$((END - START))
    TOTAL_MS=$((TOTAL_MS + ELAPSED))
    echo "  [$i/$ITERATIONS] ${ELAPSED}ms"
done
AVG=$((TOTAL_MS / ITERATIONS))
echo "  平均: ${AVG}ms"

# ─── 基准: GET /api/v1/themes ───
echo ""
echo "━━━ GET /api/v1/themes ━━━"
TOTAL_MS=0
for i in $(seq 1 $ITERATIONS); do
    START=$(python3 -c "import time; print(int(time.time()*1000))" 2>/dev/null || python -c "import time; print(int(time.time()*1000))")
    curl -s "http://${HOST}:${PORT}/api/v1/themes" > /dev/null
    END=$(python3 -c "import time; print(int(time.time()*1000))" 2>/dev/null || python -c "import time; print(int(time.time()*1000))")
    ELAPSED=$((END - START))
    TOTAL_MS=$((TOTAL_MS + ELAPSED))
    echo "  [$i/$ITERATIONS] ${ELAPSED}ms"
done
AVG=$((TOTAL_MS / ITERATIONS))
echo "  平均: ${AVG}ms"

# ─── 系统资源 ───
echo ""
echo "━━━ 系统资源 ━━━"
echo "  CPU:  $(top -bn1 | grep "Cpu(s)" | awk '{print $2}' | cut -d'%' -f1 2>/dev/null || echo "N/A")%"
if command -v free &>/dev/null; then
    echo "  Mem:  $(free -h | grep Mem | awk '{print $3"/"$2}')"
fi
if command -v df &>/dev/null; then
    echo "  Disk: $(df -h / | tail -1 | awk '{print $3"/"$2" ("$5")"}')"
fi

echo ""
echo "=========================================="
echo " 基准测试完成"
echo "=========================================="
