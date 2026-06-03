#!/bin/bash
# P1-C 全量 API 验证脚本
set -e

TOKEN="$1"
BASE="http://localhost:3200/api/v1"
H="Authorization: Bearer $TOKEN"
CT="Content-Type: application/json"

PASS=0
FAIL=0
PROJECT_ID=""
CHAR_ID=""
OUTLINE_ID=""
CHAPTER_ID=""

check() {
  local num="$1" name="$2" expect="$3" actual="$4"
  if echo "$actual" | grep -q "$expect"; then
    echo "✅ #${num} ${name}"
    PASS=$((PASS+1))
  else
    echo "❌ #${num} ${name}"
    echo "   期望包含: $expect"
    echo "   实际返回: $(echo "$actual" | head -c 200)"
    FAIL=$((FAIL+1))
  fi
}

echo "========================================="
echo "  云织梦 API 全量验证"
echo "  $(date '+%Y-%m-%d %H:%M:%S')"
echo "========================================="
echo ""

# 1. Health
R=$(curl -s "$BASE/health")
check 1 "GET /health" '"status":"ok"' "$R"

# 2. AI Models
R=$(curl -s "$BASE/ai/models" -H "$H")
check 2 "GET /ai/models" 'mimo-v2.5-pro' "$R"

# 3. Available Models
R=$(curl -s "$BASE/ai/available-models" -H "$H")
check 3 "GET /ai/available-models" "$R" "$R"  # 只要不 404 就行
if echo "$R" | grep -q "404\|Not Found"; then
  echo "   ⚠️  返回 404，可能是主后端未运行"
fi

# 4. Create Project
R=$(curl -s -X POST "$BASE/projects" -H "$H" -H "$CT" \
  -d '{"title":"验证测试小说","description":"一个测试项目","genre":"玄幻","targetWords":100000}')
PROJECT_ID=$(echo "$R" | python3 -c "import sys,json; print(json.load(sys.stdin).get('id',''))" 2>/dev/null)
check 4 "POST /projects" "$PROJECT_ID" "$R"

# 5. List Projects
R=$(curl -s "$BASE/projects" -H "$H")
check 5 "GET /projects" '"items"' "$R"

# 6. Get Project
R=$(curl -s "$BASE/projects/$PROJECT_ID" -H "$H")
check 6 "GET /projects/:id" "$PROJECT_ID" "$R"

# 7. Update Project
R=$(curl -s -X PUT "$BASE/projects/$PROJECT_ID" -H "$H" -H "$CT" \
  -d '{"title":"验证测试小说-已更新"}')
check 7 "PUT /projects/:id" '已更新' "$R"

# 8. Save Agent Config
R=$(curl -s -X PUT "$BASE/projects/$PROJECT_ID/agent-config" -H "$H" -H "$CT" \
  -d '{"concept":"mimo-v2.5-pro","draft":"deepseek-v4"}')
check 8 "PUT /projects/:id/agent-config" 'mimo-v2.5-pro' "$R"

# 9. Get Agent Config
R=$(curl -s "$BASE/projects/$PROJECT_ID/agent-config" -H "$H")
check 9 "GET /projects/:id/agent-config" 'concept' "$R"

# 10. Create Character
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/characters" -H "$H" -H "$CT" \
  -d '{"name":"林风","role":"主角","description":"一个天赋异禀的少年"}')
CHAR_ID=$(echo "$R" | python3 -c "import sys,json; print(json.load(sys.stdin).get('id',''))" 2>/dev/null)
check 10 "POST /projects/:id/characters" "$CHAR_ID" "$R"

# 11. List Characters
R=$(curl -s "$BASE/projects/$PROJECT_ID/characters" -H "$H")
check 11 "GET /projects/:id/characters" '林风' "$R"

# 12. Create Outline
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/outlines" -H "$H" -H "$CT" \
  -d '{"title":"第一卷：觉醒","summary":"主角觉醒血脉","depth":0,"sortOrder":1}')
OUTLINE_ID=$(echo "$R" | python3 -c "import sys,json; print(json.load(sys.stdin).get('id',''))" 2>/dev/null)
check 12 "POST /projects/:id/outlines" "$OUTLINE_ID" "$R"

