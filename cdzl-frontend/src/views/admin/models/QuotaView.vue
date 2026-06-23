<!--
  额度中心
  查看余额、充值、用量统计
-->
<template>
  <div class="quota-view">
    <!-- 当前余额卡片 -->
    <el-row :gutter="20">
      <el-col :xs="24" :sm="12" :lg="8">
        <el-card class="balance-card" shadow="hover">
          <div class="balance-main">
            <div class="balance-label">当前余额</div>
            <div class="balance-value">
              <span class="currency">$</span>
              <span class="amount">{{ formatBalance(currentBalance) }}</span>
            </div>
            <el-progress
              :percentage="balancePercent"
              :stroke-width="6"
              :color="balanceColor"
              class="balance-progress"
            />
            <div class="balance-hint">
              额度上限: {{ unlimitedQuota ? '无限' : '$' + formatBalance(maxQuota) }}
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :sm="12" :lg="8">
        <el-card class="stat-card" shadow="hover">
          <div class="stat-icon">
            <el-icon :size="32" color="#A5B4FC"><TrendCharts /></el-icon>
          </div>
          <div class="stat-content">
            <div class="stat-label">今日用量</div>
            <div class="stat-value">{{ formatBalance(todayUsage) }}</div>
            <div class="stat-unit">tokens</div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :sm="12" :lg="8">
        <el-card class="stat-card" shadow="hover">
          <div class="stat-icon">
            <el-icon :size="32" color="#67C23A"><DataLine /></el-icon>
          </div>
          <div class="stat-content">
            <div class="stat-label">本月用量</div>
            <div class="stat-value">{{ formatBalance(monthUsage) }}</div>
            <div class="stat-unit">tokens</div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 充值入口 -->
    <el-card class="recharge-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span class="card-title">
            <el-icon><Wallet /></el-icon>
            充值中心
          </span>
        </div>
      </template>
      <div class="recharge-content">
        <el-form inline>
          <el-form-item label="优惠券兑换">
            <el-input
              v-model="couponCode"
              placeholder="请输入优惠券码"
              clearable
              class="coupon-input"
            />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleRedeem" :loading="redeeming">
              <el-icon><Present /></el-icon>
              兑换
            </el-button>
          </el-form-item>
        </el-form>
      </div>
    </el-card>

    <!-- 用量统计图表 -->
    <el-card class="chart-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span class="card-title">
            <el-icon><DataAnalysis /></el-icon>
            用量趋势
          </span>
          <el-radio-group v-model="chartRange" size="small">
            <el-radio-button value="7d">近7天</el-radio-button>
            <el-radio-button value="30d">近30天</el-radio-button>
            <el-radio-button value="90d">近90天</el-radio-button>
          </el-radio-group>
        </div>
      </template>
      <div class="chart-placeholder">
        <el-empty v-if="!usageHistory.length" description="暂无用量数据" />
        <div v-else class="usage-list">
          <el-table :data="usageHistory" stripe>
            <el-table-column prop="date" label="日期" width="120" />
            <el-table-column prop="inputTokens" label="输入 Tokens" width="120">
              <template #default="{ row }">
                {{ formatNumber(row.inputTokens) }}
              </template>
            </el-table-column>
            <el-table-column prop="outputTokens" label="输出 Tokens" width="120">
              <template #default="{ row }">
                {{ formatNumber(row.outputTokens) }}
              </template>
            </el-table-column>
            <el-table-column prop="totalTokens" label="总计" width="120">
              <template #default="{ row }">
                {{ formatNumber(row.totalTokens) }}
              </template>
            </el-table-column>
            <el-table-column prop="cost" label="费用" width="100">
              <template #default="{ row }">
                ${{ formatBalance(row.cost) }}
              </template>
            </el-table-column>
            <el-table-column prop="requests" label="请求数" width="100" />
          </el-table>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { TrendCharts, DataLine, Wallet, Present, DataAnalysis } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { logAudit } from '@/utils/audit-log'

// 当前余额
const currentBalance = ref(0)
const maxQuota = ref(0)
const unlimitedQuota = ref(false)
const todayUsage = ref(0)
const monthUsage = ref(0)
const couponCode = ref('')
const redeeming = ref(false)
const chartRange = ref('7d')
const usageHistory = ref<any[]>([])

// 余额百分比
const balancePercent = computed(() => {
  if (unlimitedQuota.value) return 100
  if (maxQuota.value === 0) return 0
  return Math.min(100, (currentBalance.value / maxQuota.value) * 100)
})

