# WebSSH 终端 — 技术方案

> 复刻 binaricat/Netcatty 核心功能，集成到超导智联管理后台

---

## 一、功能范围

### ✅ 要做的（复刻 Netcatty）

| 功能 | 说明 |
|------|------|
| **SSH 终端** | 浏览器内完整终端，支持 ANSI 颜色、256 色 |
| **Vault 主机管理** | 主机列表（网格/列表/树形），支持分组、收藏、标签 |
| **SFTP 文件管理** | 浏览、上传、下载、删除、重命名、权限修改 |
| **分屏终端** | 同屏多终端并行操作 |
| **多标签** | 一个页面同时连多台服务器 |
| **端口转发** | 本地/远程/动态端口转发 |
| **密钥管理** | 密钥上传、生成、关联主机 |

### ❌ 不做的

| 功能 | 原因 |
|------|------|
| 内置 AI Agent | 后续单独做 |
| 自定义主题 | 用超导智联统一主题 |
| 跳板机/堡垒机 | 场景不需要，去掉 |

---

## 二、架构设计

### 整体架构

```
┌─────────────────────────────────────────────────────────┐
│  超导智联管理后台 (Vue 3 + Element Plus)                  │
│                                                         │
│  ┌─────────┬──────────┬──────────┬──────────┬─────────┐ │
│  │ 仪表盘  │ 用户管理 │ 服务管理 │ 终端管理 │ AI模型  │ │
│  └─────────┴──────────┴──────────┼──────────┴─────────┘ │
│                                  │                      │
│                    ┌─────────────▼──────────────┐       │
│                    │  终端管理页面              │       │
│                    │  - Vault 主机列表          │       │
│                    │  - 终端标签页              │       │
│                    │  - SFTP 面板              │       │
│                    └─────────────┬──────────────┘       │
│                                  │ WebSocket            │
└──────────────────────────────────┼──────────────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │  cdzl-metrics 服务           │
                    │  (Python + FastAPI)          │
                    │                              │
                    │  /ws/ssh → SSH Proxy         │
                    │  /api/hosts → Vault CRUD     │
                    │  /api/ssh-keys → 密钥管理    │
                    │  /api/sftp → SFTP 操作       │
                    └──────────────┬──────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │  目标服务器                   │
                    │  192.168.31.168 (NAS)        │
                    │  YOUR_DEPLOY_HOST (云)            │
                    └─────────────────────────────┘
```

### 为什么放在 cdzl-metrics 服务中

1. **已有 Python 生态** — paramiko（SSH 库）成熟稳定
2. **已有 FastAPI 框架** — 加路由即可，不用新建服务
3. **和监控联动** — 服务器状态 → 终端管理，数据天然打通
4. **Docker 部署统一** — 不用多加一个容器

---

## 三、数据库设计

### hosts 表（Vault 主机）

