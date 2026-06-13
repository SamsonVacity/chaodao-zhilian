# 超导智联 全量代码审查报告

**审查时间:** 2026-06-05 08:00  
**审查范围:** 全部 5 个子项目 + 部署配置  
**审查人:** 铸锋（技术总监）

---

## 📊 总览

| 模块 | 构建状态 | 问题数 |
|------|---------|--------|
| cdzl-backend | ✅ 通过 | 2 |
| cdzl-admin-backend | ✅ 通过 | 1 |
| cdzl-cloudweave-backend | ❌ 17 个 TS 错误 | 8 |
| cdzl-frontend | ✅ 通过 | 1 |
| cdzl-cloudweave-frontend | ✅ 通过 | 2 |
| deploy.sh | — | 3 |
| docker-compose.yml | — | 1 |
| dev.sh | — | 2 |

---

## 🔴 P0 — 必须修复（阻塞部署/功能不可用）

### 1. cdzl-cloudweave-backend: 17 个 TypeScript 编译错误，无法构建

**影响:** 云织梦后端无法通过 `npm run build`，Docker 部署必定失败。

**错误清单:**

#### 1.1 pipeline.service.ts — Logger 重复导入
```
src/pipeline/pipeline.service.ts:1 — import { ..., Logger } from '@nestjs/common';
src/pipeline/pipeline.service.ts:8 — import { Logger } from '@nestjs/common';
```
**修复:** 删除第 8 行重复的 `import { Logger }`。

#### 1.2 pipeline.controller.ts — @CurrentUser 装饰器未定义
```
src/pipeline/pipeline.controller.ts:103 — @CurrentUser('id') userId: string,
```
`CurrentUser` 既未 import 也未在项目中定义。
**修复:** 在 `common/decorators/` 中创建 `current-user.decorator.ts`，或使用 `@Req() req` 替代。

#### 1.3 chapters.service.ts — status 类型不匹配
```
src/chapters/chapters.service.ts:93 — chapter.status = data.status;  // string ≠ ChapterStatus
src/chapters/chapters.service.ts:271 — chapter.status = 'ai_generated';  // 字面量 ≠ ChapterStatus
```
**修复:** 使用 `ChapterStatus.AI_GENERATED` 枚举值，`data.status` 参数类型改为 `ChapterStatus`。

#### 1.4 ai-analyze.service.ts — orderIndex 字段不存在
```
src/common/ai-analyze.service.ts:30 — order: { orderIndex: 'ASC' }  // Chapter 无 orderIndex
src/common/ai-analyze.service.ts:36 — c.orderIndex  // 不存在
```
Chapter 实体使用 `chapterNumber` 和 `sortOrder`，没有 `orderIndex`。
**修复:** 改为 `order: { chapterNumber: 'ASC' }`，引用改为 `c.chapterNumber`。

#### 1.5 ai-analyze.service.ts / quick-start.service.ts — aiService.generate() 签名不匹配
调用方: `this.aiService.generate({ model: 'deepseek', prompt, maxTokens: 1200 })` — 1 个参数  
实际签名: `generate(model: string, req: AiRequest)` — 2 个参数
**修复:** 改为 `this.aiService.generate('deepseek', { prompt, maxTokens: 1200 })`。

#### 1.6 quick-start.service.ts — 错误的导入路径
```
src/common/quick-start.service.ts:9 — import { ChapterStatus } from '../../../common/chapter-status';
```
从 `src/common/` 往上三层是错误的。实际文件在 `src/common/chapter-status.ts`。
**修复:** 改为 `import { ChapterStatus } from './chapter-status';`

#### 1.7 quick-start.service.ts — Entity 字段不匹配
`outlineRepo.create({ projectId, items: outlineItems })` — Outline 实体无 `items` 字段  
`chapterRepo.create({ projectId, orderIndex, ... })` — Chapter 实体无 `orderIndex` 字段  
**修复:** 对照实体定义修正字段名。

