import urllib.request, json, sys

BASE = 'http://127.0.0.1:18002'
PLOT_BASE = 'http://127.0.0.1:18005'
ENGINE_BASE = 'http://127.0.0.1:18006'
TOKEN = None
NOVEL_ID = None
CHAPTER_ID = None
CHAR_ID = None
passed = 0
failed = 0
errors = []

def req(method, url, body=None, base=BASE):
    headers = {'Content-Type': 'application/json'}
    if TOKEN:
        headers['Authorization'] = 'Bearer ' + TOKEN
    data = json.dumps(body).encode() if body else None
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        resp = urllib.request.urlopen(r, timeout=30)
        return resp.getcode(), json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, {'error': e.read().decode()[:500]}
    except Exception as e:
        return 0, {'error': str(e)}

def test(name, result):
    global passed, failed, errors
    code, data = result
    ok = 200 <= code < 300
    status = 'OK' if ok else 'FAIL'
    print('  [' + status + '] ' + name + ' (HTTP ' + str(code) + ')')
    if not ok:
        err = json.dumps(data, ensure_ascii=False)[:300]
        print('         ' + err)
        failed += 1
        errors.append((name, err))
    else:
        passed += 1
    return ok

def get_id(data):
    if isinstance(data, dict):
        if 'id' in data:
            return data['id']
    return None

print('='*60)
print('PlotPilot 联调测试报告 v2')
print('='*60)

# ===== 1. AUTH =====
print('\n### 1. 认证 (cdzl-backend:18002) ###')
code, r = req('POST', BASE + '/api/v1/auth/login',
              {'username': 'samson', 'password': '***REDACTED***'})
login_ok = code == 200 and isinstance(r, dict) and r.get('data', {}).get('accessToken')
TOKEN = r.get('data', {}).get('accessToken') if login_ok else None
test('POST /api/v1/auth/login', (code, r))
if not TOKEN:
    print('FAIL: Cannot login, aborting.')
    sys.exit(1)
print('  Token obtained (length=' + str(len(TOKEN)) + ')')

# ===== 2. HEALTH =====
print('\n### 2. 基础连通性 ###')
code, r = req('GET', ENGINE_BASE + '/health', base=ENGINE_BASE)
test('Engine GET /health', (code, r))
if code == 200:
    print('  Engine: ' + json.dumps(r, ensure_ascii=False))

# Try to discover plotpilot health
for hp in ['/health', '/', '/api/v1/plot']:
    code, r = req('GET', PLOT_BASE + hp, base=PLOT_BASE)
    if code == 200:
        test('PlotPilot GET ' + hp, (code, r))
        break
else:
    print('  [INFO] PlotPilot has no dedicated health endpoint (uses /novels as probe)')

# ===== 3. NOVELS =====
print('\n### 3. 小说管理 (Novels) ###')
code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels', base=PLOT_BASE)
test('GET /api/v1/plot/novels (列表)', (code, r))

# Create novel with slug
import time
slug = 'test-' + str(int(time.time()))
code, r = req('POST', PLOT_BASE + '/api/v1/plot/novels', {
    'title': '联调测试小说',
    'genre': '玄幻',
    'synopsis': '用于联调测试的小说',
    'slug': slug
}, base=PLOT_BASE)
test('POST /api/v1/plot/novels (创建, slug=' + slug + ')', (code, r))
NOVEL_ID = get_id(r)
if NOVEL_ID:
    print('  Novel ID: ' + NOVEL_ID)
else:
    print('  WARN: Could not extract novel ID from response')

if NOVEL_ID:
    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID, base=PLOT_BASE)
    test('GET /api/v1/plot/novels/' + NOVEL_ID + ' (详情)', (code, r))

    code, r = req('PATCH', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID, {
        'title': '联调测试小说(已更新)'
    }, base=PLOT_BASE)
    test('PATCH /api/v1/plot/novels/' + NOVEL_ID + ' (更新)', (code, r))

    code, r = req('PUT', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/stage', {
        'stage': 'planning'
    }, base=PLOT_BASE)
    test('PUT /api/v1/plot/novels/' + NOVEL_ID + '/stage (阶段)', (code, r))

