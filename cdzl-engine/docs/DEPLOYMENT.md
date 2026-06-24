# cdzl-engine 部署文档

## 环境要求

| 组件 | 版本 | 说明 |
|------|------|------|
| Python | 3.10+ | 虚拟环境推荐 |
| PostgreSQL | 14+ | 主数据库 |
| LLM API | OpenAI/Anthropic/Gemini | 至少一个可用 |

## 快速部署

### 1. 环境初始化

```bash
cd cdzl-engine
bash scripts/setup.sh
```

### 2. 配置环境变量

编辑 `.env` 文件：

```env
ENGINE_PORT=18006
LLM_API_KEY=sk-your-key
LLM_API_BASE=https://api.openai.com/v1
LLM_MODEL=gpt-4
DATABASE_URL=postgresql://postgres:password@192.168.31.168:5433/superlink
JWT_SECRET=your-jwt-secret
```

### 3. 数据库迁移

```bash
bash scripts/migrate_db.sh
```

### 4. 种子数据

```bash
bash scripts/seed_data.sh
```

### 5. 启动服务

```bash
# 开发模式
uvicorn main:app --host 0.0.0.0 --port 18006 --reload

# 生产模式 (gunicorn)
gunicorn main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:18006
```

## Docker 部署

### Dockerfile

```dockerfile
FROM python:3.10-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 18006
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "18006"]
```

### Docker Compose

```yaml
version: "3.8"
services:
  cdzl-engine:
    build: ./cdzl-engine
    ports:
      - "18006:18006"
    env_file: ./cdzl-engine/.env
    volumes:
      - ./cdzl-engine/data:/app/data
    restart: unless-stopped
    network_mode: host
```

## Nginx 反向代理

```nginx
location /api/v1/engine/ {
    proxy_pass http://127.0.0.1:18006/api/v1/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 300s;
}
```

## 运维

### 健康检查

```bash
bash scripts/health_check.sh
```

### 备份

```bash
bash scripts/backup.sh
```

### 性能基准

```bash
bash scripts/benchmark.sh
```

### 日志

日志通过 Python logging 输出到 stdout，可通过以下方式查看：

```bash
# 实时日志
journalctl -u cdzl-engine -f

# Docker 日志
docker logs -f cdzl-engine
```

## 多 LLM Provider 切换

在 `.env` 中配置：

```env
# OpenAI
LLM_PROVIDER=openai
LLM_API_KEY=sk-xxx

# Anthropic Claude
LLM_PROVIDER=anthropic
LLM_API_KEY=sk-ant-xxx

# Google Gemini
LLM_PROVIDER=gemini
LLM_API_KEY=xxx
```

## 故障排查

| 问题 | 检查项 |
|------|--------|
| 服务无法启动 | Python 版本 ≥ 3.10，端口是否占用 |
| LLM 调用失败 | API Key 有效，网络可达 |
| 数据库连接失败 | PostgreSQL 运行中，IP/端口正确 |
| 生成结果差 | Prompt 模板完整性，模型选择 |
