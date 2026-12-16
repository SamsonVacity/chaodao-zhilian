<!--
  管理 API 文档
  展示系统级管理 API 端点
-->
<template>
  <div class="api-docs-view">
    <!-- 搜索栏 -->
    <div class="search-bar">
      <el-input
        v-model="searchQuery"
        placeholder="搜索 API 端点..."
        clearable
        size="large"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
    </div>

    <!-- API 分组 -->
    <div v-for="group in filteredGroups" :key="group.name" class="api-group">
      <el-card class="group-card" shadow="hover">
        <template #header>
          <div class="group-header">
            <div class="group-title">
              <el-icon :size="20"><component :is="group.icon" /></el-icon>
              <span>{{ group.name }}</span>
            </div>
            <el-tag size="small" type="info">{{ group.apis.length }} 个接口</el-tag>
          </div>
        </template>

        <div class="api-list">
          <div
            v-for="api in group.apis"
            :key="api.path"
            class="api-item"
            :class="{ 'is-expanded': expandedApi === api.path }"
          >
            <div class="api-brief" @click="toggleApi(api.path)">
              <div class="api-method-path">
                <el-tag
                  :type="getMethodType(api.method)"
                  size="small"
                  effect="dark"
                  class="method-tag"
                >
                  {{ api.method }}
                </el-tag>
                <code class="api-path">{{ api.path }}</code>
              </div>
              <div class="api-summary">{{ api.summary }}</div>
              <el-icon class="expand-icon">
                <ArrowDown v-if="expandedApi !== api.path" />
                <ArrowUp v-else />
              </el-icon>
            </div>

            <!-- 展开详情 -->
            <div v-if="expandedApi === api.path" class="api-detail">
              <div v-if="api.description" class="api-desc">
                <p>{{ api.description }}</p>
              </div>

              <!-- 请求参数 -->
              <div v-if="api.params?.length" class="detail-section">
                <h4>请求参数</h4>
                <el-table :data="api.params" size="small" border>
                  <el-table-column prop="name" label="参数名" width="150" />
                  <el-table-column prop="type" label="类型" width="100" />
                  <el-table-column prop="required" label="必填" width="80">
                    <template #default="{ row }">
                      <el-tag :type="row.required ? 'danger' : 'info'" size="small">
                        {{ row.required ? '是' : '否' }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column prop="desc" label="说明" />
                </el-table>
              </div>

              <!-- 请求体 -->
              <div v-if="api.body" class="detail-section">
                <h4>请求体</h4>
                <pre class="code-block"><code>{{ api.body }}</code></pre>
              </div>

              <!-- 响应示例 -->
              <div v-if="api.response" class="detail-section">
                <h4>响应示例</h4>
                <pre class="code-block"><code>{{ api.response }}</code></pre>
              </div>
            </div>
          </div>
        </div>
      </el-card>
    </div>

    <el-empty v-if="!filteredGroups.length" description="未找到匹配的 API" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { Search, ArrowDown, ArrowUp, Key, Ticket, User, Setting, DataLine, Operation, Connection } from '@element-plus/icons-vue'

const searchQuery = ref('')
const expandedApi = ref('')

interface ApiParam {
  name: string
  type: string
  required: boolean
  desc: string
}

interface ApiDoc {
  method: string
  path: string
  summary: string
  description?: string
  params?: ApiParam[]
  body?: string
  response?: string
}

interface ApiGroup {
  name: string
  icon: any
  apis: ApiDoc[]
}

// API 文档数据
const apiGroups = ref<ApiGroup[]>([
  {
    name: '令牌管理',
    icon: Key,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/tokens',
        summary: '获取令牌列表',
        params: [
          { name: 'page', type: 'number', required: false, desc: '页码，默认 1' },
          { name: 'pageSize', type: 'number', required: false, desc: '每页数量，默认 20' },
          { name: 'query', type: 'string', required: false, desc: '搜索关键词' }
        ],
        response: `{
  "data": [{ "id": 1, "name": "我的令牌", "key": "sk-xxx...", "status": 1 }],
  "total": 10,
  "page": 1,
  "pageSize": 20
}`
      },
      {
        method: 'POST',
        path: '/api/v1/models/tokens',
        summary: '创建令牌',
        body: `{
  "name": "新令牌",
  "userId": 1,
  "models": "gpt-4o,claude-3.5",
  "unlimitedQuota": false,
  "remainQuota": 100000,
  "expiredTime": -1
}`,
        response: `{ "id": 1, "name": "新令牌", "key": "sk-abc123..." }`
      },
      {
        method: 'PUT',
        path: '/api/v1/models/tokens/:id',
        summary: '更新令牌',
        params: [
          { name: 'id', type: 'number', required: true, desc: '令牌 ID' }
        ]
      },
      {
        method: 'DELETE',
        path: '/api/v1/models/tokens/:id',
        summary: '删除令牌',
        params: [
          { name: 'id', type: 'number', required: true, desc: '令牌 ID' }
        ]
      },
      {
        method: 'GET',
        path: '/api/v1/models/tokens/balance',
        summary: '查询总余额概览',
        response: `{ "totalRemain": 50000, "totalUsed": 100000, "totalDailyUsed": 5000, "totalMonthlyUsed": 30000 }`
      },
      {
        method: 'GET',
        path: '/api/v1/models/tokens/usage',
        summary: '查询令牌使用量',
        response: `{ "todayUsage": 5000, "monthUsage": 30000 }`
      },
      {
        method: 'GET',
        path: '/api/v1/models/tokens/usage-history',
        summary: '查询使用历史',
        params: [
          { name: 'range', type: 'string', required: false, desc: '时间范围: 7d/30d/90d，默认 7d' }
        ],
        response: `{
  "data": [
    { "date": "2026-06-15", "inputTokens": 10000, "outputTokens": 5000, "totalTokens": 15000, "cost": 0.15, "requests": 50 }
  ],
  "range": "7d"
}`
      },
      {
        method: 'GET',
        path: '/api/v1/models/tokens/:id/balance',
        summary: '查询单个令牌余额',
        params: [
          { name: 'id', type: 'number', required: true, desc: '令牌 ID' }
        ],
        response: `{ "id": 1, "name": "我的令牌", "unlimitedQuota": false, "remainQuota": 50000, "usedQuota": 100000 }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/tokens/:id/recharge',
        summary: '充值令牌额度',
        params: [
          { name: 'id', type: 'number', required: true, desc: '令牌 ID' }
        ],
        body: `{ "amount": 10000 }`,
        response: `{ "id": 1, "name": "我的令牌", "remainQuota": 60000, "message": "充值 10000 成功" }`
      }
    ]
  },
  {
    name: '优惠券管理',
    icon: Ticket,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/coupons',
        summary: '获取优惠券列表',
        params: [
          { name: 'page', type: 'number', required: false, desc: '页码' },
          { name: 'pageSize', type: 'number', required: false, desc: '每页数量' },
          { name: 'status', type: 'string', required: false, desc: '状态筛选: unused/used/expired' }
        ]
      },
      {
        method: 'POST',
        path: '/api/v1/models/coupons/batch',
        summary: '批量生成优惠券',
        body: `{
  "count": 10,
  "type": "amount",
  "value": 1000,
  "maxUse": 1,
  "expireTime": "2026-12-31T23:59:59",
  "remark": "活动批次"
}`,
        response: `{ "generated": 10, "codes": ["COUP-ABC123", "..."] }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/coupons/redeem',
        summary: '兑换优惠券',
        body: `{ "code": "COUP-ABC123" }`,
        response: `{ "success": true, "value": 1000 }`
      },
      {
        method: 'GET',
        path: '/api/v1/models/coupons/stats',
        summary: '优惠券统计',
        response: `{ "total": 100, "unused": 80, "used": 15, "expired": 5 }`
      },
      {
        method: 'DELETE',
        path: '/api/v1/models/coupons/:id',
        summary: '删除优惠券'
      }
    ]
  },
  {
    name: '邀请管理',
    icon: User,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/invites',
        summary: '获取邀请码列表'
      },
      {
        method: 'POST',
        path: '/api/v1/models/invites/generate',
        summary: '生成邀请码',
        body: `{ "count": 10, "reward": 1000 }`,
        response: `{ "generated": 10, "codes": ["INV-XYZ789", "..."] }`
      },
      {
        method: 'GET',
        path: '/api/v1/models/invites/stats',
        summary: '邀请统计',
        response: `{ "totalCodes": 50, "totalInvited": 30, "totalReward": 30000 }`
      },
      {
        method: 'DELETE',
        path: '/api/v1/models/invites/:id',
        summary: '删除邀请码'
      }
    ]
  },
  {
    name: '模型调用（网关转发）',
    icon: Connection,
    apis: [
      {
        method: 'POST',
        path: '/api/v1/models/chat/completions',
        summary: '对话补全（流式/非流式）',
        description:
          '网关统一入口，按令牌白名单路由到具体渠道。等价别名 /v1/chat/completions，OpenAI SDK 直接把 base_url 指向站点即可。',
        body: `{
  "model": "gpt-4o",
  "messages": [{ "role": "user", "content": "你好" }],
  "stream": false
}`,
        response: `{ "id": "chatcmpl-xxx", "choices": [{ "message": { "role": "assistant", "content": "你好！" } }], "usage": { "prompt_tokens": 10, "completion_tokens": 8, "total_tokens": 18 } }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/embeddings',
        summary: '向量嵌入',
        description: '等价别名 /v1/embeddings。消耗按输入 token 计费。',
        body: `{ "model": "text-embedding-3-small", "input": ["第一段文本", "第二段文本"] }`,
        response: `{ "data": [{ "embedding": [0.0123, -0.0456], "index": 0 }], "usage": { "prompt_tokens": 12, "total_tokens": 12 } }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/images/generations',
        summary: '图片生成（按张计费）',
        description:
          '等价别名 /v1/images/generations。计费为「单价 × 返回张数」，令牌额度同样按张扣减；图片请求不自动重试，避免重复生成与重复扣费。',
        body: `{
  "model": "sensenova-u1.6-lite",
  "prompt": "一只在雨中的橘猫，电影感光线",
  "n": 2,
  "size": "1024x1024",
  "response_format": "url"
}`,
        response: `{ "created": 1765432100, "data": [{ "url": "https://.../1.png" }, { "url": "https://.../2.png" }] }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/images/edits',
        summary: '图片编辑（multipart）',
        description:
          '等价别名 /v1/images/edits。请求体为 multipart/form-data，原样转发给上游，保留文件字节与 Content-Type。',
        body: `# multipart/form-data
model=sensenova-u1.6-lite
image=@masked.png
prompt=把背景换成海滩
n=1`,
        response: `{ "created": 1765432100, "data": [{ "url": "https://.../edited.png" }] }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/images/variations',
        summary: '图片变体（multipart）',
        description: '等价别名 /v1/images/variations。同样按张计费。',
        body: `# multipart/form-data
model=sensenova-u1.6-lite
image=@source.png
n=2`,
        response: `{ "created": 1765432100, "data": [{ "url": "https://.../v1.png" }, { "url": "https://.../v2.png" }] }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/audio/transcriptions',
        summary: '音频转录（multipart）',
        description: '等价别名 /v1/audio/transcriptions。',
        body: `# multipart/form-data
model=whisper-1
file=@audio.mp3
response_format=json`,
        response: `{ "text": "转录出来的文字" }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/audio/translations',
        summary: '音频翻译（multipart）',
        description: '等价别名 /v1/audio/translations。'
      },
      {
        method: 'POST',
        path: '/api/v1/models/audio/speech',
        summary: '语音合成',
        description: '等价别名 /v1/audio/speech，返回音频二进制流。',
        body: `{ "model": "tts-1", "input": "要朗读的文字", "voice": "alloy" }`
      },
      {
        method: 'GET',
        path: '/v1/models',
        summary: '可用模型列表（OpenAI 标准）',
        description: 'Bearer 令牌可访问，返回该令牌白名单内的模型，供客户端自动发现。',
        response: `{ "object": "list", "data": [{ "id": "gpt-4o", "object": "model", "owned_by": "openai" }] }`
      }
    ]
  },
  {
    name: '渠道管理',
    icon: Operation,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/channels',
        summary: '获取渠道列表'
      },
      {
        method: 'POST',
        path: '/api/v1/models/channels',
        summary: '添加渠道',
        body: `{
  "name": "OpenAI",
  "type": "openai",
  "baseUrl": "https://api.openai.com/v1",
  "key": "sk-xxx",
  "models": "gpt-4o,gpt-4o-mini",
  "weight": 50,
  "priority": 0
}`
      },
      {
        method: 'PUT',
        path: '/api/v1/models/channels/:id',
        summary: '更新渠道'
      },
      {
        method: 'DELETE',
        path: '/api/v1/models/channels/:id',
        summary: '删除渠道'
      },
      {
        method: 'POST',
        path: '/api/v1/models/channels/:id/test',
        summary: '测试渠道连接',
        response: `{ "success": true, "message": "连接测试成功", "latency": 230 }`
      },
      {
        method: 'POST',
        path: '/api/v1/models/channels/test-all',
        summary: '批量测试所有渠道'
      },
    ]
  },
  {
    name: '模型管理',
    icon: DataLine,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/models-legacy',
        summary: '[已废弃] 获取模型列表，请用 /api/v1/models/custom',
        deprecated: true,
        params: [
          { name: 'page', type: 'number', required: false, desc: '页码' },
          { name: 'pageSize', type: 'number', required: false, desc: '每页数量' },
          { name: 'query', type: 'string', required: false, desc: '搜索关键词' },
          { name: 'type', type: 'string', required: false, desc: '模型类型: chat/image/audio/video/embedding' },
          { name: 'provider', type: 'string', required: false, desc: '提供商: openai/anthropic/google 等' }
        ]
      },
      {
        method: 'GET',
        path: '/api/v1/models/models-legacy/providers',
        summary: '[已废弃] 获取提供商列表，请用 /api/v1/models/custom/provider-stats'
      },
      {
        method: 'GET',
        path: '/api/v1/models/models-legacy/provider-stats',
        summary: '[已废弃] 获取提供商统计，请用 /api/v1/models/custom/provider-stats'
      }
    ]
  },
  {
    name: '使用日志',
    icon: DataLine,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/logs/usage',
        summary: '获取使用日志',
        params: [
          { name: 'page', type: 'number', required: false, desc: '页码' },
          { name: 'pageSize', type: 'number', required: false, desc: '每页数量' },
          { name: 'startDate', type: 'string', required: false, desc: '开始日期 YYYY-MM-DD' },
          { name: 'endDate', type: 'string', required: false, desc: '结束日期 YYYY-MM-DD' },
          { name: 'model', type: 'string', required: false, desc: '模型名称' },
          { name: 'status', type: 'string', required: false, desc: '状态: success/error' },
          { name: 'tag', type: 'string', required: false, desc: '来源标签（精确匹配）' },
          { name: 'tagPrefix', type: 'string', required: false, desc: '来源标签前缀，如 drama:' }
        ]
      },
      {
        method: 'GET',
        path: '/api/v1/models/logs/usage/stats',
        summary: '获取使用统计'
      },
      {
        method: 'GET',
        path: '/api/v1/models/logs/usage/by-tag',
        summary: '按来源标签归账用量（请求头 X-CDZL-Tag 里给的 应用:项目:阶段[:分集]）',
        params: [
          { name: 'app', type: 'string', required: true, desc: '应用前缀，短剧工坊传 drama' },
          { name: 'group', type: 'string', required: false, desc: '汇总维度: project（默认）/ stage / tag' },
          { name: 'project', type: 'string', required: false, desc: '只看某个项目' },
          { name: 'startDate', type: 'string', required: false, desc: '开始日期 YYYY-MM-DD' },
          { name: 'endDate', type: 'string', required: false, desc: '结束日期 YYYY-MM-DD' }
        ]
      },
      {
        method: 'GET',
        path: '/api/v1/models/logs/draw',
        summary: '获取绘图日志'
      },
      {
        method: 'GET',
        path: '/api/v1/models/logs/draw/stats',
        summary: '获取绘图统计'
      },
      {
        method: 'GET',
        path: '/api/v1/models/logs/task',
        summary: '获取任务日志'
      },
      {
        method: 'GET',
        path: '/api/v1/models/logs/task/stats',
        summary: '获取任务统计'
      }
    ]
  },
  {
    name: '数据看板',
    icon: Setting,
    apis: [
      {
        method: 'GET',
        path: '/api/v1/models/dashboard/stats',
        summary: '获取看板统计数据'
      },
      {
        method: 'GET',
        path: '/api/v1/models/dashboard/ranking',
        summary: '获取模型使用排行',
        params: [
          { name: 'limit', type: 'number', required: false, desc: '返回数量，默认 10' }
        ]
      },
      {
        method: 'GET',
        path: '/api/v1/models/dashboard/trend',
        summary: '获取调用趋势',
        params: [
          { name: 'period', type: 'string', required: false, desc: '时间范围: 7d/30d/90d' }
        ]
      }
    ]
  }
])

