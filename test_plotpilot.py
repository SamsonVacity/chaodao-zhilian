import urllib.request, json, sys

BASE = 'http://127.0.0.1:18002'
PLOT_BASE = 'http://127.0.0.1:18005'
ENGINE_BASE = 'http://127.0.0.1:18006'
TOKEN = None
NOVEL_ID = None
CHAPTER_ID = None
CHARACTER_ID = None
passed = 0
failed = 0
errors = []

def req(method, url, body=None, base=BASE):
    headers = {'Content-Type': 'application/json'}
    if TOKEN:
        headers['Authorization'] = f'Bearer {TOKEN}'
    data = json.dumps(body).encode() if body else None
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        resp = urllib.request.urlopen(r, timeout=30)
        return resp.getcode(), json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()[:500]
        return e.code, {'error': body}
    except Exception as e:
        return 0, {'error': str(e)}

def test(name, result):
    global passed, failed, errors
    code, data = result
    ok = 200 <= code < 300
    status = 'PASS' if ok else 'FAIL'
    print(f'  [{status}] {name} (HTTP {code})')
    if not ok:
        err = json.dumps(data, ensure_ascii=False)[:300]
        print(f'         {err}')
        failed += 1
        errors.append((name, err))
    else:
        passed += 1
    return ok

def get_id(data):
    if isinstance(data, dict):
        if 'id' in data: return data['id']
        if 'data' in data:
            d = data['data']
            if isinstance(d, dict) and 'id' in d: return d['id']
    return None

print('='*60)
print('PlotPilot 联调测试报告')
print('='*60)

# Step 1: Login
print('\n--- 1. 认证 ---')
code, r = req('POST', f'{BASE}/api/v1/auth/login', {'username':'samson','password':'***REDACTED***'})
login_ok = code == 200 and r.get('data', {}).get('accessToken')
TOKEN = r.get('data', {}).get('accessToken') if login_ok else None
test('POST /auth/login (登录)', (code, r))
if not TOKEN:
    print('无法登录，终止测试')
    sys.exit(1)

# Step 2: Health
print('\n--- 2. 基础连通性 ---')
test('GET /health (PlotPilot)', req('GET', f'{PLOT_BASE}/api/v1/plot/health', base=PLOT_BASE))
test('GET /health (Engine)', req('GET', f'{ENGINE_BASE}/api/v1/engine/health', base=ENGINE_BASE))

# Step 3: Novels
print('\n--- 3. 小说管理 (Novels) ---')
test('GET /novels (列表)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels', base=PLOT_BASE))

code, r = req('POST', f'{PLOT_BASE}/api/v1/plot/novels', {
    'title': '联调测试小说', 'genre': '玄幻', 'synopsis': '用于联调测试'
}, base=PLOT_BASE)
test('POST /novels (创建)', (code, r))
NOVEL_ID = get_id(r)

if NOVEL_ID:
    print(f'         Novel ID: {NOVEL_ID}')
    test(f'GET /novels/{NOVEL_ID} (详情)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}', base=PLOT_BASE))
    test(f'PATCH /novels/{NOVEL_ID} (更新)', req('PATCH', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}', {
        'title': '联调测试小说(已更新)'
    }, base=PLOT_BASE))
    test(f'PUT /novels/{NOVEL_ID}/stage (阶段)', req('PUT', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/stage', {
        'stage': 'planning'
    }, base=PLOT_BASE))
    test(f'GET /novels/{NOVEL_ID}/statistics (统计)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/statistics', base=PLOT_BASE))
else:
    test('POST /novels (无ID返回)', (0, r))

# Step 4: Chapters
print('\n--- 4. 章节管理 (Chapters) ---')
if NOVEL_ID:
    test('GET /chapters (列表)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/chapters', base=PLOT_BASE))

    code, r = req('POST', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/chapters', {
        'title': '第一章 序章', 'number': 1, 'content': '测试内容...'
    }, base=PLOT_BASE)
    test('POST /chapters (创建)', (code, r))
    CHAPTER_ID = get_id(r)

    if CHAPTER_ID:
        test(f'GET /chapters/{CHAPTER_ID} (详情)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/chapters/{CHAPTER_ID}', base=PLOT_BASE))
        test(f'PATCH /chapters/{CHAPTER_ID} (更新)', req('PATCH', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/chapters/{CHAPTER_ID}', {
            'title': '第一章 序章(修订)'
        }, base=PLOT_BASE))

# Step 5: Bible
print('\n--- 5. 圣经管理 (Bible) ---')
if NOVEL_ID:
    test('GET /bible (圣经)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/bible', base=PLOT_BASE))
    test('GET /characters (角色列表)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/characters', base=PLOT_BASE))

    code, r = req('POST', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/characters', {
        'name': '测试主角', 'role': 'protagonist', 'description': '测试用主角'
    }, base=PLOT_BASE)
    test('POST /characters (创建角色)', (code, r))
    CHARACTER_ID = get_id(r)

    test('GET /locations (地点)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/locations', base=PLOT_BASE))
    test('GET /world-settings (世界设定)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/world-settings', base=PLOT_BASE))
    test('GET /timeline-notes (时间线)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/timeline-notes', base=PLOT_BASE))
    test('GET /relationships (关系)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/relationships', base=PLOT_BASE))

