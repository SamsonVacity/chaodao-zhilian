FROM python:3.11-slim

WORKDIR /app

# 安装系统依赖
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# 安装 Python 依赖
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 复制应用代码
COPY . .

# 创建数据目录
RUN mkdir -p /data/models /data/faiss_indexes

EXPOSE 18006

# 启动命令
CMD python -m uvicorn main:app --host 0.0.0.0 --port ${ENGINE_PORT:-18006} --log-level ${LOG_LEVEL:-info}
