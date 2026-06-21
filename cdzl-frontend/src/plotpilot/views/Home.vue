<template>
  <div class="home">
    <StatsSidebar
      @create-book="focusCreateInput"
      @refresh-list="handleRefreshList"
      @collapsed-change="handleSidebarCollapsedChange"
    />
    <div class="home-content" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
      <div class="home-bg" aria-hidden="true" />

      <div class="container">
        <!-- ═══ 工具栏：替代原 Header + section-header ─── -->
        <div class="toolbar">
          <div class="toolbar-left">
            <h2 class="toolbar-title">我的书目</h2>
            <span class="toolbar-count" v-if="!loading">{{ books.length }} 本</span>
          </div>
          <div class="toolbar-right">
            <el-input
              v-model:value="searchQuery"
              placeholder="搜索书名或类型…"
              clearable
              class="search-input"
            >
              <template #prefix>
                <el-icon><IconSearch /></el-icon>
              </template>
            </el-input>
            <el-button type="primary" @click="focusCreateInput">
              <template #icon>
                <el-icon><IconSpark /></el-icon>
              </template>
              新建书目
            </el-button>
            <el-button
              v-if="selectedBooks.length > 0"
              type="error"
              secondary
              @click="showBatchDeleteConfirm = true"
            >
              <template #icon>
                <el-icon><IconTrash /></el-icon>
              </template>
              删除 ({{ selectedBooks.length }})
            </el-button>
          </div>
        </div>

        <!-- Create Card -->
        <el-card class="create-card" :bordered="false">
          <el-space vertical :size="20">
            <div class="create-header">
              <div class="create-title-wrap">
                <span class="create-icon">✨</span>
                <h3 class="create-title">新建书目</h3>
              </div>
              <el-button text type="primary" @click="showAdvanced = !showAdvanced">
                <template #icon>
                  <el-icon><component :is="showAdvanced ? IconChevronUp : IconChevronDown" /></el-icon>
                </template>
                {{ showAdvanced ? '收起高级' : '高级（自定义章数/每章字数）' }}
              </el-button>
            </div>

            <el-input
              ref="createInputRef"
              v-model:value="newBook.premise"
              type="textarea"
              placeholder="用一段话写清主线与爽点预期（不超过 2000 字）…&#10;&#10;例如：废柴赘婿觉醒签到系统，从被退婚到一方巨擘。"
              :rows="5"
              :disabled="creating"
              size="large"
              class="premise-input"
              show-count
              :maxlength="PREMISE_MAX_LEN"
            />

            <div class="taxonomy-block">
              <div class="taxonomy-block-head">
                <span class="taxonomy-block-title">市场分区</span>
                <span class="taxonomy-block-sub">大类 → 细分主题 → 自动写入「类型 / 世界观」；均可再改。</span>
              </div>
              <MarketTaxonomyPicker
                v-model:genre="newBook.genre"
                v-model:worldPreset="newBook.worldPreset"
                v-model:storyStructure="newBook.storyStructure"
                v-model:pacingControl="newBook.pacingControl"
                v-model:writingStyle="newBook.writingStyle"
                v-model:specialRequirements="newBook.specialRequirements"
                :disabled="creating"
              />
            </div>

            <div v-show="!showAdvanced" class="length-tier-block">
              <div class="length-tier-label">目标篇幅（选一个即可，系统按网文常用节奏推导章数）</div>
              <el-radio-group v-model:value="lengthTier" name="lengthTier" class="length-tier-group">
                <el-space :size="14" :wrap="true" align="flex-start" class="length-tier-space">
                  <el-radio
                    v-for="opt in lengthTierOptions"
                    :key="opt.value"
                    :value="opt.value"
                    :disabled="creating"
                    class="length-tier-radio"
                  >
                    <div class="length-tier-option-inner">
                      <span class="length-tier-title">{{ opt.title }}</span>
                      <span class="length-tier-hint">{{ opt.hint }}</span>
                    </div>
                  </el-radio>
                </el-space>
              </el-radio-group>
            </div>

            <div v-show="showAdvanced" class="advanced-settings">
              <el-alert type="info" :show-icon="true" style="margin-bottom: 12px; font-size: 12px">
                自定义章数与每章字数时，不再使用「目标篇幅」档位推导；结构提示仍会在后台写入梗概供模型使用。
              </el-alert>
              <el-row :cols="2" :x-gap="16" :y-gap="16" responsive="screen">
                <el-col>
                  <el-form-item label="书名">
                    <el-input v-model:value="newBook.title" placeholder="留空则从梗概自动截取" />
                  </el-form-item>
                </el-col>
                <el-col>
                  <el-form-item label="章节数">
                    <el-input-number v-model:value="newBook.chapters" :min="1" :max="9999" class="w-full" placeholder="默认 100 章" />
                  </el-form-item>
                </el-col>
                <el-col>
                  <el-form-item label="每章字数">
                    <el-input-number v-model:value="newBook.words" :min="500" :max="20000" :step="500" class="w-full" />
                  </el-form-item>
                </el-col>
              </el-row>
            </div>

            <el-space justify="end">
              <el-button
                type="primary"
                size="large"
                round
                :loading="creating"
                :disabled="!newBook.premise.trim() || !newBook.genre.trim() || !newBook.worldPreset.trim() || !newBook.storyStructure.trim() || !newBook.pacingControl.trim() || !newBook.writingStyle.trim() || !newBook.specialRequirements.trim()"
                @click="handleCreate"
              >
                <template #icon>
                  <el-icon><IconSpark /></el-icon>
                </template>
                建档并进入工作台
              </el-button>
            </el-space>
          </el-space>
        </el-card>

        <!-- ═══ 书目网格 ─── -->
        <div v-if="loading" class="loading-state">
          <el-loading size="large" />
          <p>加载中…</p>
        </div>

        <div v-else-if="books.length === 0" class="empty-state">
          <div class="empty-illustration">
            <span class="empty-icon">📚</span>
          </div>
          <h3 class="empty-title">还没有书目</h3>
          <p class="empty-desc">在上方输入你的故事创意，开启创作之旅</p>
          <el-button type="primary" size="large" round @click="focusCreateInput">
            <template #icon>
              <el-icon><IconSpark /></el-icon>
            </template>
            创建第一本书
          </el-button>
        </div>

        <div v-else-if="filteredBooks.length === 0" class="no-results-state">
          <span class="no-results-icon">🔍</span>
          <p>未找到匹配「{{ searchQuery }}」的书目</p>
          <el-button text type="primary" @click="searchQuery = ''">清除搜索</el-button>
        </div>

        <template v-else>
          <!-- Selection Bar -->
          <div class="selection-bar" v-if="searchQuery">
            <el-checkbox
              :checked="isAllSelected"
              :indeterminate="isPartialSelected"
              @update:checked="toggleSelectAll"
            >
              全选
            </el-checkbox>
            <span class="selection-hint" v-if="selectedBooks.length > 0">
              已选择 {{ selectedBooks.length }} 本
            </span>
          </div>

          <!-- ═══ 书目卡片网格（替代横排滚动）═══ -->
          <div class="books-grid">
            <div
              v-for="(book, idx) in filteredBooks"
              :key="book.slug"
              class="book-card"
              :class="{ 'is-selected': selectedBooks.includes(book.slug) }"
              :data-genre="getGenreKey(book.genre)"
              :style="{ animationDelay: `${idx * 0.03}s` }"
              @click="navigateToBook(book.slug)"
            >
              <div class="card-body">
                <h3 class="book-card-title">{{ book.title }}</h3>
                <div class="card-meta">
                  <el-tag :type="getStageType(book.stage)" size="small" round borderable>
                    {{ book.stage_label }}
                  </el-tag>
                  <span class="meta-genre">{{ book.genre || '未分类' }}</span>
                </div>
                <div class="card-divider"></div>
                <div class="card-stats">
                  <span v-if="book.chapter_count">{{ book.chapter_count }} 章</span>
                  <span v-if="book.word_count">{{ formatWordCount(book.word_count) }}</span>
                  <span v-if="book.last_chapter_title" class="card-last-chapter" :title="book.last_chapter_title">
                    最近：{{ book.last_chapter_title }}
                  </span>
                </div>
              </div>
              <div class="card-actions" @click.stop>
                <el-checkbox
                  :checked="selectedBooks.includes(book.slug)"
                  @update:checked="(val: boolean) => toggleBookSelection(book.slug, val)"
                />
                <el-popconfirm
                  positive-text="删除"
                  negative-text="取消"
                  @positive-click="() => handleDeleteBook(book.slug)"
                >
                  <template #trigger>
                    <el-button
                      quaternary
                      circle
                      size="tiny"
                      type="error"
                      :loading="deletingSlug === book.slug"
                      aria-label="删除书目"
                    >
                      <template #icon>
                        <el-icon><IconTrash /></el-icon>
                      </template>
                    </el-button>
                  </template>
                  将删除「{{ book.title }}」及本地全部章节与设定，且不可恢复。确定删除吗？
                </el-popconfirm>
              </div>
            </div>
          </div>
        </template>

        <!-- ═══ 底部版权（精简）═══ -->
        <footer class="home-footer">
          <div class="footer-line">
            <span class="footer-brand">PlotPilot</span>
            <span class="footer-sep">·</span>
            <span class="footer-sub">墨枢</span>
          </div>
          <div class="footer-line footer-line-secondary">
            <a class="footer-link" href="https://www.douyin.com/user/MS4wLjABAAAA91472902104" target="_blank" rel="noopener noreferrer">
              抖音：林亦 91472902104
            </a>
            <span class="footer-sep">·</span>
            <span class="footer-text">每晚 9 点随缘直播</span>
          </div>
        </footer>
      </div>
    </div>

    <!-- Batch Delete Confirm Modal -->
    <el-dialog v-model:show="showBatchDeleteConfirm" preset="confirm" type="error" title="确认批量删除">
      <template #default>
        确定要删除选中的 <strong>{{ selectedBooks.length }}</strong> 本书籍吗？此操作不可恢复。
      </template>
      <template #action>
        <el-space>
          <el-button @click="showBatchDeleteConfirm = false">取消</el-button>
          <el-button type="error" :loading="batchDeleting" @click="handleBatchDelete">
            确认删除
          </el-button>
        </el-space>
      </template>
    </el-dialog>

    <!-- 新书向导 -->
    <NovelSetupGuide
      v-if="setupWizard"
      :key="setupWizard.novelId"
      :novel-id="setupWizard.novelId"
      :target-chapters="setupWizard.targetChapters"
      :show="true"
      @update:show="(open) => { if (!open) setupWizard = null }"
      @complete="handleSetupComplete"
      @skip="handleSetupSkip"
    />

    <!-- 查看全部书目弹窗 -->
    <el-dialog
      v-model:show="showAllModal"
      preset="card"
      title=""
      :style="{ width: '92vw', maxWidth: '960px', height: '80vh', marginTop: '8vh' }"
      :bordered="true"
      :segmented="{ content: true, footer: 'soft' }"
      :mask-closable="true"
      :close-on-esc="true"
    >
      <template #header>
        <div class="all-books-header">
          <span class="all-books-header-title">全部书目</span>
          <el-tag size="small" type="info" :bordered="false">
            {{ filteredBooks.length }} 本
          </el-tag>
        </div>
      </template>

      <div class="all-books-body">
        <el-input
          v-model:value="modalSearchQuery"
          placeholder="搜索书目…"
          clearable
          size="small"
          style="max-width: 280px; margin-bottom: 16px"
        >
          <template #prefix>
            <el-icon><IconSearch /></el-icon>
          </template>
        </el-input>
        <div class="all-books-grid">
          <div
            v-for="book in modalFilteredBooks"
            :key="book.slug"
            class="book-card"
            @click="navigateToBook(book.slug); showAllModal = false"
          >
            <div class="card-body">
              <h3 class="book-card-title">{{ book.title }}</h3>
              <div class="card-meta">
                <el-tag :type="getStageType(book.stage)" size="small" round borderable>
                  {{ book.stage_label }}
                </el-tag>
                <span class="meta-genre">{{ book.genre || '未分类' }}</span>
              </div>
              <div class="card-divider"></div>
              <div class="card-stats">
                <span v-if="book.chapter_count">{{ book.chapter_count }} 章</span>
                <span v-if="book.word_count">{{ formatWordCount(book.word_count) }}</span>
              </div>
            </div>
            <div class="card-actions" @click.stop>
              <el-popconfirm
                positive-text="删除"
                negative-text="取消"
                @positive-click="() => handleDeleteBook(book.slug)"
              >
                <template #trigger>
                  <el-button
                    quaternary
                    circle
                    size="tiny"
                    type="error"
                    :loading="deletingSlug === book.slug"
                    aria-label="删除书目"
                  >
                    <template #icon>
                      <el-icon><IconTrash /></el-icon>
                    </template>
                  </el-button>
                </template>
                将删除「{{ book.title }}」及本地全部章节与设定，且不可恢复。确定删除吗？
              </el-popconfirm>
            </div>
          </div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { useMessage } from '@/plotpilot/compat/naive-el'