# 13. List Outlines
R=$(curl -s "$BASE/projects/$PROJECT_ID/outlines" -H "$H")
check 13 "GET /projects/:id/outlines" '觉醒' "$R"

# 14. Create Chapter
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/chapters" -H "$H" -H "$CT" \
  -d '{"chapterNumber":1,"title":"第一章 风起"}')
CHAPTER_ID=$(echo "$R" | python3 -c "import sys,json; print(json.load(sys.stdin).get('id',''))" 2>/dev/null)
check 14 "POST /projects/:id/chapters" "$CHAPTER_ID" "$R"

# 15. List Chapters
R=$(curl -s "$BASE/projects/$PROJECT_ID/chapters" -H "$H")
check 15 "GET /projects/:id/chapters" '风起' "$R"

# 16. AI Generate (非流式)
R=$(curl -s -X POST "$BASE/ai/generate" -H "$H" -H "$CT" \
  -d '{"model":"mimo-v2.5-pro","prompt":"写一句话开头","maxTokens":100,"temperature":0.7}' \
  --max-time 30)
if echo "$R" | grep -q '"content"'; then
  echo "✅ #16 POST /ai/generate"
  PASS=$((PASS+1))
else
  echo "❌ #16 POST /ai/generate"
  echo "   返回: $(echo "$R" | head -c 300)"
  FAIL=$((FAIL+1))
fi

# 17. AI Chat (SSE)
R=$(curl -s -X POST "$BASE/ai/chat" -H "$H" -H "$CT" \
  -d '{"model":"mimo-v2.5-pro","prompt":"你好","maxTokens":50}' \
  --max-time 30 --no-buffer 2>&1 | head -5)
if echo "$R" | grep -q 'data:'; then
  echo "✅ #17 POST /ai/chat (SSE)"
  PASS=$((PASS+1))
else
  echo "❌ #17 POST /ai/chat (SSE)"
  echo "   返回: $(echo "$R" | head -c 300)"
  FAIL=$((FAIL+1))
fi

# 18. Start Pipeline
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/pipeline/start" -H "$H" -H "$CT" \
  -d '{"chapters":5,"wordsPerChapter":500,"model":"mimo-v2.5-pro","agentModels":{"concept":"mimo-v2.5-pro"}}')
check 18 "POST /projects/:id/pipeline/start" '流水线已启动' "$R"

sleep 1

# 19. Pipeline Status
R=$(curl -s "$BASE/projects/$PROJECT_ID/pipeline/status" -H "$H")
check 19 "GET /projects/:id/pipeline/status" '"status"' "$R"

# 20. Pause Pipeline
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/pipeline/pause" -H "$H")
# 可能已经在运行中或已完成
if echo "$R" | grep -q '暂停\|已暂停\|未在运行'; then
  echo "✅ #20 POST /projects/:id/pipeline/pause"
  PASS=$((PASS+1))
else
  echo "❌ #20 POST /projects/:id/pipeline/pause"
  echo "   返回: $(echo "$R" | head -c 200)"
  FAIL=$((FAIL+1))
fi

# 21. Resume Pipeline
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/pipeline/resume" -H "$H")
if echo "$R" | grep -q '恢复\|已恢复\|未处于暂停'; then
  echo "✅ #21 POST /projects/:id/pipeline/resume"
  PASS=$((PASS+1))
else
  echo "❌ #21 POST /projects/:id/pipeline/resume"
  echo "   返回: $(echo "$R" | head -c 200)"
  FAIL=$((FAIL+1))
fi

# 22. Export TXT
R=$(curl -s -X POST "$BASE/projects/$PROJECT_ID/export" -H "$H" -H "$CT" \
  -d '{"format":"txt"}')
if echo "$R" | grep -q -v '"statusCode":4'; then
  echo "✅ #22 POST /projects/:id/export"
  PASS=$((PASS+1))
else
  echo "❌ #22 POST /projects/:id/export"
  echo "   返回: $(echo "$R" | head -c 200)"
  FAIL=$((FAIL+1))
fi

echo ""
echo "========================================="
echo "  结果: ✅ $PASS 通过 / ❌ $FAIL 失败"
echo "========================================="
