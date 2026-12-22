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
const { existsSync } = require('node:fs');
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
  'cdzl-backend/meme-loop-preference.sql',
];
/** 网关脚本依赖自己的用量表，必须在后端脚本之后执行以验证共库不冲突。 */
const GATEWAY_SQL = [
  'cdzl-models/src/proxy/model-usage.sql',
  'cdzl-models/src/proxy/model-budget.sql',
];

const steps = [];
function step(name, detail) { steps.push({ name, detail }); console.log(`  ok  ${name}${detail ? ` — ${detail}` : ''}`); }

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
    'resource_model_budgets', 'resource_model_budget_changes'];
  const found = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name = ANY($1)`, [tables]);
  const missing = tables.filter(name => !found.rows.some(row => row.table_name === name));
  if (missing.length) throw new Error('缺少表: ' + missing.join(', '));
  step('全部 P4 数据表已创建', `${tables.length} 张`);

  const columns = await client.query(`SELECT table_name || '.' || column_name AS key FROM information_schema.columns
    WHERE table_schema='public' AND ((table_name='resource_budgets' AND column_name IN ('revision','period'))
      OR (table_name='resource_events' AND column_name='reference_operation'))`);
  if (columns.rows.length !== 3) throw new Error('升级列缺失: ' + JSON.stringify(columns.rows));
  step('升级脚本补齐 revision / period / reference_operation');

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

async function main() {
  const dbOnly = process.argv.includes('--db-only');
  console.log('P4 独立集成检查');
  if (!PLATFORM) throw new Error(`不支持的平台: ${process.platform}`);
  const prefix = await mkdtemp(join(tmpdir(), 'cdzl-stack-'));
  let server;
  try {
    console.log('\n[1/3] 准备临时 PostgreSQL');
    const bin = await ensureEngine(prefix);
    step('临时引擎已就绪', `@embedded-postgres/${PLATFORM}@${ENGINE_VERSION}`);

    server = await startPostgres(prefix, bin);
    step('全新 PostgreSQL 实例已启动', `127.0.0.1:${server.port}`);

    console.log('\n[2/3] 按序执行全部 SQL 脚本');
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
      console.log('\n[3/3] 断言表结构与约束行为');
      await verifyDatabase(client);
      console.log(`\nPASS：${steps.length} 项检查全部通过（数据库 ${DATABASE}）`);
      if (dbOnly) return;
      console.log('\n提示：进程联调阶段尚未接入，用 --db-only 结束本次数据库检查。');
    } finally {
      await client.end().catch(() => {});
    }
  } finally {
    if (server) await server.stop().catch(() => {});
    await rm(prefix, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch(error => {
  console.error('\nFAIL:', error.message);
  process.exitCode = 1;
});
