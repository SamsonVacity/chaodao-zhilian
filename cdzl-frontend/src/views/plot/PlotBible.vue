<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回详情</span>
      </button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList">
            <span class="breadcrumb-link">墨枢</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack">
            <span class="breadcrumb-link">{{ novelTitle }}</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item>
            <span class="breadcrumb-current">世界观设定</span>
          </n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🌍 世界观设定</h2>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button
            v-for="t in tabs"
            :key="t.key"
            class="tab-btn"
            :class="{ active: activeTab === t.key }"
            @click="activeTab = t.key"
          >
            {{ t.label }}
          </button>
        </div>

        <!-- 作品设定 (Story Bible) -->
        <template v-if="activeTab === 'story-bible'">
          <BiblePanel :slug="novelId" />
        </template>

        <!-- 角色 -->
        <template v-if="activeTab === 'characters'">
          <div class="toolbar">
            <span class="toolbar-title">角色列表（共 {{ characters.length }} 个）</span>
            <el-button type="primary" size="small" @click="openCharacterDialog()">
              <el-icon><Plus /></el-icon>添加角色
            </el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="characters.length === 0" class="empty-area">
            <div class="empty-icon">🧑‍🤝‍🧑</div>
            <p>暂无角色，点击上方按钮添加</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>角色定位</th><th>性格特征</th><th>背景</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in characters" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ item.role || '未分类' }}</n-tag></td>
                  <td class="td-desc">{{ truncate(item.personality, 40) }}</td>
                  <td class="td-desc">{{ truncate(item.background, 40) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openCharacterDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteCharacter(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 角色关系 -->
        <template v-if="activeTab === 'relations'">
          <div class="toolbar">
            <span class="toolbar-title">角色关系列表（共 {{ relations.length }} 个）</span>
            <el-button type="primary" size="small" @click="openRelationDialog()">
              <el-icon><Plus /></el-icon>添加关系
            </el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="relations.length === 0" class="empty-area">
            <div class="empty-icon">🔗</div>
            <p>暂无角色关系</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>源角色</th><th>目标角色</th><th>关系类型</th><th>描述</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in relations" :key="item.id">
                  <td>{{ item.sourceName || item.source_id }}</td>
                  <td>{{ item.targetName || item.target_id }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="warning">{{ item.relationType || item.type || '--' }}</n-tag></td>
                  <td class="td-desc">{{ truncate(item.description, 60) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openRelationDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteRelation(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 世界观 -->
        <template v-if="activeTab === 'world-settings'">
          <div class="toolbar">
            <span class="toolbar-title">世界设定列表（共 {{ worldSettings.length }} 个）</span>
            <el-button type="primary" size="small" @click="openWorldSettingDialog()">
              <el-icon><Plus /></el-icon>添加设定
            </el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="worldSettings.length === 0" class="empty-area">
            <div class="empty-icon">🌌</div>
            <p>暂无世界设定</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>类别</th><th>值</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in worldSettings" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ item.category || '通用' }}</n-tag></td>
                  <td class="td-desc">{{ truncate(item.value || item.content, 80) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openWorldSettingDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteWorldSetting(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 地点 -->
        <template v-if="activeTab === 'locations'">
          <div class="toolbar">
            <span class="toolbar-title">地点列表（共 {{ locations.length }} 个）</span>
            <el-button type="primary" size="small" @click="openLocationDialog()">
              <el-icon><Plus /></el-icon>添加地点
            </el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="locations.length === 0" class="empty-area">
            <div class="empty-icon">📍</div>
            <p>暂无地点</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>类型</th><th>描述</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in locations" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="success">{{ item.type || '未分类' }}</n-tag></td>
                  <td class="td-desc">{{ truncate(item.description, 60) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openLocationDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteLocation(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 时间线 -->
        <template v-if="activeTab === 'timelines'">
          <div class="toolbar">
            <span class="toolbar-title">时间线列表（共 {{ timelines.length }} 个）</span>
            <el-button type="primary" size="small" @click="openTimelineDialog()">
              <el-icon><Plus /></el-icon>添加事件
            </el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="timelines.length === 0" class="empty-area">
            <div class="empty-icon">⏳</div>
            <p>暂无时间线事件</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>事件名称</th><th>时间点</th><th>描述</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in timelines" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td>{{ item.timestamp || item.time_point || '--' }}</td>
                  <td class="td-desc">{{ truncate(item.description, 60) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openTimelineDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteTimeline(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </main>
    </div>

    <!-- 通用弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="520px"
      :close-on-click-modal="false"
      class="dark-dialog"
    >
      <el-form :model="formData" label-position="top" class="dark-form">
        <template v-if="activeTab === 'characters'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="角色名称" /></el-form-item>
          <el-form-item label="角色定位"><el-input v-model="formData.role" placeholder="如：主角、反派、配角" /></el-form-item>
          <el-form-item label="性别"><el-input v-model="formData.gender" placeholder="如：男、女、未知" /></el-form-item>
          <el-form-item label="年龄"><el-input v-model.number="formData.age" type="number" placeholder="年龄" /></el-form-item>
          <el-form-item label="性格特征"><el-input v-model="formData.personality" type="textarea" :rows="3" placeholder="角色性格描述" /></el-form-item>
          <el-form-item label="背景故事"><el-input v-model="formData.background" type="textarea" :rows="3" placeholder="角色背景故事" /></el-form-item>
          <el-form-item label="动机"><el-input v-model="formData.motivation" placeholder="角色动机" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'relations'">
          <el-form-item label="源角色 ID"><el-input v-model="formData.source_id" placeholder="源角色 ID" /></el-form-item>
          <el-form-item label="目标角色 ID"><el-input v-model="formData.target_id" placeholder="目标角色 ID" /></el-form-item>
          <el-form-item label="关系类型"><el-input v-model="formData.type" placeholder="如：朋友、敌人、恋人" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="关系描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'world-settings'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="设定名称" /></el-form-item>
          <el-form-item label="类别"><el-input v-model="formData.category" placeholder="如：魔法、科技、社会" /></el-form-item>
          <el-form-item label="内容"><el-input v-model="formData.content" type="textarea" :rows="5" placeholder="设定内容" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'locations'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="地点名称" /></el-form-item>
          <el-form-item label="类型"><el-input v-model="formData.type" placeholder="如：城市、星球、建筑" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="地点描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'timelines'">
          <el-form-item label="事件名称"><el-input v-model="formData.name" placeholder="事件名称" /></el-form-item>
          <el-form-item label="时间点"><el-input v-model="formData.time_point" placeholder="如：纪元前1000年" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="事件描述" /></el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { useStarfield } from '@/composables/useStarfield'
import BiblePanel from '@/components/plot/panels/BiblePanel.vue'
import {
  plotBibleCharactersApi,
  plotBibleRelationsApi,
  plotBibleWorldSettingsApi,
  plotBibleLocationsApi,
  plotBibleTimelinesApi,
} from '@/api/plot'

const router = useRouter()
const route = useRoute()
const novelId = route.params.novelId as string
const novelTitle = (route.query.title as string) || '小说详情'
const { bgCanvas } = useStarfield()

const tabs = [
  { key: 'story-bible', label: '作品设定' },
  { key: 'characters', label: '角色' },
  { key: 'relations', label: '角色关系' },
  { key: 'world-settings', label: '世界观' },
  { key: 'locations', label: '地点' },
  { key: 'timelines', label: '时间线' },
]
const activeTab = ref('story-bible')

// 数据
const characters = ref<any[]>([])
const relations = ref<any[]>([])
const worldSettings = ref<any[]>([])
const locations = ref<any[]>([])
const timelines = ref<any[]>([])
const loading = ref(false)

// 弹窗
const dialogVisible = ref(false)
const dialogTitle = ref('')
const editingId = ref<string | null>(null)
const formData = reactive<Record<string, any>>({})

function truncate(text: string, max: number) {
  if (!text) return '--'
  return text.length > max ? text.slice(0, max) + '...' : text
}

const apiMap: Record<string, any> = {
  'characters': plotBibleCharactersApi,
  'relations': plotBibleRelationsApi,
  'world-settings': plotBibleWorldSettingsApi,
  'locations': plotBibleLocationsApi,
  'timelines': plotBibleTimelinesApi,
}

const dataMap: Record<string, any> = {
  'characters': { data: characters },
  'relations': { data: relations },
  'world-settings': { data: worldSettings },
  'locations': { data: locations },
  'timelines': { data: timelines },
}

const fetchData = async (tab: string) => {
  const api = apiMap[tab]
  if (!api) return
  loading.value = true
  try {
    const res = await api.listByNovel(novelId) as any
    const list = Array.isArray(res) ? res : (res?.data || [])
    const key = tab === 'world-settings' ? 'worldSettings' : tab
    ;(dataMap[tab].data as any).value = list
  } catch {
    ElMessage.error('加载数据失败')
  } finally {
    loading.value = false
  }
}

watch(activeTab, (tab) => {
  fetchData(tab)
}, { immediate: true })

// 弹窗操作
function openDialog(tab: string, title: string, item?: any) {
  editingId.value = item?.id || null
  dialogTitle.value = title
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) {
    Object.assign(formData, item)
  }
  dialogVisible.value = true
}

const openCharacterDialog = (item?: any) => openDialog('characters', item ? '编辑角色' : '添加角色', item)
const openRelationDialog = (item?: any) => openDialog('relations', item ? '编辑关系' : '添加关系', item)
const openWorldSettingDialog = (item?: any) => { activeTab.value = 'world-settings'; openDialog('world-settings', item ? '编辑设定' : '添加设定', item) }
const openLocationDialog = (item?: any) => openDialog('locations', item ? '编辑地点' : '添加地点', item)
const openTimelineDialog = (item?: any) => openDialog('timelines', item ? '编辑事件' : '添加事件', item)

const handleSave = async () => {
  const api = apiMap[activeTab.value]
  if (!api) return
  try {
    if (editingId.value) {
      await api.update(editingId.value, { ...formData })
      ElMessage.success('更新成功')
    } else {
      await api.create({ ...formData, novelId })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    fetchData(activeTab.value)
  } catch {
    ElMessage.error('保存失败')
  }
}

const handleDelete = async (api: any, id: string, label: string) => {
  try {
    await ElMessageBox.confirm(`确定要删除这个${label}吗？`, '确认删除', { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' })
    await api.delete(id)
    ElMessage.success('删除成功')
    fetchData(activeTab.value)
  } catch { /* cancelled */ }
}

const handleDeleteCharacter = (id: string) => handleDelete(plotBibleCharactersApi, id, '角色')
const handleDeleteRelation = (id: string) => handleDelete(plotBibleRelationsApi, id, '关系')
const handleDeleteWorldSetting = (id: string) => handleDelete(plotBibleWorldSettingsApi, id, '设定')
const handleDeleteLocation = (id: string) => handleDelete(plotBibleLocationsApi, id, '地点')
const handleDeleteTimeline = (id: string) => handleDelete(plotBibleTimelinesApi, id, '事件')

const goBack = () => router.push(`/plot/novel/${novelId}`)
const goToList = () => router.push('/plot')
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss';
</style>