import { defineAsyncComponent, h, ref, onMounted, computed, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { novelApi, type NovelDTO } from '../api/novel'
import { isWizardCompleted } from '@plotpilot/utils/wizardStageCache'
import StatsSidebar from '@plotpilot/components/stats/StatsSidebar.vue'
import { parseGenreWorldFromPremise } from '@plotpilot/utils/premisePresets'
import { useStatsStore } from '@plotpilot/stores/statsStore'
import { storageKeys } from '@plotpilot/config/storageKeys'
import { readStorageBoolean } from '@plotpilot/utils/storage'
import { formatApiError } from '@plotpilot/utils/apiError'
import {
  NOVEL_LENGTH_TIER_OPTIONS,
  getNovelStageLabel,
  getNovelStageTagType,
  type NovelLengthTier,
} from '@plotpilot/domain/novel'

const MarketTaxonomyPicker = defineAsyncComponent(
  () => import('@plotpilot/components/taxonomy/MarketTaxonomyPicker.vue'),
)
const NovelSetupGuide = defineAsyncComponent(
  () => import('@plotpilot/components/onboarding/NovelSetupGuide.vue'),
)

// Icons
const IconSpark = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '1em', height: '1em' },
    h('path', { fill: 'currentColor', d: 'M13 2L3 14h8l-1 8 10-12h-8l1-8z' }))

