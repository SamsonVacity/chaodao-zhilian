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

- 🔐 **WebSSH 终端管理** — WebSocket SSH 网关，支持 SFTP 文件管理、分屏终端、密钥管理、右键菜单
- 🤖 **AI 模型管理** — 模型调度、渠道管理、令牌管理（含 RPM/TPM 限流）、数据看板、使用日志
- 📊 **服务器监控** — Docker 容器状态、系统指标、sparkline 趋势图、阈值告警
- 📋 **操作审计** — 全量操作日志记录与查询
- 👥 **用户管理** — 登录限流、密码校验、Token 黑名单、角色权限
- ✨ **星辰宇宙** — 首页真实宇宙星空视觉效果（银河带 + 星云 + 流星彗星 + 7000 颗多色恒星）

---

## 🏗️ 架构概览

```
用户 → cdzl.cloud (云服务器 nginx:443)
         → 本机 nginx:18000
              → /api/*        → cdzl-backend:18002
              → /api/v1/models/* → cdzl-models:18003
              → /ws/ssh       → cdzl-metrics:18004
              → /metrics-api/* → cdzl-metrics:18004
         → PostgreSQL:5433 (NAS, superlink 数据库)
```

### 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Vue 3 + TypeScript + Element Plus + Vite |
| 后端 | NestJS + TypeORM + PostgreSQL |
| 模型服务 | NestJS + TypeORM + PostgreSQL |
| 监控服务 | FastAPI + psycopg2 + paramiko |
| 部署 | Docker + Nginx |
| 认证 | JWT（24h 过期 + 30d 刷新） |
| 数据库 | PostgreSQL（统一 superlink 数据库，24 张表） |

---

## 🚀 快速开始

### 环境要求

- Docker & Docker Compose V2
- PostgreSQL（15+，部署在 NAS 192.168.31.168:5433）

### 一键部署

```bash
# 克隆项目
git clone git@github.com:SamsonVacity/chaodao-zhilian.git
cd 超导智联

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入数据库密码、JWT 密钥等配置

# 部署所有服务
bash deploy.sh all
```

### 部署命令

```bash
bash deploy.sh frontend   # 仅构建前端
bash deploy.sh backend    # 仅构建后端
bash deploy.sh models     # 仅构建模型服务
bash deploy.sh metrics    # 仅构建监控服务
bash deploy.sh all        # 构建全部服务
bash deploy.sh verify     # 验证部署状态
```

### 端口映射

| 服务 | 端口 | 说明 |
|------|------|------|
| 前端 | 18000 | Nginx 反向代理 |
| 主后端 | 18002 | NestJS API |
| 模型服务 | 18003 | AI 模型管理 |
| 监控服务 | 18004 | SSH 终端 + 指标采集 |

---

## 📁 项目结构

```
超导智联/
├── cdzl-frontend/          # Vue 3 前端
│   └── src/views/admin/
│       ├── terminal/       # WebSSH 终端
│       ├── models/         # AI 模型管理
│       └── ...
├── cdzl-backend/           # NestJS 主后端
├── cdzl-models/            # AI 模型管理服务
├── cdzl-metrics/           # 监控/SSH 服务（FastAPI）
├── docs/                   # 文档
├── nginx.conf              # 反向代理配置
├── docker-compose.yml      # 容器编排
└── deploy.sh               # 一键部署脚本
```

---

## 📝 更新日志

### v3.0.0 (2026-06-15)
- 🗄️ **数据库统一** — 所有服务共用 PostgreSQL（superlink 数据库），移除 SQLite
- 🔐 **安全加固** — deploy.sh 密码改环境变量、CORS 收紧、Docker healthcheck
- 🤖 **模型管理增强** — 自定义模型、渠道健康历史、令牌 RPM/TPM 限流
- 🖥️ **终端优化** — 右键菜单、复制粘贴确认、延迟加载优化
- 🌠 **首页视觉** — 流星彗星、星辰脉冲、鼠标视差效果
- 📋 **文档完善** — .env.example 模板、数据库操作指南、整改计划
- 🐛 **修复** — JWT_SECRET 不一致、Fernet 密钥持久化、WebSocket 认证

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
