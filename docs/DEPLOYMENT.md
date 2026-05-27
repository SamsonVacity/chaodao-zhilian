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
┌─────────────────────────────┐
│  本机 samson-ubuntu          │
│  192.168.31.88              │
│  Tailscale: YOUR_HOST_IP   │
│                             │
│  :8080 → 前端 (Vue/Vite)    │
│  :9000 → 后端 (NestJS)      │
└──────────┬──────────────────┘
           │ Tailscale 内网
           ▼
┌─────────────────────────────┐
│  NAS fnnas                  │
│  192.168.31.168             │
│  Tailscale: 100.90.144.106  │
│                             │
│  :3307 → MySQL 8.0          │
│  :5432 → PostgreSQL 16      │
└─────────────────────────────┘
```

**访问链路：**  
`https://www.cdzl.cloud/` → 云服务器 Nginx → Tailscale → 本机 :8080（前端）  
`https://www.cdzl.cloud/api/` → 云服务器 Nginx → Tailscale → 本机 :9000（后端 API）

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
| 用途 | 应用服务器（前端 + 后端） |
| SSH | 本地直接操作 |

**运行的服务：**
- 后端 NestJS（端口 9000）
- 前端 Vue/Vite（端口 8080）
- PM2 进程管理
- Tailscale
- NFS 客户端（挂载 NAS 存储）

### 2.3 NAS (fnnas)

| 项目 | 值 |
|------|-----|
| 物理 IP | 192.168.31.168 |
| Tailscale IP | 100.90.144.106 |
| 系统 | 飞牛 NAS (fnOS) |
| 用途 | 数据库 + 文件存储 |
| SSH | `sshpass -p '密码' ssh samson@192.168.31.168` |

**运行的服务：**
- MySQL 8.0 容器（端口 3307，数据库 `superlink`）
- PostgreSQL 16 容器（端口 5432）
- NFS 服务（导出 `/vol2/shared/superlink`）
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
- 有效期至：2026-08-24
- 自动续期：certbot.timer（每 12 小时检查）

---

## 四、Tailscale 组网

三台设备通过 Tailscale 组成虚拟局域网，互通无需暴露公网端口。

| 机器 | Tailscale IP | 主机名 | 账号 |
|------|-------------|--------|------|
| 云服务器 | 100.127.226.52 | vm-0-9-ubuntu | maosensu520@ |
| 本机 | YOUR_HOST_IP | samson-ubuntu | maosensu520@ |
| NAS | 100.90.144.106 | fnnas | maosensu520@ |

**关键配置：**
- Nginx 反代目标使用 Tailscale IP（`YOUR_HOST_IP`），不走公网
- MySQL 连接使用 Tailscale IP（`100.90.144.106:3307`）
- NFS 挂载使用 Tailscale IP（`100.90.144.106`）

---

## 五、Nginx 配置（云服务器）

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

# HTTP → HTTPS 重定向
server {
    listen 80;
    server_name www.cdzl.cloud cdzl.cloud;
    return 301 https://$host$request_uri;
}
```

**修改后测试并重载：**
```bash
ssh ubuntu@YOUR_DEPLOY_HOST "sudo nginx -t && sudo nginx -s reload"
```

---

## 六、后端服务（本机）

### 6.1 项目信息

| 项目 | 值 |
|------|-----|
| 项目名 | superlink-backend |
| 框架 | NestJS + TypeScript |
| 端口 | 9000 |
| 代码路径 | `/home/samson/Project Development/超导智联/backend/` |
| 数据库 | SQLite（本地）/ MySQL（NAS） |

### 6.2 环境变量 (.env)

```env
# 数据库（SQLite 模式）
DB_TYPE=sqlite
DB_PATH=./data/superlink.db

# 数据库（MySQL 模式，NAS）
# DB_TYPE=mysql
# DB_HOST=100.90.144.106
# DB_PORT=3307
# DB_USERNAME=superlink
# DB_PASSWORD=<密码>
# DB_DATABASE=superlink