const IconSearch = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '1em', height: '1em' },
    h('path', { fill: 'currentColor', d: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z' }))

const IconTrash = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '1em', height: '1em' },
    h('path', { fill: 'currentColor', d: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z' }))

const IconChevronDown = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '1em', height: '1em' },
    h('path', { fill: 'currentColor', d: 'M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z' }))

const IconChevronUp = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '1em', height: '1em' },
    h('path', { fill: 'currentColor', d: 'M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6 1.41 1.41z' }))

interface BookListItem {
  slug: string
  title: string
  stage: string
  stage_label: string
  genre: string
  chapter_count?: number
  word_count?: number
  last_chapter_title?: string
}

/** 类型 → 色带关键词映射 */
const GENRE_COLOR_MAP: Record<string, string> = {
  '都市': 'urban',
  '现代': 'urban',
  '玄幻': 'fantasy',
  '奇幻': 'fantasy',
  '科幻': 'scifi',
  '末世': 'scifi',
  '言情': 'romance',
  '古言': 'romance',
  '悬疑': 'mystery',
  '恐怖': 'mystery',
  '武侠': 'martial',
  '仙侠': 'martial',
  '历史': 'history',
  '游戏': 'sports',
  '竞技': 'sports',
  '轻小说': 'light',
  '二次元': 'light',
}

