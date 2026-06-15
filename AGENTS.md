# 超导智联 — MiMo Code 项目规范

> 适用：MiMo Code (mimo) 开发 agent

---

## 项目概览

超导智联是一个全栈 SaaS 平台，包含用户管理、AI 创作（云织梦）、星辰等功能模块。

```
GitHub: https://github.com/SamsonVacity/chaodao-zhilian.git
本地路径: ~/Project Development/超导智联/
```

## 技术栈

| 层 | 技术 |
|---|------|
| **前端** | Vue 3 + Vite + TypeScript + Element Plus |
| **后端** | NestJS + TypeORM + PostgreSQL |
| **AI 网关** | cdzl-models（OpenAI 兼容代理层） |
| **监控** | cdzl-metrics（FastAPI + SSH/SFTP） |
| **部署** | Docker Compose + Nginx |
| **数据库** | PostgreSQL (192.168.31.168:5433) |

## 目录结构

```
超导智联/
├── cdzl-frontend/          # 前端（Vue 3 + Vite，端口 18000）
├── cdzl-backend/           # 主后端（NestJS，端口 18002）
├── cdzl-models/            # AI 代理网关（NestJS，端口 18003）
├── cdzl-metrics/           # 监控/SSH 网关（FastAPI，端口 18004）
├── deploy.sh               # 部署脚本
├── docker-compose.yml      # Docker 编排
└── nginx.conf              # Nginx 配置
```

## 开发规范

### Git 分支

| Agent | 分支 | 职责 |
|-------|------|------|
| MiMo Code | `dev/mimo-main` | AI 辅助开发 |
| 铸锋 | `dev/backbase-main` | 后端开发 |
| 琢玉 | `dev/productix-main` | 前端开发 |
| 秘苏 | `dev/misu-bugfix` | Bug 修复 |

**铁律：** 禁止直接在 master 上开发！

### 代码规范

- TypeScript 严格模式
- 组件命名：PascalCase（如 `UserCard.vue`）
- API 路由：`/api/v1/...`
- 数据库表名：snake_case（如 `user_tokens`）
- 提交信息：`<type>: <description>`（feat/fix/refactor/docs）

### 常用命令

```bash
# 前端开发
cd cdzl-frontend && npm run dev    # 端口 18000

# 后端开发
cd cdzl-backend && npm run start:dev  # 端口 18002

# 部署
bash deploy.sh all        # 全量部署
bash deploy.sh frontend   # 只部署前端
bash deploy.sh backend    # 只部署后端
```

### 部署端口

| 服务 | 端口 |
|------|------|
| 前端 | 18000 |
| 主后端 | 18002 |
| AI 网关 | 18003 |
| 监控服务 | 18004 |
| PostgreSQL | 192.168.31.168:5433 |

## 注意事项

1. **不要运行 `npm run dev` / `npm start`** — 这些会阻塞，Agent 只做 build/push
2. **改代码前先全局排查** — grep 全项目确认影响范围
3. **JWT Secret / 数据库密码等敏感信息** — 见 `.env` 文件，不要硬编码
4. **测试账号** — 见 `.env` 文件
