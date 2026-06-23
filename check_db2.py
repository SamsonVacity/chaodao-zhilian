import subprocess

# Install psycopg2 and query directly
cmd = ['pip3', 'install', 'psycopg2-binary', '-q']
subprocess.run(cmd, capture_output=True, timeout=60)

import psycopg2
conn = psycopg2.connect(
    host='192.168.31.168', port=5433,
    user='superlink', password='Superlink@2026!',
    database='superlink'
)
cur = conn.cursor()

# Check plot_chapters
cur.execute("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'plot_chapters' ORDER BY ordinal_position")
print('=== plot_chapters columns ===')
for row in cur.fetchall():
    print(f'  {row[0]:30s} {row[1]:20s} nullable={row[2]}')

# Check plot_novels  
cur.execute("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'plot_novels' ORDER BY ordinal_position")
print('\n=== plot_novels columns ===')
for row in cur.fetchall():
    print(f'  {row[0]:30s} {row[1]:20s} nullable={row[2]}')

# Check all plot_ tables
cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'plot_%' ORDER BY table_name")
tables = [r[0] for r in cur.fetchall()]
print(f'\n=== All plot_ tables ({len(tables)}) ===')
for t in tables:
    print(f'  {t}')

cur.close()
conn.close()
