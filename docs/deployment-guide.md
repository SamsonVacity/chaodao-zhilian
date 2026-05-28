# 超导智联 — 完整部署文档

> 更新时间：2026-05-28  
> 维护人：秘苏（自动生成）

---

## 一、项目概览

| 项目 | 说明 |
|------|------|
| 项目名称 | 超导智联（SuperLink） |
| GitHub 仓库 | https://github.com/SamsonVacity/chaodao-zhilian |
| 外网地址 | https://www.cdzl.cloud/ |
| 管理后台 | https://www.cdzl.cloud/ → 登录 → 用户名下拉 → 设置 |
| Swagger 文档 | https://www.cdzl.cloud/admin-api/api/v1/docs |

---

## 二、部署架构

```
用户访问 cdzl.cloud
       ↓
☁️ 云服务器 (81.70.90.28)
  └── nginx 反向代理 (SSL + 转发)
       ↓
🏠 本地服务器 (100.70.79.127)
  ├── Docker: superlink-frontend (端口 8080)
  ├── Docker: superlink-backend (端口 9000)
  └── Docker: superlink-admin (端口 3100)
       ↓
💾 NAS (192.168.31.168 / Tailscale: 100.90.144.106)
  ├── PostgreSQL (端口 5432) — admin-backend 数据库
  └── MySQL (端口 3306) — 主后端数据库
```

---

## 三、服务器清单

### 3.1 云服务器（反向代理）

| 配置项 | 值 |
|--------|-----|
| IP | 81.70.90.28 |
| 用途 | nginx 反向代理，SSL 终止 |
| 域名 | www.cdzl.cloud / cdzl.cloud |
| SSL | Let's Encrypt 自动续期 |
| Nginx 配置 | `/etc/nginx/sites-available/superlink` |

**Nginx 转发规则：**

| 路径 | 转发目标 |
|------|----------|
| `/` | 本地 8080（前端） |
| `/api/` | 本地 9000（主后端） |
| `/socket.io/` | 本地 9000（WebSocket） |
| `/admin-api/` | 本地 3100（管理后台 API） |

### 3.2 本地服务器（应用）

| 配置项 | 值 |
|--------|-----|
| Tailscale IP | 100.70.79.127 |
| 用途 | 运行所有 Docker 容器 |

### 3.3 NAS（数据库）

| 配置项 | 值 |
|--------|-----|
| 局域网 IP | 192.168.31.168 |
| Tailscale IP | 100.90.144.106 |
| 用途 | 数据库存储 |

---

## 四、Docker 容器

### 4.1 容器列表

| 容器名 | 镜像 | 端口 | 用途 |
|--------|------|------|------|
| superlink-frontend | nginx:alpine | 8080→80 | 前端静态资源 |
| superlink-backend | superlink-deploy_backend | 9000→9000 | 主后端 API |
| superlink-admin | superlink-admin:latest | 3100→3100 | 管理后台 API |

### 4.2 常用命令

```bash
# 查看容器状态
sg docker -c "docker ps"

# 查看容器日志
sg docker -c "docker logs superlink-admin -f"
sg docker -c "docker logs superlink-backend -f"
sg docker -c "docker logs superlink-frontend -f"

# 重启容器
sg docker -c "docker restart superlink-admin"
sg docker -c "docker restart superlink-backend"
sg docker -c "docker restart superlink-frontend"

# 重建容器
sg docker -c "docker-compose down"
sg docker -c "docker-compose up -d --build"
```

---

## 五、数据库

### 5.1 PostgreSQL（admin-backend）

| 配置项 | 值 |
|--------|-----|
| 容器名 | superlink-postgres |
| IP | 100.90.144.106 (NAS Tailscale) |
| 端口 | 5432 |
| 用户名 | superlink |
| 密码 | Superlink@2026! |
| 数据库名 | superlink |

**数据表：**

| 表名 | 说明 |
|------|------|
| users | 用户表 |
| roles | 角色表 |
| services | 服务表 |
| service_permissions | 服务权限表 |
| audit_logs | 操作审计日志 |
| api_keys | API 密钥 |
| categories | 分类表 |
| products | 产品表 |
| server_metrics | 服务器指标 |

### 5.2 MySQL（主后端）

| 配置项 | 值 |
|--------|-----|
| 容器名 | mysql-superlink |
| IP | 192.168.31.168 (NAS 局域网) |
| 端口 | 3306 |
| 用户名 | superlink |
| 密码 | Superlink@2026! |
| 数据库名 | superlink |

