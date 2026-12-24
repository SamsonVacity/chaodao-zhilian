<script setup lang="ts">
/**
 * 短剧工坊 · 创作列表（/drama）
 *
 * 这页只做「项目这一层」的增删改查；单个项目内部（分集 / 阶段 / 文档 / AI 生产）
 * 在项目页 /drama/:id 里做，那页用标签把「流水线 · 总览 · 原著 · 记忆 · 审查」
 * 合在一起。
 *
 * 观察与动手的分工没有变：看板那部分只读、不写任何东西，判定全在 sidecar。
 *
 * 2026-12-17 公共界面升级：
 *   - 「总览」不再跳出公共外壳，和「项目」共用同一套顶栏 / 页签 / 主题（内嵌 matrix 面板）
 *   - 首页加主视觉带（价值主张 + 十阶段流水线 + 项目指标）与全新项目卡
 *   - 修复主站星尘 canvas 盖在面板上的穿透问题（.dw 需要自己的层叠上下文）
 */
import { computed, defineAsyncComponent, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage as msg } from 'element-plus'
import {
  createDramaProject,
  deleteDramaProject,
  getDramaHealth,
  getDramaProject,
  getDramaTrash,
  listDramaProjects,
  updateDramaProject,
  type DramaBrief,
  type DramaHealth,
  type DramaProjectSummary,
  type DramaTrashItem,
} from '@/api/drama'
import DramaThemeToggle from '@/components/drama/DramaThemeToggle.vue'
import DramaBoardPanel from './DramaBoardPanel.vue'
import ProjectCreateWizard from '@/components/drama/ProjectCreateWizard.vue'
import { useDramaTheme } from '@/composables/useDramaTheme'
import { directorHint } from '@/constants/directorStyles'
const DirectorStyleGuide = defineAsyncComponent(() => import('@/components/drama/DirectorStyleGuide.vue'))

import { DIRECTOR_STYLES } from '@/constants/directorStyles'
const route = useRoute()
const router = useRouter()
const { theme } = useDramaTheme()

const selectedProject = ref('')
const focusProject = computed(() => sortedProjects.value.find(p => p.id === selectedProject.value) ?? sortedProjects.value[0])
const jumpTo = (stage: string) => {
  const p = focusProject.value
  if (p) void router.push({ name: 'DramaWorkbench', params: { id: p.id }, query: { tab: 'pipeline', stage } })
}
// ---------- 工坊页签：项目 / 总览（原 /drama/all 并入这里） ----------

type WorkshopView = 'projects' | 'overview'
const view = computed<WorkshopView>(() => (route.query.view === 'overview' ? 'overview' : 'projects'))

const setView = (v: WorkshopView) => {
  if (view.value === v) return
  router.replace({ path: '/drama', query: v === 'overview' ? { view: 'overview' } : {} })
}

/** 总览矩阵里点「去处理这一集」：直接进项目工作台的流水线 */
function onOpenEpisode(episode: string, projectId: string) {
  router.push(`/drama/${projectId}?tab=pipeline&ep=${encodeURIComponent(episode)}`)
}

// ---------- 状态 ----------

const loading = ref(true)
const err = ref('')
const projects = ref<DramaProjectSummary[]>([])
const health = ref<DramaHealth | null>(null)
const trash = ref<DramaTrashItem[]>([])
const trashOpen = ref(false)
/** 「导演风格说明」弹层（新建/编辑表单里用） */
const styleGuideOpen = ref(false)
/** 项目搜索：按剧名 / 一句话故事过滤 */
const search = ref('')

/** 新建走 5 步向导；编辑（或复制配置的副本）走原弹窗 */
const modalOpen = ref(false)
const wizardOpen = ref(false)
const legacyCreate = ref(false)
const mode = ref<'create' | 'edit'>('create')
const target = ref<DramaProjectSummary | null>(null)
const saving = ref(false)
const activeTemplate = ref('')
const form = reactive({
  title: '',
  logline: '',
  language: 'zh-CN',
  aspect_ratio: '9:16',
  // 数字输入用 el-input-number（v-model 是 number | null，清空时给 null）；
  // 提交时 Number() 归一，null → 0 → undefined（见 buildBrief）。
  episode_count: 12 as number | null,
  target_seconds: 60 as number | null,
  director_style: '',
  director_notes: '',
})

/** 删除确认（软删除，进回收站可恢复） */
const delOpen = ref(false)
const delTarget = ref<DramaProjectSummary | null>(null)
const delBusy = ref(false)

const LANG_OPTIONS = [
  { label: '简体中文 (zh-CN)', value: 'zh-CN' },
  { label: '繁体中文 (zh-TW)', value: 'zh-TW' },
  { label: 'English (en-US)', value: 'en-US' },
]
const RATIO_OPTIONS = [
  { label: '竖屏 9:16（短视频）', value: '9:16' },
  { label: '横屏 16:9', value: '16:9' },
  { label: '方形 1:1', value: '1:1' },
]

/** 工坊十阶段（视觉展示用；真实状态仍以后端/看板为准） */
const STAGE_FLOW = [
  { id: 'analyze', name: '原著' },
  { id: 'breakdown', name: '拆解' },
  { id: 'develop', name: '开发' },
  { id: 'write', name: '剧本' },
  { id: 'assets', name: '视觉' },
  { id: 'image-prompts', name: '提示词' },
  { id: 'director', name: '定调' },
  { id: 'storyboard', name: '分镜' },
  { id: 'video-prompts', name: '视频' },
  { id: 'review', name: '审查' },
]

/** 新建项目的三个题材起步模板（只预填表单，可随意改） */
const TEMPLATES = [
  {
    key: 'urban',
    label: '都市逆袭',
    tag: '快节奏 · 强反转',
    brief: {
      logline: '我是一名被豪门退婚的外卖员，意外觉醒读心术后，从底层一路逆袭翻盘……',
      aspect_ratio: '9:16',
      episode_count: 12,
      target_seconds: 60,
      director_style: '',
    },
  },
  {
    key: 'suspense',
    label: '悬疑推理',
    tag: '冷峻 · 多重反转',
    brief: {
      logline: '雨夜孤岛，七位陌生人被一封匿名信聚到旧灯塔，命案接连发生，而凶手就在他们之中……',
      aspect_ratio: '9:16',
      episode_count: 12,
      target_seconds: 60,
      director_style: '',
    },
  },
  {
    key: 'xianxia',
    label: '古装仙侠',
    tag: '东方美学 · 宿命',
    brief: {
      logline: '被逐出师门的少年在禁地捡到一枚残破剑灵，从此背着全宗的秘密踏上问道之路……',
      aspect_ratio: '9:16',
      episode_count: 16,
      target_seconds: 60,
      director_style: '',
    },
  },
]