// 余额颜色
const balanceColor = computed(() => {
  if (balancePercent.value > 50) return '#22c55e'
  if (balancePercent.value > 20) return '#f59e0b'
  return '#ef4444'
})

// 格式化余额
const formatBalance = (val: number) => {
  if (val >= 1000000) return (val / 1000000).toFixed(2) + 'M'
  if (val >= 1000) return (val / 1000).toFixed(2) + 'K'
  return val.toFixed(2)
}

// 格式化数字
const formatNumber = (val: number) => {
  if (!val) return '0'
  if (val >= 1000000) return (val / 1000000).toFixed(1) + 'M'
  if (val >= 1000) return (val / 1000).toFixed(1) + 'K'
  return val.toString()
}

// 获取余额信息
const fetchBalance = async () => {
  try {
    const res = await request.get('/models/tokens/balance')
    const data = res
    currentBalance.value = data?.totalRemain || 0
    maxQuota.value = data?.maxQuota || 0
    unlimitedQuota.value = data?.unlimitedQuota || false
  } catch {
    // 静默处理
  }
}

// 获取用量统计
const fetchUsage = async () => {
  try {
    const res = await request.get('/models/tokens/usage')
    const data = res
    todayUsage.value = data?.todayUsage || 0
    monthUsage.value = data?.monthUsage || 0
  } catch {
    // 静默处理
  }
}

// 获取用量历史
const fetchUsageHistory = async () => {
  try {
    const res = await request.get('/models/tokens/usage-history', {
      params: { range: chartRange.value }
    })
    const data = res
    usageHistory.value = Array.isArray(data) ? data : (data?.list || [])
  } catch {
    // 静默处理
  }
}

// 兑换优惠券
const handleRedeem = async () => {
  if (!couponCode.value.trim()) {
    ElMessage.warning('请输入优惠券码')
    return
  }
  redeeming.value = true
  try {
    await request.post('/models/coupons/redeem', { code: couponCode.value.trim() })
    ElMessage.success('兑换成功')
    logAudit({ module: 'quota', action: 'redeem', targetName: couponCode.value.trim() })
    couponCode.value = ''
    fetchBalance()
    fetchUsage()
  } catch (error) {
    ElMessage.error('兑换失败，请检查优惠券码')
  } finally {
    redeeming.value = false
  }
}

// 监听时间范围变化
watch(chartRange, () => {
  fetchUsageHistory()
})

onMounted(() => {
  fetchBalance()
  fetchUsage()
  fetchUsageHistory()
})
</script>

<style lang="scss" scoped>
.quota-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// 余额卡片
.balance-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  .balance-main {
    text-align: center;
    padding: 20px 0;

    .balance-label {
      font-size: 14px;
      color: rgba(255, 255, 255, 0.5);
      margin-bottom: 12px;
    }

    .balance-value {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 4px;
      margin-bottom: 16px;

      .currency {
        font-size: 24px;
        color: rgba(255, 255, 255, 0.6);
      }

      .amount {
        font-size: 48px;
        font-weight: 700;
        color: #fff;
        font-variant-numeric: tabular-nums;
      }
    }

    .balance-progress {
      margin-bottom: 8px;
    }

    .balance-hint {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.4);
    }
  }
}

// 统计卡片
.stat-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  :deep(.el-card__body) {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 24px;
  }

  .stat-icon {
    width: 64px;
    height: 64px;
    border-radius: 12px;
    background: rgba(99, 102, 241, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .stat-content {
    .stat-label {
      font-size: 14px;
      color: rgba(255, 255, 255, 0.5);
      margin-bottom: 4px;
    }

    .stat-value {
      font-size: 28px;
      font-weight: 700;
      color: #fff;
      font-variant-numeric: tabular-nums;
    }

    .stat-unit {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.4);
    }
  }
}

// 充值卡片
.recharge-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  .card-header {
    display: flex;
    align-items: center;

    .card-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 15px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.9);
    }
  }

  .recharge-content {
    .coupon-input {
      width: 300px;
    }
  }
}

// 图表卡片
.chart-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    .card-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 15px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.9);
    }
  }

  .chart-placeholder {
    min-height: 300px;
  }
}

// 表格样式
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

// 对话框样式
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .el-dialog__title { color: #fff; }
  .el-form-item__label { color: rgba(255, 255, 255, 0.75); }

  .el-input__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
}

// 移动端适配
@media (max-width: 767px) {
  .balance-value .amount {
    font-size: 36px;
  }

  .recharge-content .coupon-input {
    width: 100%;
  }
}
</style>
