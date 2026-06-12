# 超导智联 v2 需求清单

> 执行者：MiMo Code
> 创建时间：2026-06-12
> 分支：dev/mimo-main（新建，开发完合到 dev/misu-bugfix）

---

## ⚠️ 开发铁律

1. **禁止直接在 master 上开发！** 新建 `dev/mimo-main` 分支
2. 每完成一个需求，commit 一次，commit message 格式：`feat/fix: 需求编号+简述`
3. 不要运行 `npm run dev` / `npm start`，只做代码修改 + build 验证
4. 改代码前先 grep 全项目确认影响范围

---

## 需求清单

### 需求 #1：管理后台 UI 统一

**目标：** 管理后台 6 个页面风格对齐 AI 模型管理（Tab 切换 + 卡片化布局）

**参考：** `src/views/admin/ModelsView.vue` 的 Tab 布局风格

需要重构的页面：
- `src/views/settings/UserListView.vue` → Tab 布局（用户列表 / 角色分布 / 操作日志）
- `src/views/admin/RoleManagement.vue` → 卡片化 + 权限矩阵表格
- `src/views/admin/ServiceManagement.vue` → Tab 布局（服务列表 / 健康状态 / 配置）
- `src/views/admin/AuditLog.vue` → Tab 布局（审计日志 / 统计看板）
- `src/views/admin/terminal/TerminalView.vue` → Tab 布局（终端连接 / 主机管理）
- `src/views/admin/terminal/KeyManager.vue` → Tab 布局（密钥列表 / 使用统计）

**要求：**
- 统一使用 `el-tabs` + `el-tab-pane` 切换
- 页面顶部统一：标题 + 副标题 + 刷新按钮
- 卡片化布局，圆角 + 毛玻璃效果
- 空状态 / 加载状态统一处理

---

### 需求 #2：去掉前端 3D 页面

删除以下文件/目录：
- `src/views/star/` 整个目录
- `src/components/starfield/` 整个目录
- `src/three-shims.d.ts`
- 路由中 `/star` 相关路由

修改：
- `src/views/HomeView.vue` — 移除 StarfieldUniverse 组件引用
- `src/views/home/HomeContent.vue` — 如果引用了 3D 组件也要移除
- 替换为静态深空背景（CSS 渐变）

---

### 需求 #3：服务器监控去掉波形图

**文件：** `src/components/dashboard/ServerDashboard.vue`

改动：
- `MetricBar` 组件去掉 `history` prop 和波形图 SVG 渲染
- 只保留：百分比进度条 + 数值文字显示
- 简化组件，减少 DOM 节点和渲染开销

---

### 需求 #4：云服务器增加运行服务展示

**文件：** `src/components/dashboard/ServerDashboard.vue`

在云服务器卡片中新增「运行服务」区域：
- 展示 Docker 容器列表
- 每个容器显示：名称 + 运行状态（running/stopped）
- 复用现有的 `ServiceList` 组件
- 同本地服务器 Docker 展示风格一致

---

### 需求 #5：本地服务器 Docker 改显示内存占用

**文件：** `src/components/dashboard/ServerDashboard.vue` 中的 ServiceList

改动：
- Docker 容器列表：**端口列 → 内存占用列**
- 显示格式：`123.4 MB` 或 `1.2 GB`
- **后端也需要改：** metrics API 返回每个容器的内存使用数据

**后端文件：** 检查 `cdzl-metrics/` 或 `cdzl-metric-cloudspost/` 中的容器信息采集逻辑
- 如果当前只采集了端口，需要增加内存采集（`docker stats --no-stream`）

---

### 需求 #6：NAS 改名 + 显示 Docker 服务

**文件：** `src/components/dashboard/ServerDashboard.vue`

改动：
1. 标题「NAS」→「NAS 服务器」
2. 新增 Docker 服务展示区域（同本地服务器风格）
3. 如果 NAS 没有 Docker 数据源，先做好 UI 占位，后端后续对接

---

### 需求 #7：服务器监控和终端管理联动

**目标：** 从服务器监控点击主机 → 跳转终端管理并自动连接

检查当前实现：
- 看 ServerDashboard 中是否有点击事件
- 看终端管理是否支持 URL 参数自动连接
- 如果没有，实现：点击主机名 → `router.push({ path: '/admin/terminal', query: { host: xxx } })`
- TerminalView 读取 query.host 自动发起连接

---

### 需求 #8：终端管理 WebSocket 连接失败修复

**排查路径：**
1. 前端 `src/views/admin/terminal/TerminalView.vue` — WebSocket 连接逻辑
2. 后端 — 检查是否有 terminal WebSocket gateway
3. 如果后端没有 terminal gateway，需要**新增**
4. 检查 WebSocket 认证、心跳、重连机制

**后端可能需要新增：**
- `cdzl-backend/src/terminal/` 模块（如果不存在）
- WebSocket gateway 处理 SSH 连接
- 依赖 `ssh2` 库

---

### 需求 #9：终端管理和密钥管理全面测试修复

**终端管理测试点：**
- [ ] WebSocket 连接成功
- [ ] 终端输入/输出正常
- [ ] 主机列表 CRUD
- [ ] SFTP 文件管理
- [ ] 多终端 Tab 切换
- [ ] 断线重连

**密钥管理测试点：**
- [ ] 密钥列表加载
- [ ] 新增密钥
- [ ] 编辑密钥
- [ ] 删除密钥
- [ ] 密钥关联主机
- [ ] 连接测试（用密钥连接主机）

---

### 需求 #10：AI 模型管理全面测试修复

**7 个子页面逐一测试：**
- [ ] 数据看板 `DashboardView.vue` — 图表渲染、数据加载
- [ ] 渠道管理 `ChannelsView.vue` — CRUD、筛选、搜索
- [ ] 令牌管理 `TokensView.vue` — CRUD、额度、状态
- [ ] 模型列表 `ModelsListView.vue` — 列表加载、搜索
- [ ] 使用日志 `UsageLogsView.vue` — 筛选、分页、导出
- [ ] 绘图日志 `DrawLogsView.vue` — 筛选、分页
- [ ] 任务日志 `TaskLogsView.vue` — 筛选、分页

---

### 需求 #11：用户管理全局控制测试

**测试点：**
- [ ] 用户列表加载、搜索、分页
- [ ] 新增用户
- [ ] 编辑用户信息
- [ ] 删除用户
- [ ] 角色分配（admin/editor/vip/user/guest）
- [ ] 权限控制验证（不同角色访问不同功能）
- [ ] Token/Session 管理
- [ ] 密码重置
- [ ] 用户状态启用/禁用

---

## 执行顺序建议

1. **先建分支** → `git checkout -b dev/mimo-main`
2. **#2 去掉 3D** → 最简单，快速出成果
3. **#3 去波形图** → 简单改动
4. **#1 UI 统一** → 工作量最大，逐个页面重构
5. **#4-6 监控优化** → 一起做
6. **#8 WebSocket 修复** → 可能需要新增后端模块
7. **#7 联动** → 依赖 #8 完成
8. **#9-11 全面测试** → 最后统一测试修复