const applyTemplate = (t: (typeof TEMPLATES)[number]) => {
  activeTemplate.value = t.key
  form.logline = t.brief.logline
  form.aspect_ratio = t.brief.aspect_ratio
  form.episode_count = t.brief.episode_count
  form.target_seconds = t.brief.target_seconds
  // 故事模板不覆盖已选导演风格。
}

const totalEpisodes = computed(() =>
  projects.value.reduce((s, p) => s + (p.episodes?.length || 0), 0),
)
const totalPassed = computed(() =>
  projects.value.reduce((s, p) => s + (p.progress?.passed || 0), 0),
)
const totalStages = computed(() =>
  projects.value.reduce((s, p) => s + (p.progress?.total || 0), 0),
)
const overallPct = computed(() =>
  totalStages.value ? Math.round((totalPassed.value / totalStages.value) * 100) : 0,
)

const sortedProjects = computed(() => [...projects.value].sort((a,b) => String(b.updated || b.created || '').localeCompare(String(a.updated || a.created || ''))))
const filteredProjects = computed(() => {
  const kw = search.value.trim().toLowerCase()
  const list = sortedProjects.value
  if (!kw) return list
  return list.filter((p) =>
    `${p.title || ''} ${p.brief?.logline || ''}`.toLowerCase().includes(kw),
  )
})

// ---------- 展示辅助 ----------

