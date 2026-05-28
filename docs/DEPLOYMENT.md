# 超导智联 — 部署文档

> 最后更新：2026-05-28  
> 维护人：铸锋（技术总监）

---

## 一、架构总览

```
用户浏览器
    │ HTTPS
    ▼
┌─────────────────────────────┐
│  云服务器 YOUR_DEPLOY_HOST        │
│  (vm-0-9-ubuntu)            │
│  Nginx + Let's Encrypt SSL  │
│  Tailscale: 100.127.226.52  │
└──────┬──────────┬───────────┘
       │          │
       │ Tailscale 内网
       ▼          ▼
┌─────────────────────────────────────────────┐
│  本机 samson-ubuntu                          │
│  192.168.31.88 / Tailscale: YOUR_HOST_IP   │
│                                             │
│  Docker Compose (/home/samson/superlink-deploy/) │
│  ┌─────────────────────┐                    │
│  │ superlink-backend   │ :9000 → NestJS API │
│  │ superlink-admin     │ :3100 → 管理后台 API│
│  │ superlink-frontend  │ :8080 → Nginx 静态 │
│  └─────────────────────┘                    │
└──────────────┬──────────────────────────────┘
               │ Tailscale 内网
               ▼
┌─────────────────────────────┐
│  NAS fnnas                  │
│  192.168.31.168             │
│  Tailscale: 100.90.144.106  │
│                             │
│  :5432 → PostgreSQL 16      │ ← 超导智联主数据库（两个后端共用）
│  :3307 → MySQL 8.0          │ ← 其他项目使用
└─────────────────────────────┘
```

**访问链路：**  
`https://www.cdzl.cloud/` → 云服务器 Nginx → Tailscale → 本机 :8080（前端 Docker 容器）  
`https://www.cdzl.cloud/api/` → 云服务器 Nginx → Tailscale → 本机 :9000（后端 Docker 容器）  
`https://www.cdzl.cloud/admin-api/` → 云服务器 Nginx → Tailscale → 本机 :3100（管理后台 Docker 容器）

---

## 二、服务器清单

### 2.1 云服务器 (vm-0-9-ubuntu)

| 项目 | 值 |
|------|-----|
| 物理 IP | YOUR_DEPLOY_HOST |
| Tailscale IP | 100.127.226.52 |
| 系统 | Ubuntu (腾讯云) |
| 用途 | Nginx 反向代理 + HTTPS 终结 |
| SSH | `ssh ubuntu@YOUR_DEPLOY_HOST` |

**运行的服务：**
- Nginx（反向代理，SSL 终结）
- certbot（SSL 证书自动续期）
- Tailscale

**不运行应用代码。** 云服务器只做流量转发。

### 2.2 本机 (samson-ubuntu)

| 项目 | 值 |
|------|-----|
| 物理 IP | 192.168.31.88 |
| Tailscale IP | YOUR_HOST_IP |
| 系统 | Ubuntu 22.04 LTS |
| 用途 | 应用服务器（Docker 容器） |
| SSH | 本地直接操作 |

**运行的服务：**
- Docker
- `superlink-backend` 容器（端口 9000）— 主后端 API
- `superlink-admin` 容器（端口 3100）— 管理后台 API
- `superlink-frontend` 容器（端口 8080）— 前端静态服务
- Tailscale

**部署目录：** `/home/samson/superlink-deploy/`

### 2.3 NAS (fnnas)

| 项目 | 值 |
|------|-----|
| 物理 IP | 192.168.31.168 |
| Tailscale IP | 100.90.144.106 |
| 系统 | 飞牛 NAS (fnOS) |
| 用途 | 数据库 + 文件存储 |

**运行的服务：**
- PostgreSQL 16 容器（端口 5432，数据库 `superlink`）← 超导智联主库
- MySQL 8.0 容器（端口 3307，数据库 `superlink`）← 其他项目使用
- Docker

---

## 三、域名与 DNS

