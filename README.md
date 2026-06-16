# 超导智联

<p align="center">
  <img src="cdzl-frontend/public/favicon.ico" alt="超导智联 Logo" width="100">
</p>

<p align="center">
  <strong>AI 智能运维平台 — 终端管理 · 模型调度 · 服务器监控</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22+-green?logo=node.js" alt="Node.js">
  <img src="https://img.shields.io/badge/Vue-3-blue?logo=vue.js" alt="Vue 3">
  <img src="https://img.shields.io/badge/NestJS-10-red?logo=nestjs" alt="NestJS">
  <img src="https://img.shields.io/badge/PostgreSQL-15-blue?logo=postgresql" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Docker-ready-blue?logo=docker" alt="Docker">
  <img src="https://img.shields.io/badge/License-Private-red" alt="License">
</p>

---

## 简介

超导智联是一个面向 AI 运维场景的智能管理平台，整合了 WebSSH 终端管理、AI 模型调度、服务器监控等功能，提供深色磨砂玻璃风格的现代化管理界面。

## 核心功能

| 功能模块 | 说明 |
|---------|------|
| **WebSSH 终端** | WebSocket SSH 网关，支持 SFTP 文件管理、分屏终端、密钥管理 |
| **AI 模型管理** | 自定义模型 CRUD、渠道管理、令牌 RPM/TPM 限流、数据看板 |
| **服务器监控** | Docker 容器状态、系统指标、趋势图、阈值告警 |
| **用户管理** | 登录限流、密码校验、Token 黑名单、角色权限 |
| **操作审计** | 全量操作日志记录与查询 |
| **星辰宇宙** | 首页银河带 + 星云 + 流星彗星 + 7000 颗恒星视觉效果 |

## 架构

```
用户 → cdzl.cloud (云服务器 nginx:443)
         → 本机 nginx:18000
              → /api/*           → cdzl-backend:18002
              → /api/v1/models/* → cdzl-models:18003
              → /ws/ssh          → cdzl-metrics:18004
              → /metrics-api/*   → cdzl-metrics:18004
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

## 快速开始

### 环境要求

- Docker & Docker Compose V2
- PostgreSQL 15+（NAS 192.168.31.168:5433）

### 部署

```bash
git clone git@github.com:SamsonVacity/chaodao-zhilian.git
cd 超导智联
bash deploy.sh all
```

### 常用命令

```bash
bash deploy.sh frontend   # 构建前端
bash deploy.sh backend    # 构建后端
bash deploy.sh models     # 构建模型服务
bash deploy.sh all        # 构建全部
bash deploy.sh verify     # 验证状态
bash deploy.sh push       # 推送镜像到云端
```

### 端口

| 服务 | 端口 | 说明 |
|------|------|------|
| 前端 | 18000 | Nginx 反向代理 |
| 后端 | 18002 | NestJS API |
| 模型服务 | 18003 | AI 模型管理 |
| 监控服务 | 18004 | SSH 终端 + 指标采集 |

## 项目结构

```
超导智联/
├── cdzl-frontend/       # Vue 3 前端
├── cdzl-backend/        # NestJS 主后端
├── cdzl-models/         # AI 模型管理服务
├── cdzl-metrics/        # 监控/SSH 服务（FastAPI）
├── docs/                # 文档
├── nginx.conf           # 反向代理配置
├── docker-compose.yml   # 容器编排
└── deploy.sh            # 一键部署脚本
```

## 更新日志

### v3.0.1 (2026-06-16)
- ✨ **移动端适配** — 补全缺失页面响应式样式
- 🔧 **模型表单改造** — provider 改为 baseUrl（Base URL 输入框）
- 📝 **注册优化** — 邮箱改为选填
- 📥 **SFTP** — 工具栏增加下载按钮
- 🐛 **修复** — 首页按钮层级、视图切换按钮位置、数据库缺失表

### v3.0.0 (2026-06-15)
- 🗄️ **数据库统一** — 所有服务共用 PostgreSQL（superlink 数据库）
- 🔐 **安全加固** — CORS 收紧、Docker healthcheck
- 🤖 **模型管理** — 自定义模型、渠道健康历史、令牌 RPM/TPM 限流
- 🌠 **首页视觉** — 流星彗星、星辰脉冲、鼠标视差

### v2.0.0 (2026-06-12)
- 🚀 WebSSH 终端管理（SSH 网关、SFTP、分屏）
- 🤖 AI 模型管理服务
- 📊 服务器监控升级

## 贡献者

- **Samson** — 项目负责人
- **铸锋 (backbase)** — 后端架构
- **琢玉 (productix)** — 前端开发
- **秘苏 (main)** — 项目调度

---

<p align="center">
  <strong>超导智联 © 2026</strong>
</p>
