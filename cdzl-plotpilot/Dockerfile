# cdzl-plotpilot Dockerfile — PlotPilot 多用户改造版
# 超导智联子服务，端口 18005

FROM python:3.11-slim

WORKDIR /app

# 系统依赖（curl 用于 healthcheck，build-essential 用于编译部分 Python 包）
# 国内环境使用清华镜像源加速 apt 下载
RUN sed -i 's|deb.debian.org|mirrors.tuna.tsinghua.edu.cn|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get update && apt-get install -y --no-install-recommends \
    curl \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Python 依赖（先拷 requirements 加速 Docker layer 缓存）
COPY requirements.txt .
RUN pip install --no-cache-dir -i https://mirrors.tuna.tsinghua.edu.cn/pypi/web/simple -r requirements.txt

# 项目代码
COPY . .

# 数据目录（FAISS 向量索引、导出文件等，挂载 volume 持久化）
RUN mkdir -p /app/data

EXPOSE 18005

# FastAPI 入口：interfaces.main:app（main.py 中 app = create_app(settings)）
CMD ["uvicorn", "interfaces.main:app", "--host", "0.0.0.0", "--port", "18005"]
