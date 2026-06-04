# 云织梦前后端拆分 - 架构分析文档

> 创建时间：2026-06-04
> 状态：待执行

---

## 一、当前架构实际状态（已实际查看验证）

### 1.1 整体架构图

```
┌─────────────────────────────────────────────────────────────────┐
│  云服务器 (YOUR_DEPLOY_HOST / cdzl.cloud)                           │
│  └── nginx (SSL 终止，Let's Encrypt)                           │
│       ├── / → 本机:8080 (前端)                                 │
│       ├── /api/ → 本机:9000 (后端)                             │
│       ├── /admin-api/ → 本机:3100 (管理后台)                   │
│       ├── /admin-api/auth/ → 本机:9000/api/v1/auth/            │
│       ├── /admin/ai-assistant → 本机:8080/admin/ai-assistant/  │
│       ├── /socket.io/ → 本机:9000 (WebSocket)                  │
│       └── Tailscale → 本机:YOUR_HOST_IP                       │
├───────────────────────────────────────────────────────────────┤
│                                                               │ │
├───────────────────────────────────────────────────────────────┤ │
│  本机 (192.168.31.88 / YOUR_HOST_IP)                         │ │
│    │                                                          │ │
│    ├── cdzl-frontend (nginx 容器，端口 8080)                   │ │
│    │   └── network_mode: host                                 │ │
│    │                                                          │ │
│    ├── cdzl-backend (端口 9000)                                │ │
│    │                                                          │ │
│    ├── cdzl-admin (端口 3100)                                  │ │
│    │                                                          │ │
│    ├── cdzl-cloudweave (端口 3200)                             │ │
│    │                                                          │ │
│    └── OpenClaw (端口 18789)                                   │ │
│                                                               │ │
├───────────────────────────────────────────────────────────────┤ │
│  数据库服务器 (192.168.31.168:5433)                            │ │
│    └── PostgreSQL                                             │ │
└───────────────────────────────────────────────────────────────┘ │
                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 服务清单

| 服务 | 容器名 | 端口 | 网络模式 | 状态 |
|------|--------|------|---------|------|
| 主前端 | cdzl-frontend | 8080 | host | ✅ 运行中 |
| 主后端 | cdzl-backend | 9000 | bridge | ✅ 运行中 |
| 管理后台 | cdzl-admin | 3100 | bridge | ✅ 运行中 |
| 云织梦后端 | cdzl-cloudweave | 3200 | bridge | ✅ 运行中 |
| OpenClaw | - | 18789 | - | ✅ 运行中 |

### 1.3 nginx 配置（已实际查看）

#### 云服务器 nginx 配置（/etc/nginx/sites-enabled/superlink）

```nginx
server {
    server_name www.cdzl.cloud cdzl.cloud;

    # 前端（Web UI）
    location / {
        proxy_pass http://YOUR_HOST_IP:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 后端 API
    location /api/ {
        proxy_pass http://YOUR_HOST_IP:9000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # admin-api/auth → backend（9000）
    location /admin-api/auth/ {
        proxy_pass http://YOUR_HOST_IP:9000/api/v1/auth/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # admin-api → admin-backend（3100）
    location /admin-api/ {
        proxy_pass http://YOUR_HOST_IP:3100/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # AI 助手（WebSocket + HTTP）
    location /admin/ai-assistant {
        proxy_pass http://YOUR_HOST_IP:8080/admin/ai-assistant/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # Socket.IO（后端 WebSocket）
    location /socket.io/ {
        proxy_pass http://YOUR_HOST_IP:9000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/www.cdzl.cloud/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.cdzl.cloud/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
}

server {
    if ($host = cdzl.cloud) {
        return 301 https://$host$request_uri;
    }
    if ($host = www.cdzl.cloud) {
        return 301 https://$host$request_uri;
    }
    listen 80;
    server_name www.cdzl.cloud cdzl.cloud;
    return 404;
}
```

#### 本机 nginx 配置（端口 8080）

```nginx
server {
    listen 8080 default_server;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:9000;
    }

    location /admin-api/ {
        proxy_pass http://127.0.0.1:3100/;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:9000;
    }

    location /cloudweave-api/ {
        proxy_pass http://127.0.0.1:3200/;
    }

    location /admin/ai-assistant/ {
        proxy_pass http://127.0.0.1:18789/;
    }
}
```

### 1.4 访问链路（已实际验证）

```
用户浏览器
  │
  ├── https://cdzl.cloud
  │   └── 云服务器 nginx (YOUR_DEPLOY_HOST, SSL 终止)
  │       ├── / → 本机:8080 (Tailscale)
  │       ├── /api/ → 本机:9000
  │       ├── /admin-api/auth/ → 本机:9000/api/v1/auth/
  │       ├── /admin-api/ → 本机:3100
  │       ├── /admin/ai-assistant → 本机:8080/admin/ai-assistant/
  │       └── /socket.io/ → 本机:9000
  │
  └── 本机 (192.168.31.88 / YOUR_HOST_IP)
      └── cdzl-frontend (nginx 容器, 端口 8080)
          ├── /                → 主前端静态文件
          ├── /cloudweave      → 主前端静态文件（云织梦页面内嵌）
          ├── /api/*           → cdzl-backend:9000
          ├── /cloudweave-api/* → cdzl-cloudweave:3200
          ├── /admin-api/*     → cdzl-admin:3100
          └── /admin/ai-assistant/* → OpenClaw:18789
```

---

## 二、目标架构

### 2.1 整体架构图

```
┌─────────────────────────────────────────────────────────────────┐
│  云服务器 (YOUR_DEPLOY_HOST / 100.127.226.52)                        │
│  └── nginx (SSL 终止)                                           │
│       └── Tailscale ──────────────────────────────────────────┐ │
├───────────────────────────────────────────────────────────────┤ │
│                                                               │ │
├───────────────────────────────────────────────────────────────┤ │
│  本机 (192.168.31.88 / YOUR_HOST_IP)                         │ │
│    │                                                          │ │
│    ├── cdzl-frontend (nginx 容器，端口 8080)                   │
│    │   └── 不含云织梦代码                                      │ │
│    │                                                          │ │
│    ├── cdzl-cloudweave-frontend (nginx 容器，端口 8081) 🆕     │
│    │   └── 云织梦独立前端                                      │ │
│    │                                                          │ │
│    ├── cdzl-backend (端口 9000)                                │ │
│    │                                                          │ │
│    ├── cdzl-admin (端口 3100)                                  │ │
│    │                                                          │ │
│    ├── cdzl-cloudweave-backend (端口 3200)                     │ │
│    │                                                          │ │
│    └── OpenClaw (端口 18789)                                   │ │
│                                                               │ │
├───────────────────────────────────────────────────────────────┤ │
│  数据库服务器 (192.168.31.168:5433)                            │ │
│    └── PostgreSQL                                             │ │
└───────────────────────────────────────────────────────────────┘ │
                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 目标服务清单

| 服务 | 容器名 | 端口 | 网络模式 | 状态 |
|------|--------|------|---------|------|
| 主前端 | cdzl-frontend | 8080 | host | 保留（删除云织梦代码） |
| 云织梦前端 | cdzl-cloudweave-frontend | 8081 | bridge | 🆕 新建 |
| 主后端 | cdzl-backend | 9000 | bridge | 保留 |
| 管理后台 | cdzl-admin | 3100 | bridge | 保留 |
| 云织梦后端 | cdzl-cloudweave-backend | 3200 | bridge | 保留 |
| OpenClaw | - | 18789 | - | 保留 |

### 2.3 目标 nginx 配置

```nginx
# 主前端 nginx.conf (端口 8080)
server {
    listen 8080 default_server;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:9000;
    }

    location /admin-api/ {
        proxy_pass http://127.0.0.1:3100/;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:9000;
    }

    # 云织梦前端代理（新增）
    location /cloudweave/ {
        proxy_pass http://127.0.0.1:8081/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /cloudweave-api/ {
        proxy_pass http://127.0.0.1:3200/;
    }

    location /admin/ai-assistant/ {
        proxy_pass http://127.0.0.1:18789/;
    }
}
```

```nginx
# 云织梦前端 nginx.conf (端口 8081)
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        add_header Pragma "no-cache";
        add_header Expires "0";
    }

    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### 2.4 目标访问链路

```
用户浏览器
  │
  ├── https://cdzl.cloud
  │   └── 云服务器 nginx (SSL 终止)
  │       └── Tailscale → 本机:8080
  │           └── cdzl-frontend (nginx 容器)
  │               ├── /                → 主前端静态文件
  │               ├── /cloudweave/*    → cdzl-cloudweave-frontend:8081 🆕
  │               ├── /api/*           → cdzl-backend:9000
  │               ├── /cloudweave-api/* → cdzl-cloudweave-backend:3200
  │               ├── /admin-api/*     → cdzl-admin:3100
  │               └── /admin/ai-assistant/* → OpenClaw:18789
```

---

## 三、差异分析（基于实际查看结果）

### 3.1 架构差异

| 对比项 | 当前架构 | 目标架构 | 差异 |
|--------|---------|---------|------|
| 云织梦前端 | 内嵌在主前端 | 独立容器 | 需要拆分 |
| 容器数量 | 4个 | 5个 | 新增 1 个 |
| nginx 代理 | /cloudweave 返回主前端 | /cloudweave 代理到新容器 | 需要修改 |
| 前端代码 | 云织梦代码在主前端 | 云织梦代码独立 | 需要迁移 |
| 云服务器 nginx | 无云织梦配置 | 需要添加 /cloudweave/ 转发 | 需要修改 |

### 3.2 需要修改的文件

#### 云服务器需要修改（P0）

| 文件 | 修改内容 | 优先级 |
|------|---------|--------|
| `/etc/nginx/sites-enabled/superlink` | 新增 `/cloudweave/` 转发到本机:8081 | P0 |

> **重要：** 云服务器上的 nginx 配置需要修改，因为当前没有 `/cloudweave/` 的转发规则。

#### 本机需要修改

| 文件 | 修改内容 | 优先级 |
|------|---------|--------|
| `docker-compose.yml` | 新增 `cloudweave-frontend` 服务 | P0 |
| `nginx.conf` | 新增 `/cloudweave/` 代理规则 | P0 |
| `cdzl-frontend/src/router/index.ts` | 删除 `/cloudweave` 路由 | P0 |
| `cdzl-frontend/src/views/cloudweave/` | 删除整个目录 | P0 |
| `cdzl-frontend/src/api/cloudweave.ts` | 删除文件 | P0 |
| `cdzl-frontend/src/stores/cloudweave.ts` | 删除文件 | P0 |
| `cdzl-frontend/src/components/InlineAiMenu.vue` | 删除文件 | P1 |
| `deploy.sh` | 新增 `deploy_cloudweave_frontend` 函数 | P1 |

#### 云织梦前端需要创建

| 文件 | 说明 | 优先级 |
|------|------|--------|
| `cdzl-cloudweave-frontend/package.json` | 项目配置 | P0 |
| `cdzl-cloudweave-frontend/vite.config.ts` | Vite 配置 | P0 |
| `cdzl-cloudweave-frontend/tsconfig.json` | TypeScript 配置 | P0 |
| `cdzl-cloudweave-frontend/index.html` | 入口 HTML | P0 |
| `cdzl-cloudweave-frontend/src/main.ts` | 入口文件 | P0 |
| `cdzl-cloudweave-frontend/src/App.vue` | 根组件 | P0 |
| `cdzl-cloudweave-frontend/src/router/index.ts` | 路由配置 | P0 |
| `cdzl-cloudweave-frontend/src/api/cloudweave.ts` | API 封装 | P0 |
| `cdzl-cloudweave-frontend/src/stores/cloudweave.ts` | 状态管理 | P0 |
| `cdzl-cloudweave-frontend/src/views/cloudweave/` | 视图文件 | P0 |
| `cdzl-cloudweave-frontend/src/components/InlineAiMenu.vue` | 组件 | P0 |
| `cdzl-cloudweave-frontend/Dockerfile` | Docker 构建文件 | P0 |
| `cdzl-cloudweave-frontend/nginx.conf` | nginx 配置 | P0 |
| `cdzl-cloudweave-frontend/.dockerignore` | Docker 忽略文件 | P1 |

---

## 四、执行计划

### 阶段 1：创建云织梦前端项目

| 步骤 | 操作 | 说明 |
|------|------|------|
| 1.1 | 清空 `cdzl-cloudweave-frontend/` | 删除现有代码 |
| 1.2 | 初始化 Vue3 + Vite 项目 | 使用与主前端相同的依赖版本 |
| 1.3 | 复制云织梦视图文件 | `cdzl-frontend/src/views/cloudweave/` → `cdzl-cloudweave-frontend/src/views/cloudweave/` |
| 1.4 | 复制云织梦 API | `cdzl-frontend/src/api/cloudweave.ts` → `cdzl-cloudweave-frontend/src/api/cloudweave.ts` |
| 1.5 | 复制云织梦 Store | `cdzl-frontend/src/stores/cloudweave.ts` → `cdzl-cloudweave-frontend/src/stores/cloudweave.ts` |
| 1.6 | 复制 InlineAiMenu 组件 | `cdzl-frontend/src/components/InlineAiMenu.vue` → `cdzl-cloudweave-frontend/src/components/InlineAiMenu.vue` |
| 1.7 | 创建路由配置 | `/cloudweave` 和 `/cloudweave/:id/*` 路由 |
| 1.8 | 创建 App.vue 和 main.ts | 独立应用入口 |
| 1.9 | 调整 API baseURL | 改为 `/cloudweave-api/api/v1` |

### 阶段 2：容器化配置

| 步骤 | 操作 | 说明 |
|------|------|------|
| 2.1 | 创建 Dockerfile | 多阶段构建：node:22-alpine build → nginx:alpine 运行 |
| 2.2 | 创建 nginx.conf | 处理 SPA 路由 + 静态资源缓存 |
| 2.3 | 创建 .dockerignore | 排除 node_modules 等 |
| 2.4 | 安装依赖并构建测试 | `npm install && npm run build` 验证构建成功 |

### 阶段 3：更新部署配置

| 步骤 | 操作 | 说明 |
|------|------|------|
| 3.1 | 更新 docker-compose.yml | 新增 `cloudweave-frontend` 服务 |
| 3.2 | 更新 nginx.conf (主前端) | 新增 `/cloudweave/` 反向代理到云织梦前端容器 |
| 3.3 | 更新主前端路由 | 删除 `/cloudweave` 相关路由 |
| 3.4 | 删除主前端云织梦代码 | 移除 `views/cloudweave/`、`api/cloudweave.ts`、`stores/cloudweave.ts` |
| 3.5 | 更新 deploy.sh | 新增 `deploy_cloudweave_frontend` 函数 |

### 阶段 4：测试验证

| 步骤 | 操作 | 验证标准 |
|------|------|---------|
| 4.1 | 构建并启动所有容器 | `docker-compose up -d --build` 无报错 |
| 4.2 | 验证主前端正常 | 访问 `/`、`/login` 等页面正常 |
| 4.3 | 验证云织梦前端正常 | 访问 `/cloudweave` 页面正常加载 |
| 4.4 | 验证 API 连通 | 云织梦页面调用后端 API 正常响应 |
| 4.5 | 验证其他服务 | 主后端、管理后台、OpenClaw 正常 |
| 4.6 | 通过域名测试 | https://cdzl.cloud/cloudweave 可访问 |

---

## 五、工作量估算

| 阶段 | 任务 | 预估时间 |
|------|------|---------|
| 阶段 1 | 创建云织梦前端项目 | 1-2h |
| 阶段 2 | 容器化配置 | 30min |
| 阶段 3 | 更新部署配置 | 30min |
| 阶段 4 | 测试验证 | 30min |
| **总计** | | **2.5-3.5h** |

---

## 六、风险点与应对

| 风险 | 说明 | 应对措施 |
|------|------|---------|
| 主前端构建失败 | 删除云织梦代码后可能有 import 残留 | 全局搜索 cloudweave 引用，逐一清理 |
| 路由 history 模式 | 云织梦前端刷新 404 | nginx try_files 处理 SPA 路由 |
| 静态资源路径 | 构建后的 assets 路径可能变化 | 检查 vite base 配置，默认 `/` |
| 跨域/认证 | 云织梦前端调用后端 API | 统一通过 nginx 代理，无需跨域 |
| 组件依赖 | 主前端可能有共用组件 | 检查并复制必要的共用组件 |
| Tailscale 连接 | 云服务器到本机的连接 | 已验证连接正常 |
| 云服务器 nginx 配置 | 需要添加 /cloudweave/ 转发 | 需要 SSH 到云服务器修改配置 |
| SSL 证书 | Let's Encrypt 证书自动续期 | 已配置，无需手动处理 |

---

## 七、检查清单

### 云织梦前端项目

- [ ] 清空 `cdzl-cloudweave-frontend/` 目录
- [ ] 创建 package.json（依赖版本与主前端一致）
- [ ] 创建 vite.config.ts
- [ ] 创建 tsconfig.json
- [ ] 创建 index.html
- [ ] 创建 src/main.ts
- [ ] 创建 src/App.vue
- [ ] 创建 src/router/index.ts
- [ ] 复制 src/api/cloudweave.ts
- [ ] 复制 src/stores/cloudweave.ts
- [ ] 复制 src/views/cloudweave/ 目录（19个文件）
- [ ] 复制 src/components/InlineAiMenu.vue
- [ ] 调整 API baseURL 为 `/cloudweave-api/api/v1`
- [ ] 运行 `npm install` 安装依赖
- [ ] 运行 `npm run build` 验证构建成功

### 容器化配置

- [ ] 创建 Dockerfile
- [ ] 创建 nginx.conf
- [ ] 创建 .dockerignore
- [ ] 测试 Docker 构建成功

### 部署配置更新

- [ ] 更新 docker-compose.yml（新增 cloudweave-frontend 服务）
- [ ] 更新 nginx.conf（新增 /cloudweave/ 代理规则）
- [ ] 更新主前端路由（删除 /cloudweave 路由）
- [ ] 删除主前端云织梦代码
- [ ] 更新 deploy.sh（新增 deploy_cloudweave_frontend 函数）
- [ ] 重新构建主前端 `npm run build`
- [ ] 更新云服务器 nginx 配置（添加 /cloudweave/ 转发）

### 测试验证

- [ ] 所有容器启动正常
- [ ] 主前端页面正常访问
- [ ] 云织梦前端页面正常访问
- [ ] 云织梦 API 连通正常
- [ ] 其他服务未受影响
- [ ] 通过域名 https://cdzl.cloud/cloudweave 访问正常
- [ ] 通过云服务器验证访问正常

---

## 八、附录

### 8.1 当前 docker-compose.yml

```yaml
version: '3.8'

services:
  frontend:
    image: nginx:alpine
    container_name: cdzl-frontend
    restart: always
    network_mode: host
    volumes:
      - ./cdzl-frontend/dist:/usr/share/nginx/html
      - ./nginx.conf:/etc/nginx/conf.d/default.conf

  backend:
    build:
      context: ./cdzl-backend
      dockerfile: Dockerfile
    image: cdzl-backend:latest
    container_name: cdzl-backend
    restart: always
    ports:
      - "9000:9000"
    environment:
      - APP_PORT=9000
      - APP_PREFIX=/api/v1
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - JWT_EXPIRES_IN=24h
      - JWT_REFRESH_EXPIRES_IN=30d
      - LOG_LEVEL=info

  admin-backend:
    build:
      context: ./cdzl-admin-backend
      dockerfile: Dockerfile
    image: cdzl-admin:latest
    container_name: cdzl-admin
    restart: always
    ports:
      - "3100:3100"
    environment:
      - APP_PORT=3100
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info
      - OPENCLAW_CONFIG_PATH=/root/.openclaw/openclaw.json
    volumes:
      - /home/samson/.openclaw/openclaw.json:/root/.openclaw/openclaw.json:ro

  cloudweave-backend:
    build:
      context: ./cdzl-cloudweave-backend
      dockerfile: Dockerfile
    image: cdzl-cloudweave-backend:latest
    container_name: cdzl-cloudweave-backend
    restart: always
    ports:
      - "3200:3200"
    environment:
      - APP_PORT=3200
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info
      - STORAGE_PATH=/data/cloudweave
      - MAIN_BACKEND_URL=http://cdzl-backend:9000
    volumes:
      - ~/cloudweave-data:/data/cloudweave
```

### 8.2 目标 docker-compose.yml

```yaml
version: '3.8'

services:
  frontend:
    image: nginx:alpine
    container_name: cdzl-frontend
    restart: always
    network_mode: host
    volumes:
      - ./cdzl-frontend/dist:/usr/share/nginx/html
      - ./nginx.conf:/etc/nginx/conf.d/default.conf

  cloudweave-frontend:
    build:
      context: ./cdzl-cloudweave-frontend
      dockerfile: Dockerfile
    image: cdzl-cloudweave-frontend:latest
    container_name: cdzl-cloudweave-frontend
    restart: always
    ports:
      - "8081:80"

  backend:
    build:
      context: ./cdzl-backend
      dockerfile: Dockerfile
    image: cdzl-backend:latest
    container_name: cdzl-backend
    restart: always
    ports:
      - "9000:9000"
    environment:
      - APP_PORT=9000
      - APP_PREFIX=/api/v1
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - JWT_EXPIRES_IN=24h
      - JWT_REFRESH_EXPIRES_IN=30d
      - LOG_LEVEL=info

  admin-backend:
    build:
      context: ./cdzl-admin-backend
      dockerfile: Dockerfile
    image: cdzl-admin:latest
    container_name: cdzl-admin
    restart: always
    ports:
      - "3100:3100"
    environment:
      - APP_PORT=3100
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info
      - OPENCLAW_CONFIG_PATH=/root/.openclaw/openclaw.json
    volumes:
      - /home/samson/.openclaw/openclaw.json:/root/.openclaw/openclaw.json:ro

  cloudweave-backend:
    build:
      context: ./cdzl-cloudweave-backend
      dockerfile: Dockerfile
    image: cdzl-cloudweave-backend:latest
    container_name: cdzl-cloudweave-backend
    restart: always
    ports:
      - "3200:3200"
    environment:
      - APP_PORT=3200
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info
      - STORAGE_PATH=/data/cloudweave
      - MAIN_BACKEND_URL=http://cdzl-backend:9000
    volumes:
      - ~/cloudweave-data:/data/cloudweave
```

### 8.3 需要迁移的文件清单

| 源文件 | 目标文件 |
|--------|---------|
| `cdzl-frontend/src/views/cloudweave/AgentPanel.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/AgentPanel.vue` |
| `cdzl-frontend/src/views/cloudweave/agents/AgentCard.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/agents/AgentCard.vue` |
| `cdzl-frontend/src/views/cloudweave/agents/AgentOutputFeed.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/agents/AgentOutputFeed.vue` |
| `cdzl-frontend/src/views/cloudweave/agents/AgentTaskQueue.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/agents/AgentTaskQueue.vue` |
| `cdzl-frontend/src/views/cloudweave/CloudWeaveLayout.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/CloudWeaveLayout.vue` |
| `cdzl-frontend/src/views/cloudweave/components/AiAssistantPanel.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/components/AiAssistantPanel.vue` |
| `cdzl-frontend/src/views/cloudweave/components/EditorPanel.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/components/EditorPanel.vue` |
| `cdzl-frontend/src/views/cloudweave/components/OutlineTree.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/components/OutlineTree.vue` |
| `cdzl-frontend/src/views/cloudweave/components/PipelineProgress.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/components/PipelineProgress.vue` |
| `cdzl-frontend/src/views/cloudweave/ExportCenter.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/ExportCenter.vue` |
| `cdzl-frontend/src/views/cloudweave/ProjectDashboard.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/ProjectDashboard.vue` |
| `cdzl-frontend/src/views/cloudweave/ReadingMode.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/ReadingMode.vue` |
| `cdzl-frontend/src/views/cloudweave/WorldBuilding.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/WorldBuilding.vue` |
| `cdzl-frontend/src/views/cloudweave/world/CharacterCard.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/world/CharacterCard.vue` |
| `cdzl-frontend/src/views/cloudweave/world/CharacterDetail.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/world/CharacterDetail.vue` |
| `cdzl-frontend/src/views/cloudweave/world/CreateCharacterDialog.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/world/CreateCharacterDialog.vue` |
| `cdzl-frontend/src/views/cloudweave/world/RelationshipGraph.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/world/RelationshipGraph.vue` |
| `cdzl-frontend/src/views/cloudweave/world/TimelineView.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/world/TimelineView.vue` |
| `cdzl-frontend/src/views/cloudweave/WritingWorkbench.vue` | `cdzl-cloudweave-frontend/src/views/cloudweave/WritingWorkbench.vue` |
| `cdzl-frontend/src/api/cloudweave.ts` | `cdzl-cloudweave-frontend/src/api/cloudweave.ts` |
| `cdzl-frontend/src/stores/cloudweave.ts` | `cdzl-cloudweave-frontend/src/stores/cloudweave.ts` |
| `cdzl-frontend/src/components/InlineAiMenu.vue` | `cdzl-cloudweave-frontend/src/components/InlineAiMenu.vue` |