JWT_EXPIRES_IN=7d
JWT_REFRESH_EXPIRES_IN=30d
LOG_LEVEL=info
APP_PORT=9000
APP_PREFIX=/api/v1
```

### 6.3 构建与启动

```bash
cd "/home/samson/Project Development/超导智联/backend"

# 安装依赖
npm install

# 构建（TypeScript → dist/）
npm run build

# 启动（生产模式）
node dist/main.js

# 开发模式（热重载）
npm run start:dev
```

### 6.4 PM2 进程管理

```bash
# 启动
pm2 start dist/main.js --name superlink-api

# 查看状态
pm2 list

# 查看日志
pm2 logs superlink-api

# 重启
pm2 restart superlink-api

# 保存进程列表
pm2 save
```

**PM2 开机自启（systemd user service）：**
```bash
# 已配置的 service 文件
cat ~/.config/systemd/user/pm2-samson.service

# 检查状态
systemctl --user status pm2-samson.service

# 启用
systemctl --user enable pm2-samson.service
```

---

## 七、前端服务（本机）

### 7.1 项目信息

| 项目 | 值 |
|------|-----|
| 项目名 | superdcon-supercision |
| 框架 | Vue 3 + Vite + Element Plus |
| 端口 | 8080 |
| 代码路径 | `/home/samson/Project Development/超导智联/frontend/` |

### 7.2 环境变量 (.env)

```env
VITE_API_BASE_URL=/api/v1
```

### 7.3 构建与启动

```bash
cd "/home/samson/Project Development/超导智联/frontend"

# 安装依赖
npm install

# 开发模式（端口 5173）
npm run dev

# 生产构建（输出 dist/）
npm run build

# 预览构建结果
npm run preview -- --port 8080
```

---

## 八、数据库

### 8.1 SQLite（当前默认）

- 路径：`/home/samson/Project Development/超导智联/backend/data/superlink.db`
- 优点：零运维，单文件，本地 SSD 性能好
- 缺点：不支持多写入者，不适合分布式

### 8.2 MySQL（NAS，已部署）

| 项目 | 值 |
|------|-----|
| 容器名 | mysql-superlink |
| 镜像 | mysql:8.0 |
| 端口 | 3307（映射到容器内 3306） |
| 数据库 | superlink |
| Tailscale 连接 | `100.90.144.106:3307` |

**Docker 启动命令：**
```bash
docker run -d \
  --name mysql-superlink \
  --restart unless-stopped \
  -p 3307:3306 \
  -e MYSQL_ROOT_PASSWORD=<root密码> \
  -e MYSQL_DATABASE=superlink \
  -e MYSQL_USER=superlink \
  -e MYSQL_PASSWORD=<用户密码> \
  mysql:8.0
```

### 8.3 PostgreSQL（NAS，已部署）

| 项目 | 值 |
|------|-----|
| 容器名 | superlink-postgres |
| 镜像 | postgres:16-alpine |
| 端口 | 5432 |
| Tailscale 连接 | `100.90.144.106:5432` |

### 8.4 NFS 共享存储

| 项目 | 值 |
|------|-----|
| NAS 导出路径 | `/vol2/shared/superlink` |
| 本机挂载点 | `/mnt/nas-superlink` |
| 可用空间 | ~923G |
| fstab 配置 | `100.90.144.106:/vol2/shared/superlink /mnt/nas-superlink nfs rw,hard,intr,nofail 0 0` |

**⚠️ 注意：SQLite 不建议跑在 NFS 上（文件锁不稳定）。数据库留在本地 SSD，NFS 用于备份和文件共享。**

---

## 九、代码仓库

| 项目 | 值 |
|------|-----|
| GitHub | `https://github.com/SamsonVacity/chaodao-zhilian.git` |
| 分支 | `master` |
| 本地路径 | `/home/samson/Project Development/超导智联/` |

**部署脚本：** `./deploy.sh`（一键 git push → 云服务器 pull → build → restart）

---

## 十、端口清单

