<script setup lang="ts">
/**
 * 短剧工坊 · 创作工作台（/drama/:id）
 *
 * 一次只盯一集、一份文档：
 *   左栏   = 选集（EP001…），加集、删集
 *   轨道   = 8 个创作阶段的状态（通过 / 有草稿 / 可做 / 锁住），点一下切到那一阶段
 *   文档区 = 看 / 改当前阶段的产出（Markdown）
 *   AI 区  = 让模型重写这一阶段，流式出字，完了自动过门禁
 *
 * 依赖是硬的：上游阶段没过，下游阶段就是锁住的，按钮是灰的。
 * 这不是我前端加的限制，是 sidecar 那边 can_run 的判断，官方门禁说了算。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NConfigProvider, NInput, NModal, createDiscreteApi, darkTheme } from 'naive-ui'
import { renderMarkdown } from '@/components/drama/markdown'
import DramaThemeToggle from '@/components/drama/DramaThemeToggle.vue'
import { useDramaTheme } from '@/composables/useDramaTheme'
import {
  createDramaEpisode,
  deleteDramaEpisode,
  deleteDramaStageDoc,
  gateDramaStage,
  getDramaProject,
  getDramaStageDoc,
  runDramaStage,
  saveDramaStageDoc,
  type DramaProjectDetail,
  type DramaStageState,
} from '@/api/drama'

const { message: msg } = createDiscreteApi(['message'])
const { theme } = useDramaTheme()

/** naive-ui 组件（输入框/按钮/弹窗）跟随本页明暗，否则深色底上会有白底控件 */
const naiveTheme = computed(() => (theme.value === 'dark' ? darkTheme : null))
const route = useRoute()
const router = useRouter()

// ---------- 状态 ----------

const pid = ref(String(route.params.id || ''))
const loading = ref(true)
const err = ref('')
const proj = ref<DramaProjectDetail | null>(null)
const ep = ref('')
const stageId = ref('')

/** 当前阶段的文档 */
const docText = ref('')
const docLoading = ref(false)
const editing = ref(false)
const saving = ref(false)

/** AI 生成 */
const generating = ref(false)
const instruction = ref('')
const streamText = ref('')
const gateResult = ref<any>(null)
let abortCtrl: AbortController | null = null

/** 新建分集 */
const epModal = ref(false)
const epInput = ref('')
const epBusy = ref(false)

/** 确认删除 */
const delModal = ref(false)
const delKind = ref<'episode' | 'doc' | null>(null)
const delBusy = ref(false)

const stages = computed<DramaStageState[]>(() => proj.value?.stages || [])
const curStage = computed<DramaStageState | null>(
  () => stages.value.find((s) => s.id === stageId.value) || null,
)
const docHtml = computed(() => renderMarkdown(docText.value || ''))
const canRun = computed(() => !!curStage.value?.can_run)

const STATUS_META: Record<string, { label: string; cls: string }> = {
  passed: { label: '已通过', cls: 'ok' },
  draft: { label: '有草稿', cls: 'draft' },
  ready: { label: '可生成', cls: 'ready' },
  locked: { label: '未解锁', cls: 'locked' },
  running: { label: '生成中', cls: 'ready' },
}

// ---------- 载入 ----------

const loadProject = async () => {
  loading.value = true
  err.value = ''
  try {
    const d = await getDramaProject(pid.value, ep.value || undefined)
    proj.value = d
    if (!ep.value || !d.episodes.includes(ep.value)) {
      ep.value = d.episode || d.episodes[0] || ''
    }
    // 默认落在第一个可做（或第一个有内容）的阶段
    if (!stageId.value || !d.stages.some((s) => s.id === stageId.value)) {
      const pick =
        d.stages.find((s) => s.status === 'draft') ||
        d.stages.find((s) => s.can_run) ||
        d.stages[0]
      stageId.value = pick?.id || ''
    }
    await loadDoc()
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || '项目加载失败'
  } finally {
    loading.value = false
  }
}

