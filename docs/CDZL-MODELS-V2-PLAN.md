# cdzl-models v2.0 开发计划

> 对标 OneAPI，补齐多租户能力

---

## 一、用户分组集成（共享 JWT）

### 目标
用 cdzl-backend 的用户角色（admin/maintainer/senior/user/guest）控制 cdzl-models 的渠道路由。

### 后端改动（铸锋）

#### 1.1 cdzl-models 代理中间件增加 JWT 解析
**文件：** `cdzl-models/src/proxy/proxy.middleware.ts`
- 读取环境变量 `JWT_SECRET`（与 backend 共享）
- 解析 Authorization 中的 JWT token（兼容 sk-xxx 和 JWT）
- 从 JWT 中提取 `role` 字段
- 将 `role` 作为 `group` 挂载到 request

#### 1.2 cdzl-models 增加 JWT 配置
**文件：** `cdzl-models/.env` / `docker-compose.yml`
- 新增 `JWT_SECRET` 环境变量
- 与 cdzl-backend 共享同一个 secret

#### 1.3 Token 关联用户
**文件：** `cdzl-models/src/tokens/token.entity.ts`
- `userId` 字段改为 `string` 类型（UUID）
- 创建令牌时可选关联 backend 用户

#### 1.4 代理请求使用 group
**文件：** `cdzl-models/src/proxy/proxy.service.ts`
- 从 `(req as any).group` 获取用户分组
- 替换硬编码的 `'default'`

---

## 二、多渠道聚合 + 负载均衡

### 目标
支持多渠道负载均衡，按权重/优先级/延迟分配请求。

### 后端改动（铸锋）

#### 2.1 渠道权重负载均衡
**文件：** `cdzl-models/src/abilities/abilities.service.ts`
- `getRandomSatisfiedChannel` 改为加权随机
- 权重 = `channel.weight`（0-100）
- 同优先级组内按权重比例随机

#### 2.2 延迟优先策略
**文件：** `cdzl-models/src/abilities/abilities.service.ts`
- 新增 `getLowestLatencyChannel` 方法
- 可选策略：权重优先 / 延迟优先 / 随机

#### 2.3 渠道健康检查
**文件：** `cdzl-models/src/monitor/monitor.service.ts`
- 定时检测渠道响应时间
- 自动降权高延迟渠道
- 记录渠道成功率

---

## 三、额度/余额系统

### 目标
实现 Token 额度管理和扣费机制。

### 后端改动（铸锋）

#### 3.1 Token 额度扣减
**文件：** `cdzl-models/src/proxy/proxy.service.ts`
- 每次请求后根据 `totalTokens` 扣减 `remainQuota`
- 扣减公式：`cost = tokens * rate / 1000000`
- 额度用尽自动禁用 Token

#### 3.2 费率配置
**文件：** 新增 `cdzl-models/src/rates/` 模块
- 按模型配置费率（每百万 token 价格）
- 默认费率表：gpt-4o=$2.5, gpt-4o-mini=$0.15, claude-3.5=$3 等
- 支持按渠道/分组差异化费率

#### 3.3 余额查询 API
**文件：** `cdzl-models/src/tokens/tokens.controller.ts`
- `GET /api/tokens/:id/balance` 查询余额
- `POST /api/tokens/:id/recharge` 充值（管理员）

#### 3.4 渠道余额同步
**文件：** `cdzl-models/src/channels/channels.service.ts`
- 定时查询上游渠道余额
- 余额不足自动禁用渠道

---

## 四、优惠券管理

### 目标
支持批量生成优惠券，用于令牌充值。

### 后端改动（铸锋）

#### 4.1 优惠券实体
**文件：** 新增 `cdzl-models/src/coupons/`
- `coupon.entity.ts`：id, code, value, type(amount/percent), usedCount, maxUse, expireTime, status
- `coupons.service.ts`：CRUD + 批量生成 + 验证兑换
- `coupons.controller.ts`：REST API

#### 4.2 优惠券兑换
**文件：** `cdzl-models/src/tokens/tokens.controller.ts`
- `POST /api/tokens/:id/redeem` 使用优惠券充值

#### 4.3 前端页面
**文件：** `cdzl-frontend/src/views/admin/models/Coupons.vue`
- 优惠券列表（分页、搜索）
- 批量生成弹窗
- 兑换记录

---

## 五、邀请奖励

### 目标
支持用户邀请注册，奖励额度。

### 后端改动（铸锋）

#### 5.1 邀请码实体
**文件：** 新增 `cdzl-models/src/invites/`
- `invite.entity.ts`：id, code, creatorId, usedBy, reward, status
- `invites.service.ts`：生成、验证、兑换

#### 5.2 邀请奖励逻辑
- 新用户注册时输入邀请码
- 邀请人获得奖励额度（可配置）
- 被邀请人获得新手额度

---

## 六、管理 API

### 目标
提供系统级管理 API，支持自动化运维。

### 后端改动（铸锋）

#### 6.1 管理令牌
**文件：** `cdzl-models/src/tokens/token.entity.ts`
- 新增 `isSystem` 字段标记系统令牌
- 系统令牌可访问管理 API

