# 云织梦前后端拆分执行计划

> 创建时间：2026-06-04
> 状态：待执行

---

## 一、需求概述

将云织梦从前端代码中拆分出来，做成独立的前端和后端 Docker 容器。页面仍然挂在超导智联域名下（cdzl.cloud），访问路径不变。

### 当前架构

```
┌─────────────────────────────────────────────────────────────┐
│  nginx (端口 8080, network_mode: host)                       │
│    /                    → cdzl-frontend (静态文件)            │
│    /api/*               → cdzl-backend :9000                 │
│    /admin-api/*         → cdzl-admin :3100                   │
│    /cloudweave-api/*    → cdzl-cloudweave :3200              │
│    /socket.io/*         → cdzl-backend :9000                 │
│    /admin/ai-assistant/ → OpenClaw :18789                    │
├─────────────────────────────────────────────────────────────┤
│  cdzl-frontend    │ cdzl-backend │ cdzl-admin │ cdzl-cloudweave │
│  (含云织梦代码)    │ :9000        │ :3100      │ :3200           │
└─────────────────────────────────────────────────────────────┘
```

### 目标架构

```
┌─────────────────────────────────────────────────────────────────┐
│  nginx (端口 8080, network_mode: host)                           │
│    /                    → cdzl-frontend (静态文件，不含云织梦)     │
│    /api/*               → cdzl-backend :9000                     │
│    /admin-api/*         → cdzl-admin :3100                       │
│    /cloudweave/*        → cdzl-cloudweave-frontend :80 (新建)    │
│    /cloudweave-api/*    → cdzl-cloudweave-backend :3200          │
│    /socket.io/*         → cdzl-backend :9000                     │
│    /admin/ai-assistant/ → OpenClaw :18789                        │
├─────────────────────────────────────────────────────────────────┤
│  cdzl-frontend              │ cdzl-backend │ cdzl-admin          │
│  (主前端，不含云织梦)         │ :9000        │ :3100               │
├─────────────────────────────────────────────────────────────────┤
│  cdzl-cloudweave-frontend   │ cdzl-cloudweave-backend            │
│  (云织梦前端，新建)           │ (云织梦后端，已有)                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 二、需要拆分的代码清单

### 从主前端 (cdzl-frontend) 移出的文件

| 类型 | 文件路径 | 行数 | 说明 |
|------|---------|------|------|
| **视图目录** | `src/views/cloudweave/` | 19个文件 | 完整的云织梦页面 |
| ├ CloudWeaveLayout.vue | 布局组件 | |
| ├ ProjectDashboard.vue | 项目仪表盘 | |
| ├ WritingWorkbench.vue | 创作工作台 | |
| ├ WorldBuilding.vue | 世界观管理 | |
| ├ AgentPanel.vue | AI Agent 面板 | |
| ├ ReadingMode.vue | 阅读模式 | |
| ├ ExportCenter.vue | 导出中心 | |
| ├ agents/AgentCard.vue | Agent 卡片 | |
| ├ agents/AgentOutputFeed.vue | Agent 输出流 | |
| ├ agents/AgentTaskQueue.vue | Agent 任务队列 | |
| ├ components/AiAssistantPanel.vue | AI 助手面板 | |
| ├ components/EditorPanel.vue | 编辑器面板 | |
| ├ components/OutlineTree.vue | 大纲树 | |
| ├ components/PipelineProgress.vue | 流水线进度 | |
| ├ world/CharacterCard.vue | 角色卡片 | |
| ├ world/CharacterDetail.vue | 角色详情 | |
| ├ world/CreateCharacterDialog.vue | 创建角色对话框 | |
| ├ world/RelationshipGraph.vue | 关系图谱 | |
| └ world/TimelineView.vue | 时间线视图 | |
| **API** | `src/api/cloudweave.ts` | 400行 | 云织梦 API 封装 |
| **Store** | `src/stores/cloudweave.ts` | 401行 | Pinia 状态管理 |
| **组件** | `src/components/InlineAiMenu.vue` | - | 选中文字弹出 AI 菜单 |

### 需要修改的文件

| 文件 | 修改内容 |
|------|---------|
| `cdzl-frontend/src/router/index.ts` | 删除 `/cloudweave` 路由块 |
| `cdzl-frontend/src/App.vue` | 检查是否有云织梦相关引用 |
| `cdzl-frontend/src/stores/index.ts` | 检查是否有云织梦 store 注册 |

---

## 三、执行步骤

### 阶段 1：创建云织梦前端项目

| 步骤 | 操作 | 详细说明 |
|------|------|---------|
| 1.1 | 清空 `cdzl-cloudweave-frontend/` | 删除 src/、index.html、package.json 等所有现有文件 |
| 1.2 | 初始化 Vue3 + Vite 项目 | 使用与主前端相同的依赖版本（Vue 3.5、Vite 8、Pinia 3、Element Plus 2.14） |
| 1.3 | 复制云织梦视图文件 | `cdzl-frontend/src/views/cloudweave/` → `cdzl-cloudweave-frontend/src/views/cloudweave/` |
| 1.4 | 复制云织梦 API | `cdzl-frontend/src/api/cloudweave.ts` → `cdzl-cloudweave-frontend/src/api/cloudweave.ts` |
| 1.5 | 复制云织梦 Store | `cdzl-frontend/src/stores/cloudweave.ts` → `cdzl-cloudweave-frontend/src/stores/cloudweave.ts` |
| 1.6 | 复制 InlineAiMenu 组件 | `cdzl-frontend/src/components/InlineAiMenu.vue` → `cdzl-cloudweave-frontend/src/components/InlineAiMenu.vue` |
| 1.7 | 创建路由配置 | `/cloudweave` 和 `/cloudweave/:id/*` 路由 |
| 1.8 | 创建 App.vue | 独立应用入口，仅包含 `<router-view />` |
| 1.9 | 创建 main.ts | 初始化 Vue、Pinia、ElementPlus、Router |
| 1.10 | 调整 API baseURL | 改为 `/cloudweave-api/api/v1` |
| 1.11 | 复制主前端的通用组件 | 检查是否有共用组件需要复制（如 WritingStats.vue） |

### 阶段 2：容器化配置

| 步骤 | 操作 | 详细说明 |
|------|------|---------|
| 2.1 | 创建 Dockerfile | 多阶段构建：node:22-alpine build → nginx:alpine 运行 |
| 2.2 | 创建 nginx.conf | 处理 SPA 路由（try_files）+ 静态资源缓存 |
| 2.3 | 创建 .dockerignore | 排除 node_modules、dist、.git 等 |
| 2.4 | 安装依赖并构建测试 | `npm install && npm run build` 验证构建成功 |

### 阶段 3：更新部署配置

| 步骤 | 操作 | 详细说明 |
|------|------|---------|
| 3.1 | 更新 docker-compose.yml | 新增 `cloudweave-frontend` 服务定义 |
| 3.2 | 更新 nginx.conf (主前端) | 新增 `/cloudweave/` 反向代理到云织梦前端容器 |
| 3.3 | 更新主前端路由 | 删除 `/cloudweave` 相关路由定义 |
| 3.4 | 删除主前端云织梦代码 | 移除 `views/cloudweave/`、`api/cloudweave.ts`、`stores/cloudweave.ts`、`components/InlineAiMenu.vue` |
| 3.5 | 检查主前端构建 | 确保删除后主前端仍能正常构建 |

### 阶段 4：测试验证

| 步骤 | 操作 | 验证标准 |
|------|------|---------|
| 4.1 | 构建并启动所有容器 | `docker-compose up -d --build` 无报错 |
| 4.2 | 验证主前端正常 | 访问 `/`、`/login`、`/admin/*` 页面正常 |
| 4.3 | 验证云织梦前端正常 | 访问 `/cloudweave` 页面正常加载 |
| 4.4 | 验证 API 连通 | 云织梦页面调用后端 API 正常响应 |
| 4.5 | 验证主后端正常 | `/api/v1/*` 接口正常 |
| 4.6 | 验证管理后台正常 | `/admin-api/*` 接口正常 |
| 4.7 | 验证 OpenClaw 正常 | `/admin/ai-assistant/` 可访问 |

---

## 四、nginx 配置变更

### 新增配置（主前端 nginx.conf）

```nginx
# 云织梦前端代理
location /cloudweave/ {
    proxy_pass http://cdzl-cloudweave-frontend:80/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### 保持不变

```nginx
# 云织梦 API（已配置）
location /cloudweave-api/ {
    proxy_pass http://127.0.0.1:3200/;
    ...
}
```

---

## 五、docker-compose.yml 变更

### 新增服务

```yaml
cloudweave-frontend:
  build:
    context: ./cdzl-cloudweave-frontend
    dockerfile: Dockerfile
  image: cdzl-cloudweave-frontend:latest
  container_name: cdzl-cloudweave-frontend
  restart: always
  ports:
    - "8081:80"
```

### 完整 docker-compose.yml

```yaml
version: '3.8'

services:
  frontend:
    image: nginx:alpine
    container_name: cdzl-frontend
    restart: always
    network_mode: host
    volumes:
      - ./cdzl-frontend/dist:/usr/share/nginx/html
      - ./nginx.conf:/etc/nginx/conf.d/default.conf

  backend:
    build:
      context: ./cdzl-backend
      dockerfile: Dockerfile
    image: cdzl-backend:latest
    container_name: cdzl-backend
    restart: always
    ports:
      - "9000:9000"
    environment:
      - APP_PORT=9000
      - APP_PREFIX=/api/v1
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - JWT_EXPIRES_IN=24h
      - JWT_REFRESH_EXPIRES_IN=30d
      - LOG_LEVEL=info

  admin-backend:
    build:
      context: ./cdzl-admin-backend
      dockerfile: Dockerfile
    image: cdzl-admin:latest
    container_name: cdzl-admin
    restart: always
    ports:
      - "3100:3100"
    environment:
      - APP_PORT=3100
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info
      - OPENCLAW_CONFIG_PATH=/root/.openclaw/openclaw.json
    volumes:
      - /home/samson/.openclaw/openclaw.json:/root/.openclaw/openclaw.json:ro

  cloudweave-backend:
    build:
      context: ./cdzl-cloudweave-backend
      dockerfile: Dockerfile
    image: cdzl-cloudweave-backend:latest
    container_name: cdzl-cloudweave-backend
    restart: always
    ports:
      - "3200:3200"
    environment:
      - APP_PORT=3200
      - DB_TYPE=postgres
      - DB_HOST=${DB_HOST:-192.168.31.168}
      - DB_PORT=${DB_PORT:-5433}
      - DB_USERNAME=${DB_USERNAME:-superlink}
      - DB_PASSWORD=${DB_PASSWORD}
      - DB_DATABASE=${DB_DATABASE:-superlink}
      - JWT_SECRET=${JWT_SECRET}
      - LOG_LEVEL=info
      - STORAGE_PATH=/data/cloudweave
      - MAIN_BACKEND_URL=http://cdzl-backend:9000
    volumes:
      - ~/cloudweave-data:/data/cloudweave

  cloudweave-frontend:
    build:
      context: ./cdzl-cloudweave-frontend
      dockerfile: Dockerfile
    image: cdzl-cloudweave-frontend:latest
    container_name: cdzl-cloudweave-frontend
    restart: always
    ports:
      - "8081:80"
```

---

## 六、云织梦前端 Dockerfile

```dockerfile
# 阶段 1：构建
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 阶段 2：运行
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

---

## 七、云织梦前端 nginx.conf

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    # 禁止缓存 index.html
    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        add_header Pragma "no-cache";
        add_header Expires "0";
    }

    # 静态资源长期缓存
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    # SPA 路由
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

---

## 八、工作量估算

| 阶段 | 任务 | 预估时间 |
|------|------|---------|
| 阶段 1 | 创建云织梦前端项目 | 1-2h |
| 阶段 2 | 容器化配置 | 30min |
| 阶段 3 | 更新部署配置 | 30min |
| 阶段 4 | 测试验证 | 30min |
| **总计** | | **2.5-3.5h** |

---

## 九、风险点与应对

| 风险 | 说明 | 应对措施 |
|------|------|---------|
| 主前端构建失败 | 删除云织梦代码后可能有 import 残留 | 全局搜索 cloudweave 引用，逐一清理 |
| 路由 history 模式 | 云织梦前端刷新 404 | nginx try_files 处理 SPA 路由 |
| 静态资源路径 | 构建后的 assets 路径可能变化 | 检查 vite base 配置，默认 `/` |
| 跨域/认证 | 云织梦前端调用后端 API | 统一通过 nginx 代理，无需跨域 |
| 组件依赖 | 主前端可能有共用组件 | 检查并复制必要的共用组件 |

---

## 十、检查清单

- [ ] 云织梦前端项目创建完成
- [ ] 所有云织梦代码已复制
- [ ] Dockerfile 创建完成
- [ ] nginx.conf 创建完成
- [ ] `npm run build` 构建成功
- [ ] docker-compose.yml 更新完成
- [ ] 主前端 nginx.conf 更新完成
- [ ] 主前端云织梦代码已删除
- [ ] 主前端路由已清理
- [ ] 主前端构建成功
- [ ] 所有容器启动正常
- [ ] 主前端页面正常访问
- [ ] 云织梦前端页面正常访问
- [ ] 云织梦 API 连通正常
- [ ] 其他服务未受影响