# ===== 4. CHAPTERS =====
print('\n### 4. 章节管理 (Chapters) ###')
if NOVEL_ID:
    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/chapters', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/chapters (列表)', (code, r))

    code, r = req('POST', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/chapters', {
        'title': '第一章 序章',
        'number': 1,
        'content': '夜幕降临，星光洒落在古老的城墙上...'
    }, base=PLOT_BASE)
    test('POST /novels/' + NOVEL_ID + '/chapters (创建)', (code, r))
    CHAPTER_ID = get_id(r)
    if CHAPTER_ID:
        print('  Chapter ID: ' + CHAPTER_ID)

if CHAPTER_ID:
    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/chapters/' + CHAPTER_ID, base=PLOT_BASE)
    test('GET /chapters/' + CHAPTER_ID + ' (详情)', (code, r))

    code, r = req('PATCH', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/chapters/' + CHAPTER_ID, {
        'title': '第一章 序章(修订)'
    }, base=PLOT_BASE)
    test('PATCH /chapters/' + CHAPTER_ID + ' (更新)', (code, r))

# ===== 5. BIBLE =====
print('\n### 5. 圣经管理 (Bible) ###')
if NOVEL_ID:
    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/bible', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/bible (圣经)', (code, r))

    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/characters', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/characters (角色)', (code, r))

    code, r = req('POST', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/characters', {
        'name': '叶尘',
        'role': 'protagonist',
        'description': '落魄少年，身怀绝世灵脉'
    }, base=PLOT_BASE)
    test('POST /novels/' + NOVEL_ID + '/characters (创建角色)', (code, r))
    CHAR_ID = get_id(r)

    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/locations', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/locations (地点)', (code, r))

    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/world-settings', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/world-settings (世界设定)', (code, r))

    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/timeline-notes', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/timeline-notes (时间线)', (code, r))

    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/relationships', base=PLOT_BASE)
    test('GET /novels/' + NOVEL_ID + '/relationships (关系)', (code, r))

# ===== 6. PLANNING =====
print('\n### 6. 规划管理 (Planning) ###')
if NOVEL_ID:
    endpoints = [
        ('story-nodes', '故事节点'),
        ('storylines', '故事线'),
        ('plot-arcs', '情节弧'),
        ('plot-points', '情节点'),
        ('foreshadowings', '伏笔'),
    ]
    for ep, label in endpoints:
        code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/' + ep, base=PLOT_BASE)
        test('GET /' + ep + ' (' + label + ')', (code, r))

# ===== 7. LLM =====
print('\n### 7. LLM 配置 ###')
llm_paths = [
    '/api/v1/plot/llm',
    '/api/v1/plot/llm/profiles',
    '/api/v1/plot/llm/config',
    '/api/v1/plot/config',
]
found_llm = False
for lp in llm_paths:
    code, r = req('GET', PLOT_BASE + lp, base=PLOT_BASE)
    if code == 200:
        test('LLM endpoint: ' + lp, (code, r))
        found_llm = True
        break
if not found_llm:
    print('  [INFO] LLM config endpoints not found under expected paths')

# ===== 8. GENERATION =====
print('\n### 8. AI 生成 ###')
if NOVEL_ID:
    for ep, label in [
        ('generation-presets', '生成预设'),
        ('generation-runs', '生成运行'),
        ('generation-templates', '生成模板'),
    ]:
        code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/' + ep, base=PLOT_BASE)
        test('GET /' + ep + ' (' + label + ')', (code, r))

# ===== 9. ENGINE =====
print('\n### 9. Python 引擎 (cdzl-engine) ###')

