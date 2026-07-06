<p align="center">
  <img src="assets/logo.svg" alt="超导智联 Logo" width="120">
</p>

<h1 align="center">超导智联</h1>
<p align="center"><strong>AI 智能运维与模型调度平台</strong></p>

<p align="center">
  <a href="https://www.cdzl.cloud" target="_blank">
    <img src="https://img.shields.io/badge/🌐_官网-www.cdzl.cloud-6366F1?style=for-the-badge" alt="官网">
  </a>
  <img src="https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Vue.js-3-4FC08D?style=for-the-badge&logo=vue.js&logoColor=white" alt="Vue 3">
  <img src="https://img.shields.io/badge/NestJS-10-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS">
  <img src="https://img.shields.io/badge/PostgreSQL-15-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker">
</p>

<p align="center">
  <img src="assets/homepage.png" alt="超导智联首页" width="90%" style="border-radius: 12px;">
</p>

---

## 项目简介

**超导智联** 是一个面向企业级 AI 运维场景的统一管理平台，提供 WebSSH 终端、AI 模型调度、服务器监控、用户权限与审计等核心能力。平台采用深色磨砂玻璃风格设计，以「星辰宇宙」为首页交互理念，为运维人员与开发者打造一体化的智能运维体验。

> **核心价值**：将服务器终端、AI 模型、监控告警、运维审计统一到一个入口，降低多系统切换成本，提升 AI 运维效率。

## 核心功能

| 模块 | 功能说明 |
|------|---------|
| **🖥️ WebSSH 终端** | 基于 WebSocket 的 SSH 网关，支持多窗口终端、SFTP 文件管理、密钥托管与分屏操作。 |
| **🤖 AI 模型管理** | 多模型接入、渠道管理、API 令牌、RPM/TPM 限流、智能路由（Auto / 加权随机 / 最低延迟等）。 |
| **📊 服务器监控** | 实时采集 CPU、内存、磁盘、网络、Docker 容器状态，支持趋势图与阈值告警。 |
| **🔐 用户与权限** | JWT 认证（24h 访问 + 30d 刷新）、角色权限、登录限流、Token 黑名单。 |
| **📝 操作审计** | 全量操作日志记录，支持多维度查询与追溯。 |
| **🌌 星辰宇宙** | 沉浸式首页：银河带、星云、流星彗星、7000+ 恒星动态交互效果。 |
| **🔗 OpenAI 兼容 API** | 提供 `/v1/chat/completions` 与 `/v1/models` 兼容接口，支持第三方客户端直接接入。 |

## 系统架构

```
                                    ┌─────────────────┐
                                    │   用户浏览器     │
                                    └────────┬────────┘
                                             │ HTTPS
                                             ▼
                              ┌──────────────────────────┐
                              │   云服务器 Nginx (443)    │
                              │   www.cdzl.cloud          │
                              └───────────┬──────────────┘
                                          │
            ┌──────────────┬──────────────┼──────────────┬──────────────┐
            │              │              │              │              │
            ▼              ▼              ▼              ▼              ▼
       ┌────────┐   ┌──────────┐  ┌──────────┐  ┌────────┐  ┌──────────┐
       │ /api/* │   │ /api/v1/ │  │   /v1/*  │  │ /ws/ssh│  │/metrics-*│
       │backend │   │  models  │  │ OpenAI   │  │        │  │          │
       └────┬───┘   └────┬─────┘  └────┬─────┘  └───┬────┘  └────┬─────┘
            │            │             │            │            │
            ▼            ▼             ▼            ▼            ▼
      ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐
      │cdzl-     │ │cdzl-     │ │cdzl-     │ │cdzl-     │ │cdzl-     │
      │backend   │ │models    │ │models    │ │metrics   │ │metrics   │
      │:18002    │ │:18003    │ │:18003    │ │:18004    │ │:18004    │
      └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘
            │            │             │            │            │
            └────────────┴─────────────┴────────────┴────────────┘
                                    │
                                    ▼
                         ┌─────────────────────┐
                         │ PostgreSQL 15       │
                         │ superlink 数据库    │
                         │ (NAS 192.168.31.168)│
                         └─────────────────────┘
```

## 技术栈

| 层级 | 技术选型 |
|------|---------|
| **前端** | Vue 3 + TypeScript + Element Plus + Vite + Pinia |
| **主后端** | NestJS + TypeORM + PostgreSQL + JWT |
| **模型服务** | NestJS + TypeORM + PostgreSQL |
| **监控服务** | FastAPI + psycopg2 + paramiko + WebSocket |
| **数据存储** | PostgreSQL 15、Qdrant（向量检索） |
| **部署** | Docker + Docker Compose + Nginx |