| 域名 | 解析目标 | 用途 |
|------|---------|------|
| `cdzl.cloud` | YOUR_DEPLOY_HOST | 主域名 |
| `www.cdzl.cloud` | YOUR_DEPLOY_HOST | www 域名 |

**SSL 证书：**
- 签发机构：Let's Encrypt
- 证书路径：`/etc/letsencrypt/live/www.cdzl.cloud/`
- 自动续期：certbot.timer（每 12 小时检查）

---

## 四、Tailscale 组网

三台设备通过 Tailscale 组成虚拟局域网。

| 机器 | Tailscale IP | 主机名 |
|------|-------------|--------|
| 云服务器 | 100.127.226.52 | vm-0-9-ubuntu |
| 本机 | YOUR_HOST_IP | samson-ubuntu |
| NAS | 100.90.144.106 | fnnas |

**关键配置：**
- Nginx 反代目标使用 Tailscale IP（`YOUR_HOST_IP`）
- PostgreSQL 连接使用 Tailscale IP（`100.90.144.106:5432`）

---

## 五、Docker 部署（核心）

### 5.1 部署目录结构

```
/home/samson/superlink-deploy/
├── docker-compose.yml          # 容器编排
├── nginx.conf                  # 前端 Nginx 配置（含 /admin-api 代理）
├── backend/
│   ├── Dockerfile
│   ├── dist/                   # 编译后的 JS
│   ├── package.json
│   └── src/                    # TypeScript 源码
├── admin-backend/
│   ├── Dockerfile
│   ├── dist/
│   ├── package.json
│   └── src/
└── frontend/
    └── dist/                   # Vue 构建产物
```

### 5.2 docker-compose.yml

```yaml
version: '3.8'

services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: superlink-backend
    restart: always
    ports:
      - "9000:9000"
    environment:
      - APP_PORT=9000
      - APP_PREFIX=/api/v1
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST}
      - DB_PORT=${DB_PORT:-5432}
      - DB_USERNAME=${DB_USERNAME}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE}
      - JWT_SECRET=${JWT_SECRET}
      - JWT_EXPIRES_IN=7d
      - JWT_REFRESH_EXPIRES_IN=30d
      - LOG_LEVEL=info

  admin-backend:
    build:
      context: ./admin-backend
      dockerfile: Dockerfile
    container_name: superlink-admin
    restart: always
    ports:
      - "3100:3100"
    environment:
      - APP_PORT=3100
      - DB_HOST=${DB_HOST}
      - DB_PORT=${DB_PORT:-5432}
      - DB_USERNAME=${DB_USERNAME}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info

  frontend:
    image: nginx:alpine
    container_name: superlink-frontend
    restart: always
    ports:
      - "8080:80"
    volumes:
      - ./frontend/dist:/usr/share/nginx/html
      - ./nginx.conf:/etc/nginx/conf.d/default.conf
    depends_on:
      - backend
      - admin-backend
```

> **注意：** 密码通过环境变量注入，不要硬编码在 docker-compose.yml 中。参考 `.env.example` 创建 `.env` 文件。

### 5.3 常用命令

```bash
cd /home/samson/superlink-deploy

# 查看容器状态
sg docker -c "docker ps"

# 查看后端日志
sg docker -c "docker logs superlink-backend --tail 50"

# 重启所有容器
sg docker -c "docker-compose down && docker-compose up -d"

# 重建后端（代码更新后）
sg docker -c "docker-compose up -d --build backend"

# 进入后端容器调试
sg docker -c "docker exec -it superlink-backend sh"
```

---

## 六、Nginx 配置（云服务器）

配置文件：`/etc/nginx/sites-enabled/superlink`

```nginx
server {
    server_name www.cdzl.cloud cdzl.cloud;

    # 前端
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

    # 管理后台 API
    location /admin-api/ {
        proxy_pass http://YOUR_HOST_IP:3100/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSocket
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
    listen 80;
    server_name www.cdzl.cloud cdzl.cloud;
    return 301 https://$host$request_uri;
}
```

---

## 七、数据库

### 7.1 PostgreSQL（NAS，超导智联主库）

