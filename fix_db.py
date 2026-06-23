#!/usr/bin/env python3
import psycopg2

conn = psycopg2.connect(
    host='192.168.31.168',
    port=5433,
    dbname='superlink',
    user='superlink',
    password='superlink'
)
cur = conn.cursor()

sqls = [
    "ALTER TABLE plot_chapters ADD COLUMN IF NOT EXISTS user_id UUID",
    "ALTER TABLE plot_chapter_drafts ADD COLUMN IF NOT EXISTS user_id UUID",
    "ALTER TABLE plot_chapter_micro_beats ADD COLUMN IF NOT EXISTS user_id UUID",
]

for sql in sqls:
    try:
        cur.execute(sql)
        conn.commit()
        print(f"OK: {sql[:60]}...")
    except Exception as e:
        print(f"SKIP/ERR: {e}")
        conn.rollback()

cur.close()
conn.close()
print("Done!")