## 快速开始

### 环境要求

- Docker 24+ 与 Docker Compose V2
- PostgreSQL 15+（建议独立部署或 NAS 提供）
- Git

### 克隆项目

```bash
git clone https://github.com/SamsonVacity/chaodao-zhilian.git
cd chaodao-zhilian
```

### 部署服务

```bash
# 一键构建并启动全部服务
bash deploy.sh all

# 单独构建
bash deploy.sh frontend
bash deploy.sh backend
bash deploy.sh models
bash deploy.sh metrics

# 验证运行状态
bash deploy.sh verify

# 推送镜像到云端
bash deploy.sh push
```

### 服务端口

| 服务 | 端口 | 说明 |
|------|------|------|
| 前端（Nginx） | 18000 | 静态资源与反向代理入口 |
| 主后端 | 18002 | NestJS 业务 API |
| 模型服务 | 18003 | AI 模型调度与 OpenAI 兼容 API |
| 监控服务 | 18004 | SSH 网关与监控指标采集 |

## 项目结构

```
chaodao-zhilian/
├── assets/                 # 项目静态资源（Logo、截图等）
├── cdzl-frontend/          # Vue 3 前端工程
├── cdzl-backend/           # NestJS 主后端
├── cdzl-models/            # AI 模型调度服务（NestJS）
├── cdzl-metrics/           # 监控与 SSH 服务（FastAPI）
├── nginx.conf              # 反向代理配置参考
├── docker-compose.yml      # 容器编排
├── deploy.sh               # 一键部署脚本
└── README.md               # 项目说明
```

## 配置说明

核心配置通过各模块的 `.env` 文件管理，典型配置项包括：

| 配置项 | 说明 | 示例 |
|--------|------|------|
| `DATABASE_URL` | PostgreSQL 连接串 | `postgresql://user:pass@host:5433/superlink` |
| `JWT_SECRET` | JWT 签名密钥 | 随机强密码 |
| `MODELS_API_PORT` | 模型服务端口 | `18003` |
| `DEFAULT_MODELS` | 默认可用模型列表 | `step-3.7-flash, ...` |
| `OPENAI_COMPAT_PREFIX` | 兼容接口前缀 | `/v1` |

> 详细配置请参考各模块内的 `README.md` 或 `.env.example` 文件。

## 安全说明

- 所有接口默认使用 JWT 认证，访问令牌 24 小时过期、刷新令牌 30 天过期。
- API 令牌（Token）支持 RPM/TPM 限流、模型白名单、IP 白名单与过期时间控制。
- WebSSH 网关支持密钥托管与权限隔离，建议生产环境使用非 root 账号。
- 生产部署请修改默认密码、JWT 密钥、数据库凭据，并启用 HTTPS。

## 更新日志

### v3.0.1 (2026-06-16)
- 移动端响应式适配补全
- 模型渠道 Provider 改为 Base URL 配置
- 注册流程邮箱改为选填
- SFTP 工具栏增加下载按钮
- 修复首页按钮层级、视图切换、数据库缺失表等问题

### v3.0.0 (2026-06-15)
- 全服务统一使用 PostgreSQL superlink 数据库
- CORS 收紧与 Docker healthcheck 安全加固
- 模型管理：自定义模型、渠道健康历史、令牌 RPM/TPM 限流
- 首页视觉升级：流星彗星、星辰脉冲、鼠标视差

### v2.0.0 (2026-06-12)
- WebSSH 终端管理：SSH 网关、SFTP、分屏
- AI 模型管理服务上线
- 服务器监控能力升级

## 贡献者

| 角色 | 成员 | 负责领域 |
|------|------|---------|
| 项目负责人 | **Samson** | 整体架构与运维 |
| 后端架构 | **铸锋 (backbase)** | 后端服务与数据库设计 |
| 前端开发 | **琢玉 (productix)** | 前端界面与交互体验 |
| 项目调度 | **秘苏 (main)** | 项目协调与功能规划 |

## 支持与反馈

- 官网：[www.cdzl.cloud](https://www.cdzl.cloud)
- 问题反馈：请通过项目内部 issue 或联系项目负责人

---

<p align="center">
  <strong>超导智联 © 2026 · 让 AI 运维更智能</strong>
</p>
