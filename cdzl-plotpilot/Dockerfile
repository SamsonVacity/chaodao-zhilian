FROM python:3.12-slim

# 安装系统依赖（psycopg2 编译依赖 + curl 健康检查）
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev curl \
    && rm -rf /var/lib/apt/lists/*

# 安装 Python 依赖
COPY requirements.txt .
RUN pip install --no-cache-dir psycopg2-binary && \
    pip install --no-cache-dir -r requirements.txt

# 复制项目代码到 /app
COPY . /app/

# 从 / 启动，PlotPilot 通过 python -m app 方式运行
WORKDIR /

EXPOSE 18005

HEALTHCHECK --interval=30s --timeout=3s \
  CMD curl -f http://localhost:18005/plotpilot/health || exit 1

CMD ["python", "-m", "app", "serve", "--host", "0.0.0.0", "--port", "18005"]