#### 6.2 管理 API 端点
**文件：** 新增 `cdzl-models/src/admin/`
- `GET /api/admin/stats` 系统统计
- `GET /api/admin/channels` 渠道管理
- `GET /api/admin/tokens` 令牌管理
- `POST /api/admin/sync` 触发同步
- `GET /api/admin/logs` 操作日志

#### 6.3 API 文档
- Swagger/OpenAPI 文档自动生成
- 管理 API 单独的认证逻辑

---

## 七、Redis 缓存

### 目标
引入 Redis 提升并发性能和多机部署能力。

### 后端改动（铸锋）

#### 7.1 Redis 配置
**文件：** `cdzl-models/src/app.module.ts`
- 配置 Redis 连接（ioredis）
- 环境变量：`REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`

#### 7.2 缓存策略
- 渠道列表缓存（TTL 60s）
- 模型列表缓存（TTL 60s）
- 令牌验证缓存（TTL 30s）
- 统计数据缓存（TTL 10s）

#### 7.3 分布式锁
- 渠道测试加锁，防止并发测试
- 令牌扣费加锁，防止并发超扣

---

## 八、令牌配额完善

### 目标
完善令牌配额机制，支持多种配额模式。

### 后端改动（铸锋）

#### 8.1 配额模式
- **无限额度**：unlimitedQuota = true
- **固定额度**：remainQuota 每次扣减
- **每日额度**：dailyQuota，每天重置
- **每月额度**：monthlyQuota，每月重置

#### 8.2 配额重置
**文件：** `cdzl-models/src/tokens/tokens.service.ts`
- 定时任务每日/每月重置配额
- 记录历史用量

#### 8.3 配额告警
- 额度低于 20% 时告警
- 额度用尽时通知

---

## 九、模型同步完善

### 目标
完善模型同步机制，支持更多数据源。

### 后端改动（铸锋）

#### 9.1 同步数据源
- ✅ Portkey-AI（已实现）
- ✅ LiteLLM（已实现）
- 🆕 OpenRouter
- 🆕 手动导入（CSV/JSON）

#### 9.2 同步策略
- 定时同步（每小时/每天）
- 手动触发同步
- 同步日志记录

#### 9.3 模型信息丰富
- 模型描述、上下文长度、价格
- 模型能力标签（chat/vision/function_call）
- 模型状态（可用/不可用）

---

## 十、前端改动（琢玉）

### 10.1 用户分组展示
**文件：** `cdzl-frontend/src/views/admin/models/`
- 令牌创建/编辑时显示用户选择
- 令牌详情显示关联用户和角色

### 10.2 优惠券管理页面
**文件：** 新增 `cdzl-frontend/src/views/admin/models/Coupons.vue`
- 优惠券列表
- 批量生成
- 兑换记录

### 10.3 邀请管理页面
**文件：** 新增 `cdzl-frontend/src/views/admin/models/Invites.vue`
- 邀请码列表
- 邀请统计
- 奖励配置

### 10.4 额度中心
**文件：** 新增 `cdzl-frontend/src/views/admin/models/Quota.vue`
- 当前余额显示
- 充值入口
- 用量统计

### 10.5 渠道负载均衡配置
**文件：** `cdzl-frontend/src/views/admin/models/Channels.vue`
- 渠道权重配置
- 负载均衡策略选择
- 渠道健康状态展示

---

## 开发顺序

### Phase 1：核心基础（铸锋）
1. ✅ 用户分组集成（共享 JWT）
2. ✅ 令牌配额完善
3. ✅ 额度/余额系统

### Phase 2：渠道优化（铸锋）
4. ✅ 多渠道负载均衡（权重/延迟）
5. ✅ 渠道健康检查
6. ✅ 模型同步完善

### Phase 3：增值功能（铸锋）
7. ✅ 优惠券管理
8. ✅ 邀请奖励
9. ✅ 管理 API

### Phase 4：性能优化（铸锋）
10. ✅ Redis 缓存

### Phase 5：前端配套（琢玉）
11. ✅ 用户分组展示
12. ✅ 优惠券页面
13. ✅ 邀请管理页面
14. ✅ 额度中心
15. ✅ 渠道负载均衡配置

---

## 分支管理

| Agent | 分支 | 任务 |
|-------|------|------|
| 铸锋 | `dev/backbase-main` | 后端全部改动 |
| 琢玉 | `dev/productix-main` | 前端全部改动 |
| 秘苏 | `dev/misu-bugfix` | 测试验证 + 代码审查 |

---

## 验收标准

### 后端验收
- [ ] JWT 解析正常，role 正确传递
- [ ] 负载均衡按权重分配
- [ ] 额度扣减正确
- [ ] 优惠券生成/兑换正常
- [ ] 邀请奖励正常
- [ ] 管理 API 可访问
- [ ] Redis 缓存生效

### 前端验收
- [ ] 令牌创建可选用户
- [ ] 优惠券页面功能完整
- [ ] 邀请管理页面功能完整
- [ ] 额度中心显示正确
- [ ] 渠道权重配置可用

---

*计划制定：秘苏 | 日期：2026-06-12*