const LANG_LABEL: Record<string, string> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁体中文',
  'en-US': 'English',
}
const langLabel = (v?: string) => LANG_LABEL[v || ''] || v || '简体中文'
const styleLabel = (v?: string) => v || '自动导演风格'
const monogram = (title: string) => ((title || '剧').trim()[0] || '剧').toUpperCase()
/** 按项目 id 稳定分配封面色（ID 固定 → 颜色固定） */
const coverClass = (id: string) => {
  let h = 0
  for (const ch of id || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `dw-cover-${h % 6}`
}
const duplicateSettings = (p: DramaProjectSummary) => {
  openEdit(p)
  mode.value = 'create'
  legacyCreate.value = true
  target.value = null
  form.title = `${p.title.slice(0, 115)} · 副本`
}
// ---------- 载入 ----------

const load = async () => {
  loading.value = true
  err.value = ''
  try {
    const r = await listDramaProjects()
    projects.value = r.projects || []
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || '项目列表加载失败'
  } finally {
    loading.value = false
  }
}

const loadHealth = async () => {
  try {
    health.value = await getDramaHealth()
  } catch {
    /* 健康信息拿不到不影响主流程 */
  }
}

const trashBusy = ref(false)
const trashError = ref(false)
const loadTrash = async () => {
  if (trashBusy.value) return
  trashBusy.value = true
  trashError.value = false
  trash.value = []
  try {
    trash.value = (await getDramaTrash()).trash || []
  } catch (e: any) {
    trashError.value = true
  } finally {
    trashBusy.value = false
  }
}

onMounted(() => {
  load()
  loadHealth()
  if (route.query.create === '1') {
    openCreate()
    const query = { ...route.query }
    delete query.create
    void router.replace({ query })
  }
})

// ---------- 弹窗 ----------

const openCreate = () => {
  mode.value = 'create'
  legacyCreate.value = false
  wizardOpen.value = true
  target.value = null
  activeTemplate.value = ''
  form.title = ''
  form.logline = ''
  form.language = 'zh-CN'
  form.aspect_ratio = '9:16'
  form.episode_count = 12
  form.target_seconds = 60
  form.director_style = ''
  form.director_notes = ''
  modalOpen.value = true
}

const openEdit = (p: DramaProjectSummary) => {
  mode.value = 'edit'
  legacyCreate.value = false
  target.value = p
  activeTemplate.value = ''
  const b = p.brief || {}
  form.title = p.title
  form.logline = b.logline || ''
  form.language = b.language || 'zh-CN'
  form.aspect_ratio = b.aspect_ratio || '9:16'
  form.episode_count = b.episode_count ?? 12
  form.target_seconds = b.target_seconds ?? 60
  form.director_style = b.director_style || ''
  form.director_notes = b.director_notes || ''
  modalOpen.value = true
}

const buildBrief = (): DramaBrief => {
  const b: DramaBrief = {
    language: form.language,
    aspect_ratio: form.aspect_ratio,
    episode_count: Number(form.episode_count) || undefined,
    target_seconds: Number(form.target_seconds) || undefined,
  }
  if (form.logline.trim() || mode.value === 'edit') b.logline = form.logline.trim()
  if (form.director_style || mode.value === 'edit') b.director_style = form.director_style.trim()
  if (form.director_notes.trim() || mode.value === 'edit') b.director_notes = form.director_notes.trim()
  return b
}

const onWizardCreated = async (pid: string) => {
  msg.success('项目已创建')
  await load()
  if (pid) router.push({ path: `/drama/${pid}`, query: { screen: 'start' } })
}

const submit = async () => {
  if (!form.title.trim()) {
    msg.warning('剧名不能为空')
    return
  }
  if (saving.value) return
  if (!form.episode_count || !form.target_seconds) {
    msg.warning('请填写计划集数和单集时长')
    return
  }
  saving.value = true
  try {
    if (mode.value === 'create') {
      const r = await createDramaProject({ title: form.title.trim(), brief: buildBrief() })
      msg.success('项目已创建')
      modalOpen.value = false
      await load()
      // 建完直接进工作台，趁热打铁写第一集
      if (r?.id) router.push(`/drama/${r.id}`)
      return
    }
    await updateDramaProject(target.value!.id, {
      title: form.title.trim(),
      brief: buildBrief(),
    })
    const savedId = target.value!.id
    const oldRatio = (target.value!.brief?.aspect_ratio || '9:16').trim()
    const oldCount = Number(target.value!.brief?.episode_count || 0)
    const newCount = Number(form.episode_count) || 0
    const ratioChanged = mode.value === 'edit' && oldRatio !== form.aspect_ratio
    const countChanged = mode.value === 'edit' && oldCount !== newCount
    msg.success(
      ratioChanged
        ? '已保存，画幅已同步到项目清单'
        : countChanged
          ? '已保存，计划集数已同步到项目清单'
          : '已保存',
    )
    modalOpen.value = false
    await load()
    if (ratioChanged) {
      // 已有文档还按旧画幅生成：带参数进工作台，由工作台列出受影响的阶段并弹一键重跑确认
      try {
        const det = await getDramaProject(savedId)
        const affected = ['assets', 'image-prompts', 'director', 'storyboard', 'video-prompts']
        const hasDoc = (det.stages || []).some(
          (s) => affected.includes(s.id) && ((s.chars || 0) > 0 || s.status === 'passed'),
        )
        if (hasDoc) {
          await router.push({
            path: `/drama/${savedId}`,
            query: { tab: 'pipeline', ratioRerun: '1', from: oldRatio || '', to: form.aspect_ratio },
          })
        }
      } catch {
        // 详情拉不到就只保存，不拿提示拦住用户
      }
    } else if (countChanged) {
      // 分集地图已存在且集数仍按旧的切：带参数进工作台，弹确认后一键重跑「故事开发」
      try {
        const det = await getDramaProject(savedId)
        const map = det.episode_map
        if (map?.present && (!map.matches_plan || map.episode_count !== newCount)) {
          await router.push({
            path: `/drama/${savedId}`,
            query: {
              tab: 'pipeline',
              countRerun: '1',
              fromCount: String(oldCount),
              toCount: String(newCount),
            },
          })
        }
      } catch {
        // 详情拉不到就只保存，不拿提示拦住用户
      }
    }
  } catch (e: any) {
    msg.error('保存失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    saving.value = false
  }
}

// ---------- 删除 ----------

const openDelete = (p: DramaProjectSummary) => {
  delTarget.value = p
  delOpen.value = true
}

const doDelete = async () => {
  if (!delTarget.value || delBusy.value) return
  delBusy.value = true
  try {
    await deleteDramaProject(delTarget.value.id)
    msg.success('已移入回收站（可恢复）')
    delOpen.value = false
    await load()
  } catch (e: any) {
    msg.error('删除失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    delBusy.value = false
  }
}

const openTrash = async () => {
  trashOpen.value = true
  await loadTrash()
}

const fmtDate = (s?: string) => (s ? String(s).slice(0, 10) : '—')
const pct = (p?: DramaProjectSummary) => {
  const pr = p?.progress
  if (!pr || !pr.total) return 0
  return Math.round((pr.passed / pr.total) * 100)
}
</script>

<template>

    <div class="dw drama-root" :data-drama-theme="theme">
      <!-- ---------- 公共顶栏：项目 / 总览 共用 ---------- -->
      <header class="dw-hd">
        <div class="dw-hd-l">
          <button class="dw-back" title="返回超导智联门户" @click="router.push('/')">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5" />
              <path d="M12 19l-7-7 7-7" />
            </svg>
            <span>超导智联</span>
          </button>
          <span class="dw-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 9h16v9.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
              <path d="M3.6 5.6l16.1-2 .6 3.1-16.4 2z" />
              <path d="M8.4 4.4l1.5 2.9M12.8 3.9l1.5 2.9M17.2 3.4l1.5 2.9" />
            </svg>
          </span>
          <div class="dw-brand-t">
            <div class="dw-brand-row">
              <h1>短剧工坊</h1>
              <span class="dw-brand-en">DRAMA STUDIO</span>
            </div>
            <p class="dw-brand-sub">AI 短剧创作台 · 从原著到成片</p>
          </div>
          <nav class="dw-tabs" role="tablist" aria-label="短剧工坊视图">
            <button
              class="dw-tab"
              :class="{ on: view === 'projects' }"
              role="tab"
              :aria-selected="view === 'projects'"
              @click="setView('projects')"
            >项目</button>
            <button
              class="dw-tab"
              :class="{ on: view === 'overview' }"
              role="tab"
              :aria-selected="view === 'overview'"
              @click="setView('overview')"
            >总览</button>
          </nav>
        </div>
        <div class="dw-hd-r">
          <span
            v-if="health && health.config.llm_configured"
            class="dw-health"
            :title="`模型 ${health.config.llm_model} @ ${health.config.llm_base_url}`"
          >
            <i class="ok" />
            <span class="dw-health-t">AI 就绪</span>
            <em>{{ health.config.llm_model }}</em>
          </span>
          <span v-else-if="health" class="dw-health">
            <i class="bad" /><span class="dw-health-t">未接入模型</span>
          </span>
          <DramaThemeToggle />
          <button class="dw-ghost" type="button" @click="openTrash">回收站</button>
          <button class="dw-cta" type="button" @click="openCreate">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            新建项目
          </button>
        </div>
      </header>

      <!-- ---------- 主体 ---------- -->
      <div class="dw-body" :class="{ 'dw-body--board': view === 'overview' }">
        <!-- 项目列表 -->
        <div v-if="view === 'projects'" class="dw-canvas">
          <section class="dw-hero">
            <div class="dw-hero-l">
              <span class="dw-eyebrow">DIRECTOR’S DESK　 /　 导演工作台</span>
              <template v-if="focusProject">
                <h2 class="studio-title">{{ focusProject.title }}</h2>
                <div class="studio-tools">
                  <el-select v-if="projects.length > 1" :model-value="focusProject.id" aria-label="切换目标项目" filterable @change="selectedProject = $event">
                    <el-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.title" />
                  </el-select>
                  <button type="button" class="dw-cta" @click="router.push({name:'DramaWorkbench',params:{id:focusProject.id}})">继续创作 →</button>
                </div>
                <nav class="studio-rail" aria-label="跳到项目阶段">
                  <button v-for="(s,i) in STAGE_FLOW" :key="s.id" type="button" @click="jumpTo(s.id)">
                    <small>{{ String(i+1).padStart(2,'0') }}</small>{{ s.name }}
                  </button>
                </nav>
              </template>
              <template v-else>
                <h2>{{ loading ? '正在整理项目…' : err ? '未能载入项目' : '从一句话开始创作' }}</h2>
                <button v-if="err" type="button" class="dw-btn-ghost" @click="load">重新加载</button>
                <p v-else-if="!loading" class="dw-hero-p">新建项目后，可从这里直接进入剧本、分镜或审查阶段。</p>
              </template>
            </div>
            <div class="dw-hero-r">
              <div class="dw-metrics">
                <div class="dw-metric">
                  <b>{{ projects.length }}</b>
                  <span>创作项目</span>
                </div>
                <div class="dw-metric">
                  <b>{{ totalEpisodes }}</b>
                  <span>已建分集</span>
                </div>
                <div class="dw-metric">
                  <b>{{ totalPassed }}<em>/{{ totalStages }}</em></b>
                  <span>阶段通过</span>
                </div>
                <div class="dw-metric">
                  <b>{{ overallPct }}<em>%</em></b>
                  <span>综合进度</span>
                </div>
              </div>
              <div class="dw-hero-prop">
                <i class="dot" />
                <span>每集 10 阶段 · 全部过门禁才算通过</span>
              </div>
            </div>
          </section>

          <div v-if="err" class="dw-err">{{ err }}</div>

          <section class="dw-sec">
            <div class="dw-sec-hd">
              <div class="dw-sec-t">
                <h3>我的项目</h3>
                <span>
                  {{ filteredProjects.length }} 个
                  <template v-if="search.trim()"> · 共 {{ projects.length }} 个</template>
                </span>
              </div>
              <label v-if="projects.length" class="dw-search">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
                </svg>
                <input v-model="search" type="search" placeholder="搜索剧名或一句话故事" />
                <button v-if="search" type="button" title="清空搜索" @click="search = ''">×</button>
              </label>
            </div>

            <div v-if="loading" class="dw-loading"><i />载入项目…</div>

            <div v-else-if="!projects.length && !err" class="dw-empty">
              <span class="dw-empty-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 9h16v9.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
                  <path d="M3.6 5.6l16.1-2 .6 3.1-16.4 2z" />
                  <path d="M8.4 4.4l1.5 2.9M12.8 3.9l1.5 2.9M17.2 3.4l1.5 2.9" />
                </svg>
              </span>
              <b>还没有短剧项目</b>
              <p>点上方「新建项目」，从一句话故事开始，建完直接进工作台。</p>
            </div>

            <div v-else-if="!filteredProjects.length && !err" class="dw-empty sm">
              <p>没有匹配「{{ search }}」的项目，点搜索框右侧 × 清空重试</p>
            </div>

            <div v-else class="dw-grid">
              <article
                v-for="p in filteredProjects"
                :key="p.id"
                class="dw-card"
              >
                <div class="dw-cover" :class="coverClass(p.id)">
                  <span class="dw-cover-mono">{{ monogram(p.title) }}</span>
                  <span class="dw-cover-lines" aria-hidden="true" />
                  <span class="dw-cover-tag">{{ p.episodes?.length || 0 }} 集</span>
                </div>

                <div class="dw-card-bd">
                  <div class="dw-card-hd">
                    <h2 :title="p.title">{{ p.title }}</h2>
                    <span class="dw-card-pct" :class="{ zero: !pct(p) }">{{ pct(p) }}%</span>
                  </div>

                  <p class="dw-card-log" :class="{ muted: !p.brief?.logline }">
                    {{ p.brief?.logline || '还没有一句话故事，点「编辑」补上故事种子。' }}
                  </p>

                  <div class="dw-dots" :title="`${p.progress?.passed || 0}/${p.progress?.total || 0} 阶段通过`">
                    <i class="on" :style="{flex:'none',width:Math.min(100,pct(p))+'%'}" />
                  </div>

                  <div class="dw-card-meta">
                    <span>{{ p.progress?.passed || 0 }}/{{ p.progress?.total || 0 }} 阶段</span>
                    <span class="dw-card-upd">更新 {{ fmtDate(p.updated || p.created) }}</span>
                  </div>

                  <div class="dw-chips">
                    <span>{{ langLabel(p.brief?.language) }}</span>
                    <span>{{ p.brief?.aspect_ratio || '9:16' }}</span>
                    <span class="dw-chip-dir" :title="directorHint(p.brief?.director_style || '')">
                      {{ styleLabel(p.brief?.director_style) }}
                    </span>
                  </div>

                  <div class="dw-card-act" @click.stop>
                    <button class="dw-card-go" type="button" @click="router.push(`/drama/${p.id}`)">
                      进入工作台
                      <span aria-hidden="true">→</span>
                    </button>
                    <span class="dw-card-act-r">
                      <button class="dw-icon-btn" type="button" title="编辑项目信息" @click="openEdit(p)">编辑</button>
                      <button class="dw-icon-btn" type="button" title="只复制故事和制作设定，不复制分集、素材或进度" @click="duplicateSettings(p)">复用设定</button>
                      <button class="dw-icon-btn danger" type="button" @click="openDelete(p)">删除</button>
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>

        <!-- 总览：内嵌看板矩阵，共用外壳 -->
        <div v-else class="dw-board">
          <DramaBoardPanel embedded panel="matrix" @open-episode="onOpenEpisode" />
        </div>
      </div>

      <ProjectCreateWizard v-model="wizardOpen" @created="onWizardCreated" @refresh-list="load" />

      <!-- ---------- 编辑（或复制配置副本） ---------- -->
      <el-dialog v-if="mode === 'edit' || legacyCreate" v-model="modalOpen" :title="mode === 'create' ? '新建短剧项目' : '编辑项目'" width="min(600px,94vw)" top="5vh" :close-on-click-modal="false" :close-on-press-escape="!saving && !styleGuideOpen" :show-close="!saving">
        <div class="dw-scope drama-root" :data-drama-theme="theme">
          <div v-if="mode === 'create'" class="dw-tpl">
            <span class="dw-tpl-hd">从模板开始</span>
            <div class="dw-tpl-list">
              <button
                v-for="t in TEMPLATES"
                :key="t.key"
                type="button"
                class="dw-tpl-btn"
                :class="{ on: activeTemplate === t.key }"
                @click="applyTemplate(t)"
              >
                <b>{{ t.label }}</b>
                <small>{{ t.tag }}</small>
              </button>
            </div>
          </div>

          <div class="dw-form">
            <div class="dw-form-sec">基础设定</div>
            <label class="dw-fl">
              <span>剧名 <i>*</i></span>
              <el-input v-model="form.title" placeholder="例如：重生之我在末世开超市" maxlength="120" />
            </label>
            <label class="dw-fl">
              <span>一句话故事</span>
              <el-input
                v-model="form.logline"
                type="textarea"
                :rows="3"
                placeholder="给 AI 的一句话种子，越具体产出越准"
              />
            </label>

            <div class="dw-form-sec">制作规格</div>
            <div class="dw-frow">
              <label class="dw-fl">
                <span>语言</span>
                <el-select v-model="form.language"><el-option v-for="o in LANG_OPTIONS" :key="o.value" v-bind="o" /></el-select>
              </label>
              <label class="dw-fl"><span>画幅</span>
                <el-select v-model="form.aspect_ratio"><el-option v-for="o in RATIO_OPTIONS" :key="o.value" v-bind="o" /></el-select>
              </label>
            </div>
            <div class="dw-frow">
              <label class="dw-fl"><span>计划集数</span><el-input-number v-model="form.episode_count" :precision="0" :min="1" /></label>
              <label class="dw-fl"><span>单集时长（秒）</span><el-input-number v-model="form.target_seconds" :precision="0" :min="1" /></label>
            </div>
            <div class="dw-form-sec">导演风格</div>
            <div class="dw-fl">
              <el-select v-model="form.director_style" placeholder="自动选择 · 可搜索或输入自定义风格后按回车" filterable allow-create default-first-option clearable :value-on-clear="''" aria-label="导演风格">
                <el-option v-for="s in DIRECTOR_STYLES.filter(x => x.value)" :key="s.value" :label="s.label" :value="s.value" />
              </el-select>
              <button type="button" class="dw-style-pick" @click="styleGuideOpen = true">查看风格图鉴 →</button>
              <span class="dw-style-hint">{{ directorHint(form.director_style) }}</span>
            </div>
            <label class="dw-fl">
              <span>导演要求（可选）</span>
              <el-input
                v-model="form.director_notes"
                type="textarea"
                :rows="2"
                placeholder="例如：全片固定机位、冷灰色调、不要配乐"
              />
            </label>
          </div>
        </div>
        <template #footer>
          <div class="dw-modal-foot">
            <el-button size="small" text :disabled="saving" @click="modalOpen = false">取消</el-button>
            <el-button size="small" type="primary" :loading="saving" @click="submit">
              {{ mode === 'create' ? '创建并进入' : '保存' }}
            </el-button>
          </div>
        </template>
      </el-dialog>

      <!-- ---------- 删除确认 ---------- -->
      <el-dialog v-model="delOpen" title="删除项目" width="min(430px,94vw)" :close-on-click-modal="false" :show-close="!delBusy" :close-on-press-escape="!delBusy">
        <div class="dw-scope drama-root" :data-drama-theme="theme">
          <p class="dw-del-txt">
            确定删除《<b>{{ delTarget?.title }}</b>》吗？项目的剧集、文档、素材会整体移入回收站，
            <b>不会立刻消失</b>，管理员可以在服务器上手工恢复。
          </p>
        </div>
        <template #footer>
          <div class="dw-modal-foot">
            <el-button size="small" text :disabled="delBusy" @click="delOpen = false">取消</el-button>
            <el-button size="small" type="danger" :loading="delBusy" @click="doDelete">
              移入回收站
            </el-button>
          </div>
        </template>
      </el-dialog>

      <!-- ---------- 导演风格说明 ---------- -->
      <DirectorStyleGuide v-if="styleGuideOpen"
        v-model:show="styleGuideOpen"
        :current="form.director_style || ''"
        @select="(v: string) => (form.director_style = v)"
      />

      <!-- ---------- 回收站 ---------- -->
      <el-drawer v-model="trashOpen" size="min(460px,100vw)" title="回收站">
          <div class="dw-scope drama-root" :data-drama-theme="theme">
            <p class="dw-trash-hint">
              删除的项目 / 分集 / 文档都在这里，文件还在服务器上，需要恢复请联系管理员从
              <code>/home/samson/drama-workspace/trash</code> 移回。
            </p>
            <div v-if="trashBusy" role="status">正在读取…</div>
            <el-button v-else-if="trashError" @click="loadTrash">读取失败，点击重试</el-button>
            <div v-else-if="!trash.length" class="dw-empty sm">回收站是空的</div>
            <div v-for="t in trash" :key="t.name" class="dw-trash-item">
              <div class="dw-trash-n">{{ t.name }}</div>
              <div class="dw-trash-m">{{ t.files }} 个文件 · {{ (t.bytes / 1024).toFixed(1) }} KB · {{ t.mtime }}</div>
            </div>
          </div>
      </el-drawer>
    </div>
</template>

<style scoped>
.dw .studio-title { overflow-wrap:anywhere; font-size:clamp(24px,3vw,40px); margin:10px 0 18px }
.studio-tools { display:flex; gap:12px; align-items:center; flex-wrap:wrap }
.studio-tools .el-select { width:min(260px,100%) }
.studio-rail { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:6px; margin-top:20px }
.studio-rail button { display:flex; gap:6px; align-items:center; justify-content:center; font:inherit; font-size:13px; color:var(--dw-t1); background:var(--dr-bg); border:1px solid var(--dw-line-2); border-radius:9px; padding:10px 2px; cursor:pointer }
.studio-rail small { font:11px monospace; color:var(--dw-accent) }
.studio-rail button:is(:hover,:focus-visible) { border-color:var(--dw-accent); background:var(--dr-sel-ring) }
.dw .dw-card-act { flex-wrap:wrap; gap:8px }
.dw .dw-dots { display:flex; overflow:hidden; background:var(--dw-line); border-radius:4px }
.dw-scope :deep(.el-input-number) { width:100% }
@media(max-width:650px){.studio-rail button{flex-direction:column;font-size:12px}.dw .dw-hero-l{min-width:0}}
/* ============================================================
   公共外壳（项目/总览共用）
   ============================================================ */
.dw {
  --dw-line: var(--dr-line);
  --dw-line-2: var(--dr-line-2);
  --dw-t1: var(--dr-text-1);
  --dw-t2: var(--dr-text-2);
  --dw-t3: var(--dr-text-3);
  --dw-accent: var(--dr-accent);
  --dw-ok: var(--dr-ok);
  --dw-warn: var(--dr-warn);
  --dw-bad: var(--dr-bad);
  --dw-elev-1: var(--dr-elev-1, 0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 28px -16px rgba(15, 23, 42, 0.16));
  --dw-elev-2: var(--dr-elev-2, 0 2px 6px rgba(15, 23, 42, 0.06), 0 22px 48px -22px rgba(15, 23, 42, 0.24));
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: calc(100vh - 24px);
  min-height: 520px;
  background: var(--dr-bg);
  /* 钉住文字色：防止浅底继承主站暗色主题的白色 */
  color: var(--dw-t1);
  border: 1px solid var(--dw-line);
  border-radius: var(--dr-radius-lg, 16px);
  overflow: hidden;
  /* ★ 主站有 position:fixed; z-index:0 的星尘 canvas，会画在普通流背景之上。
     这里必须自己形成层叠上下文，否则首页面板上会浮着一团粒子。 */
  position: relative;
  z-index: 1;
}

/* 弹层 / 抽屉内容（naive 会 teleport 到 body，取不到 .dw 上的变量）：自带变量映射 */
.dw-scope {
  --dw-line: var(--dr-line);
  --dw-line-2: var(--dr-line-2);
  --dw-t1: var(--dr-text-1);
  --dw-t2: var(--dr-text-2);
  --dw-t3: var(--dr-text-3);
  --dw-accent: var(--dr-accent);
  --dw-ok: var(--dr-ok);
  --dw-bad: var(--dr-bad);
  color: var(--dw-t1);
}

/* ---------- 顶栏 ---------- */
.dw-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--dw-line);
  background: var(--dr-surface);
  position: relative;
  z-index: 2;
}
.dw-hd-l {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.dw-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--dw-t3);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s;
}
.dw-back:hover {
  color: var(--dw-t1);
  background: var(--dw-line-2);
}
.dw-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 11px;
  color: #fff;
  background: linear-gradient(135deg, var(--dr-accent, #6d28d9), var(--dr-accent-2, #4f46e5));
  box-shadow: 0 6px 16px -8px var(--dr-accent, #6d28d9);
}
.dw-brand-t { min-width: 0; }
.dw-brand-row { display: flex; align-items: baseline; gap: 7px; }
.dw-brand-row h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 680;
  letter-spacing: 0.01em;
  color: var(--dw-t1);
  line-height: 1.2;
}
.dw-brand-en {
  font-size: 9px;
  letter-spacing: 0.16em;
  color: var(--dw-t3);
  font-weight: 600;
  white-space: nowrap;
}
.dw-brand-sub {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: var(--dw-t3);
  line-height: 1.2;
  white-space: nowrap;
}
.dw-tabs {
  display: inline-flex;
  gap: 2px;
  margin-left: 10px;
  padding: 3px;
  border: 1px solid var(--dw-line);
  border-radius: 999px;
  background: var(--dr-surface-2);
}
.dw-tab {
  border: 0;
  background: transparent;
  color: var(--dw-t3);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  padding: 4px 14px;
  border-radius: 999px;
  cursor: pointer;
  transition: color 0.15s, background 0.15s, box-shadow 0.15s;
}
.dw-tab:hover { color: var(--dw-t1); }
.dw-tab.on {
  background: var(--dr-surface);
  color: var(--dw-accent);
  font-weight: 600;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
}

.dw-hd-r { display: flex; align-items: center; gap: 8px; flex: none; }
.dw-health {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--dw-line);
  border-radius: 999px;
  background: var(--dr-surface-2);
  font-size: 11.5px;
  color: var(--dw-t2);
  white-space: nowrap;
}
.dw-health i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}
.dw-health i.ok {
  background: var(--dw-ok, #16a34a);
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.16);
}
.dw-health i.bad { background: var(--dw-bad, #dc2626); }
.dw-health-t { font-weight: 550; }
.dw-health em {
  font-style: normal;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 10.5px;
  color: var(--dw-t3);
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dw-ghost {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--dw-line);
  border-radius: 999px;
  background: transparent;
  color: var(--dw-t2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.dw-ghost:hover { color: var(--dw-t1); border-color: var(--dr-line-hover); background: var(--dr-hover); }
.dw-cta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--dr-accent, #6d28d9), var(--dr-accent-2, #4f46e5));
  color: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 8px 18px -10px var(--dr-accent, #6d28d9);
  transition: transform 0.12s, box-shadow 0.15s, filter 0.15s;
}
.dw-cta:hover { filter: brightness(1.07); box-shadow: 0 10px 22px -10px var(--dr-accent, #6d28d9); }
.dw-cta:active { transform: translateY(1px); }

/* ---------- 主体与氛围底 ---------- */
.dw-body {
  min-height: 0;
  overflow-y: auto;
  background:
    radial-gradient(1100px 420px at 8% -8%, var(--dr-glow-1, rgba(109, 40, 217, 0.085)), transparent 62%),
    radial-gradient(900px 400px at 96% 0%, var(--dr-glow-2, rgba(14, 165, 233, 0.065)), transparent 66%),
    var(--dr-bg);
  position: relative;
  z-index: 1;
}
.dw-body--board {
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 14px 16px 16px;
  background: var(--dr-surface-2);
}
.dw-board {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--dw-line);
  border-radius: var(--dr-radius-md, 12px);
  overflow: hidden;
  background: var(--dr-bg);
  box-shadow: var(--dw-elev-1);
}
.dw-board :deep(.n-config-provider) {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.dw-board :deep(.n-config-provider > .dp) {
  flex: 1 1 auto;
  min-height: 0;
}

.dw-canvas {
  max-width: 1180px;
  margin: 0 auto;
  padding: 22px 24px 44px;
}
.dw-err {
  border: 1px solid var(--dr-bad-bd);
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
  border-radius: 10px;
  padding: 10px 13px;
  font-size: 12.5px;
  margin-bottom: 14px;
}

/* ---------- Hero ---------- */
.dw-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(280px, 0.9fr);
  gap: 22px;
  align-items: stretch;
  padding: 26px 28px 24px;
  border: 1px solid var(--dw-line);
  border-radius: var(--dr-radius-lg, 16px);
  background:
    radial-gradient(520px 260px at 84% -10%, var(--dr-glow-1, rgba(109, 40, 217, 0.12)), transparent 70%),
    linear-gradient(160deg, var(--dr-surface), var(--dr-surface-2));
  box-shadow: var(--dw-elev-1);
  position: relative;
  overflow: hidden;
}
.dw-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: linear-gradient(var(--dr-line-2) 1px, transparent 1px),
    linear-gradient(90deg, var(--dr-line-2) 1px, transparent 1px);
  background-size: 36px 36px;
  mask-image: radial-gradient(640px 320px at 78% 20%, rgba(0, 0, 0, 0.5), transparent 78%);
  -webkit-mask-image: radial-gradient(640px 320px at 80% 16%, rgba(0, 0, 0, 0.5), transparent 80%);
  pointer-events: none;
  opacity: 0.55;
}
.dw-hero-l,
.dw-hero-r { position: relative; z-index: 1; min-width: 0; }
.dw-eyebrow {
  display: inline-block;
  font-size: 9.5px;
  font-weight: 650;
  letter-spacing: 0.2em;
  color: var(--dw-accent);
  margin-bottom: 10px;
}
.dw-hero h2 {
  margin: 0;
  font-size: clamp(22px, 2.6vw, 31px);
  line-height: 1.26;
  font-weight: 720;
  letter-spacing: 0.005em;
  color: var(--dw-t1);
}
.dw-hero h2 span {
  background: linear-gradient(92deg, var(--dr-accent, #6d28d9), var(--dr-accent-2, #4f46e5) 55%, var(--dr-accent-3, #0ea5e9));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.dw-hero-p {
  margin: 10px 0 14px;
  max-width: 560px;
  font-size: 12.5px;
  line-height: 1.85;
  color: var(--dw-t2);
}
.dw-flow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 3px;
  margin-bottom: 16px;
}
.dw-flow-i {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px 3px 5px;
  border: 1px solid var(--dw-line);
  border-radius: 7px;
  background: var(--dr-surface);
  font-size: 10.5px;
  color: var(--dw-t2);
  white-space: nowrap;
}
.dw-flow-i i {
  font-style: normal;
  font-size: 9px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--dw-accent);
  opacity: 0.85;
}
.dw-flow-sep {
  width: 8px;
  height: 1px;
  background: var(--dw-line);
  flex: none;
}
.dw-hero-act { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dw-hero-act .dw-cta { height: 34px; padding: 0 16px; font-size: 12.5px; }
.dw-btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--dw-line);
  border-radius: 999px;
  background: var(--dr-surface);
  color: var(--dw-t2);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.dw-btn-ghost:hover { color: var(--dw-t1); border-color: var(--dr-line-hover); background: var(--dr-hover); }

.dw-hero-r { display: flex; flex-direction: column; justify-content: center; gap: 10px; }
.dw-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.dw-metric {
  border: 1px solid var(--dw-line);
  border-radius: 12px;
  background: var(--dr-surface);
  padding: 12px 13px 11px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.dw-metric b {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.01em;
  color: var(--dw-t1);
  font-variant-numeric: tabular-nums;
}
.dw-metric b em {
  font-style: normal;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dw-t3);
  margin-left: 2px;
}
.dw-metric span { font-size: 11px; color: var(--dw-t3); }
.dw-hero-prop {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--dw-t3);
  padding: 0 2px;
}
.dw-hero-prop .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--dw-accent);
  flex: none;
}

/* ---------- 项目区 ---------- */
.dw-sec { margin-top: 26px; }
.dw-sec-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.dw-sec-t { display: flex; align-items: baseline; gap: 8px; }
.dw-sec-t h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  color: var(--dw-t1);
  letter-spacing: 0.01em;
}
.dw-sec-t span { font-size: 11.5px; color: var(--dw-t3); }

