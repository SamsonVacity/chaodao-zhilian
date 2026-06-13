# API 路由规范

> 所有 API 路径必须在此文档中注册，修改路由时同步更新。

---

## 路由架构

```
前端请求 → nginx 代理 → 对应后端服务
```

### 前端 baseURL
```
VITE_API_BASE_URL = /api/v1
```

### nginx 代理规则

| 前端路径 | 代理到 | 服务 |
|----------|--------|------|
| `/api/v1/*` (除 models) | `http://127.0.0.1:18002/api/v1/*` | cdzl-backend |
| `/api/v1/models/*` | `http://127.0.0.1:18003/api/v1/*` | cdzl-models |
| `/ws/ssh` | `http://127.0.0.1:18002/ws/ssh` | WebSocket |

---

## cdzl-backend (端口 18002)

### 认证模块 `/api/v1/auth`
| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/v1/auth/login` | 用户登录 |
| POST | `/api/v1/auth/logout` | 用户登出 |
| GET | `/api/v1/auth/profile` | 获取用户信息 |

### 用户管理 `/api/v1/users`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/users` | 用户列表 |
| POST | `/api/v1/users` | 创建用户 |
| PUT | `/api/v1/users/:id` | 更新用户 |
| DELETE | `/api/v1/users/:id` | 删除用户 |

### 服务管理 `/api/v1/services`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/services` | 服务列表 |
| POST | `/api/v1/services` | 创建服务 |
| PUT | `/api/v1/services/:id` | 更新服务 |
| DELETE | `/api/v1/services/:id` | 删除服务 |

### 密钥管理 `/api/v1/keys`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/keys` | 密钥列表 |
| POST | `/api/v1/keys` | 创建密钥 |
| DELETE | `/api/v1/keys/:id` | 删除密钥 |

### 服务器监控 `/api/v1/servers`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/servers` | 服务器列表 |
| GET | `/api/v1/servers/:id/stats` | 服务器状态 |

### 审计日志 `/api/v1/audit`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/audit` | 审计日志列表 |

---

## cdzl-models (端口 18003)

### 模型管理 `/api/v1/models`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/models` | 模型列表 |
| GET | `/api/v1/models/providers` | 模型提供商列表 |
| GET | `/api/v1/models/settings` | 系统设置 |
| PUT | `/api/v1/models/settings` | 更新设置 |

### 令牌管理 `/api/v1/tokens`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/tokens` | 令牌列表 |
| POST | `/api/v1/tokens` | 创建令牌 |
| PUT | `/api/v1/tokens/:id` | 更新令牌 |
| DELETE | `/api/v1/tokens/:id` | 删除令牌 |
| GET | `/api/v1/tokens/:id/balance` | 查询余额 |
| POST | `/api/v1/tokens/:id/recharge` | 充值 |

### 渠道管理 `/api/v1/channels`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/channels` | 渠道列表 |
| POST | `/api/v1/channels` | 创建渠道 |
| PUT | `/api/v1/channels/:id` | 更新渠道 |
| DELETE | `/api/v1/channels/:id` | 删除渠道 |
| POST | `/api/v1/channels/:id/test` | 测试渠道 |

### 费率管理 `/api/v1/rates`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/rates` | 费率列表 |
| POST | `/api/v1/rates` | 创建费率 |
| PUT | `/api/v1/rates/:id` | 更新费率 |
| DELETE | `/api/v1/rates/:id` | 删除费率 |

### 优惠券 `/api/v1/coupons`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/coupons` | 优惠券列表 |
| POST | `/api/v1/coupons` | 创建优惠券 |
| POST | `/api/v1/coupons/batch` | 批量生成 |
| POST | `/api/v1/coupons/redeem` | 兑换优惠券 |
| DELETE | `/api/v1/coupons/:id` | 删除优惠券 |
| GET | `/api/v1/coupons/stats` | 优惠券统计 |

### 邀请码 `/api/v1/invites`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/invites` | 邀请码列表 |
| POST | `/api/v1/invites` | 创建邀请码 |
| POST | `/api/v1/invites/redeem` | 兑换邀请码 |
| GET | `/api/v1/invites/stats/:creatorId` | 邀请统计 |
| DELETE | `/api/v1/invites/:id` | 删除邀请码 |

### 仪表盘 `/api/v1/dashboard`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/dashboard/stats` | 统计概览 |
| GET | `/api/v1/dashboard/ranking` | 使用排行 |
| GET | `/api/v1/dashboard/trend` | 趋势数据 |

### 使用日志 `/api/v1/logs`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/logs/usage` | 使用日志 |
| GET | `/api/v1/logs/usage/stats` | 使用统计 |
| GET | `/api/v1/logs/draw` | 绘图日志 |
| GET | `/api/v1/logs/draw/stats` | 绘图统计 |
| GET | `/api/v1/logs/task` | 任务日志 |

### 同步 `/api/v1/sync`
| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/v1/sync/portkey` | 同步 Portkey-AI |
| POST | `/api/v1/sync/litellm` | 同步 LiteLLM |
| POST | `/api/v1/sync/openrouter` | 同步 OpenRouter |

### 管理 API `/api/v1/admin`
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/v1/admin/stats` | 系统统计 |
| GET | `/api/v1/admin/logs` | 操作日志 |

---

## 开发规范

### 1. 新增 API 路由
1. 在本文档注册路由
2. 后端添加 Controller 方法
3. 前端添加 API 调用
4. 验证 nginx 代理配置

### 2. 修改 API 路由
1. 更新本文档
2. 同步修改后端
3. 同步修改前端
4. 部署后验证

### 3. 部署前检查
- [ ] API 路由已注册到本文档
- [ ] 后端编译通过
- [ ] 前端编译通过
- [ ] nginx 配置正确
- [ ] 部署后 API 可访问

---

*最后更新：2026-06-12*
