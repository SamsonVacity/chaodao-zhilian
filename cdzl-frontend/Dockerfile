# cdzl-frontend Dockerfile
# 构建: docker build -t cdzl-frontend:latest .
# 本地构建产物 dist/ 在镜像构建时 COPY 进镜像

FROM nginx:alpine

# 复制构建产物
COPY dist/ /usr/share/nginx/html/

# 复制 nginx 配置（使用项目根目录的 nginx.conf）
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 18000

HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget --spider -q http://localhost:18000/ || exit 1
