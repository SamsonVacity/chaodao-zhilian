/**
 * P4 独立集成检查
 *
 * 第一阶段（--db-only）：启动一个全新的临时 PostgreSQL，按声明顺序执行
 * 后端与网关的全部 P4 SQL 脚本，然后断言表、列、触发器和约束确实生效。
 *
 * 只创建临时数据目录与临时数据库，不读取 .env、不连接任何已存在数据库。
 *
 * 用法：
 *   node scripts/p4-stack-check.cjs --db-only
 *
 * 依赖 npm 缓存中的 @embedded-postgres/<platform>（会安装到临时目录）。
 */
const { spawn, spawnSync } = require('node:child_process');
const { mkdtemp, readFile, writeFile, mkdir, rm } = require('node:fs/promises');
const { existsSync, appendFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { createRequire } = require('node:module');
const net = require('node:net');

const root = resolve(__dirname, '..');
const backendRequire = createRequire(join(root, 'cdzl-backend', 'package.json'));
const { Client } = backendRequire('pg');

const PLATFORM = { win32: 'windows-x64', linux: 'linux-x64', darwin: 'osx-x64' }[process.platform];
const ENGINE_VERSION = process.env.CDZL_PG_VERSION || '16.16.0-beta.19';
const DATABASE = 'p4_stack_check';

/** 后端脚本必须按此顺序执行：先建基础表，再做升级与约束。 */
const BACKEND_SQL = [
  'cdzl-backend/src/resources/ledger.sql',
  'cdzl-backend/src/resources/budget-period.sql',
  'cdzl-backend/src/resources/budget-admin.sql',
  'cdzl-backend/src/resources/ledger-integrity.sql',
  'cdzl-backend/src/resources/resource-admin-actions.sql',
  'cdzl-backend/src/resources/render-budget.sql',
  'cdzl-backend/src/resources/render-budget-spec.sql',
  'cdzl-backend/meme-loop-preference.sql',
  'cdzl-backend/src/preferences/user-preferences.sql',
  'cdzl-backend/src/auth/account-recovery.sql',
];
/** 网关脚本依赖自己的用量表，必须在后端脚本之后执行以验证共库不冲突。 */
const GATEWAY_SQL = [
  'cdzl-models/src/proxy/model-usage.sql',
  'cdzl-models/src/proxy/model-usage-spec.sql',
  'cdzl-models/src/proxy/model-budget.sql',
];

const steps = [];
const traceFile = process.env.CDZL_STACK_TRACE;
function trace(message) { if (traceFile) appendFileSync(traceFile, `${new Date().toISOString()} ${message}\n`); }
function step(name, detail) {
  steps.push({ name, detail });
  console.log(`  ok  ${name}${detail ? ` — ${detail}` : ''}`);
  trace(`ok ${name}${detail ? ` — ${detail}` : ''}`);
}

async function ensureEngine(prefix) {
  const pkg = `@embedded-postgres/${PLATFORM}@${ENGINE_VERSION}`;
  const marker = join(prefix, 'node_modules', '@embedded-postgres', PLATFORM, 'native', 'bin', 'initdb' + (process.platform === 'win32' ? '.exe' : ''));
  if (!existsSync(marker)) {
    await mkdir(join(prefix), { recursive: true });
    for (const file of ['user.npmrc', 'global.npmrc']) await writeFile(join(prefix, file), '');
    const args = [
      'install', '--offline', `--userconfig=${join(prefix, 'user.npmrc')}`, `--globalconfig=${join(prefix, 'global.npmrc')}`,
      `--prefix=${prefix}`, '--ignore-scripts', '--no-audit', '--no-fund', '--no-save', '--package-lock=false', pkg,
    ];
    // cmd.exe 会按空格切分参数，含空格的临时路径必须逐个加引号。
    const result = spawnSync('npm.cmd', args.map(arg => /\s/.test(arg) ? `"${arg}"` : arg),
      { cwd: prefix, stdio: 'inherit', shell: process.platform === 'win32' });
    if (result.status !== 0) throw new Error(`无法安装 ${pkg}，请确认 npm 缓存中已有该包`);
  }
  return join(prefix, 'node_modules', '@embedded-postgres', PLATFORM, 'native', 'bin');
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolvePort(port)); });
  });
}

