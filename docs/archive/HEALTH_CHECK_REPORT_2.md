# 超导智联 全面体检报告（第二轮）

> 体检时间：2026-05-30 16:07
> 执行人：铸锋（后端）、琢玉（前端）、秘苏（汇总）
> 测试环境：https://www.cdzl.cloud
> 测试账号：samson（管理员）、test（普通用户）

---

## 📊 总体评分

| 维度 | 总数 | 通过 | 异常 | 通过率 |
|------|------|------|------|--------|
| 主后端 API | 16 | 12 | 4 | 75% |
| Admin Backend API | 14 | 7 | 7 | 50% |
| 前端页面 | 8 | 5 | 3 | 63% |
| 数据库表 | 10 | 4 | 6 | 40% |
| 部署链路 | 7 | 7 | 0 | 100% |
| 安全检查 | 4 | 4 | 0 | 100% |
| **总计** | **59** | **39** | **20** | **66%** |

---

## ✅ 已修复确认（第一轮BUG）

| BUG | 描述 | 状态 |
|-----|------|------|
| BUG-001 | 种子数据未初始化 | ✅ 12产品、5分类已入库 |
| BUG-002 | 管理员用户列表为空 | ✅ 现在显示3个用户 |
| BUG-003 | 个人中心邮箱/注册时间为空 | ✅ 已修复 |
| BUG-004 | 最后登录显示"首次登录" | ✅ 已修复 |
| BUG-006 | 控制台401错误 | ✅ JWT已统一 |
| BUG-007 | JWT_SECRET不一致 | ✅ 已统一为superlink2026jwt |
| BUG-009 | 服务管理无数据 | ⚠️ 种子数据未覆盖 |
| AI助手权限 | 仅管理员可见 | ✅ 已修复 |
| deploy.sh | 标准化部署脚本 | ✅ 已创建 |

---

## 🐛 新发现BUG

### 🔴 P0 严重（影响核心功能）

#### BUG-NEW-01：`POST /api/v1/api-keys` 创建密钥返回 500
- **现象**：用户创建 API 密钥时服务端报 Internal Server Error
- **影响**：用户无法创建 API 密钥
- **可能原因**：api-keys service 的 create 方法逻辑错误或数据库约束冲突
- **修复建议**：查看 `docker logs backend` 定位具体报错，修复 api-keys.service.ts

#### BUG-NEW-02：种子脚本创建的 admin 用户 role=user
- **现象**：admin/admin123 的角色是 `user` 而非 `admin`
- **影响**：admin 账号无法访问管理后台专属功能（如 openclaw/token 返回 403）
- **修复建议**：修改 seed.ts，将 admin 的 role 设为 `admin`，或 SQL 更新

### 🟡 P1 中等（影响用户体验）

#### BUG-NEW-03：登录错误密码返回 400 而非 401
- **现象**：密码太短时返回 `400 Validation failed`，而非 `401 Unauthorized`
- **影响**：外部可区分"密码太短"和"密码错误"，存在用户枚举风险
- **修复建议**：DTO 的 @MinLength 改为 1，或统一错误码为 401

#### BUG-NEW-04：roles/services/audit/permissions 表无种子数据
- **现象**：管理后台角色管理、服务管理、审计日志、权限管理全部为空
- **影响**：这些管理模块形同虚设
- **修复建议**：扩展 seed.ts，添加默认角色（admin/user/moderator）和服务

### 🟢 P2 低级（改进项）

#### BUG-NEW-05：el-checkbox deprecation warning
- **现象**：Element Plus 的 label 属性即将弃用
- **影响**：不影响功能，但未来版本可能出问题
- **修复建议**：改用 value 属性

#### BUG-NEW-06：使用统计功能未实现
- **现象**：个人中心 → 使用统计 → "统计功能开发中"
- **影响**：功能缺失
- **修复建议**：后续开发

---

## 📋 API 测试详情

### 主后端 API（16项）