.dw-search {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  width: min(280px, 100%);
  padding: 0 10px;
  border: 1px solid var(--dw-line);
  border-radius: 999px;
  background: var(--dr-surface);
  color: var(--dw-t3);
  transition: border-color 0.15s, box-shadow 0.15s;
}
.dw-search:focus-within {
  border-color: var(--dr-sel-bd, #c4b5fd);
  box-shadow: 0 0 0 3px var(--dr-sel-ring, rgba(124, 58, 237, 0.12));
}
.dw-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--dw-t1);
  font: inherit;
  font-size: 12px;
}
.dw-search input::placeholder { color: var(--dw-t3); }
.dw-search input::-webkit-search-cancel-button { display: none; }
.dw-search button {
  border: 0;
  background: transparent;
  color: var(--dw-t3);
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  padding: 0 2px;
}
.dw-search button:hover { color: var(--dw-t1); }

.dw-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 44px 20px;
  color: var(--dw-t3);
  font-size: 12.5px;
}
.dw-loading i {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--dw-line);
  border-top-color: var(--dw-accent);
  animation: dw-spin 0.8s linear infinite;
}
@keyframes dw-spin { to { transform: rotate(360deg); } }

/* ---------- 空态 ---------- */
.dw-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 44px 24px 48px;
  border: 1px dashed var(--dw-line);
  border-radius: var(--dr-radius-lg, 16px);
  background: var(--dr-surface);
  text-align: center;
  color: var(--dw-t3);
  font-size: 12.5px;
}
.dw-empty-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 16px;
  color: var(--dw-accent);
  background: var(--dr-accent-soft, rgba(109, 40, 217, 0.08));
  margin-bottom: 6px;
}
.dw-empty b { font-size: 14px; color: var(--dw-t1); font-weight: 620; }
.dw-empty p { margin: 0 0 8px; line-height: 1.8; max-width: 380px; }
.dw-empty.sm { padding: 26px 16px; font-size: 12px; }
.dw-empty.sm p { margin-bottom: 4px; }

