# ===== 构建阶段 =====
FROM node:22-alpine AS builder

# better-sqlite3 需要编译原生模块
RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ===== 运行阶段 =====
FROM node:22-alpine

# 运行时也需要原生模块的共享库
RUN apk add --no-cache python3 make g++

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist

# 创建数据目录
RUN mkdir -p /data

EXPOSE 3001
CMD ["node", "dist/main"]