| 项目 | 值 |
|------|-----|
| 容器名 | superlink-postgres |
| 镜像 | postgres:16-alpine |
| 端口 | 5432（所有接口监听） |
| 用户 | superlink |
| 数据库 | superlink |
| 局域网连接 | `192.168.31.168:5432` |
| Tailscale 连接 | `100.90.144.106:5432` |

**表结构（TypeORM 自动同步）：**
- `users` — 用户表（UUID 主键，角色 enum）
- `roles` — 角色表
- `products` — 产品表
- `categories` — 分类表
- `services` — 服务注册表
- `api_keys` — API 密钥表
- `service_permissions` — 服务权限表
- `audit_logs` — 操作审计日志
- `server_metrics` — 服务器监控指标

> **两个后端共用同一个 PostgreSQL 数据库。**

### 7.2 MySQL（NAS，其他项目使用）

| 项目 | 值 |
|------|-----|
| 容器名 | mysql-superlink |
| 端口 | 3307 |
| 用途 | 非超导智联项目 |

---

## 八、代码仓库

| 项目 | 值 |
|------|-----|
| GitHub | `https://github.com/SamsonVacity/chaodao-zhilian.git` |
| 分支 | `master` |
| 开发路径 | `/home/samson/Project Development/超导智联/` |
| 部署路径 | `/home/samson/superlink-deploy/` |

**代码同步流程：**
```bash
# 1. 在开发目录修改代码
cd "/home/samson/Project Development/超导智联/backend"
npm run build

# 2. 同步到部署目录
cp -r src dist package.json package-lock.json /home/samson/superlink-deploy/backend/

# 3. 重建容器
cd /home/samson/superlink-deploy
sg docker -c "docker-compose up -d --build backend"

# 4. 推送到 GitHub
cd "/home/samson/Project Development/超导智联"
git add -A && git commit -m "xxx" && git push origin master
```

---

## 九、端口清单

| 端口 | 服务 | 位置 | 用途 |
|------|------|------|------|
| 80 | Nginx | 云服务器 | HTTP → HTTPS 重定向 |
| 443 | Nginx | 云服务器 | HTTPS 入口 |
| 3307 | MySQL | NAS | 其他项目数据库 |
| 5432 | PostgreSQL | NAS | **超导智联主库** |
| 3100 | NestJS (Docker) | 本机 | 管理后台 API |
| 8080 | Nginx (Docker) | 本机 | 前端静态服务 |
| 9000 | NestJS (Docker) | 本机 | 后端 API |

---

## 十、故障排查

### 10.1 网站 502 Bad Gateway

```bash
# 检查 Docker 容器
sg docker -c "docker ps | grep superlink"

# 如果容器没跑
cd /home/samson/superlink-deploy
sg docker -c "docker-compose up -d"

# 查看后端日志
sg docker -c "docker logs superlink-backend --tail 20"
```

### 10.2 数据库连接失败

```bash
# 检查 Tailscale 连通性
ping 100.90.144.106

# 检查 PostgreSQL 容器
sshpass -p '<NAS密码>' ssh samson@192.168.31.168 "docker ps | grep postgres"

# 测试连接
psql -h 100.90.144.106 -p 5432 -U superlink -d superlink -c "SELECT 1;"
```

### 10.3 SSL 证书过期

```bash
ssh ubuntu@YOUR_DEPLOY_HOST "sudo certbot certificates"
ssh ubuntu@YOUR_DEPLOY_HOST "sudo certbot renew --nginx"
```

### 10.4 容器重建后数据丢失

PostgreSQL 数据在 NAS 上，容器重建不影响数据。只需确保容器能连接到 `100.90.144.106:5432`。

---

## 十一、安全注意事项

1. **部署红线：** 生产环境部署需森哥本人确认
2. **SSH 密钥：** 云服务器使用密钥认证
3. **数据库密码：** 不要提交到 Git，通过环境变量注入
4. **SSL 证书：** 自动续期，到期前 30 天检查
5. **防火墙：** 云服务器只开 80/443

---

*文档随架构变更同步更新。*
