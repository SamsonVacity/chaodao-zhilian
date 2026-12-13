<!--
  用量归账
  按来源标签看模型调用花在了哪个应用、哪个项目、哪一步上。
  标签由调用方在请求头 X-CDZL-Tag 里给出（短剧工坊：drama:<项目>:<阶段>[:<分集>]）。
-->
<template>
  <div class="usage-by-tag-view">
    <div class="filter-bar">
      <el-select v-model="app" placeholder="应用" class="app-select" @change="handleSearch">
        <el-option label="短剧工坊（drama）" value="drama" />
      </el-select>
      <el-radio-group v-model="group" @change="handleSearch">
        <el-radio-button value="project">按项目</el-radio-button>
        <el-radio-button value="stage">按阶段</el-radio-button>
        <el-radio-button value="tag">按标签</el-radio-button>
      </el-radio-group>
      <el-date-picker
        v-model="dateRange"
        type="daterange"
        range-separator="至"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        format="YYYY-MM-DD"
        value-format="YYYY-MM-DD"
        @change="handleSearch"
      />
      <el-button circle @click="handleSearch" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <div class="stats-grid">
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ formatNumber(data?.total ?? 0) }}</div>
        <div class="stats-label">{{ groupLabel }}</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ formatNumber(data?.requests ?? 0) }}</div>
        <div class="stats-label">请求数</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ formatNumber(data?.totalTokens ?? 0) }}</div>
        <div class="stats-label">总 Token 数</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">${{ formatNumber(data?.cost ?? 0, 4) }}</div>
        <div class="stats-label">总成本</div>
      </el-card>
    </div>

    <el-card class="table-card" shadow="hover">
      <el-table :data="data?.items || []" stripe border v-loading="loading" empty-text="还没有带来源标签的调用">
        <el-table-column label="项目" min-width="200">
          <template #default="{ row }">
            <span v-if="group === 'stage'" class="muted">（全部项目）</span>
            <template v-else>
              {{ row.project || '（空）' }}
              <span v-if="group === 'tag'" class="muted">· {{ stageLabel(row.stage) }}</span>
            </template>
          </template>
        </el-table-column>
        <el-table-column label="阶段" min-width="140">
          <template #default="{ row }">
            <span v-if="group === 'project'" class="muted">（全部阶段）</span>
            <template v-else>{{ stageLabel(row.stage) }}</template>
          </template>
        </el-table-column>
        <el-table-column label="请求数" width="110" align="right">
          <template #default="{ row }">{{ formatNumber(row.requests) }}</template>
        </el-table-column>
        <el-table-column label="失败" width="90" align="right">
          <template #default="{ row }">
            <span :class="{ bad: row.errorRequests > 0 }">{{ formatNumber(row.errorRequests) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="输入 Token" width="120" align="right">
          <template #default="{ row }">{{ formatNumber(row.promptTokens) }}</template>
        </el-table-column>
        <el-table-column label="输出 Token" width="120" align="right">
          <template #default="{ row }">{{ formatNumber(row.completionTokens) }}</template>
        </el-table-column>
        <el-table-column label="总 Token" width="120" align="right">
          <template #default="{ row }">
            <b>{{ formatNumber(row.totalTokens) }}</b>
          </template>
        </el-table-column>
        <el-table-column label="成本" width="110" align="right">
          <template #default="{ row }">${{ (row.cost || 0).toFixed(4) }}</template>
        </el-table-column>
        <el-table-column label="最近一次" width="180">
          <template #default="{ row }">{{ formatTime(row.lastUsed) }}</template>
        </el-table-column>
      </el-table>
    </el-card>

    <p class="hint">
      没带来源标签的调用（直接调模型接口的脚本、外部工具）不会出现在这里，它们仍记录在「使用日志」明细里。
    </p>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { getUsageByTag, stageLabel, type UsageByTagGroup, type UsageByTagResponse } from '@/api/usage'

const app = ref('drama')
const group = ref<UsageByTagGroup>('project')
const dateRange = ref<string[]>([])
const loading = ref(false)
const data = ref<UsageByTagResponse | null>(null)

const groupLabel = computed(() => (group.value === 'project' ? '项目数' : group.value === 'stage' ? '阶段数' : '标签数'))

const formatNumber = (num: number | null | undefined, decimals = 0) => {
  const n = Number(num) || 0
  if (n >= 1000000) return (n / 1000000).toFixed(decimals) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(decimals) + 'K'
  return n.toFixed(decimals)
}

const formatTime = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

const fetchData = async () => {
  loading.value = true
  try {
    data.value = await getUsageByTag({
      app: app.value,
      group: group.value,
      startDate: dateRange.value?.[0] || undefined,
      endDate: dateRange.value?.[1] || undefined,
    })
  } catch (error) {
    ElMessage.error('获取用量归账失败')
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  fetchData()
}

onMounted(() => {
  fetchData()
})
</script>

<style lang="scss" scoped>
.usage-by-tag-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.filter-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;

  .app-select {
    width: 200px;
  }
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.stats-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
  text-align: center;
  padding: 16px;

  .stats-value {
    font-size: 24px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 4px;
  }

  .stats-label {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
  }
}

.table-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

.muted {
  color: rgba(255, 255, 255, 0.45);
}

.bad {
  color: #f56c6c;
}

.hint {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

:deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);
}

@media (max-width: 767px) {
  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