function getGenreKey(genre: string): string {
  if (!genre) return 'default'
  for (const [keyword, key] of Object.entries(GENRE_COLOR_MAP)) {
    if (genre.includes(keyword)) return key
  }
  return 'default'
}

const router = useRouter()
const message = useMessage()
const statsStore = useStatsStore()

const createInputRef = ref<any>(null)
const showAdvanced = ref(false)
const creating = ref(false)
const loading = ref(false)

const sidebarCollapsed = ref(readStorageBoolean(storageKeys.statsSidebarCollapsed))

function handleSidebarCollapsedChange(isCollapsed: boolean) {
  sidebarCollapsed.value = isCollapsed
}
const books = ref<BookListItem[]>([])
const searchQuery = ref('')
const deletingSlug = ref<string | null>(null)
const showAllModal = ref(false)
const modalSearchQuery = ref('')
/** 有值时挂载向导；与 show 分离，挂载后始终 :show="true"，避免 Modal 先 false 再 true 闪烁 */
const setupWizard = ref<{ novelId: string; targetChapters: number } | null>(null)

// Batch delete
const selectedBooks = ref<string[]>([])
const showBatchDeleteConfirm = ref(false)
const batchDeleting = ref(false)

const PREMISE_MAX_LEN = 2000

const newBook = ref({
  title: '',
  premise: '',
  genre: '',
  worldPreset: '',
  storyStructure: '',
  pacingControl: '',
  writingStyle: '',
  specialRequirements: '',
  chapters: 100,
  words: 2500,
})