# Discover engine routes from /docs
code, r = req('GET', ENGINE_BASE + '/openapi.json', base=ENGINE_BASE)
if code == 200:
    paths = r.get('paths', {})
    print('  Engine routes found: ' + str(len(paths)))
    for p in list(paths.keys())[:20]:
        methods = list(paths[p].keys())
        print('  ' + ', '.join(methods) + ' ' + p)
    
    # Test engine endpoints
    engine_endpoints = []
    for p in paths.keys():
        if 'health' in p:
            engine_endpoints.append(p)
        elif len(engine_endpoints) < 5:
            engine_endpoints.append(p)
    
    for ep in engine_endpoints[:8]:
        url = ENGINE_BASE + ep
        if NOVEL_ID and '{' in ep:
            continue
        code, r = req('GET', url, base=ENGINE_BASE)
        test('Engine ' + ep, (code, r))
else:
    test('Engine /openapi.json', (code, r))

# ===== 10. AUTOPILOT =====
print('\n### 10. Autopilot 自动状态机 ###')
if NOVEL_ID:
    code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/autopilot/status', base=PLOT_BASE)
    test('GET /autopilot/status', (code, r))

# ===== 11. KNOWLEDGE =====
print('\n### 11. 知识图谱 ###')
if NOVEL_ID:
    for ep, label in [
        ('knowledge-triples', '三元组'),
        ('chapter-summaries', '章节摘要'),
    ]:
        code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/' + ep, base=PLOT_BASE)
        test('GET /' + ep + ' (' + label + ')', (code, r))

# ===== 12. EXTENDED =====
print('\n### 12. 扩展模块 ###')
if NOVEL_ID:
    for ep, label in [
        ('workflows', '工作流'),
        ('props', '道具'),
        ('checkpoints', '检查点'),
        ('vectors', '向量索引'),
        ('evolution-states', '演化状态'),
        ('memory-atoms', '记忆原子'),
        ('snapshots', '快照'),
        ('codex-entries', '知识典'),
        ('audit-logs', '审计'),
    ]:
        code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/' + ep, base=PLOT_BASE)
        test('GET /' + ep + ' (' + label + ')', (code, r))

# ===== 13. AUTH PROTECTION =====
print('\n### 13. 认证保护 ###')
old_token = TOKEN
TOKEN = None
code, r = req('GET', PLOT_BASE + '/api/v1/plot/novels', base=PLOT_BASE)
TOKEN = old_token
ok = code == 401
status = 'OK' if ok else 'FAIL'
print('  [' + status + '] 无Token访问 (HTTP ' + str(code) + ', 期望401)')
if ok:
    passed += 1
else:
    failed += 1
    errors.append(('Auth Protection', 'Expected 401, got ' + str(code)))

# ===== 14. CLEANUP =====
print('\n### 14. 清理 ###')
if CHAR_ID and NOVEL_ID:
    code, r = req('DELETE', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/characters/' + CHAR_ID, base=PLOT_BASE)
    test('DELETE /characters/' + CHAR_ID, (code, r))
if CHAPTER_ID and NOVEL_ID:
    code, r = req('DELETE', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID + '/chapters/' + CHAPTER_ID, base=PLOT_BASE)
    test('DELETE /chapters/' + CHAPTER_ID, (code, r))
if NOVEL_ID:
    code, r = req('DELETE', PLOT_BASE + '/api/v1/plot/novels/' + NOVEL_ID, base=PLOT_BASE)
    test('DELETE /novels/' + NOVEL_ID, (code, r))

# ===== SUMMARY =====
print('\n' + '='*60)
print('联调结果: ' + str(passed) + ' PASS / ' + str(failed) + ' FAIL / ' + str(passed+failed) + ' TOTAL')
if errors:
    print('\n失败详情:')
    for name, err in errors:
        print('  - ' + name + ': ' + err[:200])
print('='*60)
