<!--
  云织梦 — 世界观管理
  人物卡片 + 关系图谱 + 时间线
-->
<template>
  <div class="world-building">
    <el-tabs v-model="activeTab">
      <!-- 人物管理 -->
      <el-tab-pane label="人物" name="characters">
        <div class="section-header">
          <el-input v-model="searchChar" placeholder="搜索人物..." clearable class="search-input" />
          <el-button type="primary" size="small" @click="showCharDialog = true">
            <el-icon><Plus /></el-icon> 新增人物
          </el-button>
        </div>
        <div class="char-grid">
          <div v-for="char in filteredChars" :key="char.id" class="char-card glass-card">
            <div class="char-avatar">{{ char.name[0] }}</div>
            <h4 class="char-name">{{ char.name }}</h4>
            <p class="char-alias" v-if="char.alias">{{ char.alias }}</p>
            <p class="char-desc">{{ char.description }}</p>
            <div class="char-tags">
              <el-tag v-for="tag in char.tags" :key="tag" size="small">{{ tag }}</el-tag>
            </div>
          </div>
          <div v-if="filteredChars.length === 0" class="empty-hint">暂无人物，点击右上角添加</div>
        </div>
      </el-tab-pane>

      <!-- 关系图谱 -->
      <el-tab-pane label="关系图谱" name="relations">
        <div class="graph-container">
          <div class="graph-placeholder">
            <el-icon :size="48"><Share /></el-icon>
            <p>关系图谱（力导向图）</p>
            <p class="hint-text">需要 ECharts/D3.js 集成</p>
          </div>
        </div>
      </el-tab-pane>

      <!-- 时间线 -->
      <el-tab-pane label="时间线" name="timeline">
        <div class="timeline-container">
          <el-timeline>
            <el-timeline-item
              v-for="event in timelineEvents"
              :key="event.id"
              :timestamp="event.time"
              placement="top"
            >
              <el-card shadow="never">
                <h4>{{ event.title }}</h4>
                <p>{{ event.description }}</p>
              </el-card>
            </el-timeline-item>
          </el-timeline>
          <div v-if="timelineEvents.length === 0" class="empty-hint">暂无时间线事件</div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 新增人物弹窗 -->
    <el-dialog v-model="showCharDialog" title="新增人物" width="500px">
      <el-form :model="charForm" label-width="80px">
        <el-form-item label="姓名"><el-input v-model="charForm.name" /></el-form-item>
        <el-form-item label="别名"><el-input v-model="charForm.alias" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="charForm.description" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="标签"><el-input v-model="charForm.tagsInput" placeholder="逗号分隔" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCharDialog = false">取消</el-button>
        <el-button type="primary" @click="handleCreateChar">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Plus, Share } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useCloudWeaveStore } from '@/stores/cloudweave'

const route = useRoute()
const cwStore = useCloudWeaveStore()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)

const activeTab = ref('characters')
const searchChar = ref('')
const showCharDialog = ref(false)
const charForm = reactive({ name: '', alias: '', description: '', tagsInput: '' })

const characters = computed(() => cwStore.characters)
const filteredChars = computed(() => {
  if (!searchChar.value) return characters.value
  const q = searchChar.value.toLowerCase()
  return characters.value.filter(c => c.name.toLowerCase().includes(q) || c.description?.toLowerCase().includes(q))
})

// 占位时间线数据
const timelineEvents = ref<{ id: string; time: string; title: string; description: string }[]>([])

const handleCreateChar = async () => {
  if (!charForm.name.trim()) return ElMessage.warning('请输入姓名')
  try {
    await cwStore.addCharacter(projectId.value, {
      name: charForm.name,
      alias: charForm.alias,
      description: charForm.description,
      tags: charForm.tagsInput ? charForm.tagsInput.split(',').map(s => s.trim()) : [],
    })
    ElMessage.success('人物创建成功')
    showCharDialog.value = false
    Object.assign(charForm, { name: '', alias: '', description: '', tagsInput: '' })
  } catch { ElMessage.error('创建失败') }
}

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
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
}

.glass-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 20px;
  transition: all 0.3s;
  &:hover {
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.2);
  }
}

.char-avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: linear-gradient(135deg, #6366F1, #818CF8);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 20px;
  font-weight: 600;
  margin-bottom: 12px;
}

.char-name { font-size: 16px; font-weight: 600; color: #fff; margin: 0 0 4px; }
.char-alias { font-size: 12px; color: rgba(255, 255, 255, 0.4); margin: 0 0 8px; }
.char-desc { font-size: 13px; color: rgba(255, 255, 255, 0.55); margin: 0 0 12px; line-height: 1.5; }

.char-tags { display: flex; flex-wrap: wrap; gap: 4px; }

.graph-container {
  min-height: 400px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.graph-placeholder {
  text-align: center;
  color: rgba(255, 255, 255, 0.25);
  p { margin: 12px 0 4px; }
  .hint-text { font-size: 12px; color: rgba(255, 255, 255, 0.15); }
}

.empty-hint {
  text-align: center;
  color: rgba(255, 255, 255, 0.3);
  padding: 40px;
  font-size: 14px;
}

@media (max-width: 767px) {
  .world-building { padding: 16px; }
  .section-header { flex-direction: column; .search-input { max-width: 100%; width: 100%; } }
  .char-grid { grid-template-columns: 1fr; }
}
</style>
