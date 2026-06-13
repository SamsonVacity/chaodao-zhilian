# 超导智联 — 新 Agent 接入指南

> 最后更新：2026-06-02
> 适用对象：workbuddy、deepseek 及后续新增 Agent

---

## 一、项目概览

**超导智联** 是一个全栈 SaaS 平台，包含用户管理、AI 创作（云织梦）、星辰等功能模块。

```
GitHub: https://github.com/SamsonVacity/chaodao-zhilian.git
本地路径: ~/Project Development/超导智联/
```

---

## 二、Git 配置

### 2.1 配置身份（每台设备执行一次）

```bash
git config --global user.name "Samson OpenClaw"
git config --global user.email "samson@openclaw.ai"
```

### 2.2 配置凭据

```bash
git config --global credential.helper store
# 然后 clone 时输入用户名密码，会自动保存
```

### 2.3 Clone 项目

```bash
mkdir -p ~/Project\ Development
cd ~/Project\ Development
git clone https://github.com/SamsonVacity/chaodao-zhilian.git 超导智联
cd 超导智联
```

### 2.4 切换到你的分支

```bash
# workbuddy 设备
git checkout dev/workbuddy-main

# deepseek 设备
git checkout dev/deepseek-main
```

### 2.5 分支规范（铁律）

| 规则 | 说明 |
|------|------|
| ❌ 禁止 push 到 master | 所有开发在自己的分支上 |
| ❌ 禁止多任务塞一个分支 | 一个任务一个分支 |
| ✅ 命名规范 | `dev/{agent_id}-{功能简述}` |
| ✅ 等森哥 review | push 后等 Samson 确认合并 |

---

## 三、项目架构

### 3.1 目录结构

```
超导智联/
├── backend/                  ← 主后端（端口 9000）
│   ├── src/
│   │   ├── auth/             ← 认证模块（JWT + pbkdf2 密码）
│   │   ├── users/            ← 用户管理
│   │   ├── model-api-keys/   ← AI 模型 API Key 集中管理
│   │   └── ...
│   ├── Dockerfile
│   └── package.json
│
├── admin-backend/            ← 管理后端（端口 3100）
│   ├── src/
│   │   ├── auth/             ← 管理员认证（兼容 bcrypt→pbkdf2 迁移）
│   │   ├── users/            ← 用户 CRUD（软删除）
│   │   └── ...
│   ├── Dockerfile
│   └── package.json
│
├── cloudweave-backend/       ← 云织梦后端（端口 3200）
│   ├── src/
│   │   ├── ai/               ← AI 模型适配器（MiMo/DeepSeek/OpenAI/MiniMax）
│   │   ├── agents/           ← Agent 任务调度
│   │   ├── chapters/         ← 章节管理
│   │   ├── outlines/         ← 大纲管理
│   │   ├── projects/         ← 项目管理
│   │   ├── characters/       ← 人物管理
│   │   └── model-keys-client/← 从主后端获取 API Key（5min 缓存）
│   ├── Dockerfile
│   └── package.json
│
├── frontend/                 ← 前端（端口 8080，nginx host 模式）
│   ├── src/
│   │   ├── views/
│   │   │   ├── LoginView.vue        ← 登录页（Canvas 星空动效）
│   │   │   ├── HomeView.vue         ← 首页（StarfieldUniverse）
│   │   │   ├── ProfileView.vue      ← 个人中心
│   │   │   ├── admin/               ← 管理后台页面
│   │   │   └── cloudweave/          ← 云织梦前端
│   │   │       ├── WritingWorkbench.vue    ← 创作工作台
│   │   │       ├── ProjectDashboard.vue    ← 项目仪表盘
│   │   │       ├── WorldBuilding.vue       ← 世界观管理
│   │   │       ├── AgentPanel.vue          ← Agent 面板
│   │   │       └── components/
│   │   │           ├── OutlineTree.vue     ← 大纲树
│   │   │           ├── EditorPanel.vue     ← 编辑器
│   │   │           └── AiAssistantPanel.vue← AI 助手
│   │   ├── stores/           ← Pinia 状态管理
│   │   ├── api/              ← API 请求封装
│   │   └── router/           ← Vue Router
│   └── package.json
│
├── docker-compose.yml        ← Docker 编排（所有服务）
├── nginx.conf                ← Nginx 配置（前端 + 反向代理）
├── deploy.sh                 ← 一键部署脚本
├── .env                      ← 环境变量（DB 连接等）
└── *.md                      ← 各类设计文档
```

### 3.2 服务端口 & 代理

| 服务 | 容器端口 | 宿主机端口 | Nginx 路由 |
|------|---------|-----------|-----------|
| 主后端 backend | 9000 | 9000 | `/api/` → `127.0.0.1:9000` |
| 管理后端 admin-backend | 3100 | 3100 | `/admin-api/` → `127.0.0.1:3100` |
| 云织梦 cloudweave-backend | 3200 | 3200 | `/cloudweave-api/` → `127.0.0.1:3200` |
| 前端 frontend | 8080 | 8080 | nginx host 模式，直接监听 |
| PostgreSQL | 5433 | 5433 | 直连 |
| OpenClaw WebUI | 18789 | 18789 | `/admin/ai-assistant/` → `127.0.0.1:18789` |

### 3.3 技术栈

