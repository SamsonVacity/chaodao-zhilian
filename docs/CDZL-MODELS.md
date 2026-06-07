# CDZL-Models 设计文档

## 一、项目概述

### 1.1 目标
基于 new-api 的代码，构建超导智联专属的 AI 模型聚合管理系统（cdzl-models），集成到现有的超导智联管理后台中。

### 1.2 核心需求
1. **功能复用** — 复用 new-api 的核心代码（Go 语言），但使用我们自己的服务名称
2. **前端集成** — 在 cdzl-frontend 管理后台中，与仪表盘、用户管理、角色管理、服务管理、操作审计同级
3. **用户复用** — 使用现有的用户管理系统，无需单独登录
4. **SQLite 持久化** — 使用 SQLite 在本机持久化数据，避免 NAS 故障导致 API Key 不可用
5. **渠道补充** — 集成 LiteLLM 的模型渠道（100+ 提供商，2600+ 模型）
6. **风格统一** — 前端页面与超导智联现有风格完全一致

---

## 二、系统架构

### 2.1 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                    cdzl-frontend (Vue3)                      │
│  ┌─────────────────────────────────────────────────────┐   │
│  │                   管理后台                           │   │
│  │  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐     │   │
│  │  │仪表盘│ │用户  │ │角色  │ │服务  │ │审计  │     │   │
│  │  │      │ │管理  │ │管理  │ │管理  │ │日志  │     │   │
│  │  └──────┘ └──────┘ └──────┘ └──────┘ └──────┘     │   │
│  │  ┌─────────────────────────────────────────────┐   │   │
│  │  │          🤖 AI 模型管理 (新增)               │   │   │
│  │  │  数据看板 | 令牌管理 | 渠道管理 | 模型管理   │   │   │
│  │  │  使用日志 | 绘图日志 | 任务日志 | 配置管理   │   │   │
│  │  └─────────────────────────────────────────────┘   │   │
│  └─────────────────────────────────────────────────────┘   │
└──────────────────────┬──────────────────────────────────────┘
                       │ /api/v1/models/*
                       ▼
┌─────────────────────────────────────────────────────────────┐
│                   cdzl-backend (NestJS)                      │
│  ┌─────────────────────────────────────────────────────┐   │
│  │               ModelsModule (新增)                    │   │
│  │  ├── ModelsController (API 路由)                    │   │
│  │  ├── ModelsService (业务逻辑)                       │   │
│  │  ├── ChannelService (渠道管理)                      │   │
│  │  ├── TokenService (令牌管理)                        │   │
│  │  └── LogService (日志管理)                          │   │
│  └──────────────────────┬──────────────────────────────┘   │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│            cdzl-models (Go, Docker 独立运行)                 │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  核心功能：                                          │   │
│  │  ├── 渠道管理 (100+ 提供商)                          │   │
│  │  ├── 模型管理 (2600+ 模型)                           │   │
│  │  ├── 令牌管理                                        │   │
│  │  ├── 数据统计                                        │   │
│  │  └── API 转发                                        │   │
│  └──────────────────────┬──────────────────────────────┘   │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                    SQLite 数据库                             │
│  ├── 路径：/data/cdzl-models.db                             │
│  ├── 位置：本机持久化（/home/samson/cdzl-models-data/）      │
│  └── 优势：独立存储，NAS 故障不影响 API Key 使用             │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 组件说明

| 组件 | 技术栈 | 端口 | 说明 |
|------|--------|------|------|
| cdzl-frontend | Vue3 + Element Plus | 18000 | 前端，管理后台 UI |
| cdzl-backend | NestJS | 18002 | 主后端，新增 ModelsModule |
| cdzl-models | Go (基于 new-api) | 3001 | API 聚合网关，独立运行 |
| SQLite | SQLite3 | - | 本机持久化，NAS 故障不影响 |

---

## 三、数据库设计

### 3.1 SQLite 配置

```yaml
# cdzl-models 配置
database:
  type: sqlite
  path: /data/cdzl-models.db
```

### 3.2 数据存储位置

```
/home/samson/cdzl-models-data/
├── cdzl-models.db      # SQLite 数据库文件
└── logs/               # 日志目录
```

### 3.3 优势

- ✅ **独立存储** — 不依赖 NAS 数据库
- ✅ **NAS 故障不影响** — API Key 和配置本地可用
- ✅ **备份简单** — 只需复制 .db 文件
- ✅ **性能足够** — 单机使用场景足够

---

## 四、后端设计（cdzl-backend）

### 4.1 新增 ModelsModule

```typescript
// cdzl-backend/src/models/models.module.ts
@Module({
  imports: [
    TypeOrmModule.forFeature([Channel, Token, ModelLog]),
  ],
  controllers: [ModelsController],
  providers: [ModelsService, ChannelService, TokenService, LogService],
  exports: [ModelsService],
})
export class ModelsModule {}
```

### 4.2 API 路由设计

```
/api/v1/models/
├── dashboard/          # 数据看板
│   └── GET /stats      # 统计数据
├── channels/           # 渠道管理
│   ├── GET /           # 渠道列表
│   ├── POST /          # 创建渠道
│   ├── PUT /:id        # 更新渠道
│   └── DELETE /:id     # 删除渠道
├── tokens/             # 令牌管理
│   ├── GET /           # 令牌列表
│   ├── POST /          # 创建令牌
│   ├── PUT /:id        # 更新令牌
│   └── DELETE /:id     # 删除令牌
├── models/             # 模型管理
│   └── GET /           # 模型列表
└── logs/               # 日志管理
    ├── GET /usage      # 使用日志
    ├── GET /draw       # 绘图日志
    └── GET /task       # 任务日志
```

### 4.3 与 cdzl-models 的交互方式

**方案：通过 HTTP API 代理**

cdzl-backend 作为中间层，接收前端请求后转发给 cdzl-models：

```typescript
// ModelsService
@Injectable()
export class ModelsService {
  private modelsUrl = 'http://cdzl-models:3000';
  
  async getChannels() {
    const response = await axios.get(`${this.modelsUrl}/api/channel/`);
    return response.data;
  }
  
  async createToken(data: CreateTokenDto) {
    const response = await axios.post(`${this.modelsUrl}/api/token/`, data);
    return response.data;
  }
}
```

---

## 五、前端设计（cdzl-frontend）

### 5.1 风格要求

**必须与超导智联现有风格完全一致：**
- 使用 Element Plus 组件库
- 使用相同的主题色（渐变蓝紫色）
- 使用相同的卡片样式、表格样式、按钮样式
- 使用相同的图标和字体

### 5.2 路由配置

```typescript
// src/router/index.ts
{
  path: '/admin',
  component: AdminLayout,
  children: [
    { path: 'dashboard', name: 'AdminDashboard', ... },
    { path: 'users', name: 'AdminUsers', ... },
    { path: 'roles', name: 'AdminRoles', ... },
    { path: 'services', name: 'AdminServices', ... },
    { path: 'audit', name: 'AdminAudit', ... },
    // 新增：AI 模型管理
    { path: 'models', name: 'AdminModels', component: () => import('@/views/admin/ModelsView.vue') },
  ]
}
```

### 5.3 侧边栏菜单

```vue
<el-menu-item index="/admin/models">
  <el-icon><Monitor /></el-icon>
  <span>AI 模型管理</span>
</el-menu-item>
```

### 5.4 页面结构

```
/admin/models/
├── Dashboard     # 数据看板（调用量、成本、趋势）
├── Channels      # 渠道管理（API Key 配置）
├── Tokens        # 令牌管理（生成统一 Key）
├── Models        # 模型列表（2600+ 模型）
├── UsageLogs     # 使用日志
├── DrawLogs      # 绘图日志
└── TaskLogs      # 任务日志
```

### 5.5 UI 组件规范

```vue
<!-- 卡片样式 -->
<el-card class="models-card" shadow="hover">
  <template #header>
    <div class="card-header">
      <span>数据看板</span>
    </div>
  </template>
  <!-- 内容 -->
</el-card>

<!-- 表格样式 -->
<el-table :data="channels" stripe border>
  <el-table-column prop="name" label="渠道名称" />
  <el-table-column prop="type" label="类型" />
  <el-table-column prop="status" label="状态">
    <template #default="{ row }">
      <el-tag :type="row.status === 1 ? 'success' : 'danger'">
        {{ row.status === 1 ? '启用' : '禁用' }}
      </el-tag>
    </template>
  </el-table-column>
</el-table>

<!-- 按钮样式 -->
<el-button type="primary" @click="handleAdd">添加渠道</el-button>
<el-button type="success" @click="handleTest">测试连接</el-button>
```

---

## 六、渠道管理（模型最全）

### 6.1 LiteLLM 支持的提供商（100+）

| 类别 | 提供商 |
|------|--------|
| **国际** | OpenAI, Anthropic, Google, Meta, Mistral, Cohere, AI21, AWS Bedrock, Azure, Together AI, Fireworks, DeepInfra, Groq, Anyscale, Replicate, Ollama |
| **国内** | DeepSeek, 通义千问, 文心一言, 讯飞星火, 智谱, 豆包, 月之暗面, 百川, 零一万物, MiniMax |
| **其他** | HuggingFace, Perplexity, Voyage AI, Jina AI, OpenRouter, xAI (Grok) |

### 6.2 模型覆盖

- **总模型数：** 2600+
- **聊天模型：** 500+
- **嵌入模型：** 100+
- **图像模型：** 50+
- **音频模型：** 20+

### 6.3 渠道配置示例

```json
{
  "name": "OpenAI",
  "type": 1,
  "key": "sk-xxx",
  "base_url": "https://api.openai.com",
  "models": ["gpt-4o", "gpt-4o-mini", "o1", "o1-mini"],
  "status": 1
}
```

---

## 七、部署方案

### 7.1 Docker 部署

```yaml
# docker-compose.yml 新增
services:
  cdzl-models:
    build:
      context: ./cdzl-models
      dockerfile: Dockerfile
    image: cdzl-models:latest
    container_name: cdzl-models
    restart: always
    ports:
      - "3001:3000"
    volumes:
      - /home/samson/cdzl-models-data:/data
    environment:
      - DB_TYPE=sqlite
      - DB_PATH=/data/cdzl-models.db
```

### 7.2 Nginx 配置

```nginx
# 新增 models-api 转发
location /models-api/ {
    proxy_pass http://127.0.0.1:3001/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### 7.3 端口规划

| 服务 | 端口 | 说明 |
|------|------|------|
| cdzl-frontend | 18000 | 前端 |
| cdzl-backend | 18002 | 主后端 |
| cdzl-metrics | 18004 | 仪表盘 |
| cdzl-models | 3001 | API 聚合网关 |

### 7.4 数据持久化

```
/home/samson/cdzl-models-data/
├── cdzl-models.db      # SQLite 数据库（API Key、渠道、令牌等）
└── logs/               # 日志目录
```

---

## 八、用户认证流程

```
用户登录 → cdzl-backend 验证 → 生成 JWT Token
    ↓
前端携带 Token 请求 /api/v1/models/*
    ↓
cdzl-backend 验证 Token → 代理请求 cdzl-models
    ↓
cdzl-models 返回数据 → cdzl-backend 返回前端
```

**关键点：**
- 前端只需登录一次，使用现有用户系统
- cdzl-backend 负责鉴权和代理
- cdzl-models 不直接暴露给前端

---

## 九、功能清单

| 功能 | 来源 | 说明 |
|------|------|------|
| 数据看板 | cdzl-models | 调用量、成本、趋势图 |
| 渠道管理 | cdzl-models + LiteLLM | 100+ 提供商，2600+ 模型 |
| 令牌管理 | cdzl-models | 生成统一 API Key |
| 模型管理 | LiteLLM | 模型列表、价格、限制 |
| 使用日志 | cdzl-models | 调用记录、Token 用量 |
| 绘图日志 | cdzl-models | 图像生成记录 |
| 任务日志 | cdzl-models | 异步任务记录 |
| 用户管理 | 现有系统 | 复用，无需单独登录 |

---

## 十、开发计划

### Phase 1: 基础搭建（1-2天）
- [ ] Fork new-api 代码，重命名为 cdzl-models
- [ ] 修改数据库为 SQLite
- [ ] 部署 cdzl-models 容器
- [ ] 配置 Nginx 转发

### Phase 2: 后端开发（2-3天）
- [ ] 创建 ModelsModule
- [ ] 实现 ModelsService（代理 cdzl-models）
- [ ] 实现 API 路由

### Phase 3: 前端开发（2-3天）
- [ ] 创建 ModelsView 页面
- [ ] 实现数据看板
- [ ] 实现渠道管理
- [ ] 实现令牌管理
- [ ] 实现日志查询

### Phase 4: 测试上线（1天）
- [ ] 功能测试
- [ ] 部署上线
- [ ] 文档更新

---

## 十一、优势总结

1. **统一入口** — 在超导智联管理后台中管理，无需切换系统
2. **用户复用** — 使用现有用户系统，权限统一管理
3. **模型最全** — 集成 LiteLLM 的 100+ 提供商，2600+ 模型
4. **安全可控** — cdzl-models 不直接暴露，通过后端代理
5. **数据独立** — SQLite 本机持久化，NAS 故障不影响 API Key 使用
6. **风格统一** — 前端与超导智联现有风格完全一致
7. **功能复用** — 基于 new-api 代码，无需从零开发
