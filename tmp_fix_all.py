#!/usr/bin/env python3
"""Fix cloud Nginx: add Moshu SPA route + PlotPilot API routes."""

CONFIG_PATH = "/etc/nginx/sites-enabled/superlink"

with open(CONFIG_PATH, "r") as f:
    config = f.read()

# PlotPilot-specific API paths that must route to port 18005
# (These are added BEFORE the generic "location /api/" catch-all)
plot_api_locations = [
    "novels", "scenes", "export", "settings", "world", "bible",
    "cast", "knowledge", "knowledge-graph", "autopilot", "dag",
    "jobs", "evolution", "governance", "worldline", "chronicles",
    "reader", "voice", "foreshadow", "narrative-state", "system",
    "anti-ai", "monitor", "sandbox", "llm-control", "writer-block",
    "beat-sheet", "story-structure", "confluence", "generation",
    "context-intelligence", "snapshot", "workbench", "character-scheduler",
    "narrative-engine", "chapter-review", "macro-refactor", "chapter-element",
    "planning", "prop", "trace", "checkpoint",
]

api_block = ""
for name in plot_api_locations:
    api_block += f"""    # PlotPilot: /api/v1/{name}
    location /api/v1/{name}/ {{
        proxy_pass http://YOUR_HOST_IP:18005/api/v1/{name}/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }}
"""
# Also exact match for /api/v1/novels (root listing)
api_block += """    # PlotPilot: root novels listing
    location = /api/v1/novels {
        proxy_pass http://YOUR_HOST_IP:18005/api/v1/novels;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
"""

# Also /api/v1/ root (novel create etc.)
api_block += """    # PlotPilot: root /api/v1/ for novel creation
    location = /api/v1/ {
        proxy_pass http://YOUR_HOST_IP:18005/api/v1/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
"""

# Also /api/stats/
api_block += """    # PlotPilot: /api/stats/
    location /api/stats/ {
        proxy_pass http://YOUR_HOST_IP:18005/api/stats/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
"""

# Also /api/v1/taxonomy (if used)
api_block += """    # PlotPilot: /api/v1/taxonomy
    location /api/v1/taxonomy/ {
        proxy_pass http://YOUR_HOST_IP:18005/api/v1/taxonomy/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
"""

# Moshu SPA location
moshu_block = """
    # 墨枢 PlotPilot SPA（前端单页应用）
    location /moshu/ {
        rewrite ^/moshu/?(.*)$ /$1 break;
        proxy_pass http://YOUR_HOST_IP:18005;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
"""

# Insert API blocks before the "location /api/" line
insert_marker = "    # 后端 API"
if insert_marker in config:
    config = config.replace(insert_marker, api_block + "\n" + insert_marker)
    print("API routes inserted before /api/ catch-all")
else:
    print("WARNING: 'location /api/' not found, trying alternate marker")
    # Try to find a different anchor
    insert_marker2 = "    location /api/ {"
    if insert_marker2 in config:
        config = config.replace(insert_marker2, api_block + "\n" + insert_marker2)
        print("API routes inserted before location /api/")

# Insert Moshu block - put it near the PlotPilot section, before the existing
# PlotPilot health check location
moshu_marker = "    # PlotPilot 健康检查"
if moshu_marker in config:
    config = config.replace(moshu_marker, moshu_block + "\n" + moshu_marker)
    print("Moshu SPA location inserted")
else:
    # Fallback: insert before the existing plotpilot section
    moshu_marker2 = "    # 墨枢 PlotPilot API"
    if moshu_marker2 in config:
        config = config.replace(moshu_marker2, moshu_block + "\n" + moshu_marker2)
        print("Moshu SPA location inserted (fallback)")
    else:
        print("WARNING: Could not find Moshu insert point")

with open(CONFIG_PATH, "w") as f:
    f.write(config)

print("Nginx config updated successfully")
