const { Client } = require('pg');
const client = new Client({
  host: '192.168.31.168',
  port: 5433,
  user: 'superlink',
  password: 'Superlink@2026!',
  database: 'superlink',
});

async function migrate() {
  await client.connect();
  
  const migrations = [
    'ALTER TABLE plot_chapters ADD COLUMN IF NOT EXISTS user_id UUID',
    'ALTER TABLE plot_chapter_drafts ADD COLUMN IF NOT EXISTS user_id UUID',
    'ALTER TABLE plot_chapter_micro_beats ADD COLUMN IF NOT EXISTS user_id UUID',
  ];
  
  for (const sql of migrations) {
    try {
      const res = await client.query(sql);
      console.log('OK:', sql.substring(0, 60) + '...');
    } catch (e) {
      console.log('ERR:', e.message);
    }
  }
  
  // Verify
  const { rows } = await client.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'plot_chapters' AND column_name = 'user_id'"
  );
  console.log('\nVerification - plot_chapters.user_id:', rows.length > 0 ? 'EXISTS' : 'MISSING');
  
  await client.end();
  console.log('Migration complete!');
}

migrate().catch(e => console.error(e));
