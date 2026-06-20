# ===== 构建阶段 =====
FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ===== 运行阶段 =====
FROM node:22-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist

EXPOSE 18003
CMD ["node", "dist/main"]
