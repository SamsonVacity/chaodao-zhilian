<!--
  云织梦 — 导出中心
  多平台格式导出配置
-->
<template>
  <div class="export-center">
    <h2 class="page-title">导出中心</h2>
    <p class="page-subtitle">选择导出格式，一键生成成品文件</p>

    <div class="format-grid">
      <div
        v-for="fmt in formats"
        :key="fmt.value"
        :class="['format-card', { active: selectedFormat === fmt.value }]"
        @click="selectedFormat = fmt.value"
      >
        <div class="format-icon" :style="{ background: fmt.gradient }">{{ fmt.icon }}</div>
        <div class="format-info">
          <h4>{{ fmt.label }}</h4>
          <p>{{ fmt.desc }}</p>
        </div>
      </div>
    </div>

    <!-- 导出选项 -->
    <div class="export-options" v-if="selectedFormat">
      <el-card shadow="never" class="options-card">
        <template #header>导出配置</template>
        <el-form label-width="100px">
          <el-form-item label="包含章节">
            <el-checkbox-group v-model="includeChapters">
              <el-checkbox value="all">全部章节</el-checkbox>
              <el-checkbox value="completed">已完成章节</el-checkbox>
            </el-checkbox-group>
          </el-form-item>
          <el-form-item label="包含封面">
            <el-switch v-model="includeCover" />
          </el-form-item>
          <el-form-item label="作者署名">
            <el-input v-model="authorName" placeholder="作者名" />
          </el-form-item>
        </el-form>
        <div class="export-actions">
          <el-button type="primary" :loading="exporting" @click="handleExport">
            <el-icon><Download /></el-icon> 开始导出
          </el-button>
        </div>
      </el-card>
    </div>

    <!-- 导出历史 -->
    <div class="export-history">
      <h3>导出历史</h3>
      <el-table :data="exportJobs" stripe empty-text="暂无导出记录" class="history-table">
        <el-table-column prop="format" label="格式" width="100" />
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'completed' ? 'success' : row.status === 'failed' ? 'danger' : 'warning'">
              {{ row.status === 'completed' ? '完成' : row.status === 'failed' ? '失败' : '处理中' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="时间" width="160">
          <template #default="{ row }">{{ new Date(row.createdAt).toLocaleString('zh-CN') }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-button v-if="row.downloadUrl" link type="primary" size="small">下载</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Download } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useCloudWeaveStore } from '@/stores/cloudweave'

const route = useRoute()
const cwStore = useCloudWeaveStore()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)

const selectedFormat = ref('')
const includeChapters = ref(['all'])
const includeCover = ref(true)
const authorName = ref('')
const exporting = ref(false)
const exportJobs = ref<any[]>([])

const formats = [
  { value: 'epub', label: 'EPUB', desc: '通用电子书格式，适合阅读器', icon: '📱', gradient: 'linear-gradient(135deg, #6366F1, #818CF8)' },
  { value: 'pdf', label: 'PDF', desc: '排版固定，适合打印', icon: '📄', gradient: 'linear-gradient(135deg, #EF4444, #F87171)' },
  { value: 'txt', label: 'TXT', desc: '纯文本，通用格式', icon: '📝', gradient: 'linear-gradient(135deg, #10B981, #34D399)' },
  { value: 'qidian', label: '起点格式', desc: '起点中文网投稿格式', icon: '📖', gradient: 'linear-gradient(135deg, #F59E0B, #FBBF24)' },
  { value: 'tomato', label: '番茄格式', desc: '番茄小说投稿格式', icon: '🍅', gradient: 'linear-gradient(135deg, #EF4444, #F97316)' },
  { value: 'jjwxc', label: '晋江格式', desc: '晋江文学城投稿格式', icon: '🌸', gradient: 'linear-gradient(135deg, #EC4899, #F472B6)' },
]

const handleExport = async () => {
  exporting.value = true
  try {
    // TODO: 接入导出 API
    ElMessage.success('导出任务已提交')
  } catch { ElMessage.error('导出失败') }
  exporting.value = false
}

onMounted(() => {
  // TODO: 获取导出历史
})
</script>

<style lang="scss" scoped>
.export-center {
  max-width: 900px;
  margin: 0 auto;
  padding: 32px 24px;
}

.page-title { font-size: 22px; font-weight: 600; color: #fff; margin: 0 0 6px; }
.page-subtitle { font-size: 14px; color: rgba(255, 255, 255, 0.45); margin: 0 0 32px; }

.format-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
  margin-bottom: 32px;
}

.format-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 20px;
  display: flex;
  gap: 16px;
  cursor: pointer;
  transition: all 0.3s;

  &:hover { background: rgba(99, 102, 241, 0.06); border-color: rgba(99, 102, 241, 0.2); }
  &.active {
    background: rgba(99, 102, 241, 0.1);
    border-color: #6366F1;
    box-shadow: 0 0 20px rgba(99, 102, 241, 0.15);
  }
}

.format-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  flex-shrink: 0;
}

.format-info {
  h4 { font-size: 15px; font-weight: 600; color: #fff; margin: 0 0 4px; }
  p { font-size: 13px; color: rgba(255, 255, 255, 0.5); margin: 0; }
}

.options-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  margin-bottom: 32px;
}

.export-actions {
  text-align: right;
  margin-top: 16px;
}

.export-history {
  h3 { font-size: 16px; font-weight: 600; color: rgba(255, 255, 255, 0.85); margin: 0 0 16px; }
}

.history-table {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.5);
}

@media (max-width: 767px) {
  .export-center { padding: 20px 16px; }
  .format-grid { grid-template-columns: 1fr; }
}
</style>
