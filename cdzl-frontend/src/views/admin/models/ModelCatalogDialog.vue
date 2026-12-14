<template>
  <el-dialog
    :model-value="modelValue"
    title="从模型目录导入"
    width="980px"
    class="catalog-dialog"
    @update:model-value="onVisibleChange"
    @open="handleOpen"
  >
    <div class="catalog-toolbar">
      <el-radio-group v-model="source" size="default" @change="handleSourceChange">
        <el-radio-button value="openrouter">OpenRouter</el-radio-button>
        <el-radio-button value="litellm">LiteLLM</el-radio-button>
      </el-radio-group>
      <span class="source-note">{{ currentSourceNote }}</span>
    </div>

    <div class="catalog-filters">
      <el-input
        v-model="query"
        placeholder="搜索模型名 / 厂商"
        clearable
        style="width: 220px"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
      <el-select v-model="vendor" placeholder="全部厂商" clearable filterable style="width: 150px">
        <el-option v-for="v in vendors" :key="v" :label="v" :value="v" />
      </el-select>
      <el-select v-model="type" placeholder="全部类型" clearable style="width: 130px">
        <el-option v-for="t in types" :key="t" :label="typeLabel(t)" :value="t" />
      </el-select>
      <span class="catalog-count">
        共 {{ total }} 个 · 已登记 {{ existsCount }} 个
      </span>
    </div>

    <el-table
      v-loading="loading"
      :data="items"
      height="420"
      row-key="name"
      size="small"
      @selection-change="handleSelectionChange"
    >
      <el-table-column type="selection" width="42" :selectable="isSelectable" reserve-selection />
      <el-table-column prop="name" label="模型名称" min-width="200" show-overflow-tooltip />
      <el-table-column prop="vendor" label="厂商" width="110" />
      <el-table-column label="类型" width="90">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">{{ typeLabel(row.type) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="上下文" width="100">
        <template #default="{ row }">{{ formatK(row.contextWindow) }}</template>
      </el-table-column>
      <el-table-column label="输入 $/1M" width="100">
        <template #default="{ row }">{{ row.cacheMissPrice || '—' }}</template>
      </el-table-column>
      <el-table-column label="输出 $/1M" width="100">
        <template #default="{ row }">{{ row.outputPrice || '—' }}</template>
      </el-table-column>
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag v-if="row.locked" size="small" type="info" effect="plain">手动维护</el-tag>
          <el-tag v-else-if="row.exists" size="small" type="success" effect="plain">已登记</el-tag>
          <el-tag v-else size="small" type="primary" effect="plain">可导入</el-tag>
        </template>
      </el-table-column>
    </el-table>

    <template #footer>
      <div class="catalog-footer">
        <span class="catalog-hint">已选 {{ selected.length }} 个（已登记的非手动模型会被价格/参数更新，手动维护的不会被覆盖）</span>
        <div>
          <el-button @click="emit('update:modelValue', false)">取消</el-button>
          <el-button type="primary" :loading="importing" :disabled="selected.length === 0" @click="handleImport">
            导入 {{ selected.length > 0 ? `(${selected.length})` : '' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import request from '@/api/request'
import { handleApiError } from '@/utils/api-error'

interface CatalogItem {
  name: string
  vendor: string
  baseUrl: string
  type: string
  contextWindow: number
  cacheMissPrice: number
  outputPrice: number
  exists: boolean
  locked: boolean
}

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void; (e: 'imported'): void }>()

const onVisibleChange = (v: boolean) => emit('update:modelValue', v)

const source = ref<'openrouter' | 'litellm'>('openrouter')
const query = ref('')
const vendor = ref('')
const type = ref('')
const vendors = ref<string[]>([])
const types = ref<string[]>([])
const items = ref<CatalogItem[]>([])
const total = ref(0)
const loading = ref(false)
const importing = ref(false)
const selected = ref<CatalogItem[]>([])

const SOURCE_NOTES: Record<string, string> = {
  openrouter: '主流对话模型清单，结构化最好（上下文/价格/工具调用）',
  litellm: '价格与参数基准库；已过滤掉云平台/图像视频等无法直连的条目',
}
const currentSourceNote = computed(() => SOURCE_NOTES[source.value] || '')
const existsCount = computed(() => items.value.filter((i) => i.exists).length)

const typeLabel = (t: string) => {
  const map: Record<string, string> = {
    chat: '对话', embedding: '嵌入', image: '图像', video: '视频', audio: '音频', multimodal: '多模态',
  }
  return map[t] || t
}
const formatK = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}K` : n ? String(n) : '—')
const isSelectable = (row: CatalogItem) => !row.locked

let timer: any = null
const fetchPreview = async () => {
  loading.value = true
  try {
    const res: any = await request.post('/models/catalog/preview', {
      source: source.value,
      query: query.value || undefined,
      vendor: vendor.value || undefined,
      type: type.value || undefined,
    })
    items.value = res?.items || []
    total.value = res?.total ?? items.value.length
    vendors.value = res?.vendors || []
    types.value = res?.types || []
  } catch (err) {
    handleApiError(err, '获取模型目录失败')
  } finally {
    loading.value = false
  }
}

const scheduleFetch = () => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => fetchPreview(), 280)
}

watch([query, vendor, type], () => {
  if (props.modelValue) scheduleFetch()
})

const handleOpen = () => {
  query.value = ''
  vendor.value = ''
  type.value = ''
  selected.value = []
  fetchPreview()
}

const handleSourceChange = () => {
  vendor.value = ''
  type.value = ''
  selected.value = []
  fetchPreview()
}

const handleSelectionChange = (rows: CatalogItem[]) => {
  selected.value = rows.filter((r) => !r.locked)
}

const handleImport = async () => {
  if (selected.value.length === 0) return
  importing.value = true
  try {
    const names = selected.value.map((r) => r.name)
    const res: any = await request.post('/models/catalog/import', { source: source.value, names })
    ElMessage.success(`导入完成：新增 ${res?.created ?? 0}，更新 ${res?.updated ?? 0}，跳过 ${res?.skipped ?? 0}`)
    emit('imported')
    emit('update:modelValue', false)
  } catch (err) {
    handleApiError(err, '导入失败')
  } finally {
    importing.value = false
  }
}
</script>

<style lang="scss" scoped>
.catalog-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.source-note {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
.catalog-filters {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.catalog-count {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
.catalog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.catalog-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
  text-align: left;
}
</style>