async function startPostgres(prefix, bin) {
  const win = process.env.SystemRoot;
  const env = {
    SystemRoot: win, WINDIR: win, ComSpec: join(win, 'System32', 'cmd.exe'),
    PATH: `${bin};${join(win, 'System32')}`, TEMP: prefix, TMP: prefix, LC_ALL: 'C',
  };
  const data = join(prefix, 'data');
  const user = 'p4_' + Date.now().toString(36);
  const password = 'p4-' + require('node:crypto').randomBytes(16).toString('hex');
  const pwfile = join(prefix, 'pw.txt');
  await writeFile(pwfile, password + '\n', { flag: 'wx' });
  const init = spawnSync(join(bin, 'initdb' + (process.platform === 'win32' ? '.exe' : '')),
    ['-D', data, '-U', user, `--pwfile=${pwfile}`, '--auth=scram-sha-256', '--no-locale', '-E', 'UTF8', '--no-sync'],
    { env, encoding: 'utf8', timeout: 30000 });
  if (init.status !== 0) throw new Error(`initdb 失败: ${(init.stderr || init.stdout || '').slice(-400)}`);
  const port = await freePort();
  const pg = spawn(join(bin, 'postgres' + (process.platform === 'win32' ? '.exe' : '')),
    ['-D', data, '-h', '127.0.0.1', '-p', String(port), '-c', 'lc_messages=C'],
    { env, stdio: ['ignore', 'ignore', 'pipe'] });
  await new Promise((resolveReady, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error('PostgreSQL 启动超时: ' + log.slice(-300))), 20000);
    pg.once('error', reject);
    pg.once('exit', code => { clearTimeout(timer); reject(new Error(`PostgreSQL 提前退出 ${code}: ${log.slice(-300)}`)); });
    pg.stderr.on('data', chunk => { log += chunk; if (log.includes('ready to accept connections')) { clearTimeout(timer); resolveReady(); } });
  });
  const stop = async () => {
    if (pg.exitCode !== null || !pg.pid) return;
    const exited = new Promise(r => pg.once('exit', r));
    const ctl = spawnSync(join(bin, 'pg_ctl' + (process.platform === 'win32' ? '.exe' : '')),
      ['-D', data, '-m', 'fast', '-w', '-t', '5', 'stop'], { env, timeout: 8000 });
    if (ctl.status !== 0 && pg.exitCode === null) pg.kill();
    await exited;
  };
  return { port, user, password, env, stop };
}

