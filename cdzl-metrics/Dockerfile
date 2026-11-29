FROM python:3.11-slim

WORKDIR /app

# SSH 客户端（终端管理需要）
RUN apt-get update && apt-get install -y --no-install-recommends openssh-client \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 18004

CMD python -m uvicorn app.main:app --host 127.0.0.1 --port ${METRICS_PORT:-18004}
