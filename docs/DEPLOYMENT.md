# 超导智联 - 部署文档

## 部署架构

| 设备 | 部署服务 | 说明 |
|------|---------|------|
| 本机 | cdzl-frontend, cdzl-backend, cdzl-metrics | Docker 容器 |
| 云服务器 | cdzl-metric-cloudspost | 采集脚本 |
| NAS | cdzl-metrics-naspost, PostgreSQL | 采集脚本 + 数据库 |

## 本机部署

### Docker 容器

```bash
cd ~/Project\ Development/超导智联
bash deploy.sh [all|backend|frontend|metrics|verify|push]
```

### 手动部署

```bash
# 重建某个服务
echo '<sudo_password>' | sudo -S bash -c 'cd "<project_path>" && docker stop <容器名> && docker rm <容器名> && docker-compose up -d <服务名>'

# 容器名：cdzl-frontend, cdzl-backend, cdzl-metrics
```

### 端口映射

| 服务 | 端口 |
|------|------|
| 前端 | 18000 |
| 主后端 | 18002 |
| 仪表盘 | 18004 |

## 云服务器部署

### 采集脚本

```bash
# SSH 连接
ssh <username>@<cloud_server_ip>

# 拉取最新代码
cd <project_dir>
git pull origin master

# 启动采集脚本
cd cdzl-metric-cloudspost
nohup python3 metricspost.py > metricspost.log 2>&1 &
```

## NAS 部署

### 数据库

- PostgreSQL 16
- 端口: 5433
- 数据库: superlink

### 采集脚本

```bash
# SSH 连接
ssh <username>@<nas_ip>

# 拉取最新代码
cd <project_dir>
git pull origin master

# 重建 Docker 镜像
docker build -t cdzl-metrics-naspost:latest .

# 重启容器
docker stop cdzl-metrics-naspost
docker rm cdzl-metrics-naspost
docker run -d --name cdzl-metrics-naspost --restart always \
  -e ROLE=nas \
  -e CENTRAL_URL=http://<本机IP>:18004 \
  -e INTERVAL=10 \
  -e HOST_NAME=nas-server \
  -e DISK_PATH=/ \
  -e DOCKER_ENABLED=true \
  -e DB_ENABLED=true \
  -e PG_HOST=<NAS_IP> \
  -e PG_PORT=5433 \
  -e PG_USER=<db_username> \
  -e PG_PASSWORD=<db_password> \
  -e NO_PROXY=* \
  -e no_proxy=* \
  cdzl-metrics-naspost:latest
```

## GitHub Release

```bash
cd ~/Project\ Development/超导智联
git tag -a v1.x.x -m "描述"
git push origin v1.x.x
```

## 验证部署

```bash
# 验证本地服务
bash deploy.sh verify

# 验证云服务器采集脚本
ssh <username>@<cloud_server_ip> "ps aux | grep metricspost | grep -v grep"

# 验证 NAS 采集脚本
ssh <username>@<nas_ip> "docker ps | grep metrics"
```