async function connect(server, database) {
  const client = new Client({ host: '127.0.0.1', port: server.port, user: server.user,
    password: server.password, database, ssl: false, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  await client.connect();
  return client;
}

async function expectError(client, sql, params, code, label) {
  try {
    await client.query(sql, params);
  } catch (error) {
    if (error.code !== code) throw new Error(`${label}: 期望 ${code}，实际 ${error.code} — ${error.message}`);
    return;
  }
  throw new Error(`${label}: 期望被拒绝，但语句成功了`);
}

async function verifyDatabase(client) {
  const owner = '10000000-0000-4000-8000-000000000001';
  const tables = ['resource_budgets', 'resource_events', 'resource_budget_changes', 'resource_admin_actions',
    'resource_render_requests', 'meme_loop_preferences', 'resource_model_usage',
    'resource_model_budgets', 'resource_model_budget_changes', 'user_preferences',
    'auth_tokens', 'mail_outbox'];
  const found = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name = ANY($1)`, [tables]);
  const missing = tables.filter(name => !found.rows.some(row => row.table_name === name));
  if (missing.length) throw new Error('缺少表: ' + missing.join(', '));
  step('全部 P4 数据表已创建', `${tables.length} 张`);

  const columns = await client.query(`SELECT table_name || '.' || column_name AS key FROM information_schema.columns
    WHERE table_schema='public' AND ((table_name='resource_budgets' AND column_name IN ('revision','period'))
      OR (table_name='resource_events' AND column_name='reference_operation')
      OR (table_name='resource_model_usage' AND column_name='spec')
      OR (table_name='resource_render_requests' AND column_name IN ('spec','duration_seconds')))`);
  if (columns.rows.length !== 6) throw new Error('升级列缺失: ' + JSON.stringify(columns.rows));
  step('升级脚本补齐 revision / period / reference_operation / spec / render metering');

  const trigger = await client.query(`SELECT tgname FROM pg_trigger
    WHERE NOT tgisinternal AND tgrelid='resource_events'::regclass`);
  if (!trigger.rows.some(row => row.tgname === 'resource_event_integrity')) throw new Error('账本完整性触发器缺失');
  step('账本完整性触发器已安装');

  await client.query('INSERT INTO resource_budgets(owner_id,resource,capacity,period) VALUES ($1,$2,100,$3)',
    [owner, 'meme_generation', 'daily']);
  step('周期额度配置可写入');

  await expectError(client, `INSERT INTO resource_budgets(owner_id,resource,capacity,period)
    VALUES ($1,'storage_bytes',10,'daily')`, [owner], '23514', '存储额度不允许周期');
  await expectError(client, `INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'meme_generation','bad','bogus',1,1)`, [owner], '23514', '非法事件状态');
  await client.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'meme_generation','ok','reserved',1,1)`, [owner]);
  await expectError(client, `INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'meme_generation','nopreres','settled',1,0)`, [owner], '23514', '没有预留的结算');
  await client.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'meme_generation','ok','settled',1,0)`, [owner]);
  await expectError(client, `INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'meme_generation','ok','settled',1,0)`, [owner], '23505', '重复终态');
  step('账本拒绝非法状态、无预留结算与重复终态');

  await expectError(client, `INSERT INTO resource_admin_actions(actor_id,owner_id,action,resource,operation_id,reason)
    VALUES ($1,$2,'bogus','storage_bytes','x','r')`, [owner, owner], '23514', '非法管理动作');
  await client.query(`INSERT INTO resource_admin_actions(actor_id,owner_id,action,resource,operation_id,reason)
    VALUES ($1,$2,'backfill_storage','storage_bytes','y','首次补记')`, [owner, owner]);
  step('管理动作审计表接受合法动作并拒绝非法动作');

  const modelBudget = await client.query(`SELECT period FROM resource_model_budgets LIMIT 1`);
  if (!Array.isArray(modelBudget.rows)) throw new Error('模型额度表不可读');
  step('网关额度与用量表可读');
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const tail = text => String(text).slice(-1500);
const crypto = require('node:crypto');
const runningServices = [];

async function startService({ label, entry, cwd, env, url, timeoutMs = 120000 }) {
  const child = spawn(process.execPath, [entry], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  runningServices.push({ child, label });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${label} 进程提前退出（${child.exitCode}）:\n${tail(output)}`);
    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status > 0 && response.status < 600) return { child, output: () => output };
    } catch { /* 尚未开始监听 */ }
    await sleep(400);
  }
  child.kill();
  throw new Error(`${label} 启动超时:\n${tail(output)}`);
}

async function stopService(service) {
  if (!service || service.child.exitCode !== null) return;
  const exited = new Promise(resolve => service.child.once('exit', resolve));
  service.child.kill();
  // Never let teardown hang: if the child ignores the signal, move on.
  await Promise.race([exited, sleep(8000)]);
}

async function expectStatus(label, url, expected, init) {
  const response = await fetch(url, init);
  const text = await response.text();
  if (!expected.includes(response.status)) {
    throw new Error(`${label}: 期望 ${expected.join('/')}，实际 ${response.status} — ${text.slice(0, 400)}`);
  }
  return { status: response.status, text };
}

