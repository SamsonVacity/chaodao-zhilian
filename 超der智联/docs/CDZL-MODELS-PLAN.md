# CDZL-Models 开发计划

## 项目信息

- **项目名称：** cdzl-models（超导智联 AI 模型聚合管理系统）
- **基于：** new-api（Go 语言）
- **目标：** 集成到超导智联管理后台，统一管理 AI 模型 API Key

---

## 开发阶段

### Phase 1: 基础搭建（第1天）

#### 1.1 Fork 并重命名代码
- [ ] Fork new-api 仓库到本地
- [ ] 重命名为 cdzl-models
- [ ] 修改配置文件，服务名称改为 cdzl-models
- [ ] 修改默认端口为 3000

#### 1.2 数据库改造
- [ ] 移除 PostgreSQL/MySQL 依赖
- [ ] 集成 SQLite 驱动
- [ ] 修改数据库连接配置
- [ ] 测试 SQLite 读写功能

#### 1.3 Docker 部署
- [ ] 编写 Dockerfile
- [ ] 配置 docker-compose.yml
- [ ] 创建数据持久化目录 /home/samson/cdzl-models-data/
- [ ] 测试 Docker 部署

#### 1.4 Nginx 配置
- [ ] 添加 /models-api/ 转发规则
- [ ] 测试访问 http://127.0.0.1:18000/models-api/

**交付物：**
- cdzl-models Docker 容器运行正常
- SQLite 数据库正常读写
- Nginx 转发正常

---

### Phase 2: 后端开发（第2-3天）

#### 2.1 创建 ModelsModule
- [ ] 创建 cdzl-backend/src/models/ 目录
- [ ] 创建 ModelsModule.ts
- [ ] 创建 ModelsController.ts
- [ ] 创建 ModelsService.ts

#### 2.2 实现渠道管理 API
- [ ] GET /api/v1/models/channels — 获取渠道列表
- [ ] POST /api/v1/models/channels — 创建渠道
- [ ] PUT /api/v1/models/channels/:id — 更新渠道
- [ ] DELETE /api/v1/models/channels/:id — 删除渠道
- [ ] POST /api/v1/models/channels/:id/test — 测试渠道连接

#### 2.3 实现令牌管理 API
- [ ] GET /api/v1/models/tokens — 获取令牌列表
- [ ] POST /api/v1/models/tokens — 创建令牌
- [ ] PUT /api/v1/models/tokens/:id — 更新令牌
- [ ] DELETE /api/v1/models/tokens/:id — 删除令牌

#### 2.4 实现模型管理 API
- [ ] GET /api/v1/models/models — 获取模型列表
- [ ] GET /api/v1/models/models/:id — 获取模型详情

#### 2.5 实现日志管理 API
- [ ] GET /api/v1/models/logs/usage — 使用日志
- [ ] GET /api/v1/models/logs/draw — 绘图日志
- [ ] GET /api/v1/models/logs/task — 任务日志

#### 2.6 实现数据看板 API
- [ ] GET /api/v1/models/dashboard/stats — 统计数据
- [ ] GET /api/v1/models/dashboard/trend — 趋势数据

**交付物：**
- ModelsModule 完整实现
- 所有 API 路由正常工作
- cdzl-backend 代理 cdzl-models 正常

---

### Phase 3: 前端开发（第4-6天）

#### 3.1 创建基础页面
- [ ] 创建 src/views/admin/ModelsView.vue
- [ ] 创建路由配置
- [ ] 添加侧边栏菜单项
- [ ] 测试页面跳转

#### 3.2 实现数据看板
- [ ] 创建 Dashboard 组件
- [ ] 实现调用量统计卡片
- [ ] 实现成本统计卡片
- [ ] 实现趋势图表（ECharts）
- [ ] 测试数据展示

#### 3.3 实现渠道管理
- [ ] 创建 Channels 组件
- [ ] 实现渠道列表表格
- [ ] 实现添加渠道对话框
- [ ] 实现编辑渠道对话框
- [ ] 实现删除确认对话框
- [ ] 实现测试连接功能
- [ ] 测试 CRUD 功能

#### 3.4 实现令牌管理
- [ ] 创建 Tokens 组件
- [ ] 实现令牌列表表格
- [ ] 实现创建令牌对话框
- [ ] 实现复制令牌功能
- [ ] 实现删除确认对话框
- [ ] 测试 CRUD 功能

