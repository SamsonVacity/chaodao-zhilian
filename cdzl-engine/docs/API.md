# cdzl-engine API 文档

> cdzl-engine 是超导智联平台的核心 AI 写作引擎，提供小说自动生成、题材管理、道具系统等功能。

## 基础信息

- **Base URL**: `http://localhost:18006/api/v1`
- **协议**: REST JSON over HTTP
- **认证**: Bearer JWT Token（复用超导智联 Auth）
- **Content-Type**: `application/json`

## 端点总览

### 系统

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/health` | 健康检查 |
| GET | `/` | 根路径 / 引擎信息 |

### 题材管理 (`/api/v1/themes`)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/themes` | 列出所有题材 |
| GET | `/themes/{id}` | 获取指定题材详情 |
| GET | `/themes/{id}/enhancement` | 获取题材 Prompt 增强 |

**题材列表**：武侠(wuxia)、都市(urban)、奇幻(fantasy)、仙侠(xianxia)、悬疑(suspense)、
科幻(scifi)、历史(historical)、军事(military)、灵异(supernatural)、游戏(gaming)、
轻小说(lightnovel)、言情(romance)

### 道具系统 (`/api/v1/props`)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/props` | 列出道具（按小说筛选） |
| GET | `/props/{id}` | 获取道具详情 |
| POST | `/props` | 创建道具 |
| PUT | `/props/{id}` | 更新道具 |
| DELETE | `/props/{id}` | 删除道具 |

### 道具事件 (`/api/v1/prop-events`)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/prop-events` | 记录道具事件 |
| GET | `/prop-events/timeline/{novel_id}` | 获取道具时间线 |
| GET | `/prop-events/type/{novel_id}/{event_type}` | 按类型筛选事件 |

### 道具模板 (`/api/v1/prop-port`)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/prop-port/templates` | 列出道具模板 |
| GET | `/prop-port/templates/{id}` | 获取模板详情 |
| POST | `/prop-port/import/{novel_id}/{template_id}` | 从模板导入道具 |

### 小说管理 (`/api/v1/novels`)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/novels` | 列出小说 |
| POST | `/novels` | 创建小说 |
| GET | `/novels/{id}` | 获取小说详情 |
| PUT | `/novels/{id}` | 更新小说 |

### 章节管理 (`/api/v1/chapters`)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/chapters/{novel_id}` | 列出章节 |
| GET | `/chapters/{novel_id}/{number}` | 获取指定章节 |

### 生成管线 (`/api/v1/generation`)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/generation/chapter` | 生成章节 |
| POST | `/generation/plan` | 生成章节规划 |
| POST | `/generation/outline` | 生成大纲 |

### 圣经/设定 (`/api/v1/bible`)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/bible/{novel_id}/characters` | 列出角色 |
| GET | `/bible/{novel_id}/locations` | 列出地点 |
| GET | `/bible/{novel_id}/world-setting` | 世界观设定 |
| GET | `/bible/{novel_id}/summary` | 圣经摘要 |

### 质量护栏 (`/api/v1/guardrails`)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/guardrails/evaluate` | 评估文本质量(综合评分) |
| POST | `/guardrails/check/{name}` | 执行指定护栏检查 |

### 导出 (`/api/v1/export`)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/export/docx/{novel_id}` | 导出 DOCX |
| POST | `/export/epub/{novel_id}` | 导出 EPUB |
| POST | `/export/pdf/{novel_id}` | 导出 PDF |

## 通用响应格式

### 成功
```json
{
  "success": true,
  "data": { ... }
}
```

### 错误
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "资源不存在"
  }
}
```

## 认证

所有 API 请求需携带 Bearer Token：

```
Authorization: Bearer <jwt_token>
```

JWT Token 通过主后端 (cdzl-backend) 的登录接口获取，引擎复用同一密钥验证。