```sql
CREATE TABLE ssh_hosts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,           -- 显示名称
  hostname VARCHAR(255) NOT NULL,       -- IP 或域名
  port INTEGER DEFAULT 22,              -- SSH 端口
  username VARCHAR(100) NOT NULL,       -- 默认用户名
  group_name VARCHAR(100) DEFAULT 'default', -- 分组
  tags TEXT[],                          -- 标签
  is_favorite BOOLEAN DEFAULT false,    -- 收藏
  key_id UUID REFERENCES ssh_keys(id), -- 关联密钥
  created_by UUID REFERENCES users(id),-- 创建者
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### ssh_keys 表（密钥管理）

```sql
CREATE TABLE ssh_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  type VARCHAR(20) NOT NULL,            -- ed25519/rsa/ecdsa
  public_key TEXT NOT NULL,
  private_key_encrypted TEXT,           -- 加密存储（可选）
  fingerprint VARCHAR(100),             -- 指纹
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW()
);
```

### ssh_sessions 表（会话记录）

```sql
CREATE TABLE ssh_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id UUID REFERENCES ssh_hosts(id),
  user_id UUID REFERENCES users(id),
  started_at TIMESTAMP DEFAULT NOW(),
  ended_at TIMESTAMP,
  duration INTEGER,                     -- 秒
  command_count INTEGER DEFAULT 0       -- 执行命令数
);
```

---

## 四、后端 API 设计（cdzl-metrics 扩展）

### 主机管理

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/hosts | 获取主机列表（支持分组/标签筛选） |
| POST | /api/hosts | 创建主机 |
| PUT | /api/hosts/:id | 更新主机 |
| DELETE | /api/hosts/:id | 删除主机 |
| POST | /api/hosts/:id/test | 测试 SSH 连接 |

### 密钥管理

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/ssh-keys | 获取密钥列表 |
| POST | /api/ssh-keys | 上传/创建密钥 |
| DELETE | /api/ssh-keys/:id | 删除密钥 |
| POST | /api/ssh-keys/generate | 生成新密钥对 |

### WebSocket 终端

| 路径 | 说明 |
|------|------|
| ws://host:port/ws/ssh?hostId=xxx | SSH 终端连接 |

### SFTP

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/sftp/:hostId/list?path=/ | 列目录 |
| POST | /api/sftp/:hostId/upload | 上传文件 |
| GET | /api/sftp/:hostId/download?path=xxx | 下载文件 |
| DELETE | /api/sftp/:hostId/delete?path=xxx | 删除文件 |
| PUT | /api/sftp/:hostId/rename | 重命名 |
| PUT | /api/sftp/:hostId/chmod | 修改权限 |

---

## 五、前端页面设计

### 路由

```
/admin/terminal              → 终端管理主页面
/admin/terminal/vault        → Vault 主机列表（默认）
/admin/terminal/ssh/:hostId  → 终端连接页
/admin/terminal/sftp/:hostId → SFTP 文件管理
/admin/terminal/keys         → 密钥管理
```

### 页面布局

```
┌──────────────────────────────────────────────────────────┐
│  终端管理                                     [新建主机] │
├──────────────────────────────────────────────────────────┤
│  [主机列表] [终端] [SFTP] [密钥]                         │
├──────────────┬───────────────────────────────────────────┤
│  Vault 侧栏  │  终端区域                                │
│              │  ┌─────────┬─────────┬─────────┐         │
│  ☁ 云服务器  │  │ 终端1   │ 终端2   │ 终端3   │         │
│    - NAS     │  │ $ █     │ $ █     │ $ █     │         │
│    - 本地    │  │         │         │         │         │
│              │  └─────────┴─────────┴─────────┘         │
│  ⬡ 本地服务器│                                          │
│    - 主机1   │  [分屏: 横向 | 纵向] [SFTP] [关闭]       │
│    - 主机2   │                                          │
│              │                                          │
│  ★ 收藏      │                                          │
│              │                                          │
├──────────────┴───────────────────────────────────────────┤
│  连接状态: 192.168.31.168:22 | samson | 延迟: 12ms      │
└──────────────────────────────────────────────────────────┘
```

### 关键组件

| 组件 | 说明 |
|------|------|
| `TerminalView.vue` | 主页面，管理标签页和布局 |
| `VaultSidebar.vue` | 主机列表侧栏（网格/列表/树形切换） |
| `TerminalTab.vue` | 单个终端标签（xterm.js 实例） |
| `SftpPanel.vue` | SFTP 文件管理面板 |
| `HostDialog.vue` | 主机编辑弹窗 |
| `KeyManager.vue` | 密钥管理页面 |

---

## 六、技术栈

| 层 | 技术 |
|----|------|
| 前端 | Vue 3 + Element Plus + xterm.js + xterm-addon-fit + xterm-addon-webgl |
| 后端 | Python + FastAPI + paramiko + asyncssh |
| 数据库 | PostgreSQL（已有） |
| 传输 | WebSocket（终端） + REST API（管理） |
| 加密 | ssh_keys.private_key_encrypted 用 AES-256-GCM |

---

## 七、和服务器监控联动

### 联动点

| 场景 | 实现 |
|------|------|
| 服务器状态 → 主机列表 | Vault 自动同步 metrics 已监控的服务器 |
| 终端内看监控 | 终端标签旁显示 CPU/内存/磁盘实时数据 |
| 告警 → 快速连接 | 监控告警时，一键打开该服务器终端 |
| 终端操作 → 审计日志 | 所有 SSH 命令记录到审计日志 |

### 数据流

```
cdzl-metrics 采集服务器状态
        ↓
  存储到 metrics 数据库
        ↓
  终端管理页面显示服务器状态
        ↓
  点击"连接" → WebSocket → SSH 终端
        ↓
  命令执行 → 审计日志
```

---

## 八、开发计划

### 第一阶段：核心终端（7-10 天）

| 任务 | 人天 |
|------|------|
| 后端 WebSocket SSH 代理 | 2-3 天 |
| 前端 xterm.js 终端组件 | 2 天 |
| Vault 主机 CRUD | 1-2 天 |
| 页面集成到管理后台 | 1 天 |
| 测试 + 联调 | 1-2 天 |

### 第二阶段：SFTP + 分屏（5-7 天）

| 任务 | 人天 |
|------|------|
| SFTP 后端 API | 2-3 天 |
| SFTP 前端文件浏览器 | 2-3 天 |
| 分屏终端 | 1 天 |

### 第三阶段：密钥 + 审计（3-5 天）

| 任务 | 人天 |
|------|------|
| 密钥管理 | 1-2 天 |
| 审计日志集成 | 1 天 |
| 和监控联动 | 1-2 天 |

### 总计：13-20 人天（去掉跳板机节省 2 天）

---

## 九、安全考虑

| 风险 | 措施 |
|------|------|
| SSH 密钥泄露 | 私钥加密存储，内存中不落盘 |
| WebSocket 未授权 | JWT token 验证 + 用户权限检查 |
| 命令注入 | paramiko 沙箱执行，禁止危险命令 |
| 会话劫持 | WebSocket 验证 + 超时断开 |
| 审计合规 | 所有操作记录到审计日志 |

---

*方案版本：v1.0 | 日期：2026-06-11*
