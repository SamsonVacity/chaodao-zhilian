<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">章节元素关联</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🔗 章节元素关联 — 第 {{ chapterNumber }} 章</h2>

        <div class="toolbar">
          <span class="toolbar-title">元素关联（共 {{ elements.length }} 个）</span>
          <div class="toolbar-actions">
            <el-select v-model="typeFilter" placeholder="类型过滤" clearable size="small" style="width:140px">
              <el-option v-for="t in elementTypes" :key="t" :label="t" :value="t" />
            </el-select>
            <el-button size="small" type="primary" @click="openCreateDialog()"><el-icon><Plus /></el-icon>添加元素</el-button>
          </div>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="elements.length === 0" class="empty-area">
          <div class="empty-icon">🔗</div><p>本章暂无元素关联</p>
        </div>
        <table v-else class="data-table">
          <thead><tr><th>类型</th><th>元素名称</th><th>描述</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="el in elements" :key="el.id">
              <td><el-tag size="small">{{ el.element_type }}</el-tag></td>
              <td>{{ el.element_name }}</td>
              <td>{{ el.description || '-' }}</td>
              <td><el-tag :type="statusTag(el.status)" size="small">{{ el.status }}</el-tag></td>
              <td>
                <el-button size="small" text @click="openEditDialog(el)">编辑</el-button>
                <el-button size="small" text type="danger" @click="deleteElement(el.id)">删除</el-button>
              </td>
            </tr>
          </tbody>
        </table>
      </main>
    </div>

    <el-dialog v-model="showDialog" :title="editingEl ? '编辑元素' : '添加元素'" width="400px">
      <el-form :model="form" label-position="top">
        <el-form-item label="元素类型"><el-select v-model="form.element_type"><el-option v-for="t in elementTypes" :key="t" :label="t" :value="t" /></el-select></el-form-item>
        <el-form-item label="元素名称"><el-input v-model="form.element_name" /></el-form-item>
        <el-form-item label="元素ID"><el-input v-model="form.element_id" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="form.description" /></el-form-item>
        <el-form-item label="状态"><el-select v-model="form.status"><el-option v-for="s in ['active','resolved','pending']" :key="s" :label="s" :value="s" /></el-select></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" @click="saveElement" :loading="saving">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { chapterElementApi, type ChapterElement, type ElementType } from '@/api/plot/chapter-element'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const chapterNumber = Number(route.params.chapterNumber)
const novelTitle = ref('')
const loading = ref(true)
const elements = ref<ChapterElement[]>([])
const typeFilter = ref('')
const elementTypes: ElementType[] = ['prop', 'character', 'location', 'foreshadow', 'conflict']
const showDialog = ref(false)
const saving = ref(false)
const editingEl = ref<ChapterElement | null>(null)
const form = ref({ element_type: 'prop' as ElementType, element_name: '', element_id: '', description: '', status: 'active' })

function statusTag(s: string) { return s === 'active' ? 'success' : s === 'resolved' ? '' : 'warning' }

async function load() {
  loading.value = true
  try {
    const novel = await novelApi.get(novelId); novelTitle.value = novel.title
    elements.value = await chapterElementApi.list(novelId, chapterNumber, typeFilter.value ? { type: typeFilter.value as ElementType } : undefined)
  } catch (e: any) { ElMessage.error(e.message || '加载失败') }
  finally { loading.value = false }
}

watch(typeFilter, () => load())

function openCreateDialog() {
  editingEl.value = null; form.value = { element_type: 'prop', element_name: '', element_id: '', description: '', status: 'active' }; showDialog.value = true
}
function openEditDialog(el: ChapterElement) {
  editingEl.value = el; form.value = { element_type: el.element_type, element_name: el.element_name, element_id: el.element_id, description: el.description || '', status: el.status }; showDialog.value = true
}
async function saveElement() {
  saving.value = true
  try {
    if (editingEl.value) await chapterElementApi.update(novelId, chapterNumber, editingEl.value.id, form.value)
    else await chapterElementApi.create(novelId, chapterNumber, form.value)
    showDialog.value = false; ElMessage.success('保存成功'); load()
  } catch (e: any) { ElMessage.error(e.message || '保存失败') }
  finally { saving.value = false }
}
async function deleteElement(id: string) { try { await chapterElementApi.delete(novelId, chapterNumber, id); ElMessage.success('已删除'); load() } catch (e: any) { ElMessage.error(e.message) } }

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
</style>