/** V1 目标篇幅档（与高级自定义二选一） */
const lengthTier = ref<NovelLengthTier>('standard')
const lengthTierOptions = NOVEL_LENGTH_TIER_OPTIONS

const filteredBooks = computed(() => {
  if (!searchQuery.value.trim()) {
    return books.value
  }
  const query = searchQuery.value.toLowerCase()
  return books.value.filter(
    book =>
      book.title.toLowerCase().includes(query) ||
      (book.genre && book.genre.toLowerCase().includes(query))
  )
})

/** 弹窗内的过滤 */
const modalFilteredBooks = computed(() => {
  if (!modalSearchQuery.value.trim()) return filteredBooks.value
  const q = modalSearchQuery.value.toLowerCase()
  return filteredBooks.value.filter(
    book =>
      book.title.toLowerCase().includes(q) ||
      (book.genre && book.genre.toLowerCase().includes(q))
  )
})

const isAllSelected = computed(() => {
  return filteredBooks.value.length > 0 && selectedBooks.value.length === filteredBooks.value.length
})

const isPartialSelected = computed(() => {
  return selectedBooks.value.length > 0 && selectedBooks.value.length < filteredBooks.value.length
})

const fetchBooks = async () => {
  loading.value = true
  try {
    const novels = await novelApi.listNovels()
    books.value = novels.map((novel: NovelDTO) => {
      const fromPrefix = parseGenreWorldFromPremise(novel.premise || '').genre
      const g = novel.locked_genre?.trim() || fromPrefix || ''
      const chapters = novel.chapters || []
      const lastChapter = chapters.length > 0 ? chapters[chapters.length - 1] : null
      return {
        slug: novel.id,
        title: novel.title,
        stage: novel.stage,
        stage_label: getNovelStageLabel(novel.stage),
        genre: g,
        chapter_count: chapters.length,
        word_count: novel.total_word_count,
        last_chapter_title: lastChapter
          ? `第${lastChapter.number}章 ${lastChapter.title}`
          : undefined,
      }
    })
  } catch {
    message.error('加载失败')
  } finally {
    loading.value = false
  }
}

const formatWordCount = (count: number): string => {
  if (count >= 10000) {
    return (count / 10000).toFixed(1) + '万字'
  }
  return count + '字'
}

const handleCreate = async () => {
  if (!newBook.value.premise.trim()) {
    message.warning('请输入核心梗概')
    return
  }
  if (!newBook.value.genre.trim()) {
    message.warning('请在「市场分区」中选定大类与主题')
    return
  }
  if (!newBook.value.worldPreset.trim()) {
    message.warning('请填写或确认世界观基调')
    return
  }
  if (!newBook.value.storyStructure.trim() || !newBook.value.pacingControl.trim() || !newBook.value.writingStyle.trim() || !newBook.value.specialRequirements.trim()) {
    message.warning('请补全四项写作规则')
    return
  }

  creating.value = true
  try {
    const title = newBook.value.title || newBook.value.premise.substring(0, 20)
    const novelId = `novel-${Date.now()}`

    const base = {
      novel_id: novelId,
      title: title,
      author: '作者',
      premise: newBook.value.premise.trim(),
      genre: newBook.value.genre,
      world_preset: newBook.value.worldPreset,
      story_structure: newBook.value.storyStructure,
      pacing_control: newBook.value.pacingControl,
      writing_style: newBook.value.writingStyle,
      special_requirements: newBook.value.specialRequirements,
    }
    const result = await novelApi.createNovel(
      showAdvanced.value
        ? {
            ...base,
            target_chapters: newBook.value.chapters || 100,
            target_words_per_chapter: newBook.value.words || 2500,
          }
        : {
            ...base,
            length_tier: lengthTier.value,
            target_chapters: 0,
          }
    )
    message.success('创建成功')

    setupWizard.value = {
      novelId: result.id,
      targetChapters: result.target_chapters,
    }
  } catch (error: unknown) {
    message.error(formatApiError(error, '创建失败'))
  } finally {
    creating.value = false
  }
}

const handleSetupComplete = () => {
  const id = setupWizard.value?.novelId
  setupWizard.value = null
  if (id) router.push(`/book/${id}/workbench`)
}

