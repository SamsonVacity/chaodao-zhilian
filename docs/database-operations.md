# 数据库操作与部署指南

> 本文档记录模型管理模块三个新功能所需的数据库操作和其他手动步骤。

---

## 1. 令牌 RPM/TPM 限制

### 1.1 数据库迁移

由于项目已关闭 `synchronize`（生产环境安全），需要手动执行 SQL 迁移：

```sql
-- PostgreSQL
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS "rpmLimit" INTEGER DEFAULT 0;
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS "tpmLimit" INTEGER DEFAULT 0;

-- SQLite (开发环境)
-- TypeORM 会自动处理，无需手动执行
```

### 1.2 字段说明

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `rpmLimit` | INTEGER | 0 | 每分钟请求限制，0=不限制 |
| `tpmLimit` | INTEGER | 0 | 每分钟 Token 限制，0=不限制 |

### 1.3 前端集成（待完成）

需要在以下页面添加 RPM/TPM 输入框：

- `TokensView.vue` - 创建/编辑令牌表单
- `TokensView.vue` - 令牌详情对话框

### 1.4 生产环境建议

当前实现使用内存存储，适用于单实例部署。多实例部署建议：

1. 使用 Redis 替代内存存储
2. 修改 `RateLimiterService` 使用 Redis INCR + EXPIRE
3. 示例 Redis 实现：
   ```typescript
   // Redis 限流伪代码
   async checkRateLimit(tokenId: number, rpmLimit: number): Promise<boolean> {
     const key = `ratelimit:${tokenId}:rpm`;
     const count = await this.redis.incr(key);
     if (count === 1) {
       await this.redis.expire(key, 60);
     }
     return count <= rpmLimit;
   }
   ```

---

## 2. 模型编辑/手动管理

### 2.1 数据库迁移

```sql
-- PostgreSQL
CREATE TABLE IF NOT EXISTS custom_models (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  provider VARCHAR(50) NOT NULL,
  type VARCHAR(20) DEFAULT 'chat',
  "inputPrice" DECIMAL(10,4) DEFAULT 0,
  "outputPrice" DECIMAL(10,4) DEFAULT 0,
  "contextWindow" INTEGER DEFAULT 0,
  "maxOutput" INTEGER DEFAULT 0,
  "supportFunction" BOOLEAN DEFAULT FALSE,
  "supportStream" BOOLEAN DEFAULT TRUE,
  description TEXT,
  status INTEGER DEFAULT 1,
  "isCustom" BOOLEAN DEFAULT TRUE,
  "sortOrder" INTEGER DEFAULT 0,
  remark TEXT,
  "createdAt" TIMESTAMP DEFAULT NOW(),
  "updatedAt" TIMESTAMP DEFAULT NOW()
);

-- 添加索引
CREATE INDEX IF NOT EXISTS idx_custom_models_name ON custom_models(name);
CREATE INDEX IF NOT EXISTS idx_custom_models_provider ON custom_models(provider);
CREATE INDEX IF NOT EXISTS idx_custom_models_status ON custom_models(status);
```

### 2.2 API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/models/custom` | 获取自定义模型列表 |
| GET | `/api/v1/models/custom/:id` | 获取自定义模型详情 |
| POST | `/api/v1/models/custom` | 创建自定义模型 |
| PUT | `/api/v1/models/custom/:id` | 更新自定义模型 |
| DELETE | `/api/v1/models/custom/:id` | 删除自定义模型 |
| PUT | `/api/v1/models/custom/:id/toggle` | 切换模型状态 |
| GET | `/api/v1/models/custom/provider-stats` | 获取提供商统计 |

### 2.3 前端集成（待完成）

需要在以下页面添加功能：

1. **ModelsListView.vue**
   - 添加"添加模型"按钮
   - 添加编辑/删除操作按钮
   - 模型详情对话框添加编辑模式

2. **表单字段**
   - 模型名称（必填，唯一）
   - 提供商（下拉选择或自定义输入）
   - 类型（chat/image/audio/video/embedding/multimodal）
   - 输入价格（$/1M tokens）
   - 输出价格（$/1M tokens）
   - 上下文窗口（tokens）
   - 最大输出（tokens）
   - 支持函数调用（开关）
   - 支持流式输出（开关）
   - 描述
   - 排序权重

### 2.4 数据合并逻辑

当前模型列表 API (`/api/v1/models/models`) 返回自动同步的模型。需要修改以合并自定义模型：

```typescript
// 在 models.service.ts 中添加
async getMergedModels(params) {
  const syncedModels = await this.getSyncedModels(params);
  const customModels = await this.customModelService.findAll(params);
  
  // 自定义模型优先级高于同步模型
  const merged = [...syncedModels];
  for (const custom of customModels.data) {
    const index = merged.findIndex(m => m.name === custom.name);
    if (index >= 0) {
      merged[index] = { ...merged[index], ...custom };
    } else {
      merged.push(custom);
    }
  }
  return merged;
}
```

---

## 3. 渠道健康历史

### 3.1 数据库迁移