#### 1.8 export.service.ts — Map 泛型类型错误
```
this.strategies = new Map([
  [TxtExporter.prototype.format, new TxtExporter()],
  [EpubExporter.prototype.format, new EpubExporter()],
  [PdfExporter.prototype.format, new PdfExporter()],
]);
```
Map 推断为 `Map<string, TxtExporter>`，但实际混入了 EpubExporter 和 PdfExporter。
**修复:** 显式声明 `Map<string, ExportStrategy>`。

---

### 2. dev.sh — 目录路径全部错误，本地开发无法启动

```bash
start_backend "backend" 9000 "backend" ...          # 实际目录: cdzl-backend
start_backend "admin-backend" 3100 "admin-backend" ...  # 实际目录: cdzl-admin-backend
start_backend "cloudweave-backend" 3200 "cloudweave-backend" ...  # 实际目录: cdzl-cloudweave-backend
```

`start_backend` 函数执行 `cd "$PROJECT_DIR/$dir"`，但 `backend`、`admin-backend`、`cloudweave-backend` 目录均不存在。
**影响:** `bash dev.sh` 一键启动全部失败。  
**修复:** 改为 `cdzl-backend`、`cdzl-admin-backend`、`cdzl-cloudweave-backend`。

---

### 3. deploy.sh — 容器名不匹配，部署脚本无法正确重启服务

| deploy.sh docker stop | docker-compose container_name | 匹配? |
|---|---|---|
| `backend` | `cdzl-backend` | ❌ |
| `admin-backend` | `cdzl-admin` | ❌ |
| `frontend` | `cdzl-frontend` | ❌ |
| `cloudweave-backend` | `cdzl-cloudweave-backend` | ❌ |
| `cdzl-cloudweave-frontend` | `cdzl-cloudweave-frontend` | ✅ |

**影响:** `docker stop` / `docker rm` 命令全部静默失败（`|| true` 吞掉错误），后续 `docker-compose up -d` 会创建新容器但旧容器残留。  
**修复:** 统一使用 docker-compose service 名（`docker-compose stop backend`）或使用正确的 container_name。

---

## 🟡 P1 — 应该修复（影响开发效率或存在隐患）

### 4. cdzl-backend Dockerfile — EXPOSE 端口错误

```dockerfile
EXPOSE 3000  # 应为 9000
CMD ["node", "dist/main"]  # main.ts 默认端口 3000，但 .env 设为 9000
```
代码中 `configService.get<number>('APP_PORT', 3000)` 默认 3000，`.env` 设为 9000。
Dockerfile EXPOSE 3000 与实际运行端口 9000 不一致。
**修复:** 改为 `EXPOSE 9000`。

### 5. cdzl-cloudweave-frontend — vite.config.ts 缺少 dev proxy

```ts
// cdzl-frontend 有 proxy 配置:
proxy: { '/admin-api': ..., '/api': ..., '/socket.io': ... }

// cdzl-cloudweave-frontend 完全没有 proxy:
server: { host: '0.0.0.0', port: 8081 }
```
**影响:** 本地开发时 `/cloudweave-api/` 和 `/admin-api/` 请求全部 404。  
**修复:** 添加 proxy 配置:
```ts
proxy: {
  '/cloudweave-api': { target: 'http://localhost:3200', changeOrigin: true, rewrite: p => p.replace(/^\/cloudweave-api/, '') },
  '/admin-api': { target: 'http://localhost:3100', changeOrigin: true, rewrite: p => p.replace(/^\/admin-api/, '') },
}
```

### 6. NestJS 版本不一致

| 模块 | NestJS 版本 |
|------|------------|
| cdzl-backend | 10.4.x |
| cdzl-admin-backend | 11.x |
| cdzl-cloudweave-backend | 11.x |

主后端用 v10，管理后端和云织梦用 v11。虽然目前不影响运行，但：
- API 行为可能有细微差异
- 依赖树复杂度增加
- 升级时容易遗漏
**建议:** 统一到同一主版本。

### 7. Entity 重复定义（云织梦后端）

