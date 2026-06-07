# CDZL-Models 开发计划

## 项目信息

- **项目名称：** cdzl-models（超导智联 AI 模型聚合管理系统）
- **开发方式：** 参考 new-api 代码逻辑，全新开发我们自己的服务
- **目标：** 集成到超导智联管理后台，统一管理 AI 模型 API Key

---

## 开发分工

| 角色 | 负责人 | 分支 | 职责 |
|------|--------|------|------|
| 后端开发 | 铸锋 | dev/backbase-main | cdzl-models 后端服务 |
| 前端开发 | 琢玉 | dev/productix-main | 管理后台前端页面 |
| 调度/测试 | 秘苏 | dev/misu-bugfix | 项目协调、测试、部署 |

---

## 开发阶段

### Phase 1: 需求确认与架构设计（第1天）

#### 1.1 需求确认
- [ ] 森哥确认功能需求
- [ ] 确认技术栈选型
- [ ] 确认 API 接口规范
- [ ] 确认数据库设计

#### 1.2 架构设计
- [ ] 后端架构设计（铸锋）
- [ ] 前端页面设计（琢玉）
- [ ] 数据库表结构设计
- [ ] API 接口文档

**交付物：**
- 架构设计文档
- API 接口文档
- 数据库设计文档

---

### Phase 2: 后端开发（第2-4天）— 铸锋负责

#### 2.1 项目初始化
- [ ] 创建 cdzl-models 项目目录
- [ ] 选择技术栈（Go/Node.js/Python）
- [ ] 初始化项目结构
- [ ] 配置 SQLite 数据库

#### 2.2 数据库实现
- [ ] 设计数据库表结构
- [ ] 实现渠道表（channels）
- [ ] 实现令牌表（tokens）
- [ ] 实现模型表（models）
- [ ] 实现日志表（logs）

#### 2.3 核心功能实现
- [ ] 渠道管理模块
  - 渠道 CRUD
  - 渠道测试连接
  - 渠道状态管理
- [ ] 令牌管理模块
  - 令牌 CRUD
  - 令牌生成/撤销
  - 令牌权限控制
- [ ] 模型管理模块
  - 模型列表查询
  - 模型详情
  - 模型分类
- [ ] 日志管理模块
  - 使用日志记录
  - 绘图日志记录
  - 任务日志记录

#### 2.4 API 转发实现
- [ ] 实现 OpenAI 兼容接口
- [ ] 实现 API Key 验证
- [ ] 实现请求转发
- [ ] 实现响应处理

#### 2.5 数据看板实现
- [ ] 统计数据接口
- [ ] 趋势数据接口
- [ ] 成本统计接口

#### 2.6 Docker 部署
- [ ] 编写 Dockerfile
- [ ] 配置 docker-compose.yml
- [ ] 测试 Docker 部署

**交付物：**
- cdzl-models 后端服务
- SQLite 数据库
- Docker 容器
- API 接口文档

---

### Phase 3: 前端开发（第3-6天）— 琢玉负责

#### 3.1 项目初始化
- [ ] 创建前端项目目录
- [ ] 配置路由
- [ ] 配置 API 请求

#### 3.2 页面开发
- [ ] 数据看板页面
  - 调用量统计卡片
  - 成本统计卡片
  - 趋势图表
- [ ] 渠道管理页面
  - 渠道列表表格
  - 添加/编辑渠道对话框
  - 测试连接功能
- [ ] 令牌管理页面
  - 令牌列表表格
  - 创建令牌对话框
  - 复制令牌功能
- [ ] 模型管理页面
  - 模型列表表格
  - 模型搜索功能
- [ ] 日志查询页面
  - 使用日志
  - 绘图日志
  - 任务日志

#### 3.3 UI 风格统一
- [ ] 使用 Element Plus 组件库
- [ ] 使用超导智联主题色
- [ ] 统一卡片、表格、按钮样式
- [ ] 统一图标和字体

#### 3.4 集成测试
- [ ] 与后端联调
- [ ] 功能测试
- [ ] UI 审核

**交付物：**
- ModelsView 完整页面
- 所有子页面
- UI 组件库

---

### Phase 4: 集成与测试（第7天）

#### 4.1 后端集成
- [ ] cdzl-backend 新增 ModelsModule
- [ ] 实现代理接口
- [ ] 配置 Nginx 转发

