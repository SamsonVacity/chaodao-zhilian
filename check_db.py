import subprocess

cmd = [
    'docker', 'exec', 'cdzl-plotpilot',
    'sh', '-c',
    "PGPASSWORD=Superlink@2026! psql -h 192.168.31.168 -p 5433 -U superlink -d superlink -c '\\d plot_chapters'"
]
result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
print('=== plot_chapters table ===')
print(result.stdout)
if result.stderr:
    print('STDERR:', result.stderr)

# Also check novels
cmd2 = [
    'docker', 'exec', 'cdzl-plotpilot',
    'sh', '-c',
    "PGPASSWORD=Superlink@2026! psql -h 192.168.31.168 -p 5433 -U superlink -d superlink -c '\\d plot_novels'"
]
result2 = subprocess.run(cmd2, capture_output=True, text=True, timeout=30)
print('=== plot_novels table ===')
print(result2.stdout)