/** 进程都读 cwd 下的 .env；同时把关键变量放进子进程环境，避免读到仓库里的真实 .env。 */
async function makeCwd(prefix, name, vars) {
  const cwd = join(prefix, name);
  await mkdir(cwd, { recursive: true });
  await writeFile(join(cwd, '.env'), Object.entries(vars).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  return cwd;
}

async function runStack(client, server, prefix) {
  const backendEntry = join(root, 'cdzl-backend', 'dist', 'main.js');
  const gatewayEntry = join(root, 'cdzl-models', 'dist', 'main.js');
  for (const [name, entry] of [['后端', backendEntry], ['模型网关', gatewayEntry]]) {
    if (!existsSync(entry)) throw new Error(`缺少 ${name} 构建产物，请先执行 npm run build：${entry}`);
  }
  step('后端与网关构建产物已就绪');

  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const storageDir = join(prefix, 'meme-storage');
  await mkdir(storageDir, { recursive: true });
  const common = {
    DB_TYPE: 'postgres', DB_HOST: '127.0.0.1', DB_PORT: String(server.port),
    DB_USERNAME: server.user, DB_PASSWORD: server.password, DB_DATABASE: DATABASE,
    DB_SYNCHRONIZE: 'true', LOG_LEVEL: 'error', JWT_SECRET: jwtSecret,
    CORS_ORIGINS: 'http://localhost:18000', NODE_ENV: 'development',
  };
  const backendVars = {
    ...common, APP_PREFIX: '/api/v1', MEME_BASE_URL: 'http://127.0.0.1:1',
    MEME_REQUEST_TIMEOUT_MS: '3000', MEME_STORAGE_DIR: storageDir,
    MEME_QUEUE_SWEEP_MS: '1000', MEME_TASK_LEASE_MS: '60000',
  };

  console.log('\n[4/6] 初始化实体表结构');
  const prepPort = await freePort();
  const prepCwd = await makeCwd(prefix, 'schema-prep', backendVars);
  const prep = await startService({ label: '结构初始化', entry: backendEntry, cwd: prepCwd,
    env: { ...process.env, ...backendVars, APP_PORT: String(prepPort) },
    url: `http://127.0.0.1:${prepPort}/api/v1/health` });
  await expectStatus('结构初始化 /health', `http://127.0.0.1:${prepPort}/api/v1/health`, [200]);
  await stopService(prep);
  step('实体表结构已同步到临时库');

  const taskOwner = crypto.randomUUID();
  await client.query(`INSERT INTO users (id, username, password) VALUES ($1, $2, $3)`,
    [taskOwner, 'p4-' + crypto.randomBytes(6).toString('hex'), 'p4-placeholder']);
  const taskId = crypto.randomUUID();
  await client.query(`INSERT INTO meme_generations (id,"userId","templateKey",status)
    VALUES ($1,$2,'stack-check','queued')`, [taskId, taskOwner]);
  step('已写入待处理的生成任务', taskId);

  console.log('\n[5/6] 启动两个后端进程');
  const ports = [await freePort(), await freePort()];
  const backends = [];
  for (const [index, port] of ports.entries()) {
    const cwd = await makeCwd(prefix, `backend-${index}`, backendVars);
    backends.push(await startService({ label: `后端 ${String.fromCharCode(65 + index)}`, entry: backendEntry, cwd,
      env: { ...process.env, ...backendVars, APP_PORT: String(port) },
      url: `http://127.0.0.1:${port}/api/v1/health` }));
  }
  for (const [index, port] of ports.entries()) {
    await expectStatus(`后端 ${String.fromCharCode(65 + index)} /health`, `http://127.0.0.1:${port}/api/v1/health`, [200]);
  }
  step('两个后端进程均已通过健康检查', ports.join(' / '));

  const claimDeadline = Date.now() + 60000;
  let task;
  while (Date.now() < claimDeadline) {
    task = (await client.query('SELECT status,error FROM meme_generations WHERE id=$1', [taskId])).rows[0];
    if (task && (task.status === 'failed' || task.status === 'succeeded')) break;
    await sleep(500);
  }
  if (!task || task.status !== 'failed') throw new Error(`任务未在超时内结束: ${JSON.stringify(task)}`);
  const pattern = new RegExp(`generation ${taskId}`, 'g');
  const attempts = backends.reduce((sum, svc) => sum + (svc.output().match(pattern) || []).length, 0);
  if (attempts !== 1) throw new Error(`期望只有一个进程执行该任务，实际 ${attempts} 次`);
  step('双进程原子领取：同一任务只被执行一次', `attempts=${attempts}`);

  console.log('\n[6/6] 启动模型网关并联调');
  const gatewayPort = await freePort();
  const gatewayCwd = await makeCwd(prefix, 'gateway', { ...common, MODEL_USAGE_LEDGER: 'enabled' });
  const gateway = await startService({ label: '模型网关', entry: gatewayEntry, cwd: gatewayCwd,
    env: { ...process.env, ...common, MODEL_USAGE_LEDGER: 'enabled', PORT: String(gatewayPort) },
    url: `http://127.0.0.1:${gatewayPort}/health` });
  await expectStatus('网关 /health', `http://127.0.0.1:${gatewayPort}/health`, [200]);
  step('模型网关已通过健康检查', String(gatewayPort));

  const modelOwner = crypto.randomUUID();
  trace('seed token: start');
  await client.query(`INSERT INTO tokens(name,"key","linkedUserId",models)
    VALUES ('p4-stack','sk-p4-stack',$1,'gpt-test')`, [modelOwner]);
  trace('seed token: done');
  await client.query(`INSERT INTO resource_model_budgets(owner_id,period,token_capacity,image_capacity)
    VALUES ($1,'lifetime',0,NULL)`, [modelOwner]);
  trace('seed budget: done');
  // expiresIn 的字符串会被 ms 当成毫秒；300 秒必须用数字。
  const selfToken = jwtSecretModule().sign({ sub: modelOwner, role: 'user' }, jwtSecret, { expiresIn: 300 });
  trace('jwt signed');
  try {
    jwtSecretModule().verify(selfToken, jwtSecret);
  } catch (error) {
    throw new Error(`本地 JWT 校验失败: ${error.message}`);
  }
  trace('jwt verified locally');
  try {
    trace('budget request: start');
    await expectStatus('网关本人额度查询',
      `http://127.0.0.1:${gatewayPort}/api/v1/models/budgets/me`, [200],
      { headers: { Authorization: `Bearer ${selfToken}` } });
    trace('budget request: done');
  } catch (error) {
    throw new Error(`${error.message}\n--- 网关输出尾部 ---\n${tail(gateway.output())}`);
  }
  step('网关额度接口可读（真实数据库）');

  const gate = await fetch(`http://127.0.0.1:${gatewayPort}/api/v1/models/chat/completions`, {
    method: 'POST',
    headers: { Authorization: 'Bearer sk-p4-stack', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-test', messages: [] }),
  });
  const gateText = await gate.text();
  if (gate.status !== 403 || !gateText.includes('模型调用额度不足')) {
    throw new Error(`额度门禁未生效: ${gate.status} ${gateText.slice(0, 400)}`);
  }
  step('网关在调用上游之前拦截超额度请求', 'HTTP 403，未发起任何模型调用');

  await stopService(gateway);
  for (const svc of backends) await stopService(svc);
  step('全部进程已正常停止');
}

function jwtSecretModule() {
  return createRequire(join(root, 'cdzl-models', 'package.json'))('jsonwebtoken');
}

async function main() {
  const dbOnly = process.argv.includes('--db-only');
  console.log('P4 独立集成检查');
  if (!PLATFORM) throw new Error(`不支持的平台: ${process.platform}`);
  const prefix = await mkdtemp(join(tmpdir(), 'cdzl-stack-'));
  let server;
  try {
    console.log('\n[1/6] 准备临时 PostgreSQL');
    const bin = await ensureEngine(prefix);
    step('临时引擎已就绪', `@embedded-postgres/${PLATFORM}@${ENGINE_VERSION}`);

    server = await startPostgres(prefix, bin);
    step('全新 PostgreSQL 实例已启动', `127.0.0.1:${server.port}`);

    console.log('\n[2/6] 按序执行全部 SQL 脚本');
    const admin = await connect(server, 'postgres');
    await admin.query(`CREATE DATABASE ${DATABASE}`);
    await admin.end();
    const client = await connect(server, DATABASE);
    try {
      for (const relative of [...BACKEND_SQL, ...GATEWAY_SQL]) {
        const sql = await readFile(join(root, relative), 'utf8');
        await client.query(sql);
        step('已执行', relative);
      }
      console.log('\n[3/6] 断言表结构与约束行为');
      await verifyDatabase(client);
      if (dbOnly) {
        console.log(`\nPASS：${steps.length} 项检查全部通过（数据库 ${DATABASE}）`);
        return;
      }
      await runStack(client, server, prefix);
      console.log(`\nPASS：${steps.length} 项检查全部通过（数据库 ${DATABASE}）`);
    } finally {
      await client.end().catch(() => {});
    }
  } finally {
    for (const service of runningServices) await stopService(service).catch(() => {});
    if (server) await server.stop().catch(() => {});
    await rm(prefix, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch(error => {
  console.error('\nFAIL:', error.message);
  process.exitCode = 1;
});