// 过滤
const filteredGroups = computed(() => {
  if (!searchQuery.value) return apiGroups.value
  const q = searchQuery.value.toLowerCase()
  return apiGroups.value
    .map(group => ({
      ...group,
      apis: group.apis.filter(
        api =>
          api.path.toLowerCase().includes(q) ||
          api.summary.toLowerCase().includes(q)
      )
    }))
    .filter(group => group.apis.length > 0)
})

// 方法颜色
const getMethodType = (method: string): '' | 'success' | 'warning' | 'danger' | 'info' => {
  const map: Record<string, '' | 'success' | 'warning' | 'danger' | 'info'> = {
    GET: 'success',
    POST: '',
    PUT: 'warning',
    DELETE: 'danger',
    PATCH: 'info'
  }
  return map[method] || 'info'
}

// 展开/收起
const toggleApi = (path: string) => {
  expandedApi.value = expandedApi.value === path ? '' : path
}
</script>

<style lang="scss" scoped>
.api-docs-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.search-bar {
  :deep(.el-input__wrapper) {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    box-shadow: none;
  }
}

// API 分组
.api-group {
  .group-card {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.06);
    backdrop-filter: blur(12px);

    .group-header {
      display: flex;
      align-items: center;
      justify-content: space-between;

      .group-title {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 16px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.9);
      }
    }
  }
}