/* ---------- 项目卡 ---------- */
.dw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(292px, 1fr));
  gap: 14px;
}
.dw-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--dw-line);
  border-radius: var(--dr-radius-lg, 16px);
  background: var(--dr-surface);
  overflow: hidden;
  transition: border-color 0.16s, box-shadow 0.18s, transform 0.18s;
  min-width: 0;
}
.dw-card:hover {
  border-color: var(--dr-sel-bd, #c4b5fd);
  box-shadow: var(--dw-elev-2);
  transform: translateY(-2px);
}

/* 封面带：按项目 ID 稳定配色的渐变 + 首字 + 胶片纹 */
.dw-cover {
  position: relative;
  height: 78px;
  overflow: hidden;
  color: #fff;
  flex: none;
  background: #4f46e5;
}
.dw-cover-0 { background: linear-gradient(120deg, #6d28d9 0%, #4338ca 100%); }
.dw-cover-1 { background: linear-gradient(120deg, #0f766e 0%, #0369a1 100%); }
.dw-cover-2 { background: linear-gradient(120deg, #b45309 0%, #be123c 100%); }
.dw-cover-3 { background: linear-gradient(120deg, #1d4ed8 0%, #0f172a 100%); }
.dw-cover-4 { background: linear-gradient(120deg, #7e22ce 0%, #be185d 100%); }
.dw-cover-5 { background: linear-gradient(120deg, #15803d 0%, #0f766e 100%); }
.dw-cover::before,
.dw-cover::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 6px;
  background-image: repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.42) 0 7px, transparent 7px 15px);
  opacity: 0.55;
  pointer-events: none;
}
.dw-cover::before { top: 5px; opacity: 0.28; }
.dw-cover::after { bottom: 5px; }
.dw-cover-mono {
  position: absolute;
  right: 14px;
  bottom: -16px;
  font-size: 76px;
  line-height: 1;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.16);
  user-select: none;
  pointer-events: none;
}
.dw-cover-lines {
  position: absolute;
  inset: 0;
  background: radial-gradient(240px 90px at 12% 120%, rgba(255, 255, 255, 0.24), transparent 70%),
    repeating-linear-gradient(115deg, rgba(255, 255, 255, 0.05) 0 8px, transparent 8px 18px);
  pointer-events: none;
}
.dw-cover-tag {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  height: 22px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.3);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  backdrop-filter: blur(2px);
}

.dw-card-bd {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px 10px;
  min-width: 0;
  flex: 1;
}
.dw-card-hd {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dw-card h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  color: var(--dw-t1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.dw-card-pct {
  flex: none;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--dw-accent);
  font-variant-numeric: tabular-nums;
}
.dw-card-pct.zero { color: var(--dw-t3); font-weight: 500; }
.dw-card-log {
  margin: 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--dw-t2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 2.9em;
}
.dw-card-log.muted { color: var(--dw-t3); }

.dw-dots { display: flex; gap: 3px; align-items: center; }
.dw-dots i {
  flex: 1 1 0;
  height: 3px;
  border-radius: 2px;
  background: var(--dr-track, #e9edf3);
  min-width: 3px;
}
.dw-dots i.on { background: linear-gradient(90deg, var(--dr-accent, #6d28d9), var(--dr-accent-2, #4f46e5)); }

.dw-card-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 10.5px;
  color: var(--dw-t3);
  font-variant-numeric: tabular-nums;
}
.dw-card-upd { white-space: nowrap; }

.dw-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.dw-chips span {
  max-width: 100%;
  height: 21px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  border-radius: 6px;
  background: var(--dr-surface-2);
  border: 1px solid var(--dw-line);
  color: var(--dw-t2);
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dw-chips .dw-chip-dir { color: var(--dw-accent); border-color: var(--dr-sel-bd, #ddd6fe); background: var(--dr-accent-soft, #f5f3ff); }

.dw-card-act {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--dw-line-2);
}
.dw-card-go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  padding: 3px 0;
  color: var(--dw-accent);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dw-card-go span { transition: transform 0.16s; display: inline-block; }
.dw-card:hover .dw-card-go span { transform: translateX(3px); }
.dw-card-act-r { display: inline-flex; gap: 2px; }
.dw-icon-btn {
  border: 1px solid transparent;
  background: transparent;
  padding: 3px 7px;
  border-radius: 6px;
  font: inherit;
  font-size: 11px;
  color: var(--dw-t3);
  cursor: pointer;
  transition: color 0.15s, background 0.15s, border-color 0.15s;
}
.dw-icon-btn:hover { color: var(--dw-t1); background: var(--dr-hover); border-color: var(--dw-line); }
.dw-icon-btn.danger:hover { color: var(--dw-bad); border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); }

/* ---------- 弹窗表单（teleport 内容用 .dw-scope 承接变量） ---------- */
.dw-tpl {
  border: 1px solid var(--dw-line);
  border-radius: 12px;
  background: var(--dr-surface-2);
  padding: 10px 12px 11px;
  margin-bottom: 14px;
}
.dw-tpl-hd {
  display: block;
  font-size: 11px;
  color: var(--dw-t3);
  margin-bottom: 7px;
  letter-spacing: 0.04em;
}
.dw-tpl-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.dw-tpl-btn {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  border: 1px solid var(--dw-line);
  border-radius: 9px;
  background: var(--dr-surface);
  padding: 8px 10px;
  cursor: pointer;
  font: inherit;
  color: var(--dw-t1);
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
}
.dw-tpl-btn b { font-size: 12px; font-weight: 620; }
.dw-tpl-btn small { font-size: 10px; color: var(--dw-t3); }
.dw-tpl-btn:hover { border-color: var(--dr-line-hover); }
.dw-tpl-btn.on {
  border-color: var(--dr-sel-bd, #c4b5fd);
  box-shadow: 0 0 0 2px var(--dr-sel-ring, rgba(124, 58, 237, 0.12));
  background: var(--dr-accent-soft, #f5f3ff);
}
.dw-tpl-btn.on b { color: var(--dw-accent); }

.dw-form { display: flex; flex-direction: column; gap: 11px; }
.dw-form-sec {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.06em;
  color: var(--dw-t3);
  margin-top: 4px;
}
.dw-form-sec::after { content: ''; flex: 1; height: 1px; background: var(--dw-line-2); }
.dw-form-sec:first-child { margin-top: 0; }
.dw-frow { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.dw-fl { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.dw-fl > span { font-size: 12px; color: var(--dw-t2); }
.dw-fl > span i { color: var(--dw-bad); font-style: normal; }
.dw-style-hint {
  font-size: 11px;
  line-height: 1.6;
  color: var(--dw-t3);
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.dw-style-pick {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  font: inherit;
  font-size: 13px;
  color: var(--dw-t1);
  text-align: left;
  cursor: pointer;
  border: 1px solid var(--dw-line-2);
  border-radius: 6px;
  background: transparent;
}
.dw-style-pick:hover { border-color: var(--dw-accent); }
.dw-style-pick em {
  font-style: normal;
  font-size: 11px;
  color: var(--dw-accent);
}
.dw-fhint { font-size: 11px; color: var(--dw-t3); margin: 0; line-height: 1.6; }
.dw-modal-foot { display: flex; justify-content: flex-end; gap: 8px; }
.dw-del-txt { font-size: 13px; color: var(--dw-t1); line-height: 1.85; margin: 0; }
.dw-del-txt b { color: var(--dw-t1); }

/* ---------- 回收站 ---------- */
.dw-trash-hint { font-size: 12px; color: var(--dw-t2); line-height: 1.7; margin: 0 0 14px; }
.dw-trash-hint code {
  background: var(--dw-line-2);
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11px;
}
.dw-trash-item {
  border: 1px solid var(--dw-line);
  border-radius: 9px;
  padding: 9px 11px;
  margin-bottom: 8px;
  background: var(--dr-surface);
}
.dw-trash-n {
  font-size: 12.5px;
  color: var(--dw-t1);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  word-break: break-all;
}
.dw-trash-m { font-size: 11px; color: var(--dw-t3); margin-top: 3px; }

/* ---------- 响应式 ---------- */
@media (max-width: 1080px) {
  .dw-brand-sub { display: none; }
  .dw-hero { grid-template-columns: 1fr; gap: 16px; }
  .dw-hero-r { flex-direction: row; align-items: center; }
  .dw-metrics { flex: 1; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .dw-hero-prop { display: none; }
}
@media (max-width: 720px) {
  .dw-back span, .dw-brand-en { display: none; }
  .dw-health em { display: none; }
  .dw-canvas { padding: 16px 14px 30px; }
  .dw-hero { padding: 20px 18px; }
  .dw-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dw-hero-r { flex-direction: column; align-items: stretch; }
  .dw-tpl-list { grid-template-columns: 1fr; }
}

/* 让网格轨道可以小于长标题、表单控件和工具栏的固有宽度。 */
.dw { grid-template-columns: minmax(0, 1fr); }
.dw-hd, .dw-body, .dw-canvas, .dw-hero-l, .dw-hero-r, .dw-card, .dw-card-bd { min-width: 0; }
@media (max-width: 760px) {
  .dw .dw-hd { display: flex; flex-direction: column; height: auto; align-items: stretch; padding: 10px 12px; gap: 10px; }
  .dw .dw-hd-l, .dw .dw-hd-r { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; justify-content: space-between; }
  .dw .dw-brand-en, .dw .dw-brand-sub, .dw .dw-health em { display: none; }
  .dw .dw-tabs { margin: 0; }
  .dw .dw-hero { display: block; padding: 16px; }
  .dw .dw-hero-r { width: 100%; margin-top: 16px; }
  .dw .dw-metrics { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .dw .dw-sec-hd { flex-wrap: wrap; gap: 10px; }
  .dw .dw-search { width: 100%; min-width: 0; }
  .dw .dw-search input { min-width: 0; }
  .dw .dw-grid { grid-template-columns: minmax(0,1fr); }
  .dw .dw-card-act-r { flex-wrap: wrap; }
  .dw .dw-canvas { padding: 12px; }
  .dw .studio-tools .el-select { width: 100%; }
  .dw .studio-title { font-size: 23px; }
  .dw .studio-rail { gap: 4px; }
  .dw .studio-rail button { min-width: 0; padding: 7px 0; gap: 3px; }
  .dw-scope .dw-frow, .dw-scope .dw-tpl-list { grid-template-columns: minmax(0,1fr); }
  .dw-scope .dw-fl { min-width: 0; }
}
</style>
