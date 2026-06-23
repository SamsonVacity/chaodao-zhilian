<!--
  系统设置
  管理系统级配置：负载均衡策略等
-->
<template>
  <div class="settings-view">
    <!-- 负载均衡策略 -->
    <el-card class="setting-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <div class="card-title-row">
            <el-icon :size="18" color="#A5B4FC"><Setting /></el-icon>
            <span>负载均衡策略</span>
          </div>
          <span class="card-desc">控制请求在多渠道间的分发方式</span>
        </div>
      </template>

      <div class="strategy-options">
        <div
          v-for="strategy in strategyOptions"
          :key="strategy.value"
          class="strategy-card"
          :class="{ active: selectedStrategy === strategy.value }"
          @click="selectedStrategy = strategy.value"
        >
          <div class="strategy-icon-wrap" :style="{ background: strategy.bg }">
            <el-icon :size="24" :color="strategy.iconColor">
              <component :is="strategy.icon" />
            </el-icon>
          </div>
          <div class="strategy-info">
            <div class="strategy-name">{{ strategy.label }}</div>
            <div class="strategy-desc">{{ strategy.desc }}</div>
          </div>
          <div class="strategy-check" v-if="selectedStrategy === strategy.value">
            <el-icon :size="20" color="#10B981"><CircleCheckFilled /></el-icon>
          </div>
        </div>
      </div>

      <div class="card-footer">
        <el-button
          type="primary"
          @click="handleSave"
          :loading="saving"
          :disabled="selectedStrategy === currentStrategy"
        >
          <el-icon><Check /></el-icon>
          保存设置
        </el-button>
        <span v-if="saveSuccess" class="save-success">
          <el-icon color="#10B981"><CircleCheckFilled /></el-icon> 已保存
        </span>
      </div>
    </el-card>

    <!-- 系统信息卡片 -->
    <el-card class="setting-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <div class="card-title-row">
            <el-icon :size="18" color="#A5B4FC"><InfoFilled /></el-icon>
            <span>关于</span>
          </div>
        </div>
      </template>
      <el-descriptions :column="2" border>
        <el-descriptions-item label="模块名称">cdzl-models (AI 网关)</el-descriptions-item>
        <el-descriptions-item label="API 版本">v1</el-descriptions-item>
        <el-descriptions-item label="Base Path">/api/v1/models</el-descriptions-item>
        <el-descriptions-item label="认证方式">JWT Bearer Token</el-descriptions-item>
      </el-descriptions>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Setting, InfoFilled, Connection, DataAnalysis, Timer, CircleCheckFilled, Check } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { logAudit } from '@/utils/audit-log'

// 策略选项
const strategyOptions = [
  {
    value: 'random',
    label: '加权随机',
    desc: '按渠道权重随机分配请求，权重高的渠道获得更多流量',
    icon: 'Connection',
    iconColor: '#6366F1',
    bg: 'rgba(99, 102, 241, 0.15)',
  },
  {
    value: 'weighted',
    label: '加权轮询',
    desc: '按权重比例轮询各渠道，确保分布均匀',
    icon: 'DataAnalysis',
    iconColor: '#10B981',
    bg: 'rgba(16, 185, 129, 0.15)',
  },
  {
    value: 'latency',
    label: '最低延迟',
    desc: '优先选择响应最快的渠道，最大化响应速度',
    icon: 'Timer',
    iconColor: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
]

const selectedStrategy = ref('random')
const currentStrategy = ref('random')
const saving = ref(false)
const saveSuccess = ref(false)

// 获取当前设置
const fetchSettings = async () => {
  try {
    const res = await request.get('/models/settings')
    const data = res
    if (data?.balanceStrategy) {
      selectedStrategy.value = data.balanceStrategy
      currentStrategy.value = data.balanceStrategy
    }
  } catch {
    // 静默处理，使用默认值
  }
}

// 保存设置
const handleSave = async () => {
  saving.value = true
  saveSuccess.value = false
  try {
    await request.put('/models/settings', {
      balanceStrategy: selectedStrategy.value,
    })
    currentStrategy.value = selectedStrategy.value
    saveSuccess.value = true
    ElMessage.success('设置已保存')
    logAudit({ module: 'settings', action: 'update', targetName: `balanceStrategy:${selectedStrategy.value}` })
    setTimeout(() => { saveSuccess.value = false }, 3000)
  } catch {
    ElMessage.error('保存失败，请重试')
  } finally {
    saving.value = false
  }
}

onMounted(() => fetchSettings())
</script>

<style lang="scss" scoped>
.settings-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 800px;
}

// 设置卡片
.setting-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  :deep(.el-card__header) {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 20px;
  }

  :deep(.el-card__body) {
    padding: 20px;
  }
}

.card-header {
  .card-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
  }

  .card-desc {
    display: block;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    margin-top: 4px;
    padding-left: 26px;
  }
}

// 策略卡片
.strategy-options {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.strategy-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(99, 102, 241, 0.25);
  }

  &.active {
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.4);
    box-shadow: 0 0 16px rgba(99, 102, 241, 0.1);
  }

  .strategy-icon-wrap {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .strategy-info {
    flex: 1;
    min-width: 0;

    .strategy-name {
      font-size: 15px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.9);
    }

    .strategy-desc {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.45);
      margin-top: 4px;
      line-height: 1.4;
    }
  }

  .strategy-check {
    flex-shrink: 0;
  }
}

// 底部
.card-footer {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.save-success {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 14px;
  color: #10B981;
  animation: fadeIn 0.3s ease;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}

// 描述列表
:deep(.el-descriptions) {
  --el-descriptions-item-bordered-label-background: rgba(255, 255, 255, 0.04);

  .el-descriptions__label {
    color: rgba(255, 255, 255, 0.5);
  }
  .el-descriptions__content {
    color: rgba(255, 255, 255, 0.8);
  }
}

// 移动端
@media (max-width: 767px) {
  .strategy-card {
    flex-direction: column;
    align-items: flex-start;
    text-align: left;

    .strategy-icon-wrap {
      margin-bottom: 4px;
    }
  }
}
</style>
