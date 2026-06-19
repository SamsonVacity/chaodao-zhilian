<template>
  <div class="story-detail-panel">
    <div class="detail-header">
      <span strong style="font-size: 14px">详情面板</span>
    </div>

    <!-- 未选中状态 -->
    <div v-if="!selectedItem" class="detail-empty">
      <el-empty description="选择时间轴中的事件或快照查看详情" size="small" />
    </div>

    <!-- 选中事件 -->
    <div v-else-if="selectedItem.type === 'event'" class="detail-content">
      <el-card size="small" border="true">
        <template #header>
          <el-space align="center" :size="8">
            <el-tag type="success" size="small" round>{{ selectedItem.data.time }}</el-tag>
            <span strong>{{ selectedItem.data.title }}</span>
          </el-space>
        </template>

        <el-space vertical :size="12">
          <div v-if="selectedItem.data.description">
            <span depth="3" style="font-size: 12px">描述</span>
            <span style="font-size: 13px">{{ selectedItem.data.description }}</span>
          </div>

          <div v-if="selectedItem.data.source_chapter">
            <span depth="3" style="font-size: 12px">来源章节</span>
            <span>第 {{ selectedItem.data.source_chapter }} 章</span>
          </div>

          <div>
            <span depth="3" style="font-size: 12px">Note ID</span>
            <span code style="font-size: 11px">{{ selectedItem.data.note_id }}</span>
          </div>
        </el-space>
      </el-card>
    </div>

    <!-- 选中快照 -->
    <div v-else-if="selectedItem.type === 'snapshot'" class="detail-content">
      <el-loading :show="loadingSnapshot">
        <el-card size="small" :bordered="true">
          <template #header>
            <el-space align="center" :size="8">
              <el-tag
                :type="selectedItem.data.kind === 'MANUAL' ? 'warning' : 'info'"
                size="small"
                round
              >
                {{ selectedItem.data.kind === 'MANUAL' ? '🟣 手动快照' : '🔵 自动快照' }}
              </el-tag>
              <span strong>{{ selectedItem.data.name }}</span>
            </el-space>
          </template>

          <el-space vertical :size="12">
            <div v-if="selectedItem.data.description">
              <span depth="3" style="font-size: 12px">描述</span>
              <span style="font-size: 13px">{{ selectedItem.data.description }}</span>
            </div>

            <div v-if="selectedItem.data.created_at">
              <span depth="3" style="font-size: 12px">创建时间</span>
              <span style="font-size: 13px">{{ formatTime(selectedItem.data.created_at) }}</span>
            </div>

            <div v-if="selectedItem.data.anchor_chapter">
              <span depth="3" style="font-size: 12px">锚定章节</span>
              <span>第 {{ selectedItem.data.anchor_chapter }} 章</span>
            </div>

            <!-- 快照详情数据 -->
            <el-divider style="margin: 8px 0" />

            <div v-if="snapshotDetail">
              <el-collapse>
                <el-collapse-item title="章节指针" name="chapters">
                  <span style="font-size: 12px">
                    共 {{ snapshotDetail.chapter_pointers?.length || 0 }} 个章节
                  </span>
                  <div v-if="snapshotDetail.chapter_pointers?.length" class="chapter-list">
                    <el-tag
                      v-for="(ptr, idx) in snapshotDetail.chapter_pointers.slice(0, 10)"
                      :key="idx"
                      size="tiny"
                      style="margin: 2px"
                    >
                      {{ ptr.slice(0, 8) }}
                    </el-tag>
                    <span v-if="snapshotDetail.chapter_pointers.length > 10" depth="3" style="font-size: 11px">
                      ... 还有 {{ snapshotDetail.chapter_pointers.length - 10 }} 个
                    </span>
                  </div>
                </el-collapse-item>

                <el-collapse-item title="引擎状态" name="engine">
                  <el-space vertical :size="8">
                    <div>
                      <span depth="3" style="font-size: 11px">故事状态</span>
                      <span code style="font-size: 10px">
                        {{ Object.keys(snapshotDetail.story_state || {}).length }} 个字段
                      </span>
                    </div>
                    <div>
                      <span depth="3" style="font-size: 11px">角色面具</span>
                      <span code style="font-size: 10px">
                        {{ Object.keys(snapshotDetail.character_masks || {}).length }} 个角色
                      </span>
                    </div>
                    <div>
                      <span depth="3" style="font-size: 11px">情绪账本</span>
                      <span code style="font-size: 10px">
                        {{ Object.keys(snapshotDetail.emotion_ledger || {}).length }} 条记录
                      </span>
                    </div>
                    <div>
                      <span depth="3" style="font-size: 11px">活跃伏笔</span>
                      <span code style="font-size: 10px">
                        {{ snapshotDetail.active_foreshadows?.length || 0 }} 个
                      </span>
                    </div>
                  </el-space>
                </el-collapse-item>
              </el-collapse>
            </div>

            <el-divider style="margin: 8px 0" />

            <el-space :size="8">
              <el-button
                size="small"
                type="error"
                :loading="rollingBack"
                @click="handleRollback"
              >
                回滚到此快照
              </el-button>
            </el-space>
          </el-space>
        </el-card>
      </el-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useDialog, useMessage } from '@/plotpilot/compat/naive-el'
import { ref, watch } from 'vue'
import { snapshotApi, type UnifiedSnapshot } from '@plotpilot/api/snapshot'

interface Props {
  slug: string
  selectedItem: { type: 'event' | 'snapshot'; data: any } | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'refresh': []
}>()

const message = useMessage()
const dialog = useDialog()

const loadingSnapshot = ref(false)
const snapshotDetail = ref<UnifiedSnapshot | null>(null)
const rollingBack = ref(false)

function formatTime(timestamp: string | null): string {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  return date.toLocaleString('zh-CN')
}

async function loadSnapshotDetail(snapshotId: string) {
  loadingSnapshot.value = true
  try {
    const detail = await snapshotApi.get(props.slug, snapshotId)
    snapshotDetail.value = detail
  } catch (err: any) {
    message.error(err.message || '加载快照详情失败')
    snapshotDetail.value = null
  } finally {
    loadingSnapshot.value = false
  }
}

function handleRollback() {
  if (!props.selectedItem || props.selectedItem.type !== 'snapshot') return

  const snapshot = props.selectedItem.data
  dialog.warning({
    title: '确认回滚到此快照？',
    content: `将删除当前作品中未包含在该快照「章节指针」内的章节正文（${snapshot.name || snapshot.id}）。此操作不可撤销。`,
    positiveText: '回滚',
    negativeText: '取消',
    onPositiveClick: async () => {
      rollingBack.value = true
      try {
        const res = await snapshotApi.rollback(props.slug, snapshot.id)
        message.success(`已回滚，移除 ${res.deleted_count} 个章节`)
        emit('refresh')
      } catch (err: any) {
        message.error(err.message || '回滚失败')
      } finally {
        rollingBack.value = false
      }
    },
  })
}

watch(
  () => props.selectedItem,
  (newVal) => {
    if (newVal && newVal.type === 'snapshot') {
      void loadSnapshotDetail(newVal.data.id)
    } else {
      snapshotDetail.value = null
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.story-detail-panel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--app-surface);
}

.detail-header {
  padding: 12px 16px;
  border-bottom: 1px solid var(--plotpilot-split-border);
  flex-shrink: 0;
}

.detail-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.detail-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}

.chapter-list {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>
