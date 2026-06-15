# 数据库操作指南

> 超导智联所有服务共用 PostgreSQL（superlink 数据库）

---

## 1. 令牌 RPM/TPM 限流

### 新增字段

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `rpmLimit` | INTEGER | 0 | 每分钟请求限制，0=不限制 |
| `tpmLimit` | INTEGER | 0 | 每分钟 Token 限制，0=不限制 |

> TypeORM synchronize=true 自动创建，无需手动执行 SQL

### API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/v1/models/tokens` | 创建令牌（含 rpmLimit/tpmLimit） |
| PUT | `/api/v1/models/tokens/:id` | 更新令牌 |

---

## 2. 模型编辑/手动管理

### 新增表 custom_models

| 字段 | 类型 | 说明 |
|------|------|------|
| name | VARCHAR(100) | 模型名称（唯一） |
| provider | VARCHAR(50) | 提供商 |
| type | VARCHAR(20) | chat/image/audio/video/embedding |
| inputPrice | DECIMAL(10,4) | 输入价格 $/1M tokens |
| outputPrice | DECIMAL(10,4) | 输出价格 $/1M tokens |
| contextWindow | INTEGER | 上下文窗口 |
| maxOutput | INTEGER | 最大输出 |
| status | INTEGER | 1=启用 0=禁用 |
| isCustom | BOOLEAN | 是否自定义模型 |

> TypeORM synchronize=true 自动创建

### API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/models/custom` | 自定义模型列表 |
| POST | `/api/v1/models/custom` | 创建模型 |
| PUT | `/api/v1/models/custom/:id` | 更新模型 |
| DELETE | `/api/v1/models/custom/:id` | 删除模型 |
| PUT | `/api/v1/models/custom/:id/toggle` | 切换状态 |
| GET | `/api/v1/models/custom/provider-stats` | 提供商统计 |

### 数据合并

模型列表 API 自动合并同步模型和自定义模型，自定义模型优先级更高。

---

## 3. 渠道健康历史

### 新增表 channel_health_logs

| 字段 | 类型 | 说明 |
|------|------|------|
| channelId | INTEGER | 渠道 ID |
| channelName | VARCHAR(100) | 渠道名称 |
| status | VARCHAR(20) | good/warning/bad |
| responseTime | INTEGER | 响应时间(ms) |
| success | BOOLEAN | 是否成功 |
| checkType | VARCHAR(20) | manual/auto |

> TypeORM synchronize=true 自动创建

### API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/models/channels/:id/health` | 渠道健康历史 |
| GET | `/api/v1/models/channels/:id/health/stats` | 健康统计 |
| GET | `/api/v1/models/channels/health/overview` | 所有渠道健康概览 |

### 自动记录

每次测试渠道时自动记录健康状态到 channel_health_logs 表。

---

## 4. 前端完成状态

| 功能 | 状态 |
|------|------|
| 令牌 RPM/TPM 输入框 | ✅ |
| 令牌详情显示 RPM/TPM | ✅ |
| 模型编辑表单 | ✅ |
| 模型列表操作按钮 | ✅ |
| 渠道健康历史弹窗 | ✅ |
| 模型列表合并自定义模型 | ✅ |
| 健康检查记录 | ✅ |

---

*文档版本: 3.0（精简版）*
*更新日期: 2026-06-15*
