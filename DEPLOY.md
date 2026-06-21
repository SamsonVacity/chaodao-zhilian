# 墨枢 PlotPilot — 部署清单

## 一、服务拓扑

```
公网: YOUR_DEPLOY_HOST (Nginx)
  ├── /api/*           → 192.168.31.88:18005 (NestJS 后端)
  ├── /api/v1/engine/* → 192.168.31.88:18006 (Python 引擎)
  └── /*               → 192.168.31.88:18000 (前端 Nginx)

数据库: 192.168.31.168:5433 (PostgreSQL / superlink)
```

## 二、部署前准备

### 1. 环境变量
```bash
cp .env.example .env
# 编辑 .env 填入实际值：
#   - DB_PASSWORD
#   - JWT_SECRET
#   - LLM_API_KEY
```

### 2. 数据库迁移
```bash
# Windows
.\scripts\migrate-schema.ps1

# Linux/Mac
bash scripts/migrate-schema.sh
```

### 3. 安装依赖
```bash
# NestJS 后端
cd cdzl-plotpilot && npm install && cd ..

# Python 引擎
cd cdzl-engine && pip install -r requirements.txt && cd ..

# 前端
cd cdzl-frontend && npm install && cd ..
```

## 三、构建 & 启动

### 方案 A: 直接启动（开发/调试）

```bash
# 终端 1: Python 引擎
cd cdzl-engine && python main.py

# 终端 2: NestJS 后端
cd cdzl-plotpilot && npm run start:dev

# 终端 3: 前端
cd cdzl-frontend && npm run dev
```

### 方案 B: Docker Compose（生产）

```bash
# 先构建前端
cd cdzl-frontend && npm run build && cd ..

# 启动所有服务
docker compose up -d
```

## 四、服务端口

| 服务 | 端口 | 说明 |
|------|:---:|------|
| NestJS 后端 (plotpilot) | 18005 | CRUD + 业务逻辑 |
| Python 引擎 (cdzl-engine) | 18006 | LLM 调用 + 向量化 |
| 前端 Nginx | 18000 | 静态文件 + API 代理 |
| 主后端 | 18002 | 用户管理等 |
| AI 网关 | 18003 | 模型代理 |
| 监控 | 18004 | 服务器指标 |
| PostgreSQL | 5433 | 数据库 |

## 五、验证

```bash
# Python 引擎健康检查
curl http://127.0.0.1:18006/health
curl http://127.0.0.1:18006/api/v1/engine/llm/health
curl http://127.0.0.1:18006/api/v1/engine/vector/health

# NestJS 后端（通过 Nginx 代理）
curl http://127.0.0.1:18005/api/v1/plot/novels

# 前端页面
curl http://127.0.0.1:18000/
```

## 六、Nginx 配置文件

| 文件 | 部署位置 |
|------|---------|
| `deploy/nginx/cdzl-frontend.conf` | Docker 宿主机 `/etc/nginx/conf.d/` |
| `deploy/nginx/superlink-nginx.conf` | 公网服务器 `/etc/nginx/conf.d/` |

## 七、项目结构

```
超导智联/
├── cdzl-frontend/           # Vue 3 + Vite 前端
├── cdzl-backend/            # 主后端 NestJS
├── cdzl-models/             # AI 代理网关
├── cdzl-metrics/            # 监控/SSH 网关
├── cdzl-plotpilot/          # PlotPilot NestJS 后端 (9 模块)
├── cdzl-engine/             # PlotPilot Python 引擎 (FastAPI)
├── deploy/                  # Nginx 配置
├── scripts/                 # 数据库迁移脚本
├── docker-compose.yml       # 主部署编排
└── docker-compose.168.yml   # 数据存储服务器编排
```

## 八、后端模块清单 (9/9 ✅)

| 模块 | 路径 | 状态 |
|------|------|:--:|
| Novels | `src/modules/novels/` | ✅ |
| Chapters | `src/modules/chapters/` | ✅ |
| Bible | `src/modules/bible/` | ✅ |
| Knowledge | `src/modules/knowledge/` | ✅ |
| Planning | `src/modules/planning/` | ✅ |
| Generation | `src/modules/generation/` | ✅ |
| Autopilot | `src/modules/autopilot/` | ✅ |
| LLM | `src/modules/llm/` | ✅ |
| Vector | `src/modules/vector/` | ✅ |

## 九、前端页面清单 (10/10 ✅)

| 页面 | 路由 | 状态 |
|------|------|:--:|
| 小说列表 | `/novels` | ✅ |
| 小说详情 | `/novels/:id` | ✅ |
| 章节编辑 | `/novels/:novelId/chapters/:chapterId` | ✅ |
| 角色设定圣经 | `/novels/:novelId/bible` | ✅ |
| 知识图谱 | `/novels/:novelId/knowledge` | ✅ |
| 规划面板 | `/novels/:novelId/planning` | ✅ |
| 语义搜索 | `/novels/:novelId/search` | ✅ |
| 自动驾驶 | `/novels/:novelId/autopilot` | ✅ |
| 提示词管理 | `/prompts` | ✅ |
| LLM 配置 | `/llm` | ✅ |