const handleSetupSkip = () => {
  const id = setupWizard.value?.novelId
  setupWizard.value = null
  if (id) router.push(`/book/${id}/workbench`)
}

const navigateToBook = (novelId: string) => {
  if (!isWizardCompleted(novelId)) {
    const novel = books.value.find(b => b.slug === novelId)
    setupWizard.value = {
      novelId,
      targetChapters: 100,
    }
    return
  }
  router.push(`/book/${novelId}/workbench`)
}

const handleDeleteBook = async (slug: string) => {
  deletingSlug.value = slug
  try {
    await novelApi.deleteNovel(slug)
    message.success('书目已删除')
    books.value = books.value.filter(b => b.slug !== slug)
    selectedBooks.value = selectedBooks.value.filter(s => s !== slug)
    await statsStore.loadGlobalStats(true)
  } catch (error: unknown) {
    message.error(formatApiError(error, '删除失败'))
  } finally {
    deletingSlug.value = null
  }
}

const toggleBookSelection = (slug: string, selected: boolean) => {
  if (selected) {
    if (!selectedBooks.value.includes(slug)) {
      selectedBooks.value.push(slug)
    }
  } else {
    selectedBooks.value = selectedBooks.value.filter(s => s !== slug)
  }
}

const toggleSelectAll = (checked: boolean) => {
  if (checked) {
    selectedBooks.value = filteredBooks.value.map(b => b.slug)
  } else {
    selectedBooks.value = []
  }
}

const handleBatchDelete = async () => {
  batchDeleting.value = true
  try {
    let successCount = 0
    let failCount = 0
    
    for (const slug of selectedBooks.value) {
      try {
        await novelApi.deleteNovel(slug)
        successCount++
      } catch {
        failCount++
      }
    }
    
    if (successCount > 0) {
      message.success(`成功删除 ${successCount} 本书目`)
      books.value = books.value.filter(b => !selectedBooks.value.includes(b.slug))
      selectedBooks.value = []
      await statsStore.loadGlobalStats(true)
    }
    if (failCount > 0) {
      message.warning(`${failCount} 本删除失败`)
    }
    showBatchDeleteConfirm.value = false
  } finally {
    batchDeleting.value = false
  }
}

const focusCreateInput = () => {
  nextTick(() => {
    createInputRef.value?.focus()
  })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const handleRefreshList = async () => {
  await fetchBooks()
  message.success('列表已刷新')
}

const getStageType = (stage: string) => {
  return getNovelStageTagType(stage)
}

onMounted(() => {
  fetchBooks()
})
</script>

<style scoped>
/* ═══════════════════════════════════════════════════════
   墨韵工作台 — 首页 P0 改造
   纯净背景 + 克制的文学质感 + 响应式网格
   ═══════════════════════════════════════════════════════ */

.home {
  display: flex;
  min-height: 100vh;
  height: 100vh;
  overflow: hidden;
  position: relative;
}

/* ── 内容区 ─────────────────────────────────────────── */
.home-content {
  flex: 1;
  min-height: 0;
  margin-left: 240px;
  padding: 28px 32px 0;
  position: relative;
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  transition: margin-left 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  background: var(--app-page-bg);
}

.home-content.sidebar-collapsed {
  margin-left: 48px;
}

/* ── 纯净背景层 ─────────────────────────────────────── */
.home-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--app-page-bg);
}

/* ── 内容容器 ──────────────────────────────────────── */
.container {
  position: relative;
  z-index: 1;
  max-width: 1200px;
  margin: 0 auto;
}

/* ═══════════════════════════════════════════════════════
   工具栏 — 替代原 Header + section-header
   ═══════════════════════════════════════════════════════ */
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
  height: 44px;
  flex-wrap: wrap;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.toolbar-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: var(--app-text-primary);
  letter-spacing: -0.01em;
}

.toolbar-count {
  font-size: 12px;
  font-weight: 500;
  color: var(--app-text-muted);
  background: var(--app-surface-subtle);
  padding: 3px 10px;
  border-radius: 10px;
  white-space: nowrap;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  justify-content: flex-end;
  min-width: 0;
}

.search-input {
  width: 220px;
  flex-shrink: 1;
}

/* ═══════════════════════════════════════════════════════
   Create Card — 保留但视觉降级
   ═══════════════════════════════════════════════════════ */
