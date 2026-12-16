<script setup lang="ts">
/**
 * 短剧工坊 · 创作列表（/drama）
 *
 * 这页只做「项目这一层」的增删改查；单个项目内部（分集 / 阶段 / 文档 / AI 生产）
 * 在项目页 /drama/:id 里做，那页用标签把「流水线 · 总览 · 原著 · 成片 · 文件」
 * 合在一起，原来的 /drama/progress 与 /drama/outputs 都已经并进去了。
 * 只有跨项目的总览还留在 /drama/all。
 *
 * 观察与动手的分工没有变：看板那部分只读、不写任何东西，判定全在 sidecar。
 *
 * 视觉沿用看板页的 --dp- 设计语言（浅色、密集、克制），只是换前缀为 --dw-。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NButton,
  NConfigProvider,
  NDrawer,
  NDrawerContent,
  NInput,
  NModal,
  NSelect,
  createDiscreteApi,
  darkTheme,
} from 'naive-ui'
import {
  createDramaProject,
  deleteDramaProject,
  getDramaHealth,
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
import { useDramaTheme } from '@/composables/useDramaTheme'
import { DIRECTOR_STYLES, directorHint } from '@/constants/directorStyles'
import DirectorStyleGuide from '@/components/drama/DirectorStyleGuide.vue'

const { message: msg } = createDiscreteApi(['message'])
const route = useRoute()
const router = useRouter()
const { theme } = useDramaTheme()

/** naive-ui 组件（输入框/按钮/弹窗）跟随本页明暗，否则深色底上会有白底控件 */
const naiveTheme = computed(() => (theme.value === 'dark' ? darkTheme : null))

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