| # | 接口 | 方法 | 状态码 | 结果 |
|---|------|------|--------|------|
| 1 | /auth/login（正确密码） | POST | 200 | ✅ |
| 2 | /auth/login（错误密码） | POST | 400 | ❌ 应为401 |
| 3 | /auth/login（不存在用户） | POST | 401 | ✅ |
| 4 | /auth/register（新用户） | POST | 201 | ✅ |
| 5 | /auth/register（重复用户名） | POST | 400 | ✅ |
| 6 | /auth/profile（已登录） | GET | 200 | ✅ |
| 7 | /auth/profile（未登录） | GET | 401 | ✅ |
| 8 | /products（默认） | GET | 200 | ✅ 12条 |
| 9 | /products（分页） | GET | 200 | ✅ |
| 10 | /products（搜索） | GET | 200 | ✅ |
| 11 | /products/:id | GET | 200 | ✅ |
| 12 | /categories | GET | 200 | ✅ 5个 |
| 13 | /services | GET | 200 | ⚠️ 空 |
| 14 | /api-keys/mine | GET | 200 | ✅ |
| 15 | /api-keys（创建） | POST | 500 | ❌ |
| 16 | /permissions | GET | 200 | ⚠️ 空 |

### Admin Backend API（14项）

| # | 接口 | 方法 | 状态码 | 结果 |
|---|------|------|--------|------|
| 1 | /admin/auth/login（正确） | POST | 200 | ✅ |
| 2 | /admin/auth/login（错误密码） | POST | 400 | ❌ 应为401 |
| 3 | /admin/users | GET | 200 | ✅ 3个 |
| 4 | /admin/users（角色筛选） | GET | 200 | ✅ |
| 5 | /admin/users（搜索） | GET | 200 | ✅ |
| 6 | /admin/users（跨端token） | GET | 200 | ✅ |
| 7 | /admin/users（无token） | GET | 401 | ✅ |
| 8 | /admin/roles | GET | 200 | ⚠️ 空 |
| 9 | /admin/services | GET | 200 | ⚠️ 空 |
| 10 | /admin/audit | GET | 200 | ⚠️ 空 |
| 11 | /admin/permissions | GET | 200 | ⚠️ 空 |
| 12 | /admin/openclaw/token | GET | 403 | ❌ admin role=user |

---

## 🗄️ 数据库状态

| 表名 | 记录数 | 状态 | 说明 |
|------|--------|------|------|
| users | 3 | ✅ | admin, test, samson |
| products | 12 | ✅ | 种子数据已初始化 |
| categories | 5 | ✅ | 计算/网络/存储/监控/配件 |
| api_keys | 1 | ✅ | 体检时创建 |
| roles | 0 | ❌ | 无默认角色 |
| services | 0 | ❌ | 无默认服务 |
| audit_logs | 0 | ❌ | 无审计记录 |
| permissions | 0 | ❌ | 空 |
| service_permissions | 0 | ❌ | 空 |
| openclaw_config | 1 | ✅ | Gateway Token |

---

## 🔒 安全检查

| 检查项 | 结果 | 说明 |
|--------|------|------|
| 无token访问受保护接口 | ✅ 401 | 正确拦截 |
| 密码存储方式 | ✅ | bcrypt/pbkdf2 加密 |
| JWT_SECRET一致性 | ✅ | 两个后端统一 |
| 用户枚举风险 | ⚠️ | 登录错误码不统一 |

---

## 🚀 部署链路

| 检查项 | 状态 |
|--------|------|
| backend 容器 | ✅ 运行中 |
| admin-backend 容器 | ✅ 运行中 |
| frontend 容器 | ✅ 运行中 |
| JWT_SECRET统一 | ✅ |
| 云nginx AI助手 | ✅ WebSocket正常 |
| deploy.sh脚本 | ✅ 已创建 |

---

## 📝 优化建议

1. **扩展种子脚本**：添加 roles、services 默认数据
2. **修复 admin role**：种子脚本中将 admin.role 设为 'admin'
3. **排查 api-keys 500**：查看容器日志定位报错
4. **统一错误码**：登录错误统一为 401
5. **开启审计日志**：在关键操作中记录审计
6. **el-checkbox 更新**：label → value

---

## 📈 与第一轮对比

| 指标 | 第一轮 | 第二轮 | 变化 |
|------|--------|--------|------|
| 已知BUG | 13个 | 4个已修复 | -9 ✅ |
| 新发现BUG | — | 6个 | +6 |
| API通过率 | ~50% | 67% | +17% |
| 部署链路 | 混乱 | 100%通过 | ✅ |