```sql
-- PostgreSQL
CREATE TABLE IF NOT EXISTS channel_health_logs (
  id SERIAL PRIMARY KEY,
  "channelId" INTEGER NOT NULL,
  "channelName" VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL,
  "responseTime" INTEGER,
  success BOOLEAN,
  "errorMessage" TEXT,
  "checkType" VARCHAR(20) DEFAULT 'manual',
  "checkedAt" TIMESTAMP DEFAULT NOW()
);

-- 添加索引
CREATE INDEX IF NOT EXISTS idx_channel_health_channel_id ON channel_health_logs("channelId");
CREATE INDEX IF NOT EXISTS idx_channel_health_checked_at ON channel_health_logs("checkedAt");
CREATE INDEX IF NOT EXISTS idx_channel_health_status ON channel_health_logs(status);
```

### 3.2 API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/models/channels/:channelId/health` | 获取渠道健康历史 |
| GET | `/api/v1/models/channels/:channelId/health/stats` | 获取渠道健康统计 |
| GET | `/api/v1/models/channels/health/overview` | 获取所有渠道健康概览 |

### 3.3 自动记录健康检查

需要在测试渠道时自动记录健康状态。修改 `channels.service.ts`：

```typescript
// 在 testConnection 方法中添加
async testConnection(id: number) {
  // ... 现有测试逻辑 ...
  
  // 记录健康检查结果
  await this.channelHealthService.recordHealthCheck({
    channelId: channel.id,
    channelName: channel.name,
    status: healthStatus,
    responseTime: latency,
    success: result.success,
    errorMessage: result.error,
    checkType: 'manual',
  });
  
  return result;
}
```

### 3.4 定时健康检查（可选）

添加定时任务自动检测渠道健康状态：

```typescript
// 在 channels.module.ts 中添加
@Cron('0 */5 * * *') // 每 5 分钟
async scheduledHealthCheck() {
  const channels = await this.findAll();
  for (const channel of channels.data) {
    if (channel.status === 1) {
      await this.testConnection(channel.id);
    }
  }
}
```

### 3.5 前端集成（待完成）

需要在以下页面添加功能：

1. **ChannelsView.vue**
   - 渠道卡片添加"健康历史"按钮
   - 弹窗显示健康历史图表

2. **健康历史弹窗**
   - 折线图：响应时间趋势
   - 状态时间线：good/warning/bad 颜色标记
   - 统计卡片：可用率、平均响应时间、检查次数

---

## 4. 部署步骤

### 4.1 开发环境

```bash
# 重启后端服务（需要先执行 SQL 迁移）
cd cdzl-models
npm run start:dev

# 重启前端服务
cd cdzl-frontend
npm run dev
```

### 4.2 生产环境

```bash
# 1. 执行数据库迁移
psql -h 192.168.31.168 -p 5433 -U superlink -d superlink -f docs/migrations/add-rpm-tpm.sql
psql -h 192.168.31.168 -p 5433 -U superlink -d superlink -f docs/migrations/create-custom-models.sql
psql -h 192.168.31.168 -p 5433 -U superlink -d superlink -f docs/migrations/create-channel-health.sql

# 2. 构建后端
cd cdzl-models
npm run build

# 3. 构建前端
cd cdzl-frontend
npm run build

# 4. 部署
bash deploy.sh all
```

### 4.3 Docker 部署

如果使用 Docker，需要：

1. 确保数据库迁移在容器启动前执行
2. 或者在 Dockerfile 中添加迁移步骤
3. 或者临时设置 TypeORM 的 `synchronize: true`（仅开发环境，生产环境不要用）

---

## 5. 注意事项

### 5.1 数据兼容性

- 新字段都有默认值，不会影响现有数据
- `rpmLimit` 和 `tpmLimit` 默认为 0（不限制）
- `custom_models` 和 `channel_health_logs` 是新表，不会影响现有表

### 5.2 性能影响

- RPM/TPM 限流使用内存存储，高并发场景建议使用 Redis
- 健康历史表会持续增长，需要定期清理（已实现 `cleanupOldRecords` 方法）
- 建议为 `channel_health_logs` 表添加分区（按月）

### 5.3 安全考虑

- RPM/TPM 限制是可选的，不影响现有功能
- 自定义模型管理需要管理员权限
- 健康历史数据不包含敏感信息

---

## 6. 已完成的前端任务

| 任务 | 状态 | 提交 |
|------|------|------|
| 令牌 RPM/TPM 输入框 | ✅ | `8525f20` |
| 令牌详情显示 RPM/TPM | ✅ | `393cc3d` |
| 模型编辑表单 | ✅ | `8525f20` |
| 模型列表添加操作按钮 | ✅ | `8525f20` |
| 渠道健康历史弹窗 | ✅ | `8525f20` |
| 模型列表合并自定义模型 | ✅ | `393cc3d` |
| 健康检查记录 | ✅ | `393cc3d` |

---

*文档版本: 2.0*
*更新日期: 2026-06-15*
*所有代码层面任务已完成*
