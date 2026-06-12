# 超导智联

<p align="center">
  <img src="cdzl-frontend/public/favicon.ico" alt="超导智联 Logo" width="120">
</p>

<p align="center">
  <strong>智能超导服务平台 — 终端管理 · 模型调度 · 服务器监控 · 一站式 AI 运维</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-18+-green?logo=node.js" alt="Node.js">
  <img src="https://img.shields.io/badge/Vue-3-blue?logo=vue.js" alt="Vue 3">
  <img src="https://img.shields.io/badge/NestJS-10-red?logo=nestjs" alt="NestJS">
  <img src="https://img.shields.io/badge/PostgreSQL-15-blue?logo=postgresql" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Docker-ready-blue?logo=docker" alt="Docker">
  <img src="https://img.shields.io/badge/License-Private-red" alt="License">
</p>

---

## 🌟 项目简介

超导智联是一个面向 AI 运维场景的智能管理平台，整合了 WebSSH 终端管理、AI 模型调度、服务器监控、操作审计等功能，提供深色磨砂玻璃风格的现代化管理界面。

### 核心能力

- 🔐 **WebSSH 终端管理** — WebSocket SSH 网关，支持 SFTP 文件管理、分屏终端、密钥管理
- 🤖 **AI 模型管理** — 模型调度、渠道管理、令牌管理、数据看板、使用日志
- 📊 **服务器监控** — Docker 容器状态、系统指标、sparkline 趋势图、阈值告警
- 📋 **操作审计** — 全量操作日志记录与查询
- 👥 **用户管理** — 登录限流、密码校验、Token 黑名单、角色权限
- ✨ **星辰宇宙** — 首页真实宇宙星空视觉效果（银河带 + 星云 + 7000 颗多色恒星）

---

## 🏗️ 架构概览

```
超导智联
├── cdzl-frontend/          # Vue 3 前端（端口 18000）
├── cdzl-backend/           # NestJS 主后端（端口 18002）
├── cdzl-models/            # AI 模型管理服务（端口 18003）
├── cdzl-metrics/           # 服务器仪表盘服务（端口 18004）
├── nginx.conf              # 反向代理配置
├── docker-compose.yml      # 容器编排
└── deploy.sh               # 一键部署脚本
```

### 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Vue 3 + TypeScript + Element Plus + Vite |
| 后端 | NestJS + TypeORM + PostgreSQL |
| 模型服务 | Node.js + SQLite (better-sqlite3) |
| 仪表盘 | NestJS + WebSocket |
| 部署 | Docker + Nginx + systemd |
| 认证 | JWT（24h 过期 + 30d 刷新） |

---

## 🚀 快速开始

### 环境要求

- Docker & Docker Compose V2
- PostgreSQL（推荐 15+）
- Node.js 18+（本地开发时）

### 一键部署

```bash
# 克隆项目
git clone git@github.com:SamsonVacity/chaodao-zhilian.git
cd 超导智联

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入数据库密码等配置

# 部署所有服务
bash deploy.sh all
```

### 部署命令

```bash
bash deploy.sh frontend   # 仅构建前端
bash deploy.sh backend    # 仅构建后端
bash deploy.sh metrics    # 仅构建仪表盘
bash deploy.sh all        # 构建全部服务
bash deploy.sh verify     # 验证部署状态
bash deploy.sh push       # 推送代码到 GitHub
```

### 端口映射

| 服务 | 端口 | 说明 |
|------|------|------|
| 前端 | 18000 | Nginx 反向代理 |
| 主后端 | 18002 | NestJS API |
| 模型服务 | 18003 | AI 模型管理 |
| 仪表盘 | 18004 | 服务器监控 |

---

## 📁 项目结构

```
超导智联/
├── cdzl-frontend/
│   └── src/
│       ├── views/
│       │   ├── HomeView.vue              # 首页（星辰宇宙）
│       │   └── admin/                    # 管理后台
│       │       ├── AdminDashboard.vue    # 管理仪表盘
│       │       ├── AdminUserList.vue     # 用户管理
│       │       ├── AuditLog.vue          # 操作审计
│       │       ├── RoleManagement.vue    # 角色管理
│       │       ├── ServiceManagement.vue # 服务管理
│       │       ├── ServerDashboard.vue   # 服务器监控
│       │       ├── terminal/             # WebSSH 终端
│       │       ├── keys/                 # 密钥管理
│       │       └── models/               # AI 模型管理
│       │           ├── Dashboard.vue     # 模型看板
│       │           ├── Channels.vue      # 渠道管理
│       │           ├── Tokens.vue        # 令牌管理
│       │           └── ModelList.vue     # 模型列表
│       └── ...
├── cdzl-backend/
│   └── src/
│       ├── auth/                         # 认证模块
│       ├── users/                        # 用户管理
│       ├── roles/                        # 角色管理
│       ├── services/                     # 服务管理
│       ├── terminal/                     # WebSSH 终端
│       ├── keys/                         # 密钥管理
│       ├── servers/                      # 服务器监控
│       └── audit/                        # 操作审计
├── cdzl-models/                          # AI 模型管理服务
├── cdzl-metrics/                         # 仪表盘服务
├── docker-compose.yml
├── deploy.sh
└── nginx.conf
```

---

## 🔧 开发指南

### 本地开发

```bash
# 启动前端开发服务器
cd cdzl-frontend && npm install && npm run dev

# 启动后端开发服务器
cd cdzl-backend && npm install && npm run start:dev

# 启动模型服务
cd cdzl-models && npm install && npm run start:dev
```

### 构建生产版本

```bash
# 前端构建
cd cdzl-frontend && npm run build

# 后端构建
cd cdzl-backend && npm run build

# Docker 构建
docker-compose build
```

---

## 🐛 已知问题

- WebSocket 终端在高延迟网络下可能需要重连
- 模型服务 SQLite 在并发写入时偶尔报错
- 首页 3D 视图已移除，改用 2D Canvas 星辰效果

---

## 📝 更新日志

### v2.0.0 (2026-06-12)
- 🚀 WebSSH 终端管理（SSH 网关、SFTP、分屏、审计）
- 🤖 AI 模型管理服务（cdzl-models）
- 📊 服务器监控升级（Docker stats、sparkline、阈值告警）
- 🎨 深色磨砂玻璃 UI 统一
- ♻️ 端口统一 18000 系列 + 架构精简

### v1.1.0 (2026-06-07)
- ✨ 首页星辰宇宙视觉升级
- 📋 操作审计系统
- 👥 用户管理增强（限流、密码校验、Token 黑名单）

### v1.0.2 (2026-06-04)
- 🐛 修复多个 UI 问题
- 🎨 管理后台界面优化

---

## 🤝 贡献者

- **Samson** — 项目负责人
- **铸锋 (backbase)** — 后端架构
- **琢玉 (productix)** — 前端开发
- **秘苏 (main)** — 项目调度

---

## 📄 许可证

本项目为私有项目，未经授权不得使用或分发。

---

<p align="center">
  <strong>超导智联 © 2026</strong>
</p>
