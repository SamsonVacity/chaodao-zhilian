const path = require('path');
const pg = require(path.join(process.cwd(), 'node_modules', 'pg'));

const { Client } = pg;

const client = new Client({
  host: '192.168.31.168',
  port: 5433,
  database: 'superlink',
  user: 'superlink',
  password: 'superlink',
});

async function main() {
  await client.connect();
  const sqls = [
    'ALTER TABLE plot_chapters ADD COLUMN IF NOT EXISTS user_id UUID',
    'ALTER TABLE plot_chapter_drafts ADD COLUMN IF NOT EXISTS user_id UUID',
    'ALTER TABLE plot_chapter_micro_beats ADD COLUMN IF NOT EXISTS user_id UUID',
  ];
  for (const sql of sqls) {
    try {
      await client.query(sql);
      console.log('OK:', sql.substring(0, 60) + '...');
    } catch (e) {
      console.log('SKIP/ERR:', e.message);
    }
  }
  await client.end();
  console.log('Done!');
}

main().catch(console.error);