| 端口 | 服务 | 位置 | 用途 |
|------|------|------|------|
| 80 | Nginx | 云服务器 | HTTP → HTTPS 重定向 |
| 443 | Nginx | 云服务器 | HTTPS 入口 |
| 3000 | NestJS | 云服务器（旧） | 已弃用 |
| 3307 | MySQL | NAS | 超导智联数据库 |
| 5432 | PostgreSQL | NAS | 通用数据库 |
| 8080 | Vue/Vite | 本机 | 前端 |
| 9000 | NestJS | 本机 | 后端 API |
| 18789 | OpenClaw | 本机 | AI 网关（与超导智联无关） |

---

## 十一、故障排查

### 11.1 网站 502 Bad Gateway

**原因：** 本机 8080/9000 端口服务没跑。

**排查步骤：**
```bash
# 1. 检查端口
ss -tlnp | grep -E ':(8080|9000)'

# 2. 如果没跑，启动服务
cd "/home/samson/Project Development/超导智联/backend"
pm2 start dist/main.js --name superlink-api

cd "/home/samson/Project Development/超导智联/frontend"
npx vite preview --port 8080 &

# 3. 验证
curl -s -o /dev/null -w '%{http_code}' http://localhost:8080
curl -s -o /dev/null -w '%{http_code}' http://localhost:9000/api/v1/products
```

### 11.2 本机重启后服务丢失

**原因：** PM2 进程未自动恢复。

**修复：**
```bash
# 检查 systemd user service
systemctl --user status pm2-samson.service

# 如果 inactive，手动恢复
pm2 resurrect

# 确保开机自启
systemctl --user enable pm2-samson.service
```

### 11.3 SSL 证书过期

```bash
# 检查证书状态
ssh ubuntu@YOUR_DEPLOY_HOST "sudo certbot certificates"

# 手动续期
ssh ubuntu@YOUR_DEPLOY_HOST "sudo certbot renew --nginx"

# 检查自动续期 timer
ssh ubuntu@YOUR_DEPLOY_HOST "sudo systemctl status certbot.timer"
```

### 11.4 数据库连接失败

```bash
# 检查 NAS MySQL 容器
sshpass -p '密码' ssh samson@192.168.31.168 "docker ps | grep mysql-superlink"

# 检查 Tailscale 连通性
ping 100.90.144.106

# 测试 MySQL 连接
mysql -h 100.90.144.106 -P 3307 -u superlink -p superlink
```

### 11.5 Tailscale 断连

```bash
# 检查状态
tailscale status

# 重新连接
sudo tailscale up

# 检查 DNS
tailscale ping 100.90.144.106
```

---

## 十二、部署流程（标准）

### 本地开发 → 生产

```bash
# 1. 本地开发测试
cd "/home/samson/Project Development/超导智联/backend"
npm run start:dev

# 2. 构建验证
npm run build

# 3. 推送代码
git add -A && git commit -m "xxx" && git push origin master

# 4. 一键部署（云服务器 pull + build + restart）
./deploy.sh
```

### 本机服务重启

```bash
# PM2 管理的服务
pm2 restart superlink-api
pm2 save

# 前端（如果不是 PM2 管理）
cd "/home/samson/Project Development/超导智联/frontend"
npx vite preview --port 8080 &
```

---

## 十三、安全注意事项

1. **部署红线：** 生产环境部署需森哥本人确认
2. **SSH 密钥：** 云服务器使用密钥认证，不要放密码
3. **数据库密码：** 不要提交到 Git（.env 已在 .gitignore）
4. **SSL 证书：** 自动续期，但到期前 30 天应检查
5. **NFS 权限：** 仅允许 Tailscale 网段（100.0.0.0/8）访问
6. **防火墙：** 云服务器只开 80/443，不开应用端口

---

## 十四、已知问题 & TODO

- [ ] 本机 PM2 systemd user service 需要确认 sudo 免密配置
- [ ] SQLite → MySQL 迁移脚本待开发
- [ ] 本机服务缺少健康检查和自动恢复监控
- [ ] deploy.sh 只部署云服务器，不部署本机服务
- [ ] 前端生产构建目前用 vite preview，应改为 Nginx 静态服务

---

*文档随架构变更同步更新。*
