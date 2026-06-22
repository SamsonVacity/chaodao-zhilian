<script setup lang="ts">
/**
 * PlotPilot 首页 — 原版 Home.vue 的 1:1 复刻
 * 布局：固定左侧 StatsSidebar + 右侧内容区
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  NButton, NIcon, NTag, NModal, NForm, NFormItem,
  NInput, NSelect, NSpace, NSpin, NPopconfirm, NEmpty, NCard,
  useMessage, NGi, NGrid, NGridItem
} from 'naive-ui'
import {
  AddOutline, TrashOutline, CreateOutline,
  GlobeOutline, EyeOutline
} from '@vicons/ionicons5'
import StatsSidebar from '@/components/plot/stats/StatsSidebar.vue'
import { novelApi, type Novel } from '@/api/plot-novel'

const router = useRouter()
const message = useMessage()

// 小说列表
const novels = ref<Novel[]>([])
const loading = ref(true)

// 创建弹窗
const showCreate = ref(false)
const creating = ref(false)
const createForm = ref({ title: '', synopsis: '', genre: '' })

const StageLabels: Record<string, string> = {
  draft: '草稿', planning: '规划中', outlining: '大纲期',
  writing: '写作中', revising: '修订中',
  completed: '已完成', paused: '已暂停'
}

const StageType = (stage: string) => {
  const m: Record<string, any> = {
    draft: 'default', planning: 'info', outlining: 'info',
    writing: 'warning', revising: 'warning',
    completed: 'success', paused: 'default'
  }
  return m[stage] || 'default'
}

const fetchNovels = async () => {
  loading.value = true
  try {
    novels.value = await novelApi.list()
  } catch {
    message.error('获取小说列表失败')
  } finally {
    loading.value = false
  }
}

const handleCreate = async () => {
  if (!createForm.value.title.trim()) {
    message.warning('请输入书名')
    return
  }
  creating.value = true
  try {
    const novel = await novelApi.create(createForm.value)
    message.success(`「${novel.title}」创建成功`)
    showCreate.value = false
    createForm.value = { title: '', synopsis: '', genre: '' }
    await fetchNovels()
    // 跳转到工作台
    router.push(`/plot/book/${novel.id}/workbench`)
  } catch {
    message.error('创建失败')
  } finally {
    creating.value = false
  }
}

const handleDelete = async (id: string) => {
  try {
    await novelApi.delete(id)
    message.success('已删除')
    await fetchNovels()
  } catch {
    message.error('删除失败')
  }
}

const handleOpenWorkbench = (novel: Novel) => {
  router.push(`/plot/book/${novel.id}/workbench`)
}

onMounted(fetchNovels)
</script>

<template>
  <div class="plot-home">
    <!-- 左侧固定侧边栏 -->
    <StatsSidebar />

    <!-- 右侧内容区 -->
    <div class="home-content">
      <!-- 页面标题区 -->
      <div class="content-header">
        <div class="header-text">
          <h1 class="header-title">墨枢</h1>
          <p class="header-desc">作者的叙事领航员 · AI 辅助长篇小说创作引擎</p>
        </div>
        <NButton type="primary" size="medium" @click="showCreate = true" class="create-btn">
          <template #icon><NIcon><AddOutline /></NIcon></template>
          新建书目
        </NButton>
      </div>

      <!-- 小说卡片列表 -->
      <NSpin :show="loading" class="spin-wrap">
        <div v-if="novels.length" class="novel-grid">
          <div
            v-for="novel in novels"
            :key="novel.id"
            class="novel-card"
            @click="handleOpenWorkbench(novel)"
          >
            <div class="card-top">
              <div class="card-stage">
                <NTag
                  :type="StageType(novel.stage || 'draft')"
                  size="tiny"
                  :bordered="false"
                >
                  {{ StageLabels[novel.stage || 'draft'] || '草稿' }}
                </NTag>
              </div>
              <NPopconfirm @positive-click="handleDelete(novel.id)">
                <template #trigger>
                  <NButton
                    quaternary
                    size="tiny"
                    circle
                    @click.stop
                    class="del-btn"
                  >
                    <template #icon><NIcon size="14"><TrashOutline /></NIcon></template>
                  </NButton>
                </template>
                确定删除「{{ novel.title }}」？
              </NPopconfirm>
            </div>

            <h3 class="card-title">{{ novel.title }}</h3>
            <p class="card-synopsis" v-if="novel.synopsis">{{ novel.synopsis }}</p>
            <p class="card-synopsis placeholder" v-else>暂无梗概</p>

            <div class="card-stats">
              <span class="card-stat">
                <span class="s-num">{{ novel.totalChapters || 0 }}</span> 章
              </span>
              <span class="card-stat">
                <span class="s-num">{{ (novel.currentWords || 0).toLocaleString() }}</span> 字
              </span>
              <span v-if="novel.genre" class="card-stat genre">{{ novel.genre }}</span>
            </div>

            <div class="card-footer">
              <GlobeOutline class="footer-icon" />
              <span>进入工作台</span>
            </div>
          </div>
        </div>

        <!-- 空状态 -->
        <NEmpty
          v-else
          description="还没有作品，点击「新建书目」开始创作吧"
          class="empty-state"
        >
          <template #icon>
            <NIcon size="48"><CreateOutline /></NIcon>
          </template>
        </NEmpty>
      </NSpin>
    </div>

    <!-- 创建弹窗 -->
    <NModal
      v-model:show="showCreate"
      preset="card"
      title="新建书目"
      :style="{ maxWidth: '480px', background: '#12122a', borderColor: 'rgba(255,255,255,0.06)' }"
      title-class="modal-title"
    >
      <NForm label-placement="top">
        <NFormItem label="书名" required>
          <NInput
            v-model:value="createForm.title"
            placeholder="给你的故事起个名字"
            maxlength="60"
            show-count
          />
        </NFormItem>
        <NFormItem label="梗概">
          <NInput
            v-model:value="createForm.synopsis"
            type="textarea"
            placeholder="一句话描述故事的核心冲突与走向（可选）"
            :autosize="{ minRows: 2, maxRows: 4 }"
            maxlength="200"
            show-count
          />
        </NFormItem>
        <NFormItem label="类型">
          <NSelect
            v-model:value="createForm.genre"
            placeholder="选择类型（可选）"
            :options="[
              { label: '奇幻', value: '奇幻' },
              { label: '科幻', value: '科幻' },
              { label: '都市', value: '都市' },
              { label: '历史', value: '历史' },
              { label: '悬疑', value: '悬疑' },
              { label: '言情', value: '言情' },
              { label: '武侠', value: '武侠' },
              { label: '玄幻', value: '玄幻' }
            ]"
            clearable
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="showCreate = false">取消</NButton>
          <NButton
            type="primary"
            :loading="creating"
            @click="handleCreate"
          >
            创建并开始
          </NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.plot-home {
  height: 100vh;
  background: #0a0a1a;
  position: relative;
  overflow: hidden;
}

/* 星空背景 Canvas */
.plot-home::before {
  content: '';
  position: fixed;
  inset: 0;
  background:
    radial-gradient(2px 2px at 20% 30%, rgba(255,255,255,0.15), transparent),
    radial-gradient(2px 2px at 40% 70%, rgba(255,255,255,0.1), transparent),
    radial-gradient(1px 1px at 60% 20%, rgba(255,255,255,0.12), transparent),
    radial-gradient(2px 2px at 80% 50%, rgba(255,255,255,0.08), transparent),
    radial-gradient(1px 1px at 10% 80%, rgba(255,255,255,0.1), transparent),
    radial-gradient(1px 1px at 90% 15%, rgba(255,255,255,0.09), transparent);
  pointer-events: none;
  z-index: 0;
}