.create-card {
  margin-bottom: 32px;
  border-radius: 14px;
  border: 1px solid var(--app-border);
  background: var(--app-surface);
  box-shadow: var(--app-shadow-sm, 0 1px 3px rgba(0,0,0,0.06));
  animation: fade-up 0.4s ease both;
}

[data-theme='dark'] .create-card,
.dark .create-card {
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.07);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
}

.create-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.create-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.create-icon {
  font-size: 20px;
}

.create-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.premise-input :deep(textarea) {
  font-size: 15px;
  line-height: 1.6;
}

/* ── 市场分区区块 ──────────────────────────────────── */
.taxonomy-block {
  margin-top: 4px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--app-surface-subtle);
  border: 1px solid var(--app-border);
}

[data-theme='dark'] .taxonomy-block,
.dark .taxonomy-block {
  background: rgba(124, 58, 237, 0.03);
  border: 1px solid rgba(124, 58, 237, 0.08);
}

.taxonomy-block-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}

.taxonomy-block-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.taxonomy-block-sub {
  font-size: 12px;
  color: var(--app-text-muted);
  line-height: 1.45;
}

/* ── 篇幅选择 ──────────────────────────────────────── */
.length-tier-block {
  margin-top: 8px;
}

.length-tier-label {
  font-size: 13px;
  color: var(--app-text-secondary);
  margin-bottom: 10px;
}

.length-tier-space {
  width: 100%;
}

.length-tier-radio {
  flex: 1 1 200px;
  min-width: min(200px, 100%);
}

.length-tier-option-inner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
  max-width: 280px;
}

.length-tier-title {
  font-weight: 600;
  line-height: 1.35;
}

.length-tier-hint {
  font-size: 12px;
  color: var(--app-text-muted);
  line-height: 1.45;
}

/* ── 高级设置 ──────────────────────────────────────── */
.advanced-settings {
  padding: 16px;
  background: var(--app-surface-subtle);
  border-radius: 12px;
  border: 1px solid var(--app-border);
}

[data-theme='dark'] .advanced-settings,
.dark .advanced-settings {
  background: rgba(124, 58, 237, 0.04);
  border: 1px solid rgba(124, 58, 237, 0.1);
}

.w-full {
  width: 100%;
}

/* ═══════════════════════════════════════════════════════
   书目网格 — CSS Grid 替代横排滚动
   ═══════════════════════════════════════════════════════ */
.books-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
  padding-bottom: 8px;
}

/* ── 书目卡片 — 类型色带 + 纯净样式 ──────────────────── */
.book-card {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 18px 18px 14px 18px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  animation: fade-up 0.3s ease both;
  overflow: hidden;
}

[data-theme='dark'] .book-card,
.dark .book-card {
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

/* ── 左侧色带 ──────────────────────────────────────── */
.book-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 2px 2px 0;
  background: var(--app-border);
  transition: background 0.3s ease, opacity 0.3s ease;
}