/** 新建 / 编辑共用一个弹窗，靠 mode 区分 */
const modalOpen = ref(false)
const mode = ref<'create' | 'edit'>('create')
const target = ref<DramaProjectSummary | null>(null)
const saving = ref(false)
const form = reactive({
  title: '',
  logline: '',
  language: 'zh-CN',
  aspect_ratio: '9:16',
  episode_count: 12,
  target_seconds: 60,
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

const totalEpisodes = computed(() =>
  projects.value.reduce((s, p) => s + (p.episodes?.length || 0), 0),
)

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

const loadTrash = async () => {
  try {
    trash.value = (await getDramaTrash()).trash || []
  } catch (e: any) {
    msg.error('回收站读取失败：' + (e?.message || e))
  }
}

onMounted(() => {
  load()
  loadHealth()
})

// ---------- 弹窗 ----------

const openCreate = () => {
  mode.value = 'create'
  target.value = null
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
  target.value = p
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
  if (form.logline.trim()) b.logline = form.logline.trim()
  if (form.director_style) b.director_style = form.director_style
  if (form.director_notes.trim()) b.director_notes = form.director_notes.trim()
  return b
}

const submit = async () => {
  if (!form.title.trim()) {
    msg.warning('剧名不能为空')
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
    msg.success('已保存')
    modalOpen.value = false
    await load()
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
  if (!delTarget.value) return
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
  <!-- 总览：原 /drama/all 的跨项目矩阵，不再单独成页 -->
  <DramaBoardPanel
    v-if="view === 'overview'"
    panel="matrix"
    @open-episode="onOpenEpisode"
  />
  <n-config-provider v-else :theme="naiveTheme">
  <div class="dw drama-root" :data-drama-theme="theme">

      <!-- ---------- 顶栏 ---------- -->
      <header class="dw-hd">
        <div class="dw-hd-l">
          <button class="dw-back" title="返回超导智联首页" @click="router.push('/')">← 超导智联</button>
          <h1>短剧工坊</h1>
          <span class="dw-hd-sub">
            {{ projects.length }} 个项目 · 共 {{ totalEpisodes }} 集
          </span>
          <div class="dw-tabs" role="tablist" aria-label="短剧工坊视图">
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
          </div>
        </div>
        <div class="dw-hd-r">
          <DramaThemeToggle />
          <span
            v-if="health && health.config.llm_configured"
            class="dw-health"
            :title="`模型 ${health.config.llm_model} @ ${health.config.llm_base_url}`"
          >
            <i class="ok" />AI 就绪 · {{ health.config.llm_model }}
          </span>
          <span v-else class="dw-health"><i class="bad" />未接入模型</span>
          <n-button size="small" quaternary @click="openTrash">回收站</n-button>
          <n-button size="small" type="primary" @click="openCreate">新建项目</n-button>
        </div>
      </header>

      <!-- ---------- 主体 ---------- -->
      <div class="dw-body">
        <div v-if="err" class="dw-err">{{ err }}</div>

        <div v-if="loading" class="dw-empty">载入中…</div>

        <div v-else-if="!projects.length" class="dw-empty">
          <p>还没有短剧项目。</p>
          <n-button size="small" type="primary" @click="openCreate">建第一个项目</n-button>
        </div>

        <div v-else class="dw-grid">
          <article
            v-for="p in projects"
            :key="p.id"
            class="dw-card"
            @click="router.push(`/drama/${p.id}`)"
          >
            <div class="dw-card-hd">
              <h2>{{ p.title }}</h2>
              <span class="dw-card-badge">{{ p.episodes?.length || 0 }} 集</span>
            </div>

            <p v-if="p.brief?.logline" class="dw-card-log">{{ p.brief.logline }}</p>

            <div class="dw-card-bar">
              <i :style="{ width: pct(p) + '%' }" />
            </div>
            <div class="dw-card-meta">
              <span>{{ p.progress?.passed || 0 }}/{{ p.progress?.total || 0 }} 阶段通过</span>
              <span>{{ fmtDate(p.updated || p.created) }}</span>
            </div>

            <div class="dw-card-act" @click.stop>
              <n-button size="tiny" quaternary @click="router.push(`/drama/${p.id}`)">进入</n-button>
              <n-button size="tiny" quaternary @click="openEdit(p)">编辑</n-button>
              <n-button size="tiny" quaternary type="error" @click="openDelete(p)">删除</n-button>
            </div>
          </article>
        </div>
      </div>

      <!-- ---------- 新建 / 编辑 ---------- -->
      <n-modal
        v-model:show="modalOpen"
        preset="card"
        :title="mode === 'create' ? '新建短剧项目' : '编辑项目'"
        style="max-width: 520px"
        :mask-closable="!saving"
      >
        <div class="dw-form">
          <label class="dw-fl">
            <span>剧名 <i>*</i></span>
            <n-input v-model:value="form.title" placeholder="例如：重生之我在末世开超市" maxlength="120" />
          </label>
          <label class="dw-fl">
            <span>一句话故事</span>
            <n-input
              v-model:value="form.logline"
              type="textarea"
              :rows="3"
              placeholder="给 AI 的一句话种子，越具体产出越准"
            />
          </label>
          <div class="dw-frow">
            <label class="dw-fl">
              <span>语言</span>
              <n-select v-model:value="form.language" :options="LANG_OPTIONS" />
            </label>
            <label class="dw-fl">
              <span>画幅</span>
              <n-select v-model:value="form.aspect_ratio" :options="RATIO_OPTIONS" />
            </label>
          </div>
          <div class="dw-frow">
            <label class="dw-fl">
              <span>计划集数</span>
              <n-input v-model:value="form.episode_count" type="number" />
            </label>
            <label class="dw-fl">
              <span>单集时长（秒）</span>
              <n-input v-model:value="form.target_seconds" type="number" />
            </label>
          </div>
          <label class="dw-fl">
            <span>导演风格（可稍后在项目顶栏修改）</span>
            <n-select
              v-model:value="form.director_style"
              :options="DIRECTOR_STYLES.map((x) => ({ label: x.label, value: x.value }))"
            />
            <span class="dw-style-hint">
              {{ directorHint(form.director_style) }}
              <button type="button" class="dw-style-link" @click="styleGuideOpen = true">
                查看 20 种风格说明 →
              </button>
            </span>
          </label>
          <label class="dw-fl">
            <span>导演要求（可选）</span>
            <n-input
              v-model:value="form.director_notes"
              type="textarea"
              :rows="2"
              placeholder="例如：全片固定机位、冷灰色调、不要配乐"
            />
          </label>
          <p class="dw-fhint">
            语言要填 BCP-47 标签（如 zh-CN），官方建项目工具会校验，写「中文」会被拒。
          </p>
        </div>
        <template #footer>
          <div class="dw-modal-foot">
            <n-button size="small" quaternary @click="modalOpen = false">取消</n-button>
            <n-button size="small" type="primary" :loading="saving" @click="submit">
              {{ mode === 'create' ? '创建并进入' : '保存' }}
            </n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 删除确认 ---------- -->
      <n-modal
        v-model:show="delOpen"
        preset="card"
        title="删除项目"
        style="max-width: 420px"
      >
        <p class="dw-del-txt">
          确定删除《<b>{{ delTarget?.title }}</b
          >》吗？项目的剧集、文档、素材会整体移入回收站，
          <b>不会立刻消失</b>，管理员可以在服务器上手工恢复。
        </p>
        <template #footer>
          <div class="dw-modal-foot">
            <n-button size="small" quaternary @click="delOpen = false">取消</n-button>
            <n-button size="small" type="error" :loading="delBusy" @click="doDelete">
              移入回收站
            </n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 导演风格说明 ---------- -->
      <DirectorStyleGuide
        v-model:show="styleGuideOpen"
        :current="form.director_style || ''"
        @select="(v: string) => (form.director_style = v)"
      />

      <!-- ---------- 回收站 ---------- -->
      <n-drawer v-model:show="trashOpen" :width="460" placement="right">
        <n-drawer-content title="回收站" closable>
          <p class="dw-trash-hint">
            删除的项目 / 分集 / 文档都在这里，文件还在服务器上，需要恢复请联系管理员从
            <code>/home/samson/drama-workspace/trash</code> 移回。
          </p>
          <div v-if="!trash.length" class="dw-empty sm">回收站是空的</div>
          <div v-for="t in trash" :key="t.name" class="dw-trash-item">
            <div class="dw-trash-n">{{ t.name }}</div>
            <div class="dw-trash-m">{{ t.files }} 个文件 · {{ (t.bytes / 1024).toFixed(1) }} KB · {{ t.mtime }}</div>
          </div>
        </n-drawer-content>
      </n-drawer>
  
  </div>
  </n-config-provider>
</template>

<style scoped>
/* 用 --dw- 前缀隔离，跟看板页的 --dp- 各管各的 */
.dw {
  --dw-line: var(--dr-line);
  --dw-line-2:var(--dr-line-2);
  --dw-t1:var(--dr-text-1);
  --dw-t2:var(--dr-text-2);
  --dw-t3:var(--dr-text-3);
  /* ★ 同上：不能引用全局不存在的 --cdzl-color-*，否则 color 失效后继承主站白色，
     白底白字＝看不见。给死值，颜色与主站紫一致。 */
  --dw-accent: var(--dr-accent);
  --dw-ok: var(--dr-ok);
  --dw-bad: var(--dr-bad);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: calc(100vh - 24px);
  min-height: 520px;
  background: var(--dr-bg);
  /* 钉住本区域的文字色，防止继承主站暗色主题的白色 */
  color: var(--dw-t1);
  border: 1px solid var(--dw-line);
  border-radius: 10px;
  overflow: hidden;
}

/* ---------- 顶栏 ---------- */
.dw-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--dw-line);
  background: var(--dr-surface-2);
}
.dw-hd-l { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.dw-hd h1 { font-size: 16px; font-weight: 650; color: var(--dw-t1); margin: 0; }
.dw-hd-sub { font-size: 12px; color: var(--dw-t3); }
.dw-hd-r { display: flex; align-items: center; gap: 8px; }
.dw-health {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--dw-t2);
  padding: 3px 9px;
  border: 1px solid var(--dw-line);
  border-radius: 999px;
  background: var(--dr-surface);
}
.dw-health i { width: 6px; height: 6px; border-radius: 50%; }
.dw-health i.ok { background: var(--dw-ok); }
.dw-health i.bad { background: var(--dw-bad); }

/* ---------- 主体 ---------- */
.dw-body { padding: 16px 18px 24px; overflow-y: auto; }
.dw-err {
  border: 1px solid var(--dr-bad-bd);
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12.5px;
  margin-bottom: 12px;
}
.dw-empty {
  padding: 48px 20px;
  text-align: center;
  color: var(--dw-t3);
  font-size: 13px;
}
.dw-empty p { margin: 0 0 12px; }
.dw-empty.sm { padding: 24px 8px; font-size: 12px; }

/* ---------- 项目卡 ---------- */
.dw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(268px, 1fr));
  gap: 12px;
}
.dw-card {
  border: 1px solid var(--dw-line);
  border-radius: 10px;
  padding: 13px 14px 10px;
  background: var(--dr-surface);
  cursor: pointer;
  transition: border-color 0.14s, box-shadow 0.14s, transform 0.14s;
}
.dw-card:hover {
  border-color: var(--dr-line-hover);
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
  transform: translateY(-1px);
}
.dw-card-hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dw-card h2 {
  font-size: 14px;
  font-weight: 600;
  color: var(--dw-t1);
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dw-card-badge {
  flex: none;
  font-size: 11px;
  color: var(--dw-t2);
  background: var(--dw-line-2);
  border-radius: 999px;
  padding: 2px 8px;
}
.dw-card-log {
  font-size: 12px;
  color: var(--dw-t2);
  margin: 7px 0 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.dw-card-bar {
  height: 4px;
  border-radius: 2px;
  background: var(--dr-track);
  margin: 11px 0 6px;
  overflow: hidden;
}
.dw-card-bar i {
  display: block;
  height: 100%;
  background: var(--dw-accent);
  border-radius: 2px;
  transition: width 0.3s;
}
.dw-card-meta {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--dw-t3);
  font-variant-numeric: tabular-nums;
}
.dw-card-act {
  display: flex;
  gap: 2px;
  justify-content: flex-end;
  margin-top: 8px;
  border-top: 1px solid var(--dw-line-2);
  padding-top: 6px;
}

/* ---------- 表单 ---------- */
.dw-form { display: flex; flex-direction: column; gap: 13px; }
.dw-frow { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.dw-fl { display: flex; flex-direction: column; gap: 5px; }
.dw-style-hint { font-size: 11px; line-height: 1.6; color: var(--dw-t3); display: flex; flex-wrap: wrap; gap: 4px; }
.dw-style-link { border: none; background: none; padding: 0; font: inherit; color: var(--dw-accent); cursor: pointer; }
.dw-style-link:hover { text-decoration: underline; }
.dw-fl > span { font-size: 12px; color: var(--dw-t2); }
.dw-fl > span i { color: var(--dw-bad); font-style: normal; }
.dw-fhint { font-size: 11.5px; color: var(--dw-t3); margin: 0; line-height: 1.6; }
.dw-modal-foot { display: flex; justify-content: flex-end; gap: 8px; }
.dw-del-txt { font-size: 13px; color: var(--dw-t1); line-height: 1.8; margin: 0; }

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
  border-radius: 8px;
  padding: 9px 11px;
  margin-bottom: 8px;
}
.dw-trash-n {
  font-size: 12.5px;
  color: var(--dw-t1);
  font-family: monospace;
  word-break: break-all;
}
.dw-trash-m { font-size: 11px; color: var(--dw-t3); margin-top: 3px; }
/* ---------- 工坊页签 / 返回主站 ---------- */
.dw-back {
  border: 1px solid var(--dw-line);
  background: var(--dr-surface);
  color: var(--dw-t2);
  border-radius: 7px;
  font-size: 12px;
  padding: 4px 9px;
  cursor: pointer;
  white-space: nowrap;
}
.dw-back:hover { color: var(--dw-t1); border-color: var(--dr-line-hover); }
.dw-tabs { display: inline-flex; gap: 2px; margin-left: 8px; padding: 2px; border: 1px solid var(--dw-line); border-radius: 8px; background: var(--dr-surface); }
.dw-tab {
  border: 0;
  background: transparent;
  color: var(--dw-t3);
  font-size: 12px;
  padding: 3px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.dw-tab:hover { color: var(--dw-t1); }
.dw-tab.on { background: var(--dr-surface-2); color: var(--dw-t1); font-weight: 600; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
</style>
