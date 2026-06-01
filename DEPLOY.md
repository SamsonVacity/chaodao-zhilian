# 超导智联 - 部署架构与流程

> ⚠️ 所有 Agent 必须遵守，不允许擅自更改架构。

---

## 一、架构总览

```
用户浏览器
    ↓ HTTPS
云服务器 (81.70.90.28 / cdzl.cloud)
    ├── nginx 反向代理（只做转发，不跑任何服务）
    ├── SSL 证书（Let's Encrypt）
    └── 转发方式：
        ├── / → 本机:8080（前端静态文件，nginx 直接服务）
        ├── /api/ → 本机:9000（后端 API）
        ├── /admin-api/ → 本机:3100（管理后台 API）
        ├── /admin/ai-assistant/ → 本机:18789（OpenClaw Web UI）
        └── /socket.io/ → 本机:9000（WebSocket）

本机 (samson-ubuntu / 100.70.79.127)
    ├── Docker 运行所有服务
    ├── 前端：nginx:alpine → 端口 8080
    ├── 后端：Node.js → 端口 9000
    ├── 管理后台：Node.js → 端口 3100
    └── OpenClaw Gateway → 端口 18789

NAS (fnnas / 100.90.144.106)
    └── PostgreSQL 数据库
        ├── Docker superlink-postgres → 端口 5433
        ├── 用户：superlink
        ├── 密码：Superlink@2026!
        └── 数据库：superlink
```

## 二、绝对红线

| ❌ 禁止 | ✅ 正确做法 |
|---------|-----------|
| 在云服务器上跑 pm2/node 服务 | 服务全部跑在本机 Docker |
| 在云服务器上装 npm 依赖 | 云服务器只装 nginx |
| 修改云服务器上除了 nginx 以外的任何配置 | 只允许改 `/etc/nginx/sites-enabled/superlink` |
| 在本机直接跑 node 进程（不用 Docker） | 一律用 docker-compose |
| 直接改云服务器 nginx 手动加 location | 改项目的 nginx.conf，Docker 重建自动生效 |

## 三、开发部署流程（每次必须遵守）

### 🚀 本地开发模式（推荐日常开发）

> **每次改代码都走 Docker build 太慢了！** 本地开发用热重载，改完即时生效。

```bash
cd ~/Project\ Development/超导智联/

# 一键启动所有服务（热重载）
bash dev.sh

# 或者只启动某个服务
bash dev.sh frontend    # 仅前端（Vite, port 8000）
bash dev.sh backend     # 仅主后端（NestJS watch, port 9000）
bash dev.sh admin       # 仅管理后端（NestJS watch, port 3100）
bash dev.sh cloudweave  # 仅云织梦（NestJS watch, port 3200）

# 查看状态
bash dev.sh status

# 停止所有开发服务
bash dev.sh stop

# 查看日志路径
bash dev.sh logs
```

**开发模式 vs 部署模式：**

| 对比项 | dev.sh（开发） | deploy.sh（部署） |
|--------|--------------|------------------|
| 前端 | Vite dev server（HMR 热重载） | nginx 容器（需 rebuild） |
| 后端 | nest start --watch（文件监听重启） | Docker 容器（需 rebuild） |
| 改代码即时生效 | ✅ 是 | ❌ 需手动 rebuild |
| 适用场景 | 日常开发调试 | 上线前验证/生产部署 |

### 🔨 部署阶段（本机执行，上线前用）
```bash
cd ~/Project\ Development/超导智联/

# 1. 拉取最新代码
git pull origin master

# 2. 重建 Docker 容器
bash deploy.sh all

# 3. 验证
bash deploy.sh verify
```

### 验证阶段
```bash
# 从云服务器验证
ssh ubuntu@81.70.90.28
curl -sk https://www.cdzl.cloud/           # 首页
curl -sk https://www.cdzl.cloud/admin/     # 管理后台
curl -sk https://www.cdzl.cloud/api/v1/docs # 后端 Swagger
```

## 四、nginx 配置规则

- nginx 配置文件：`~/Project Development/超导智联/nginx.conf`
- 本机 Docker 通过 volume 挂载此文件
- **改 nginx 配置后只需 `docker-compose up -d` 重建前端容器即可**
- 云服务器的 `/etc/nginx/sites-enabled/superlink` 由铸锋手动同步（仅限加反代 location）

## 五、数据库连接信息

```
主机：100.90.144.106（Tailscale）或 192.168.31.168（内网）
端口：5433（Docker 映射）
用户：superlink
密码：Superlink@2026!
数据库：superlink
```

## 六、Agent 职责

| Agent | 职责范围 | 不允许 |
|-------|---------|--------|
| 琢玉 (productix) | 前端页面开发、组件开发 | 不碰 nginx、不碰部署 |
| 铸锋 (backbase) | 后端 API、Docker 配置、nginx 反代 | 不碰前端代码、不在云服务器跑服务 |
| 秘苏 (main) | 调度协调、架构决策 | 不碰代码、不做具体开发 |