/* 都市/现代 — 蓝 */
.book-card[data-genre="urban"]::before { background: #378ADD; }
/* 玄幻/奇幻 — 紫 */
.book-card[data-genre="fantasy"]::before { background: #7F77DD; }
/* 科幻/末世 — 青绿 */
.book-card[data-genre="scifi"]::before { background: #1D9E75; }
/* 言情/古言 — 粉 */
.book-card[data-genre="romance"]::before { background: #D4537E; }
/* 悬疑/恐怖 — 灰 */
.book-card[data-genre="mystery"]::before { background: #78716C; }
/* 武侠/仙侠 — 金 */
.book-card[data-genre="martial"]::before { background: #B8860B; }
/* 历史 — 琥珀 */
.book-card[data-genre="history"]::before { background: #D97706; }
/* 游戏/竞技 — 绿 */
.book-card[data-genre="sports"]::before { background: #059669; }
/* 轻小说/二次元 — 天蓝 */
.book-card[data-genre="light"]::before { background: #5B9BD5; }
/* 默认 — 中性灰 */
.book-card[data-genre="default"]::before { opacity: 0.4; }

.book-card:hover {
  border-color: rgba(124, 58, 237, 0.2);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  transform: translateY(-2px);
}

[data-theme='dark'] .book-card:hover,
.dark .book-card:hover {
  border-color: rgba(124, 58, 237, 0.3);
  box-shadow: 0 4px 20px rgba(124, 58, 237, 0.12);
}

.book-card.is-selected {
  border-color: rgba(83, 74, 183, 0.4);
  background: rgba(83, 74, 183, 0.04);
  box-shadow: 0 0 0 1px rgba(83, 74, 183, 0.15);
}

[data-theme='dark'] .book-card.is-selected,
.dark .book-card.is-selected {
  border-color: rgba(124, 58, 237, 0.4);
  background: rgba(124, 58, 237, 0.08);
}

/* ── 卡片内容 ──────────────────────────────────────── */
.card-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.book-card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--app-text-primary);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-genre {
  font-size: 12px;
  color: var(--app-text-muted);
}

.card-divider {
  height: 1px;
  background: var(--app-border);
  margin: 2px 0;
}

[data-theme='dark'] .card-divider,
.dark .card-divider {
  background: rgba(255, 255, 255, 0.06);
}

.card-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: var(--app-text-muted);
}

.card-last-chapter {
  width: 100%;
  margin-top: 2px;
  font-size: 12px;
  color: var(--app-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--app-border);
  opacity: 0;
  transition: opacity 0.2s ease;
}

[data-theme='dark'] .card-actions,
.dark .card-actions {
  border-top: 1px solid rgba(255, 255, 255, 0.05);
}

.book-card:hover .card-actions {
  opacity: 1;
}

/* ── 状态页 ─────────────────────────────────────────── */
.loading-state,
.empty-state,
.no-results-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 20px;
  color: var(--app-text-muted);
}

.loading-state p {
  margin-top: 16px;
  font-size: 14px;
}

.empty-state {
  gap: 16px;
}

.empty-illustration {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  background: var(--app-surface-subtle);
  border: 1px solid var(--app-border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-icon {
  font-size: 40px;
}

.empty-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.empty-desc {
  margin: 0;
  font-size: 14px;
  color: var(--app-text-muted);
}

.no-results-state {
  gap: 12px;
}

.no-results-icon {
  font-size: 36px;
}

.no-results-state p {
  margin: 0;
  font-size: 14px;
}

/* ── 选择栏 ─────────────────────────────────────────── */
.selection-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 14px;
  background: var(--app-surface-subtle);
  border: 1px solid var(--app-border);
  border-radius: 10px;
  margin-bottom: 16px;
}

.selection-hint {
  font-size: 13px;
  color: var(--app-text-muted);
}

/* ═══════════════════════════════════════════════════════
   动画
   ═══════════════════════════════════════════════════════ */
@keyframes fade-up {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* ═══════════════════════════════════════════════════════
   底部版权 — 精简两行
   ═══════════════════════════════════════════════════════ */
.home-footer {
  position: relative;
  z-index: 1;
  text-align: center;
  padding: 32px 20px 36px;
  margin-top: 48px;
  border-top: 1px solid var(--app-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.footer-line {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 13px;
  line-height: 1.6;
}

.footer-line-secondary {
  font-size: 12px;
  color: var(--app-text-muted);
}

.footer-brand {
  font-weight: 700;
  color: var(--app-text-primary);
}

.footer-sub {
  font-weight: 600;
  color: var(--app-text-secondary);
}

.footer-sep {
  opacity: 0.3;
  color: var(--app-text-muted);
}

.footer-text {
  color: var(--app-text-muted);
}

.footer-link {
  color: var(--app-text-secondary);
  text-decoration: none;
  font-weight: 500;
  transition: color 0.2s ease;
}

.footer-link:hover {
  color: var(--app-text-primary);
}

/* ═══════════════════════════════════════════════════════
   响应式
   ═══════════════════════════════════════════════════════ */
@media (max-width: 1200px) {
  .home-content { padding: 24px 24px 0; }
  .books-grid { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
}

@media (max-width: 768px) {
  .home-content { margin-left: 0 !important; padding: 16px 16px 0; }
  .books-grid { grid-template-columns: 1fr; gap: 12px; }
  .toolbar { height: auto; gap: 10px; }
  .toolbar-right { flex-wrap: wrap; }
  .search-input { width: 100%; }
  .card-actions { opacity: 1; }
}

/* ═══════════════════════════════════════════════════════
   "查看全部书目"弹窗
   ═══════════════════════════════════════════════════════ */
.all-books-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.all-books-header-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--app-text-primary);
}

.all-books-body {
  height: calc(80vh - 100px);
  overflow-y: auto;
  padding-right: 4px;
}

.all-books-grid {
  max-height: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}
</style>