---

## 六、环境变量

### 6.1 主后端 (backend/.env)

```env
DB_TYPE=postgres
DB_HOST=100.90.144.106
DB_PORT=5432
DB_USERNAME=superlink
DB_PASSWORD=Superlink@2026!
DB_DATABASE=superlink
JWT_SECRET=superlink_prod_jwt_secret_2026
JWT_EXPIRES_IN=7d
JWT_REFRESH_EXPIRES_IN=30d
LOG_LEVEL=info
APP_PORT=9000
APP_PREFIX=/api/v1
```

### 6.2 管理后台 (admin-backend)

通过 Docker 环境变量传入，配置与主后端相同。

---

## 七、登录信息

### 7.1 管理后台

| 账号 | 密码 | 角色 |
|------|------|------|
| admin | Superlink@2026! | user |
| samson | Superlink@2026! | admin |

---

## 八、部署流程

### 8.1 代码更新

```bash
# 1. 本地修改代码
cd ~/Project\ Development/超导智联

# 2. 提交并推送
git add -A
git commit -m "feat: 描述"
git push origin master

# 3. 部署到服务器
ssh ubuntu@81.70.90.28 "cd /home/ubuntu/superlink && git pull origin master"
```

### 8.2 Docker 重建

```bash
# 在本地服务器执行
cd ~/Project\ Development/超导智联
sg docker -c "docker-compose down"
sg docker -c "docker-compose up -d --build"
```

### 8.3 验证

```bash
# 检查容器状态
sg docker -c "docker ps"

# 测试接口
curl -X POST https://www.cdzl.cloud/admin-api/api/v1/admin/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"***"}'

# 访问管理后台
# https://www.cdzl.cloud/ → 登录 → 用户名下拉 → 设置
```

---

## 九、故障排查

### 9.1 登录失败

```bash
# 检查 admin-backend 日志
sg docker -c "docker logs superlink-admin -f"

# 验证数据库连接
ssh samson@192.168.31.168 "docker exec superlink-postgres psql -U superlink -d superlink -c 'SELECT username FROM users;'"

# 测试登录接口
curl -X POST http://localhost:3100/api/v1/admin/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"***"}'
```

### 9.2 容器无法启动

```bash
# 检查端口占用
ss -tlnp | grep -E "3100|8080|9000"

# 查看容器日志
sg docker -c "docker logs <容器名>"

# 重建容器
sg docker -c "docker-compose down && docker-compose up -d --build"
```

### 9.3 数据库连接失败

```bash
# 检查 NAS PostgreSQL 状态
ssh samson@192.168.31.168 "docker ps | grep postgres"

# 检查 Tailscale 连通性
ping 100.90.144.106
```

---

## 十、网络拓扑

```
互联网
  ↓
☁️ 云服务器 (81.70.90.28)
  │ SSL 终止 + 反向代理
  ↓ (Tailscale)
🏠 本地服务器 (100.70.79.127)
  │ Docker 容器
  ↓ (Tailscale)
💾 NAS (100.90.144.106)
  │ PostgreSQL + MySQL
  ↓
数据持久化
```

**Tailscale 网络：**
- 云服务器：81.70.90.28（公网）
- 本地服务器：100.70.79.127（Tailscale）
- NAS：100.90.144.106（Tailscale）

---

## 十一、关键文件路径

| 文件 | 路径 |
|------|------|
| 项目根目录 | `~/Project Development/超导智联/` |
| 主后端代码 | `backend/` |
| 管理后台代码 | `admin-backend/` |
| 前端代码 | `frontend/` |
| nginx 配置 | `nginx.conf` |
| 部署脚本 | `deploy.sh` |
| 后端环境变量 | `backend/.env` |
| 云服务器 nginx | `/etc/nginx/sites-available/superlink` |

---

## 十二、维护注意事项

1. **数据库密码**：admin-backend 默认密码是 `superlink_secret`，需通过环境变量覆盖为 `Superlink@2026!`
2. **Docker 权限**：使用 `sg docker` 提升组权限执行 Docker 命令
3. **Tailscale**：确保本地服务器和 NAS 的 Tailscale 服务正常运行
4. **SSL 证书**：Let's Encrypt 自动续期，无需手动操作
5. **备份**：定期备份 NAS 上的 PostgreSQL 和 MySQL 数据

---

*本文档由秘苏自动生成，如有变更请及时更新。*