// API 项
.api-item {
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);

  &:last-child {
    border-bottom: none;
  }

  .api-brief {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 12px 0;
    cursor: pointer;
    transition: background 0.2s;

    &:hover {
      background: rgba(99, 102, 241, 0.05);
    }

    .api-method-path {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 300px;

      .method-tag {
        width: 60px;
        text-align: center;
        font-weight: 600;
      }

      .api-path {
        font-size: 13px;
        color: rgba(255, 255, 255, 0.85);
        font-family: 'SF Mono', 'Monaco', 'Consolas', monospace;
      }
    }

    .api-summary {
      flex: 1;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.6);
    }

    .expand-icon {
      color: rgba(255, 255, 255, 0.4);
      transition: transform 0.2s;
    }
  }

  .api-detail {
    padding: 16px 0 16px 76px;
    border-top: 1px solid rgba(255, 255, 255, 0.04);

    .api-desc {
      margin-bottom: 16px;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.6);
    }

    .detail-section {
      margin-bottom: 16px;

      h4 {
        font-size: 13px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.7);
        margin-bottom: 8px;
      }
    }
  }
}

// 代码块
.code-block {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  padding: 12px 16px;
  overflow-x: auto;

  code {
    font-size: 13px;
    color: #A5B4FC;
    font-family: 'SF Mono', 'Monaco', 'Consolas', monospace;
    line-height: 1.5;
  }
}

// 表格样式
:deep(.el-table) {
  background: rgba(0, 0, 0, 0.2);
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);
}

// 移动端适配
@media (max-width: 767px) {
  .api-item .api-brief {
    flex-wrap: wrap;

    .api-method-path {
      min-width: 100%;
    }

    .api-summary {
      width: 100%;
    }
  }

  .api-item .api-detail {
    padding-left: 0;
  }
}
</style>
