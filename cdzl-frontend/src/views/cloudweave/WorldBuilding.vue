<!--
  云织梦 — 世界观管理
  人物卡片 + 关系图谱 + 时间线
-->
<template>
  <div class="world-building">
    <el-tabs v-model="activeTab" class="world-tabs">
      <!-- 人物管理 -->
      <el-tab-pane label="人物" name="characters">
        <div class="section-header">
          <el-input v-model="searchChar" placeholder="搜索人物..." clearable class="search-input">
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-button type="primary" @click="showCharDialog = true">
            <el-icon><Plus /></el-icon> 新增人物
          </el-button>
        </div>
        <div class="char-grid">
          <CharacterCard
            v-for="char in filteredChars"
            :key="char.id"
            :character="char"
            @click="openDetail(char)"
            @edit="editChar(char)"
            @delete="deleteChar(char)"
          />
          <div v-if="filteredChars.length === 0" class="empty-hint">
            <p v-if="searchChar">没有匹配的人物</p>
            <p v-else>暂无人物，点击右上角添加</p>
          </div>
        </div>
      </el-tab-pane>

      <!-- 关系图谱 -->
      <el-tab-pane label="关系图谱" name="relations">
        <RelationshipGraph
          :characters="characters"
          :relations="relations"
          @add-relation="handleAddRelation"
          @delete-relation="handleDeleteRelation"
        />
      </el-tab-pane>

      <!-- 时间线 -->
      <el-tab-pane label="时间线" name="timeline">
        <TimelineView
          :events="timelineEvents"
          :character-map="characterMap"
          @add-event="handleAddEvent"
          @edit-event="handleEditEvent"
          @delete-event="handleDeleteEvent"
        />
      </el-tab-pane>
    </el-tabs>

    <!-- 人物详情抽屉 -->
    <CharacterDetail
      :visible="detailVisible"
      :character="detailChar"
      :relations="detailRelations"
      :all-characters="characters"
      @close="detailVisible = false"
      @edit="editChar(detailChar!)"
    />

    <!-- 创建/编辑人物弹窗 -->
    <CreateCharacterDialog
      :visible="showCharDialog"
      :character="editingChar"
      :saving="savingChar"
      @close="showCharDialog = false"
      @submit="handleCharSubmit"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Plus } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'
import type { Character, CharacterRelation } from '@/api/cloudweave'
import CharacterCard from './world/CharacterCard.vue'
import CharacterDetail from './world/CharacterDetail.vue'
import CreateCharacterDialog from './world/CreateCharacterDialog.vue'
import RelationshipGraph from './world/RelationshipGraph.vue'
import TimelineView from './world/TimelineView.vue'
import type { TimelineEvent } from './world/TimelineView.vue'

const route = useRoute()
const cwStore = useCloudWeaveStore()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)

const activeTab = ref('characters')
const searchChar = ref('')
const showCharDialog = ref(false)
const editingChar = ref<Character | null>(null)
const savingChar = ref(false)

// 人物数据
const characters = computed(() => cwStore.characters)
const relations = computed(() => cwStore.relations)

const filteredChars = computed(() => {
  if (!searchChar.value) return characters.value
  const q = searchChar.value.toLowerCase()
  return characters.value.filter(c =>
    c.name.toLowerCase().includes(q) ||
    c.alias?.toLowerCase().includes(q) ||
    c.description?.toLowerCase().includes(q)
  )
})

// 人物详情
const detailVisible = ref(false)
const detailChar = ref<Character | null>(null)
const detailRelations = computed(() => {
  if (!detailChar.value) return []
  return relations.value.filter(r =>
    r.fromId === detailChar.value!.id || r.toId === detailChar.value!.id
  )
})

// 人物ID->名字映射
const characterMap = computed(() => {
  const map: Record<string, string> = {}
  characters.value.forEach(c => { map[c.id] = c.name })
  return map
})

// 时间线事件（占位数据）
const timelineEvents = ref<TimelineEvent[]>([])

const openDetail = (char: Character) => {
  detailChar.value = char
  detailVisible.value = true
}

const editChar = (char: Character) => {
  editingChar.value = char
  showCharDialog.value = true
  detailVisible.value = false
}

const deleteChar = async (char: Character) => {
  try {
    await ElMessageBox.confirm(`确定删除人物「${char.name}」？`, '确认删除', { type: 'warning' })
    await cwStore.removeCharacter(projectId.value, char.id)
    ElMessage.success('已删除')
    if (detailChar.value?.id === char.id) detailVisible.value = false
  } catch { /* cancelled */ }
}

const handleCharSubmit = async (data: Partial<Character>) => {
  savingChar.value = true
  try {
    if (editingChar.value) {
      await cwStore.editCharacter(projectId.value, editingChar.value.id, data)
      ElMessage.success('人物已更新')
    } else {
      await cwStore.addCharacter(projectId.value, data)
      ElMessage.success('人物创建成功')
    }
    showCharDialog.value = false
    editingChar.value = null
  } catch { ElMessage.error('操作失败') }
  savingChar.value = false
}

// 关系
const handleAddRelation = async (data: { fromId: string; toId: string; relation: string; description?: string }) => {
  try {
    await cwStore.addRelation(projectId.value, data)
  } catch { ElMessage.error('添加关系失败') }
}

const handleDeleteRelation = async (id: string) => {
  try {
    await cwStore.removeRelation(projectId.value, id)
    ElMessage.success('关系已删除')
  } catch { ElMessage.error('删除失败') }
}

// 时间线（占位）
const handleAddEvent = () => ElMessage.info('添加时间线事件（待实现）')
const handleEditEvent = (_e: TimelineEvent) => ElMessage.info('编辑事件（待实现）')
const handleDeleteEvent = (_e: TimelineEvent) => ElMessage.info('删除事件（待实现）')

onMounted(() => {
  if (projectId.value) {
    cwStore.fetchCharacters(projectId.value)
    cwStore.fetchRelations(projectId.value)
  }
})
</script>

<style lang="scss" scoped>
.world-building {
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  gap: 12px;
}

.search-input { max-width: 280px; }

.char-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.empty-hint {
  grid-column: 1 / -1;
  text-align: center;
  color: rgba(255, 255, 255, 0.3);
  padding: 60px 24px;
  font-size: 14px;
}

// Tabs 深色覆写
.world-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 20px;
  }
}

@media (max-width: 767px) {
  .world-building { padding: 16px; }
  .section-header { flex-direction: column; .search-input { max-width: 100%; width: 100%; } }
  .char-grid { grid-template-columns: 1fr; }
}
</style>