#### 4.2 前端集成
- [ ] 添加路由配置
- [ ] 添加侧边栏菜单
- [ ] 测试页面跳转

#### 4.3 功能测试
- [ ] 测试渠道管理 CRUD
- [ ] 测试令牌管理 CRUD
- [ ] 测试模型列表查询
- [ ] 测试日志查询
- [ ] 测试数据看板

#### 4.4 部署上线
- [ ] 构建前端代码
- [ ] 重建所有容器
- [ ] 验证服务正常

#### 4.5 文档更新
- [ ] 更新架构文档
- [ ] 更新部署文档
- [ ] 更新 API 文档

**交付物：**
- 完整的 cdzl-models 系统
- 所有测试通过
- 生产环境部署

---

## 技术栈选型

### 后端（铸锋选择）
- **语言：** Go / Node.js / Python（铸锋决定）
- **数据库：** SQLite
- **框架：** 根据语言选择
- **API 格式：** OpenAI 兼容格式

### 前端（琢玉开发）
- **框架：** Vue 3 + TypeScript
- **UI 库：** Element Plus
- **图表：** ECharts
- **构建：** Vite

---

## 数据库设计

### channels 表（渠道）
```sql
CREATE TABLE channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type INTEGER NOT NULL,
  key TEXT NOT NULL,
  base_url TEXT,
  models TEXT,
  status INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### tokens 表（令牌）
```sql
CREATE TABLE tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  status INTEGER DEFAULT 1,
  quota INTEGER DEFAULT -1,
  used_quota INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### models 表（模型）
```sql
CREATE TABLE models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  provider TEXT,
  price_input REAL,
  price_output REAL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### logs 表（日志）
```sql
CREATE TABLE logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER,
  model TEXT,
  type TEXT,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  total_tokens INTEGER,
  cost REAL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## API 接口规范

### 渠道管理
```
GET    /api/v1/models/channels          # 获取渠道列表
POST   /api/v1/models/channels          # 创建渠道
PUT    /api/v1/models/channels/:id      # 更新渠道
DELETE /api/v1/models/channels/:id      # 删除渠道
POST   /api/v1/models/channels/:id/test # 测试渠道连接
```

### 令牌管理
```
GET    /api/v1/models/tokens            # 获取令牌列表
POST   /api/v1/models/tokens            # 创建令牌
PUT    /api/v1/models/tokens/:id        # 更新令牌
DELETE /api/v1/models/tokens/:id        # 删除令牌
```

### 模型管理
```
GET    /api/v1/models/models            # 获取模型列表
GET    /api/v1/models/models/:id        # 获取模型详情
```

### 日志管理
```
GET    /api/v1/models/logs/usage        # 使用日志
GET    /api/v1/models/logs/draw         # 绘图日志
GET    /api/v1/models/logs/task         # 任务日志
```

### 数据看板
```
GET    /api/v1/models/dashboard/stats   # 统计数据
GET    /api/v1/models/dashboard/trend   # 趋势数据
```

---

## 开发时间表

| 阶段 | 内容 | 时间 | 负责人 |
|------|------|------|--------|
| Phase 1 | 需求确认与架构设计 | 第1天 | 森哥/秘苏 |
| Phase 2 | 后端开发 | 第2-4天 | 铸锋 |
| Phase 3 | 前端开发 | 第3-6天 | 琢玉 |
| Phase 4 | 集成与测试 | 第7天 | 秘苏 |

**说明：** Phase 2 和 Phase 3 可以并行开发

---

## 交付标准

### Phase 1 交付标准
- [ ] 架构设计文档完成
- [ ] API 接口文档完成
- [ ] 数据库设计文档完成

### Phase 2 交付标准
- [ ] cdzl-models 后端服务运行正常
- [ ] SQLite 数据库正常读写
- [ ] 所有 API 接口正常
- [ ] Docker 容器部署完成

### Phase 3 交付标准
- [ ] 所有前端页面正常显示
- [ ] CRUD 功能正常
- [ ] UI 风格与超导智联一致
- [ ] 与后端联调完成

### Phase 4 交付标准
- [ ] 所有功能测试通过
- [ ] 生产环境部署完成
- [ ] 文档更新完成