| 层 | 技术 |
|---|------|
| 前端 | Vue 3 + TypeScript + Vite + Element Plus + ECharts + Pinia + @vueuse/core |
| 主后端 | NestJS + TypeORM + PostgreSQL + JWT（pbkdf2 密码） |
| 管理后端 | NestJS + TypeORM + PostgreSQL + JWT（兼容 bcrypt 迁移） |
| 云织梦后端 | NestJS + TypeORM + PostgreSQL + BullMQ + AI 多模型适配器 |
| AI 模型 | MiMo V2.5 Pro（默认）/ DeepSeek V4 / GPT-4o / MiniMax |
| 部署 | Docker Compose + Nginx + Tailscale |
| 包管理 | npm（各子项目独立 node_modules） |

---

## 四、数据库

| 项 | 值 |
|---|---|
| 类型 | PostgreSQL |
| 地址 | 见 `SSH_ACCESS.md`（局域网直连） |
| 数据库名 | `superlink` |
| 用户名 | `superlink` |
| 密码 | 见 `.env` 文件中的 `DB_PASSWORD` |

**表前缀规范：**
- 主后端表：无前缀（`users`, `model_api_keys` 等）
- 云织梦表：`cw_` 前缀（`cw_projects`, `cw_chapters`, `cw_outlines` 等）

---

## 五、认证体系

### 5.1 JWT 配置

| 项 | 值 |
|---|------|
| Secret | 见 `.env` 中的 `JWT_SECRET` |
| Access Token 有效期 | 24h |
| Refresh Token 有效期 | 30d（主后端）/ 7d（管理后端） |

### 5.2 密码算法

- **统一使用 pbkdf2**（`salt:hash` 格式，10000 迭代，64 字节，sha512）
- 管理后端兼容旧的 bcrypt 格式（`$2` 开头），登录时自动迁移为 pbkdf2
- 密码工具：`backend/src/auth/password-utils.ts`（主后端）/ `admin-backend/src/auth/password-utils.ts`（管理后端，内容一致）

### 5.3 测试账号

> ⚠️ 真实密码见 `SSH_ACCESS.md`（本机可读，不上传 Git）

| 用户名 | 角色 |
|--------|------|
| samson | 超级管理员 |
| admin | 管理员 |
| test | 普通用户 |

---

## 六、部署

### 6.1 仅支持 Docker 方式运行

本项目**所有服务均通过 Docker Compose 运行**，不支持裸机运行。

```bash
cd ~/Project\ Development/超导智联

# 部署全部服务
bash deploy.sh all

# 单独部署某个服务
bash deploy.sh backend       # 主后端
bash deploy.sh admin         # 管理后端
bash deploy.sh frontend      # 前端
bash deploy.sh cloudweave    # 云织梦后端

# 验证服务状态
bash deploy.sh verify
```

### 6.2 最小部署原则（2026-06-02 森哥规定）

**改了哪个服务就只重建哪个服务，不要每次 `deploy.sh all`。**

### 6.3 Docker Compose v1 注意事项

当前环境使用 docker-compose v1，存在 `ContainerConfig` bug，deploy.sh 中已用 `stop → rm → build → up` 流程绕过。

### 6.4 部署前置条件

- Docker & docker-compose 已安装
- 当前用户在 docker 组中（或用 `sg docker -c "..."` 提权）
- PostgreSQL 数据库可访问
- `.env` 文件配置正确

---

## 七、设备与网络环境

### 7.1 设备分布

| 设备 | 运行 Agent | 说明 |
|------|-----------|------|
| **Linux 服务器**（本机） | 秘苏（调度中枢）、铸锋（后端）、琢玉（前端） | 主力开发机，Docker 全量部署 |
| **Windows 电脑** | workbuddy、deepseek | 同一台设备，两个 Agent |

### 7.2 网络

所有设备在同一局域网下，可直接互通。具体 IP 和连接信息见 `SSH_ACCESS.md`（本机可读，不上传 Git）。

---

## 八、通讯方式

| Agent | 飞书 | 完成后汇报方式 |
|-------|------|---------------|
| 铸锋 / 琢玉 | ✅ 已接入 | 飞书群 @Samson |
| workbuddy / deepseek | ❌ 未接入 | 在 session 中回复完成摘要，森哥直接在设备上查看 |

**跨设备协作：** 通过秘苏（Linux 服务器）中转调度。
**连接信息：** 见 `/home/samson/Project Development/SSH_ACCESS.md`（本机可读，不上传 Git）

---

## 九、开发铁律（所有 Agent 必须遵守）

1. **没有全局排查，不准动手改代码** — 改之前先 grep 整个项目找到所有关联点
2. **最小改动** — 只改必须改的，不顺手"优化"其他东西
3. **改后验证** — 改完跑一遍相关服务，确认没破坏别的
4. **禁止直接 push 到 master** — 只在自己的功能分支上操作
5. **等森哥 review** — push 后等 Samson 确认合并才走部署
6. **项目文件不散落** — 所有代码必须在 `~/Project Development/超导智联/` 内

---

## 十、相关文档

项目根目录下有以下设计文档，开发前应阅读相关部分：

> ⚠️ **每次开发前必读 `BUG_LESSONS.md`**，记录了已发生的 bug 和教训。

| 文件 | 内容 |
|------|------|
| `CLOUDWEAVE.md` | 云织梦完整设计文档 |
| `CLOUDWEAVE_PLAN.md` | 云织梦开发计划 |
| `CLOUDWEAVE_TASKS.md` | 云织梦任务清单 |
| `DESIGN.md` | 整体设计文档 |
| `DEPLOY.md` | 部署说明 |
| `BUG_REPORT.md` | Bug 记录 |

---

*本文件由秘苏维护，如有变更请及时更新。*