#### 3.5 实现模型管理
- [ ] 创建 Models 组件
- [ ] 实现模型列表表格
- [ ] 实现模型搜索功能
- [ ] 实现模型详情查看
- [ ] 测试查询功能

#### 3.6 实现日志查询
- [ ] 创建 UsageLogs 组件
- [ ] 创建 DrawLogs 组件
- [ ] 创建 TaskLogs 组件
- [ ] 实现日志表格展示
- [ ] 实现日志搜索和筛选
- [ ] 测试日志查询

#### 3.7 UI 风格统一
- [ ] 使用 Element Plus 组件库
- [ ] 使用超导智联主题色（渐变蓝紫色）
- [ ] 统一卡片、表格、按钮样式
- [ ] 统一图标和字体
- [ ] 测试整体风格一致性

**交付物：**
- ModelsView 页面完整实现
- 所有子页面正常工作
- UI 风格与超导智联完全一致

---

### Phase 4: 测试上线（第7天）

#### 4.1 功能测试
- [ ] 测试渠道管理 CRUD
- [ ] 测试令牌管理 CRUD
- [ ] 测试模型列表查询
- [ ] 测试日志查询
- [ ] 测试数据看板展示
- [ ] 测试用户权限控制

#### 4.2 集成测试
- [ ] 测试 cdzl-backend 代理 cdzl-models
- [ ] 测试前端与后端交互
- [ ] 测试 SQLite 数据持久化
- [ ] 测试 Docker 容器重启后数据不丢失

#### 4.3 部署上线
- [ ] 构建前端代码
- [ ] 重建 cdzl-backend 容器
- [ ] 重建 cdzl-models 容器
- [ ] 验证所有服务正常

#### 4.4 文档更新
- [ ] 更新 ARCHITECTURE.md
- [ ] 更新 DEPLOYMENT.md
- [ ] 更新 CDZL-MODELS.md

**交付物：**
- 所有功能测试通过
- 生产环境部署完成
- 文档更新完成

---

## 开发时间表

| 阶段 | 内容 | 时间 | 负责人 |
|------|------|------|--------|
| Phase 1 | 基础搭建 | 第1天 | 秘苏 |
| Phase 2 | 后端开发 | 第2-3天 | 铸锋 |
| Phase 3 | 前端开发 | 第4-6天 | 琢玉 |
| Phase 4 | 测试上线 | 第7天 | 秘苏 |

---

## 技术要点

### 1. SQLite 配置
```go
// cdzl-models 配置
database:
  type: sqlite
  path: /data/cdzl-models.db
```

### 2. Docker 挂载
```yaml
volumes:
  - /home/samson/cdzl-models-data:/data
```

### 3. Nginx 转发
```nginx
location /models-api/ {
    proxy_pass http://127.0.0.1:3001/;
}
```

### 4. 前端路由
```typescript
{ path: 'models', name: 'AdminModels', component: () => import('@/views/admin/ModelsView.vue') }
```

---

## 风险评估

| 风险 | 影响 | 应对措施 |
|------|------|---------|
| SQLite 性能不足 | 中 | 单机使用场景足够，后续可升级 |
| new-api 代码复杂 | 中 | 只复用核心功能，简化实现 |
| 前端风格不一致 | 低 | 严格遵循 UI 组件规范 |
| 数据丢失 | 低 | SQLite 文件定期备份 |

---

## 依赖关系

```
Phase 1 (基础搭建)
    ↓
Phase 2 (后端开发)
    ↓
Phase 3 (前端开发)
    ↓
Phase 4 (测试上线)
```

---

## 交付标准

### Phase 1 交付标准
- [ ] cdzl-models 容器运行正常
- [ ] SQLite 数据库可读写
- [ ] Nginx 转发正常

### Phase 2 交付标准
- [ ] 所有 API 路由正常
- [ ] cdzl-backend 代理正常
- [ ] 接口文档完整

### Phase 3 交付标准
- [ ] 所有页面正常显示
- [ ] CRUD 功能正常
- [ ] UI 风格一致

### Phase 4 交付标准
- [ ] 所有测试通过
- [ ] 生产环境部署完成
- [ ] 文档更新完成
