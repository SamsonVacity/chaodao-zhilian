#!/usr/bin/env node

/**
 * 自动生成系统公告脚本
 * 
 * 功能：
 * 1. 读取 git commit（从上次 tag 到现在）
 * 2. 按类型分类（feat/fix/refactor）
 * 3. 转换为用户友好的正式文案
 * 4. 调用后端 API 创建公告
 * 
 * 用法：
 *   node scripts/generate-announcement.js
 *   node scripts/generate-announcement.js --dry-run  # 仅预览，不实际创建
 */

const { execSync } = require('child_process');
const http = require('http');
const https = require('https');

// 配置
const CONFIG = {
  backendUrl: process.env.BACKEND_URL || 'http://localhost:18002',
  adminToken: process.env.ADMIN_TOKEN || '',
  projectName: '超导智联',
};

// Commit 类型到用户友好文案的映射
const TYPE_MAP = {
  feat: { icon: '✦', category: '新功能', prefix: '' },
  fix: { icon: '✦', category: '问题修复', prefix: '' },
  refactor: { icon: '✦', category: '优化改进', prefix: '' },
  perf: { icon: '✦', category: '性能优化', prefix: '' },
  docs: { icon: '✦', category: '文档更新', prefix: '' },
  test: { icon: '✦', category: '测试完善', prefix: '' },
  chore: { icon: '✦', category: '其他更新', prefix: '' },
};

// Commit message 中需要过滤的技术术语
const TECH_TERMS = [
  /\s*\(.*?\)\s*/g,           // 移除括号内容如 (T12)
  /^[\w\/\.\-]+:\s*/gm,       // 移除文件路径前缀
  /`[^`]+`/g,                 // 移除反引号内容
  /\#[\d]+/g,                 // 移除 issue 编号
  /CDZL-\d+/g,                // 移除任务编号
];

function exec(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf-8', cwd: process.cwd() }).trim();
  } catch {
    return '';
  }
}

function getLatestTag() {
  return exec('git describe --tags --abbrev=0 2>/dev/null || echo ""');
}

function getCommitsSinceTag(tag) {
  const range = tag ? `${tag}..HEAD` : 'HEAD~20..HEAD';
  const log = exec(`git log ${range} --pretty=format:"%s" --no-merges`);
  if (!log) return [];
  return log.split('\n').filter(Boolean);
}

function parseCommit(msg) {
  const match = msg.match(/^(\w+)[\s:]+(.+)$/);
  if (!match) return { type: 'other', description: msg };
  const [, type, desc] = match;
  return { type: TYPE_MAP[type] ? type : 'other', description: desc.trim() };
}

function cleanDescription(desc) {
  let cleaned = desc;
  for (const pattern of TECH_TERMS) {
    cleaned = cleaned.replace(pattern, '');
  }
  return cleaned.trim() || desc;
}

function categorizeCommits(commits) {
  const categories = {};
  for (const msg of commits) {
    const { type, description } = parseCommit(msg);
    const cleanDesc = cleanDescription(description);
    const map = TYPE_MAP[type] || TYPE_MAP.chore;
    if (!categories[map.category]) categories[map.category] = [];
    categories[map.category].push(`${map.icon} ${cleanDesc}`);
  }
  return categories;
}

function getVersion() {
  // 从 package.json 或 git tag 读取版本号
  try {
    const pkg = require('../package.json');
    return pkg.version || 'latest';
  } catch {
    return exec('git describe --tags --abbrev=0 2>/dev/null || echo "latest"');
  }
}

function generateAnnouncement(categories, version) {
  const date = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  
  let content = `亲爱的用户，${CONFIG.projectName}已完成最新升级：\n\n`;
  
  const categoryOrder = ['新功能', '问题修复', '优化改进', '性能优化', '其他更新'];
  
  for (const cat of categoryOrder) {
    const items = categories[cat];
    if (!items || items.length === 0) continue;
    content += `**【${cat}】**\n`;
    content += items.join('\n') + '\n\n';
  }
  
  content += `感谢您的使用与支持！`;

  const title = `系统更新公告`;
  
  return { title, content, version };
}

async function postAnnouncement(data) {
  const url = new URL('/api/v1/announcements/admin', CONFIG.backendUrl);
  const isHttps = url.protocol === 'https:';
  const client = isHttps ? https : http;
  
  const body = JSON.stringify(data);
  
  return new Promise((resolve, reject) => {
    const req = client.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        ...(CONFIG.adminToken ? { 'Authorization': `Bearer ${CONFIG.adminToken}` } : {}),
      },
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch { resolve(data); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  
  console.log('📢 正在生成系统公告...\n');
  
  const tag = getLatestTag();
  console.log(`最近标签: ${tag || '(无)'}`);
  
  const commits = getCommitsSinceTag(tag);
  console.log(`新增提交: ${commits.length} 条\n`);
  
  if (commits.length === 0) {
    console.log('没有新的提交，跳过公告生成。');
    return;
  }
  
  const categories = categorizeCommits(commits);
  const version = getVersion();
  const { title, content } = generateAnnouncement(categories, version);
  
  console.log('─'.repeat(50));
  console.log(`标题: ${title}`);
  console.log('─'.repeat(50));
  console.log(content);
  console.log('─'.repeat(50));
  
  if (dryRun) {
    console.log('\n[Dry Run] 仅预览，未实际创建公告。');
    return;
  }
  
  if (!CONFIG.adminToken) {
    console.log('\n⚠️  未设置 ADMIN_TOKEN，跳过自动发布。');
    console.log('设置方法: export ADMIN_TOKEN=your-token-here');
    return;
  }
  
  try {
    console.log('\n正在发布公告...');
    const result = await postAnnouncement({
      title,
      content,
      version,
      type: 'update',
      commitRange: tag ? `${tag}..HEAD` : 'latest',
    });
    console.log('✅ 公告发布成功:', result);
  } catch (err) {
    console.error('❌ 公告发布失败:', err.message);
  }
}

main().catch(console.error);