`src/projects/entities/` 和 `src/chapters/entities/`、`src/outlines/entities/` 等目录存在同名实体：
- `projects/entities/chapter.entity.ts` — `status: string`，无 ChapterStatus 枚举
- `chapters/entities/chapter.entity.ts` — `status: ChapterStatus`，使用枚举

两个版本的字段定义不一致。`projects/entities/` 下的可能是旧版残留。
**风险:** 如果有模块引用了旧版实体，运行时行为与编译时不一致。  
**建议:** 删除 `projects/entities/` 下的重复实体，统一使用各模块的实体。

### 8. cdzl-admin-backend — bcrypt vs bcryptjs 不一致

- cdzl-backend 使用 `bcryptjs`（纯 JS，无需编译）
- cdzl-admin-backend 使用 `bcrypt`（原生 C++，需要 python3/make 编译）

两者 API 兼容但行为有细微差异（性能、salt rounds）。
**建议:** 统一使用 `bcryptjs`，避免 Docker 构建时的原生编译依赖。

### 9. .env.dev 被 git 跟踪

```
cdzl-backend/.env.dev  # git tracked
```
虽然密码被 `***` 脱敏，但 `JWT_SECRET=superl…2026` 仍然暴露了部分密钥。
**修复:** 将 `.env.dev` 加入 `.gitignore`，从 git 历史中清除。

---

## 🟢 P2 — 建议优化

### 10. cdzl-frontend — 前端 dev server 端口不一致

- `vite.config.ts` 指定 `port: 8000`
- `dev.sh` 也用 `port: 8000`
- 但 `docker-compose.yml` 中前端容器端口是 `8080`
- `nginx.conf` 监听 `8080`
- `deploy.sh` verify 检查 `8080`

开发用 8000，生产用 8080。功能上没问题，但容易混淆。

### 11. deploy.sh — frontend 不需要本地 build

`deploy_frontend()` 调用了 `build_frontend()`（本地 `npm run build`），但 Docker 构建时用的是 `cdzl-frontend/dist` 目录。如果本地 build 产物和 Docker 内 build 产物版本不一致，可能导致问题。

实际上前端 Dockerfile 是多阶段构建（在 Docker 内 build），所以本地 build 是多余的。
**建议:** 去掉 `build_frontend()` 调用，或者改为在 Docker 外 build 后 COPY dist。

### 12. cloudweave-frontend Dockerfile — 缺少 nginx.conf

Dockerfile 里 `COPY nginx.conf /etc/nginx/conf.d/default.conf`，但 nginx.conf 只监听端口 80，没有 API proxy 配置。
生产环境通过宿主机 nginx 反代到容器端口 80，所以内部不需要 proxy。但如果有直接访问容器的场景，会缺少 API 路由。

### 13. model-api-keys 控制器在两个后端中重复

cdzl-backend 和 cdzl-admin-backend 都有 `model-api-keys` 模块，路由都是 `/api/v1/model-api-keys`。
虽然通过 nginx 路径分离不会冲突，但代码维护成本高。
**建议:** 只在 admin-backend 中保留，backend 通过 HTTP 调用 admin-backend 获取 key。

---

## 🔍 已知 Bug 回归检查

| 历史问题 | 状态 |
|---------|------|
| rsync 后 SQLite 只读 | ✅ 已迁移到 PostgreSQL，不再适用 |
| 前端 vite proxy 缺失 | ✅ cdzl-frontend 已配置 |
| 云织梦前端缺 proxy | ❌ 仍缺失（见 #5） |
| deploy.sh 容器名不匹配 | ❌ 仍存在（见 #3） |
| dev.sh 目录路径错误 | ❌ 仍存在（见 #2） |

---

## 📋 修复优先级

1. **立即修复:** #1 (cloudweave-backend 编译错误) — 阻塞云织梦部署
2. **立即修复:** #2 (dev.sh 路径) — 阻塞本地开发
3. **立即修复:** #3 (deploy.sh 容器名) — 阻塞正确部署
4. **本周修复:** #4-#9 (P1 问题)
5. **排期优化:** #10-#13 (P2 建议)
