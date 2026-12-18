# 超导智联 - 后端服务

超导智联平台后端 API 服务，基于 NestJS + TypeScript + PostgreSQL 构建，默认监听 18002 端口。

## 技术栈

- **框架:** NestJS 10 + TypeScript
- **数据库:** PostgreSQL (TypeORM)
- **缓存:** Redis（按功能模块使用）
- **认证:** OAuth 2.0 + JWT + Passport
- **实时通信:** WebSocket (Socket.IO)
- **API 文档:** Swagger (OpenAPI 3.0)
- **容器化:** Docker + Docker Compose

## 项目结构

```
src/
├── main.ts                  # 应用入口
├── app.module.ts            # 根模块
├── common/                  # 公共模块
│   ├── decorators/          # 自定义装饰器
│   ├── dto/                 # 通用 DTO
│   ├── filters/             # 异常过滤器
│   ├── guards/              # 认证守卫
│   └── interceptors/        # 拦截器
├── auth/                    # 认证模块
│   ├── strategies/          # Passport 策略
│   ├── dto/                 # 请求 DTO
│   ├── auth.service.ts
│   ├── auth.controller.ts
│   └── auth.module.ts
├── users/                   # 用户模块
│   ├── entities/
│   ├── users.service.ts
│   ├── users.controller.ts
│   └── users.module.ts
├── products/                # 产品模块
│   ├── entities/
│   ├── dto/
│   ├── products.service.ts
│   ├── products.controller.ts
│   └── products.module.ts
├── categories/              # 分类模块
│   ├── entities/
│   ├── dto/
│   ├── categories.service.ts
│   ├── categories.controller.ts
│   └── categories.module.ts
└── metrics/                 # 监控模块
    ├── entities/
    ├── gateways/            # WebSocket
    ├── dto/
    ├── metrics.service.ts
    ├── metrics.controller.ts
    └── metrics.module.ts
```

## 快速开始

### 前置要求

- Node.js >= 20
- PostgreSQL 14+
- Redis 7+（可选）
- Docker & Docker Compose（可选）

### 本地开发

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env 填入数据库连接信息

# 3. 启动开发服务器
npm run start:dev
```

### Docker Compose

```bash
# 一键启动所有服务
docker compose up -d

# 查看日志
docker compose logs -f app
```

### 访问服务

- API 服务: http://localhost:3000/api/v1
- Swagger 文档: http://localhost:3000/api/v1/docs
- WebSocket: ws://localhost:3000/metrics

## API 接口

### 认证模块

| 方法   | 路径                     | 说明         | 认证     |
|--------|--------------------------|--------------|----------|
| POST   | /api/v1/auth/register    | 用户注册     | 公开     |
| POST   | /api/v1/auth/login       | 用户登录     | 公开     |
| POST   | /api/v1/auth/refresh     | 刷新 Token   | 公开     |
| GET    | /api/v1/auth/profile     | 获取用户信息 | 需认证   |
| POST   | /api/v1/auth/reset-password | 重置密码  | 公开     |

### 产品模块

| 方法   | 路径                     | 说明           | 认证     |
|--------|--------------------------|----------------|----------|
| GET    | /api/v1/products         | 查询产品列表   | 公开     |
| GET    | /api/v1/products/:id     | 获取产品详情   | 公开     |
| POST   | /api/v1/products         | 创建产品       | 需认证   |
| PUT    | /api/v1/products/:id     | 更新产品       | 需认证   |
| PATCH  | /api/v1/products/:id/status | 更新产品状态 | 需认证 |
| DELETE | /api/v1/products/:id     | 删除产品       | 需认证   |

### 分类模块

| 方法   | 路径                     | 说明         | 认证     |
|--------|--------------------------|--------------|----------|
| GET    | /api/v1/categories       | 获取分类列表 | 公开     |
| GET    | /api/v1/categories/:id   | 获取分类详情 | 公开     |
| POST   | /api/v1/categories       | 创建分类     | 需认证   |
| PUT    | /api/v1/categories/:id   | 更新分类     | 需认证   |
| DELETE | /api/v1/categories/:id   | 删除分类     | 需认证   |

### 监控模块

| 方法   | 路径                                    | 说明               | 认证     |
|--------|-----------------------------------------|--------------------|----------|
| POST   | /api/v1/metrics/record                  | 上报服务器指标     | 公开     |
| GET    | /api/v1/metrics/servers                 | 获取服务器列表     | 需认证   |
| GET    | /api/v1/metrics/latest/:serverId        | 获取最新指标       | 需认证   |
| GET    | /api/v1/metrics/history/:serverId       | 获取历史指标       | 需认证   |
| GET    | /api/v1/metrics/stats/:serverId         | 获取统计概览       | 需认证   |

## 认证方式

所有需认证的接口需要在请求头中携带 JWT Token：

```
Authorization: Bearer <your_jwt_token>
```

## WebSocket

WebSocket 连接地址: `ws://localhost:3000/metrics`

### 事件

- `subscribe` - 订阅服务器指标更新
- `unsubscribe` - 取消订阅
- `metricUpdate` - 接收指标更新
- `alert` - 接收告警通知

## 数据库设计

### users (用户表)
| 字段 | 类型 | 说明 |
|------|------|------|
| id | UUID | 主键 |
| username | VARCHAR(50) | 用户名 (唯一) |
| email | VARCHAR(255) | 邮箱 (唯一) |
| password | VARCHAR(255) | 密码 (bcrypt) |
| nickname | VARCHAR(100) | 昵称 |
| avatar | VARCHAR(500) | 头像 |
| role | ENUM | 角色 (admin/user/viewer) |
| isActive | BOOLEAN | 是否激活 |
| refreshToken | VARCHAR(500) | 刷新令牌 |

### products (产品表)
| 字段 | 类型 | 说明 |
|------|------|------|
| id | UUID | 主键 |
| name | VARCHAR(200) | 产品名称 |
| description | TEXT | 产品描述 |
| sku | VARCHAR(100) | 产品编号 (唯一) |
| status | ENUM | 状态 (draft/published/archived) |
| price | DECIMAL(12,2) | 价格 |
| categoryId | UUID | 分类 ID |

### categories (分类表)
| 字段 | 类型 | 说明 |
|------|------|------|
| id | UUID | 主键 |
| name | VARCHAR(100) | 分类名称 |
| parentId | UUID | 父分类 ID (支持层级) |
| sortOrder | INT | 排序权重 |
| isActive | BOOLEAN | 是否启用 |

### server_metrics (服务器监控表)
| 字段 | 类型 | 说明 |
|------|------|------|
| id | INT | 主键 |
| serverId | VARCHAR(100) | 服务器标识 |
| cpuUsage | FLOAT | CPU 使用率 |
| memoryUsagePercent | FLOAT | 内存使用率 |
| diskUsagePercent | FLOAT | 磁盘使用率 |
| networkRxBytes | BIGINT | 网络接收 |
| networkTxBytes | BIGINT | 网络发送 |
| uptime | INT | 运行时间 |

## 开发命令

```bash
npm run start:dev    # 开发模式（热重载）
npm run build        # 构建
npm run start:prod   # 生产启动
npm run lint         # 代码检查
npm test             # 运行测试
```

## 环境变量

参见 `.env.example` 文件。