# Step 6: Planning
print('\n--- 6. 规划管理 (Planning) ---')
if NOVEL_ID:
    test('GET /story-nodes (故事节点)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/story-nodes', base=PLOT_BASE))
    test('GET /storylines (故事线)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/storylines', base=PLOT_BASE))
    test('GET /plot-arcs (情节弧)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/plot-arcs', base=PLOT_BASE))
    test('GET /plot-points (情节点)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/plot-points', base=PLOT_BASE))
    test('GET /foreshadowings (伏笔)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/foreshadowings', base=PLOT_BASE))

# Step 7: LLM
print('\n--- 7. LLM 配置 ---')
test('GET /llm/profiles', req('GET', f'{PLOT_BASE}/api/v1/plot/llm/profiles', base=PLOT_BASE))
test('GET /llm/prompts', req('GET', f'{PLOT_BASE}/api/v1/plot/llm/prompts', base=PLOT_BASE))
test('GET /llm/variables', req('GET', f'{PLOT_BASE}/api/v1/plot/llm/variables', base=PLOT_BASE))

# Step 8: Generation
print('\n--- 8. AI 生成 ---')
if NOVEL_ID:
    test('GET /generation-presets', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/generation-presets', base=PLOT_BASE))
    test('GET /generation-runs', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/generation-runs', base=PLOT_BASE))
    test('GET /generation-templates', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/generation-templates', base=PLOT_BASE))

# Step 9: Engine
print('\n--- 9. Python 引擎 (cdzl-engine) ---')
test('Engine /health', req('GET', f'{ENGINE_BASE}/api/v1/engine/health', base=ENGINE_BASE))
if NOVEL_ID:
    test('Engine 伏笔注册表', req('GET', f'{ENGINE_BASE}/api/v1/engine/foreshadowings?novel_id={NOVEL_ID}', base=ENGINE_BASE))
    test('Engine 张力心电图', req('GET', f'{ENGINE_BASE}/api/v1/engine/tension-ecg?novel_id={NOVEL_ID}', base=ENGINE_BASE))
    test('Engine 风格分析', req('GET', f'{ENGINE_BASE}/api/v1/engine/style-analysis?novel_id={NOVEL_ID}', base=ENGINE_BASE))

# Step 10: Autopilot
print('\n--- 10. Autopilot 自动状态机 ---')
if NOVEL_ID:
    test('GET /autopilot/status', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/autopilot/status', base=PLOT_BASE))

# Step 11: Knowledge
print('\n--- 11. 知识图谱 ---')
if NOVEL_ID:
    test('GET /knowledge-triples', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/knowledge-triples', base=PLOT_BASE))
    test('GET /chapter-summaries', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/chapter-summaries', base=PLOT_BASE))

# Step 12: Extended modules
print('\n--- 12. 扩展模块 ---')
if NOVEL_ID:
    test('GET /workflows (工作流)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/workflows', base=PLOT_BASE))
    test('GET /props (道具)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/props', base=PLOT_BASE))
    test('GET /checkpoints (检查点)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/checkpoints', base=PLOT_BASE))
    test('GET /vectors (向量索引)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/vectors', base=PLOT_BASE))
    test('GET /evolution-states (演化状态)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/evolution-states', base=PLOT_BASE))
    test('GET /memory-atoms (记忆原子)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/memory-atoms', base=PLOT_BASE))
    test('GET /snapshots (快照)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/snapshots', base=PLOT_BASE))
    test('GET /codex (知识典)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/codex-entries', base=PLOT_BASE))
    test('GET /audit-logs (审计)', req('GET', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/audit-logs', base=PLOT_BASE))

# Step 13: Auth protection
print('\n--- 13. 认证保护 ---')
old_token = TOKEN
TOKEN = None
code, r = req('GET', f'{PLOT_BASE}/api/v1/plot/novels', base=PLOT_BASE)
TOKEN = old_token
ok = code == 401
status = 'PASS' if ok else 'FAIL'
print(f'  [{status}] 无Token访问受保护API (HTTP {code}, 期望401)')
if ok: passed += 1
else: failed += 1

# Step 14: Cleanup
print('\n--- 14. 清理 ---')
if CHARACTER_ID and NOVEL_ID:
    test(f'DELETE /characters/{CHARACTER_ID}', req('DELETE', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/characters/{CHARACTER_ID}', base=PLOT_BASE))
if CHAPTER_ID and NOVEL_ID:
    test(f'DELETE /chapters/{CHAPTER_ID}', req('DELETE', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}/chapters/{CHAPTER_ID}', base=PLOT_BASE))
if NOVEL_ID:
    test(f'DELETE /novels/{NOVEL_ID}', req('DELETE', f'{PLOT_BASE}/api/v1/plot/novels/{NOVEL_ID}', base=PLOT_BASE))

# Summary
print('\n' + '='*60)
print(f'联调结果: {passed} PASS / {failed} FAIL / {passed+failed} TOTAL')
if errors:
    print('失败详情:')
    for name, err in errors:
        print(f'  - {name}: {err[:150]}')
print('='*60)
