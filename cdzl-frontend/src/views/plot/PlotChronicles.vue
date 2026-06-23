<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">双螺旋编年史</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📜 双螺旋编年史</h2>

        <div class="toolbar">
          <span class="toolbar-title">事件列表（共 {{ events.length }} 个）</span>
          <el-button size="small" type="primary" @click="openCreateDialog()"><el-icon><Plus /></el-icon>添加事件</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else class="chronicles-layout">
          <div class="helix-column">
            <h3>🧬 情节与世界 (Helix A)</h3>
            <div v-if="helixA.length === 0" class="empty-area">暂无事件</div>
            <div v-for="ev in helixA" :key="ev.id" class="event-card" @click="openEditDialog(ev)">
              <div class="event-importance">⭐{{ ev.importance }}</div>
              <strong>{{ ev.title }}</strong>
              <span class="event-meta">第 {{ ev.chapter_number || '-' }} 章 · {{ ev.event_type }}</span>
              <p v-if="ev.description">{{ ev.description }}</p>
            </div>
          </div>
          <div class="helix-column">
            <h3>👤 角色 (Helix B)</h3>
            <div v-if="helixB.length === 0" class="empty-area">暂无事件</div>
            <div v-for="ev in helixB" :key="ev.id" class="event-card" @click="openEditDialog(ev)">
              <div class="event-importance">⭐{{ ev.importance }}</div>
              <strong>{{ ev.title }}</strong>
              <span class="event-meta">第 {{ ev.chapter_number || '-' }} 章 · {{ ev.event_type }}</span>
              <p v-if="ev.description">{{ ev.description }}</p>
            </div>
          </div>
        </div>
      </main>
    </div>

    <el-dialog v-model="showDialog" :title="editingEvent ? '编辑事件' : '创建事件'" width="420px">
      <el-form :model="form" label-position="top">
        <el-form-item label="事件类型"><el-select v-model="form.event_type"><el-option v-for="t in eventTypes" :key="t" :label="t" :value="t" /></el-select></el-form-item>
        <el-form-item label="标题"><el-input v-model="form.title" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="重要度"><el-rate v-model="form.importance" :max="5" /></el-form-item>
        <el-form-item label="章节号"><el-input-number v-model="form.chapter_number" :min="1" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button v-if="editingEvent" type="danger" text @click="deleteEvent">删除</el-button>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" @click="saveEvent" :loading="saving">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { chroniclesApi, type ChronicleEvent } from '@/api/plot/chronicles'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const loading = ref(true)
const events = ref<ChronicleEvent[]>([])
const helixA = ref<ChronicleEvent[]>([])
const helixB = ref<ChronicleEvent[]>([])
const showDialog = ref(false)
const saving = ref(false)
const editingEvent = ref<ChronicleEvent | null>(null)
const eventTypes = ['plot_twist', 'character_arc', 'world_event', 'relationship', 'conflict', 'resolution', 'revelation']
const form = ref({ title: '', description: '', event_type: 'plot_twist', importance: 3, chapter_number: 0 })

function splitHelix() {
  const plotTypes = ['plot_twist', 'world_event', 'conflict', 'resolution', 'revelation']
  const charTypes = ['character_arc', 'relationship']
  helixA.value = events.value.filter(e => plotTypes.includes(e.event_type))
  helixB.value = events.value.filter(e => charTypes.includes(e.event_type))
}

async function load() {
  loading.value = true
  try {
    const [novel, evts] = await Promise.all([novelApi.get(novelId), chroniclesApi.listEvents(novelId)])
    novelTitle.value = novel.title
    events.value = evts
    splitHelix()
  } catch (e: any) { ElMessage.error(e.message || '加载失败') }
  finally { loading.value = false }
}

function openCreateDialog() {
  editingEvent.value = null
  form.value = { title: '', description: '', event_type: 'plot_twist', importance: 3, chapter_number: 0 }
  showDialog.value = true
}
function openEditDialog(ev: ChronicleEvent) {
  editingEvent.value = ev
  form.value = { title: ev.title, description: ev.description || '', event_type: ev.event_type, importance: ev.importance, chapter_number: ev.chapter_number || 0 }
  showDialog.value = true
}
async function saveEvent() {
  saving.value = true
  try {
    if (editingEvent.value) await chroniclesApi.updateEvent(novelId, editingEvent.value.id, form.value)
    else await chroniclesApi.createEvent(novelId, form.value)
    showDialog.value = false; ElMessage.success('保存成功'); load()
  } catch (e: any) { ElMessage.error(e.message || '保存失败') }
  finally { saving.value = false }
}
async function deleteEvent() {
  if (!editingEvent.value) return
  try { await chroniclesApi.deleteEvent(novelId, editingEvent.value.id); showDialog.value = false; ElMessage.success('已删除'); load() }
  catch (e: any) { ElMessage.error(e.message || '删除失败') }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.chronicles-layout { display: flex; gap: 24px; }
.helix-column { flex: 1; }
.helix-column h3 { margin-bottom: 12px; color: #a78bfa; }
.event-card { padding: 12px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; margin-bottom: 8px; cursor: pointer; }
.event-card:hover { border-color: rgba(167,139,250,0.3); }
.event-importance { color: #fbbf24; font-size: 12px; }
.event-meta { font-size: 11px; color: #777; margin-left: 8px; }
.event-card p { font-size: 13px; color: #999; margin-top: 4px; }
</style>
