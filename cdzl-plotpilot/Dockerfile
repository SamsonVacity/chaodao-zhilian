FROM python:3.12-slim

# 替换 Debian 源为腾讯云镜像（加速 apt-get）
RUN sed -i 's|http://deb.debian.org|http://mirrors.cloud.tencent.com|g' /etc/apt/sources.list.d/debian.sources

# 安装系统依赖（psycopg2 编译依赖 + curl 健康检查）
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libpq-dev curl \
    && rm -rf /var/lib/apt/lists/*

# 创建非 root 用户
RUN groupadd -r plotpilot && useradd -r -g plotpilot -d /app plotpilot

# 复制 requirements.txt 并使用腾讯云 PyPI 镜像安装依赖
COPY requirements.txt .
RUN pip config set global.index-url https://mirrors.cloud.tencent.com/pypi/simple && \
    pip install --no-cache-dir psycopg2-binary && \
    pip install --no-cache-dir -r requirements.txt && \
    pip cache purge

# 复制项目代码到 /app
COPY . /app/

WORKDIR /app

# 设置 PYTHONPATH 确保能导入 infrastructure 等模块
ENV PYTHONPATH=/app

# 修改文件所有权
RUN chown -R plotpilot:plotpilot /app

# 切换到非 root 用户
USER plotpilot

EXPOSE 18005

HEALTHCHECK --interval=30s --timeout=3s \
  CMD curl -f http://localhost:18005/plotpilot/health || exit 1

CMD ["python", "run.py", "serve", "--host", "0.0.0.0", "--port", "18005"]