const loadDoc = async () => {
  if (!curStage.value) return
  docLoading.value = true
  try {
    const d = await getDramaStageDoc(pid.value, curStage.value.id, ep.value || undefined)
    docText.value = d?.text || ''
  } catch (e: any) {
    docText.value = ''
    msg.error('文档读取失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    docLoading.value = false
  }
}

watch([pid, ep], () => {
  stageId.value = ''
  loadProject()
})
watch(stageId, () => {
  editing.value = false
  streamText.value = ''
  gateResult.value = null
  loadDoc()
})

onMounted(loadProject)
onBeforeUnmount(() => abortCtrl?.abort())

// ---------- 文档编辑 ----------

const save = async () => {
  if (!curStage.value) return
  saving.value = true
  try {
    await saveDramaStageDoc(pid.value, curStage.value.id, ep.value || undefined, docText.value)
    msg.success('已保存')
    editing.value = false
    await loadProject()
  } catch (e: any) {
    msg.error('保存失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    saving.value = false
  }
}

// ---------- AI 生成 ----------

const generate = async () => {
  if (!curStage.value || generating.value) return
  generating.value = true
  streamText.value = ''
  gateResult.value = null
  abortCtrl = new AbortController()
  try {
    await runDramaStage(
      pid.value,
      curStage.value.id,
      ep.value || '',
      instruction.value,
      (e) => {
        if (e.event === 'delta') streamText.value += e.data?.text ?? ''
        else if (e.event === 'done') {
          gateResult.value = e.data?.gate || null
          msg.success('生成完成，已自动过门禁')
        } else if (e.event === 'error') {
          msg.error('生成失败：' + (e.data?.message || '未知错误'))
        }
      },
      abortCtrl.signal,
    )
    // 生成完正文已由 sidecar 落盘，重新拉一次让文档区显示最新内容
    await loadDoc()
    await loadProject()
  } catch (e: any) {
    if (e?.name === 'AbortError') msg.warning('已停止生成')
    else msg.error('生成失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    generating.value = false
    abortCtrl = null
  }
}

const stop = () => abortCtrl?.abort()

const runGate = async () => {
  if (!curStage.value) return
  try {
    gateResult.value = await gateDramaStage(pid.value, curStage.value.id, ep.value || undefined)
  } catch (e: any) {
    msg.error('门禁执行失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

// ---------- 分集 ----------

const nextEpisode = () => {
  const eps = proj.value?.episodes || []
  let n = eps.length + 1
  const has = (x: string) => eps.includes(x)
  while (has(`EP${String(n).padStart(3, '0')}`)) n++
  return `EP${String(n).padStart(3, '0')}`
}

const openEpModal = () => {
  epInput.value = nextEpisode()
  epModal.value = true
}

const addEpisode = async () => {
  const name = epInput.value.trim().toUpperCase()
  if (!name) {
    msg.warning('分集号不能为空')
    return
  }
  epBusy.value = true
  try {
    await createDramaEpisode(pid.value, name)
    msg.success(`已创建 ${name}`)
    epModal.value = false
    await loadProject()
    ep.value = name
  } catch (e: any) {
    msg.error('创建失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    epBusy.value = false
  }
}

// ---------- 删除 ----------

const askDeleteEpisode = () => {
  delKind.value = 'episode'
  delModal.value = true
}
const askDeleteDoc = () => {
  delKind.value = 'doc'
  delModal.value = true
}

const doDelete = async () => {
  if (!delKind.value) return
  delBusy.value = true
  try {
    if (delKind.value === 'episode') {
      await deleteDramaEpisode(pid.value, ep.value)
      msg.success(`${ep.value} 已移入回收站`)
      ep.value = ''
    } else {
      await deleteDramaStageDoc(pid.value, curStage.value!.id, ep.value || undefined)
      msg.success('文档已移入回收站')
      docText.value = ''
    }
    delModal.value = false
    await loadProject()
  } catch (e: any) {
    msg.error('删除失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    delBusy.value = false
  }
}
</script>

<template>
  <n-config-provider :theme="naiveTheme">
  <div class="wb drama-root" :data-drama-theme="theme">

      <!-- ---------- 左：分集 ---------- -->
      <aside class="wb-rail">
        <div class="wb-rail-hd">
          <span>分集</span>
          <button class="wb-add" title="新建分集" @click="openEpModal">+</button>
        </div>
        <button
          v-for="e in proj?.episodes || []"
          :key="e"
          class="wb-ep"
          :class="{ on: e === ep }"
          @click="ep = e"
        >
          {{ e }}
        </button>
        <div v-if="!proj?.episodes?.length" class="wb-rail-empty">还没有分集</div>

        <div class="wb-rail-ft">
          <button class="wb-link" @click="router.push('/drama')">← 返回工坊</button>
          <button class="wb-link" @click="router.push('/drama/progress')">进度看板</button>
        </div>
      </aside>

      <!-- ---------- 右：主区 ---------- -->
      <div class="wb-main">
        <div v-if="err" class="wb-err">{{ err }}</div>
        <div v-if="loading" class="wb-empty">载入中…</div>

        <template v-else-if="proj">
          <!-- 顶栏 -->
          <header class="wb-top">
            <div class="wb-top-l">
              <h1>{{ proj.title }}</h1>
              <span class="wb-chip">{{ ep }}</span>
              <span v-if="proj.brief?.aspect_ratio" class="wb-chip">{{ proj.brief.aspect_ratio }}</span>
              <span v-if="proj.brief?.logline" class="wb-log">{{ proj.brief.logline }}</span>
            </div>
            <div class="wb-top-r">
              <DramaThemeToggle />
              <n-button size="tiny" quaternary type="error" @click="askDeleteEpisode">删本集</n-button>
            </div>
          </header>

          <!-- 阶段轨道 -->
          <div class="wb-track">
            <button
              v-for="s in stages"
              :key="s.id"
              class="wb-st"
              :class="[STATUS_META[s.status]?.cls || '', { on: s.id === stageId }]"
              :title="s.hint"
              @click="stageId = s.id"
            >
              <span class="wb-st-n">{{ s.name }}</span>
              <span class="wb-st-s">{{ STATUS_META[s.status]?.label || s.status }}</span>
            </button>
          </div>

          <!-- 主体：文档 + AI -->
          <div class="wb-body">
            <!-- 文档 -->
            <section class="wb-doc">
              <div class="wb-doc-hd">
                <div class="wb-doc-t">
                  <b>{{ curStage?.name }}</b>
                  <span v-if="curStage">{{ curStage.doc }}</span>
                  <span v-if="curStage?.chars" class="wb-doc-n">{{ curStage.chars }} 字</span>
                </div>
                <div class="wb-doc-act">
                  <n-button v-if="!editing" size="tiny" quaternary :disabled="!docText" @click="editing = true">
                    编辑
                  </n-button>
                  <template v-else>
                    <n-button size="tiny" quaternary @click="editing = false">取消</n-button>
                    <n-button size="tiny" type="primary" :loading="saving" @click="save">保存</n-button>
                  </template>
                  <n-button
                    v-if="!editing && docText"
                    size="tiny"
                    quaternary
                    type="error"
                    @click="askDeleteDoc"
                  >
                    删除
                  </n-button>
                </div>
              </div>

              <p v-if="curStage?.hint" class="wb-hint">{{ curStage.hint }}</p>

              <div v-if="docLoading" class="wb-empty sm">读取中…</div>
              <textarea
                v-else-if="editing"
                v-model="docText"
                class="wb-editor"
                spellcheck="false"
                placeholder="在这里写这一阶段的产出…"
              />
              <div v-else-if="docText" class="wb-md" v-html="docHtml" />
              <div v-else class="wb-blank">
                <p>这一阶段还没有内容。</p>
                <p class="wb-blank-s">
                  用右边的 AI 生成一版，或者自己动手写。
                  <template v-if="!canRun">
                    <br />但要先通过上游阶段
                    <template v-if="curStage?.deps?.length">
                      （{{ curStage.deps.join('、') }}）
                    </template>
                    才能动这一步。
                  </template>
                </p>
              </div>

              <!-- 门禁结果 -->
              <div v-if="gateResult" class="wb-gate" :class="gateResult.ok ? 'ok' : 'bad'">
                <b>门禁 {{ gateResult.ok ? '通过' : '未通过' }}</b>
                <ul v-if="gateResult.errors?.length">
                  <li v-for="(e, i) in gateResult.errors" :key="i">{{ e }}</li>
                </ul>
                <ul v-if="gateResult.warnings?.length">
                  <li v-for="(w, i) in gateResult.warnings" :key="'w' + i">⚠ {{ w }}</li>
                </ul>
              </div>
            </section>

            <!-- AI -->
            <section class="wb-ai">
              <div class="wb-ai-hd">
                <b>AI 生产</b>
                <span class="wb-ai-m">模型会把当前阶段重写一遍</span>
              </div>

              <n-input
                v-model:value="instruction"
                type="textarea"
                :rows="3"
                placeholder="给模型的额外指令（可留空）。例：女主改成失忆，节奏再快一点"
                :disabled="generating"
              />

              <div class="wb-ai-act">
                <n-button
                  size="small"
                  type="primary"
                  :loading="generating"
                  :disabled="!canRun"
                  @click="generate"
                >
                  {{ generating ? '生成中…' : '生成这一阶段' }}
                </n-button>
                <n-button v-if="generating" size="small" quaternary @click="stop">停止</n-button>
                <n-button size="small" quaternary :disabled="generating" @click="runGate">只跑门禁</n-button>
              </div>

              <p v-if="!canRun" class="wb-locked">
                这一阶段还锁着，先把上游阶段过了才能生成。
              </p>

              <div v-if="streamText" class="wb-stream">
                <div class="wb-stream-hd">
                  <span>实时产出</span>
                  <span>{{ streamText.length }} 字</span>
                </div>
                <div class="wb-stream-b">{{ streamText }}</div>
              </div>
            </section>
          </div>
        </template>
      </div>

      <!-- ---------- 新建分集 ---------- -->
      <n-modal v-model:show="epModal" preset="card" title="新建分集" style="max-width: 380px">
        <label class="wb-fl">
          <span>分集号</span>
          <n-input v-model:value="epInput" placeholder="EP003" @keyup.enter="addEpisode" />
        </label>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary @click="epModal = false">取消</n-button>
            <n-button size="small" type="primary" :loading="epBusy" @click="addEpisode">创建</n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 删除确认 ---------- -->
      <n-modal v-model:show="delModal" preset="card" title="确认删除" style="max-width: 400px">
        <p class="wb-del-t">
          确定删除{{ delKind === 'episode' ? `第 ${ep} 集` : `「${curStage?.name}」文档` }}吗？
          内容会移入回收站，服务器上还留着，可恢复。
        </p>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary @click="delModal = false">取消</n-button>
            <n-button size="small" type="error" :loading="delBusy" @click="doDelete">移入回收站</n-button>
          </div>
        </template>
      </n-modal>
  
  </div>
  </n-config-provider>
</template>

<style scoped>
.wb {
  --wb-line: var(--dr-line);
  --wb-line-2:var(--dr-line-2);
  --wb-t1:var(--dr-text-1);
  --wb-t2:var(--dr-text-2);
  --wb-t3:var(--dr-text-3);
  /* ★ 这三个页面是固定浅底设计，而主站默认是暗色主题（--text-primary 是纯白）。
     之前 accent/danger/radius 引用的是全局不存在的 --cdzl-color-* 幽灵变量，
     var() 链一断，color 就退回「继承」→ 继承到主站的白色 → 白底白字，
     选中的分集看起来就"消失"了。这里给死值，颜色与主站紫保持一致。 */
  --wb-accent: var(--dr-accent);
  --wb-ok: var(--dr-ok);
  --wb-warn: var(--dr-warn);
  --wb-bad: var(--dr-bad);
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  /* ★ 必须显式给行高。缺了这一行，隐式行是 auto —— 会被 .wb-main 的内容
     撑到 1000+ px，超出 .wb 的固定高度后被 overflow:hidden 裁掉。
     那样 .wb-doc 虽然写着 overflow-y:auto，但它自身已被撑成内容高度，
     永远不产生滚动条，于是「下面的内容看不全」，点编辑反而能看全
     （textarea 有 flex:1 自己内部滚）。这里锁死成 1fr，行高才等于容器高。 */
  grid-template-rows: minmax(0, 1fr);
  height: calc(100vh - 24px);
  min-height: 520px;
  background: var(--dr-bg);
  /* 钉住本区域的文字色：浅底上任何未显式设色的元素都不会继承到主站的白色 */
  color: var(--wb-t1);
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  overflow: hidden;
}

/* ---------- 左栏 ---------- */
.wb-rail {
  border-right: 1px solid var(--wb-line);
  background: var(--dr-surface-2);
  padding: 12px 10px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.wb-rail-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--wb-t3);
  padding: 2px 6px 10px;
  letter-spacing: 0.04em;
}
.wb-add {
  border: 1px solid var(--wb-line);
  background: var(--dr-surface);
  border-radius: 6px;
  width: 20px;
  height: 20px;
  line-height: 1;
  color: var(--wb-t2);
  cursor: pointer;
  font-size: 14px;
}
.wb-add:hover { border-color: var(--dr-line-hover); color: var(--wb-accent); }
.wb-ep {
  display: block;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 8px;
  background: var(--dr-surface);
  padding: 8px 10px;
  margin-bottom: 6px;
  cursor: pointer;
  font: inherit;
  font-size: 12.5px;
  color: var(--wb-t1);
  font-variant-numeric: tabular-nums;
  transition: border-color 0.14s, box-shadow 0.14s;
}
.wb-ep:hover { border-color: var(--dr-line-hover); }
.wb-ep.on {
  border-color: var(--dr-sel-bd);
  box-shadow: 0 0 0 3px var(--dr-sel-ring);
  color: var(--wb-accent);
  font-weight: 600;
}
.wb-rail-empty { font-size: 12px; color: var(--wb-t3); padding: 10px 6px; }
.wb-rail-ft {
  margin-top: auto;
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wb-link {
  border: none;
  background: none;
  text-align: left;
  font-size: 11.5px;
  color: var(--wb-t2);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 6px;
}
.wb-link:hover { background: var(--wb-line-2); color: var(--wb-accent); }

/* ---------- 主区 ---------- */
/* min-height:0 —— 让 .wb-main 允许被压缩到 1fr 行高以内，否则内容又会顶开 */
.wb-main {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
}
.wb-err {
  border: 1px solid var(--dr-bad-bd);
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12.5px;
  margin: 14px 16px 0;
}
.wb-empty { padding: 40px; text-align: center; font-size: 13px; color: var(--wb-t3); }
.wb-empty.sm { padding: 24px; font-size: 12px; }

.wb-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 16px 10px;
}
.wb-top-l { display: flex; align-items: baseline; gap: 9px; min-width: 0; flex-wrap: wrap; }
.wb-top h1 { font-size: 15.5px; font-weight: 650; color: var(--wb-t1); margin: 0; }
.wb-chip {
  font-size: 11px;
  color: var(--wb-t2);
  background: var(--wb-line-2);
  border-radius: 999px;
  padding: 2px 8px;
}
.wb-log {
  font-size: 12px;
  color: var(--wb-t3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 420px;
}

/* ---------- 阶段轨道 ---------- */
.wb-track {
  display: flex;
  gap: 6px;
  padding: 0 16px 12px;
  overflow-x: auto;
}
.wb-st {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface);
  padding: 6px 10px;
  cursor: pointer;
  font: inherit;
  transition: border-color 0.14s, box-shadow 0.14s;
}
.wb-st:hover { border-color: var(--dr-line-hover); }
.wb-st.on { border-color: var(--dr-sel-bd); box-shadow: 0 0 0 3px var(--dr-sel-ring); }
.wb-st-n { font-size: 12px; color: var(--wb-t1); white-space: nowrap; }
.wb-st-s { font-size: 10.5px; color: var(--wb-t3); }
.wb-st.ok { border-left: 3px solid var(--wb-ok); }
.wb-st.ok .wb-st-s { color: var(--wb-ok); }
.wb-st.draft { border-left: 3px solid var(--wb-warn); }
.wb-st.draft .wb-st-s { color: var(--wb-warn); }
.wb-st.ready { border-left: 3px solid var(--wb-accent); }
.wb-st.ready .wb-st-s { color: var(--wb-accent); }
.wb-st.locked { opacity: 0.55; }
.wb-st.locked .wb-st-s { color: var(--wb-t3); }

/* ---------- 主体 ---------- */
.wb-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  /* 同理：这一行也得锁死，否则文档区会被内容撑高，
     .wb-doc 的 overflow-y:auto 形同虚设 */
  grid-template-rows: minmax(0, 1fr);
  gap: 14px;
  padding: 0 16px 16px;
  overflow: hidden;
  min-height: 0;
}
.wb-doc,
.wb-ai {
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
}
.wb-ai { background: var(--dr-surface-2); }

.wb-doc-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--wb-line-2);
}
.wb-doc-t { display: flex; align-items: baseline; gap: 8px; font-size: 13px; color: var(--wb-t1); }
.wb-doc-t span { font-size: 11px; color: var(--wb-t3); }
.wb-doc-n { font-variant-numeric: tabular-nums; }
.wb-doc-act { display: flex; gap: 2px; }
.wb-hint {
  font-size: 11.5px;
  color: var(--wb-t3);
  margin: 9px 0 0;
  line-height: 1.6;
}
.wb-editor {
  flex: 1;
  min-height: 260px;
  margin-top: 10px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  padding: 11px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--wb-t1);
  resize: vertical;
  outline: none;
}
.wb-editor:focus { border-color: var(--wb-accent); }
.wb-blank { padding: 40px 20px; text-align: center; color: var(--wb-t3); }
.wb-blank p { margin: 0 0 6px; font-size: 13px; }
.wb-blank-s { font-size: 12px; line-height: 1.8; }

/* Markdown 渲染 */
.wb-md { margin-top: 10px; font-size: 13px; line-height: 1.85; color: var(--wb-t1); }
.wb-md :deep(h1) { font-size: 16px; margin: 16px 0 10px; font-weight: 650; }
.wb-md :deep(h2) { font-size: 14px; margin: 14px 0 8px; font-weight: 620; }
.wb-md :deep(h3) { font-size: 13px; margin: 12px 0 6px; font-weight: 600; }
.wb-md :deep(p) { margin: 0 0 9px; }
.wb-md :deep(ul),
.wb-md :deep(ol) { margin: 0 0 10px; padding-left: 20px; }
.wb-md :deep(li) { margin-bottom: 4px; }
.wb-md :deep(code) {
  background: var(--wb-line-2);
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11.5px;
}
.wb-md :deep(pre) {
  background: var(--dr-pre-bg);
  color: var(--dr-text-code);
  padding: 11px 12px;
  border-radius: 8px;
  overflow-x: auto;
  font-size: 12px;
}
.wb-md :deep(pre code) { background: none; color: inherit; padding: 0; }
.wb-md :deep(blockquote) {
  margin: 0 0 10px;
  padding-left: 11px;
  border-left: 3px solid var(--wb-line);
  color: var(--wb-t2);
}

/* 门禁 */
.wb-gate {
  margin-top: 12px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  padding: 9px 11px;
  font-size: 12px;
  line-height: 1.7;
}
.wb-gate.ok { border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); color: var(--dr-ok-text); }
.wb-gate.bad { border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); color: var(--dr-bad-text); }
.wb-gate ul { margin: 6px 0 0; padding-left: 18px; }

/* ---------- AI ---------- */
.wb-ai-hd { display: flex; align-items: baseline; gap: 8px; margin-bottom: 10px; }
.wb-ai-hd b { font-size: 13px; color: var(--wb-t1); }
.wb-ai-m { font-size: 11px; color: var(--wb-t3); }
.wb-ai-act { display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
.wb-locked {
  font-size: 11.5px;
  color: var(--wb-warn);
  margin: 9px 0 0;
  line-height: 1.6;
}
.wb-stream {
  margin-top: 12px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface);
  overflow: hidden;
}
.wb-stream-hd {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--wb-t3);
  padding: 6px 10px;
  border-bottom: 1px solid var(--wb-line-2);
}
.wb-stream-b {
  padding: 9px 10px;
  font-size: 12px;
  line-height: 1.8;
  color: var(--wb-t1);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 320px;
  overflow-y: auto;
}

.wb-fl { display: flex; flex-direction: column; gap: 5px; }
.wb-fl > span { font-size: 12px; color: var(--wb-t2); }
.wb-foot { display: flex; justify-content: flex-end; gap: 8px; }
.wb-del-t { font-size: 13px; color: var(--wb-t1); line-height: 1.8; margin: 0; }</style>