/* 内容区 */
.home-content {
  margin-left: 280px;
  padding: 40px 48px;
  height: 100vh;
  overflow-y: auto;
  position: relative;
  z-index: 1;
  transition: margin-left 0.25s ease;
}

.content-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 40px;
}
.header-title {
  font-size: 28px;
  font-weight: 700;
  color: #fff;
  margin: 0 0 6px 0;
  letter-spacing: 2px;
}
.header-desc {
  font-size: 13px;
  color: rgba(255,255,255,0.35);
  margin: 0;
}
.create-btn {
  background: #06b6d4 !important;
  border-color: #06b6d4 !important;
}
.create-btn:hover {
  background: #0891b2 !important;
}

.spin-wrap {
  min-height: 200px;
}

/* 小说网格 */
.novel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 20px;
}

.novel-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 10px;
  padding: 20px;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.novel-card:hover {
  background: rgba(6, 182, 212, 0.04);
  border-color: rgba(6, 182, 212, 0.15);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.del-btn {
  opacity: 0;
  transition: opacity 0.2s;
  color: rgba(255,255,255,0.3) !important;
}
.novel-card:hover .del-btn { opacity: 1; }
.del-btn:hover { color: #ef4444 !important; }

.card-title {
  font-size: 17px;
  font-weight: 600;
  color: #fff;
  margin: 0;
}
.card-synopsis {
  font-size: 13px;
  color: rgba(255,255,255,0.45);
  margin: 0;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.card-synopsis.placeholder {
  font-style: italic;
  color: rgba(255,255,255,0.15);
}

.card-stats {
  display: flex;
  gap: 16px;
}
.card-stat {
  font-size: 12px;
  color: rgba(255,255,255,0.35);
  display: flex;
  align-items: baseline;
  gap: 2px;
}
.card-stat.genre {
  color: #06b6d4;
}
.s-num {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255,255,255,0.6);
}

.card-footer {
  margin-top: 4px;
  font-size: 12px;
  color: rgba(255,255,255,0.25);
  display: flex;
  align-items: center;
  gap: 4px;
  transition: color 0.2s;
}
.novel-card:hover .card-footer {
  color: #06b6d4;
}
.footer-icon { width: 12px; height: 12px; }

/* 空状态 */
.empty-state {
  margin-top: 80px;
}

/* 弹窗暗色 */
:deep(.n-card) {
  background: #12122a !important;
}
:deep(.n-card-header) {
  border-color: rgba(255,255,255,0.06) !important;
}
:deep(.n-card-header__main) {
  color: rgba(255,255,255,0.85) !important;
}
:deep(.n-form-item-label) {
  color: rgba(255,255,255,0.55) !important;
}
</style>
