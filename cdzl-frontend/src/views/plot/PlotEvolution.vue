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
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">世界线演化</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🌳 世界线演化</h2>
        <p class="page-desc">追踪故事世界状态的自动演化过程，包括场景状态、情感残留和事件完成情况。</p>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- ===== Tab 1: 当前状态 ===== -->
        <template v-if="activeTab === 'state'">
          <div class="toolbar">
            <span class="toolbar-title">演化状态</span>
            <el-select v-model="stateChapter" placeholder="选择章节" clearable style="width:200px" @change="fetchState">
              <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.order ?? ch.chapterNumber" />
            </el-select>
          </div>

          <div v-if="stateLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!currentState" class="empty-area">
            <div class="empty-icon">🌳</div>
            <p>选择章节查看演化状态</p>
          </div>
          <div v-else class="state-panels">
            <!-- 场景状态 -->
            <div class="state-card">
              <h4 class="state-title">📍 场景状态</h4>
              <div class="state-grid">
                <div class="state-field">
                  <label>时间锚点</label>
                  <span>{{ currentState.timeAnchor || '未设定' }}</span>
                </div>
                <div class="state-field">
                  <label>地点</label>
                  <span>{{ currentState.location || '未设定' }}</span>
                </div>
                <div class="state-field">
                  <label>在场角色</label>
                  <span>{{ (currentState.presentCharacters || []).join('、') || '--' }}</span>
                </div>
                <div class="state-field">
                  <label>天气/氛围</label>
                  <span>{{ currentState.atmosphere || '--' }}</span>
                </div>
              </div>
            </div>

            <!-- 情感残留 -->
            <div class="state-card">
              <h4 class="state-title">💭 情感残留</h4>
              <div v-if="!currentState.emotionalResidue" class="state-empty">暂无情感残留记录</div>
              <div v-else class="emotional-list">
                <div v-for="(emotion, key) in currentState.emotionalResidue" :key="key" class="emotional-item">
                  <span class="emo-character">{{ key }}</span>
                  <div class="emo-bar-bg">
                    <div class="emo-bar-fill" :style="{ width: (emotion.intensity || 50) + '%', background: emotionColor(emotion.type) }"></div>
                  </div>
                  <span class="emo-label">{{ emotion.type || 'neutral' }}</span>
                </div>
              </div>
            </div>

            <!-- 已完成事件 -->
            <div class="state-card">
              <h4 class="state-title">✅ 已完成事件</h4>
              <div class="events-count">
                <span class="count-number">{{ currentState.completedEventsCount || 0 }}</span>
                <span class="count-label">个事件已完成</span>
              </div>
              <div v-if="currentState.recentEvents?.length" class="recent-events">
                <h5>最近完成</h5>
                <div v-for="evt in currentState.recentEvents" :key="evt.id" class="event-row">
                  <span class="event-dot" :style="{ background: evt.type === 'major' ? '#06b6d4' : '#6366f1' }"></span>
                  <span class="event-name">{{ evt.title || evt.name }}</span>
                  <n-tag size="tiny" :bordered="false" :type="evt.type === 'major' ? 'info' : 'default'">{{ evt.type || 'event' }}</n-tag>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ===== Tab 2: 动作日志 ===== -->
        <template v-if="activeTab === 'actions'">
          <div class="toolbar">
            <span class="toolbar-title">演化动作日志（共 {{ actions.length }} 条）</span>
            <div class="toolbar-right">
              <el-select v-model="actionTypeFilter" placeholder="动作类型筛选" clearable style="width:180px">
                <el-option label="设置场景状态" value="SET_SCENE_STATE" />
                <el-option label="设置情感残留" value="SET_EMOTIONAL_RESIDUE" />
                <el-option label="完成事件" value="COMPLETE_EVENT" />
              </el-select>
              <el-select v-model="actionChapterFilter" placeholder="章节筛选" clearable style="width:140px">
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章`" :value="ch.order ?? ch.chapterNumber" />
              </el-select>
            </div>
          </div>

          <div v-if="actionsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="filteredActions.length === 0" class="empty-area">
            <div class="empty-icon">📜</div>
            <p>暂无演化动作日志</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>章节</th>
                  <th>动作类型</th>
                  <th>内容</th>
                  <th>置信度</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="action in filteredActions" :key="action.id">
                  <td>{{ action.chapter || '--' }}</td>
                  <td>
                    <n-tag size="tiny" :bordered="false" :type="actionTypeColor(action.actionType)">
                      {{ actionTypeLabel(action.actionType) }}
                    </n-tag>
                  </td>
                  <td class="td-desc">{{ formatPayload(action.payload) }}</td>
                  <td>
                    <n-tag size="tiny" :bordered="false" :type="confidenceBadgeType(action.confidence)">
                      {{ action.confidence != null ? (action.confidence * 100).toFixed(0) + '%' : '--' }}
                    </n-tag>
                  </td>
                  <td>{{ formatTime(action.createdAt || action.created_at) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ===== Tab 3: 门禁检查 ===== -->
        <template v-if="activeTab === 'gate'">
          <div class="gate-check-section">
            <h4 class="gate-title">提交章节大纲进行门禁检查</h4>
            <div class="gate-form">
              <el-select v-model="gateChapter" placeholder="目标章节" style="width:200px" filterable>
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.order ?? ch.chapterNumber" />
              </el-select>
              <el-input v-model="gateOutline" type="textarea" :rows="4" placeholder="输入章节大纲内容..." style="flex:1" />
              <el-button type="primary" :loading="gateChecking" @click="runGateCheck" :disabled="!gateOutline.trim()">
                <el-icon><Check /></el-icon>门禁检查
              </el-button>
            </div>
          </div>

          <div v-if="gateChecking" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="gateResult" class="gate-result">
            <!-- 总体判定 -->
            <div class="gate-verdict" :class="gateResult.blocked ? 'blocked' : 'passed'">
              <span class="verdict-icon">{{ gateResult.blocked ? '🚫' : '✅' }}</span>
              <div class="verdict-text">
                <strong>{{ gateResult.blocked ? '门禁未通过' : '门禁通过' }}</strong>
                <p>{{ gateResult.blocked ? '存在违规项需要修复' : '大纲符合演化规则，可以继续' }}</p>
              </div>
            </div>

            <!-- 违规项 -->
            <div v-if="gateResult.violations?.length" class="gate-violations">
              <h4>违规项（{{ gateResult.violations.length }}）</h4>
              <div v-for="(v, i) in gateResult.violations" :key="i" class="violation-card">
                <div class="violation-header">
                  <n-tag size="tiny" :bordered="false" type="danger">{{ v.rule || '规则' }}</n-tag>
                  <span class="violation-severity" :class="v.severity">{{ v.severity || 'warning' }}</span>
                </div>
                <p class="violation-desc">{{ v.description || v.message }}</p>
              </div>
            </div>

            <!-- 修复计划 -->
            <div v-if="gateResult.fixPlan" class="gate-fix-plan">
              <h4>🔧 修复计划</h4>
              <div class="fix-content">
                <pre>{{ gateResult.fixPlan }}</pre>
              </div>
            </div>
            <div v-else-if="!gateResult.blocked" class="gate-no-issues">
              <p>✅ 无需修复，大纲通过全部门禁检查</p>
            </div>
          </div>
          <div v-else class="empty-area">
            <div class="empty-icon">🚪</div>
            <p>提交章节大纲进行门禁检查</p>
          </div>
        </template>

        <!-- ===== Tab 4: 补丁 ===== -->
        <template v-if="activeTab === 'patches'">
          <div class="toolbar">
            <span class="toolbar-title">人工覆盖补丁</span>
            <el-button size="small" @click="fetchPatchHistory">📜 历史记录</el-button>
          </div>

          <div class="patch-editor-section">
            <div class="patch-editor-header">
              <span>JSON 补丁编辑器</span>
              <span class="patch-hint">直接编辑 JSON 对象，每行一个 key 对应覆盖值</span>
            </div>
            <el-input v-model="patchJson" type="textarea" :rows="12" placeholder='{
  "timeAnchor": "第3章 - 2024年3月15日 下午3:00",
  "location": "中央广场",
  "emotionalResidue": { "主角": { "type": "anger", "intensity": 70 } }
}' class="patch-textarea" />
            <div class="patch-actions">
              <el-button @click="resetPatch">重置</el-button>
              <el-button type="primary" :loading="patchApplying" @click="applyPatch">
                <el-icon><Upload /></el-icon>应用补丁
              </el-button>
            </div>
          </div>

          <!-- 补丁历史 -->
          <el-dialog v-model="showPatchHistory" title="补丁历史记录" width="650px" destroy-on-close class="dark-dialog">
            <div v-if="patchHistoryLoading" class="loading-area"><el-icon class="loading-icon" :size="24"><Loading /></el-icon></div>
            <div v-else-if="patchHistory.length === 0" class="empty-area"><p>暂无补丁记录</p></div>
            <div v-else class="patch-history-list">
              <div v-for="(h, i) in patchHistory" :key="h.id || i" class="patch-history-item">
                <div class="history-header">
                  <span class="history-time">{{ formatTime(h.createdAt || h.created_at) }}</span>
                  <span v-if="h.note" class="history-note">{{ h.note }}</span>
                </div>
                <pre class="history-patches">{{ JSON.stringify(h.patches || {}, null, 2) }}</pre>
              </div>
            </div>
          </el-dialog>
        </template>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, Check, Upload } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import {
  plotEvolutionsApi,
  plotEvolutionStateApi,
  plotEvolutionActionsApi,
  plotEvolutionGateApi,
  plotEvolutionPatchApi,
} from '@/api/plot/evolution'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')

// ===== 星空背景 =====
const bgCanvas = ref<HTMLCanvasElement | null>(null)
let animFrame: number | null = null
let W = 0, H = 0
interface BgStar { x: number; y: number; r: number; alpha: number; speed: number; phase: number }
const bgStars: BgStar[] = []
const initBg = () => {
  const c = bgCanvas.value; if (!c) return; W = c.width = window.innerWidth; H = c.height = window.innerHeight
  bgStars.length = 0
  for (let i = 0; i < 100; i++) bgStars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.3, alpha: Math.random() * 0.5 + 0.2, speed: Math.random() * 0.0003 + 0.0001, phase: Math.random() * Math.PI * 2 })
}
const drawBg = (t: number) => {
  const c = bgCanvas.value; if (!c) return
  const ctx = c.getContext('2d'); if (!ctx) return; ctx.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H / 2, pulse = 1 + 0.1 * Math.sin(t * 0.0005), glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)'); glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)'); glow.addColorStop(1, 'transparent')
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill()
  bgStars.forEach(s => { const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill() })
}
const animate = (t: number) => { drawBg(t); animFrame = requestAnimationFrame(animate) }

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

// ===== Tabs =====
const tabs = [
  { key: 'state', label: '📊 当前状态' },
  { key: 'actions', label: '📜 动作日志' },
  { key: 'gate', label: '🚪 门禁检查' },
  { key: 'patches', label: '🔧 补丁' },
]
const activeTab = ref('state')

// ===== 章节 =====
const chapters = ref<any[]>([])

// ===== Tab 1: 当前状态 =====
const stateLoading = ref(false)
const stateChapter = ref<number | null>(null)
const currentState = ref<any>(null)

const emotionColor = (type: string) => {
  const map: Record<string, string> = {
    anger: '#ef4444', fear: '#f59e0b', sadness: '#6366f1',
    joy: '#10b981', surprise: '#06b6d4', disgust: '#84cc16',
    trust: '#3b82f6', anticipation: '#f97316', neutral: '#6b7280',
  }
  return map[type] || '#6b7280'
}

const fetchState = async () => {
  if (stateChapter.value == null) { currentState.value = null; return }
  stateLoading.value = true
  try {
    const res: any = await plotEvolutionStateApi.getState(novelId.value, stateChapter.value)
    currentState.value = res?.data || res
  } catch { ElMessage.error('加载演化状态失败') }
  finally { stateLoading.value = false }
}

// ===== Tab 2: 动作日志 =====
const actionsLoading = ref(false)
const actions = ref<any[]>([])
const actionTypeFilter = ref('')
const actionChapterFilter = ref<number | null>(null)

const filteredActions = computed(() => {
  let list = actions.value
  if (actionTypeFilter.value) list = list.filter(a => a.actionType === actionTypeFilter.value)
  if (actionChapterFilter.value != null) list = list.filter(a => a.chapter === actionChapterFilter.value)
  return list
})

const actionTypeLabel = (t: string) => {
  const map: Record<string, string> = {
    SET_SCENE_STATE: '场景状态', SET_EMOTIONAL_RESIDUE: '情感残留', COMPLETE_EVENT: '完成事件',
  }
  return map[t] || t
}
const actionTypeColor = (t: string) => {
  const map: Record<string, string> = { SET_SCENE_STATE: 'info', SET_EMOTIONAL_RESIDUE: 'warning', COMPLETE_EVENT: 'success' }
  return map[t] || 'default'
}
const confidenceBadgeType = (c?: number) => {
  if (c == null) return 'default'
  if (c >= 0.8) return 'success'
  if (c >= 0.5) return 'warning'
  return 'error'
}
const formatPayload = (payload: any) => {
  if (!payload) return '--'
  if (typeof payload === 'string') return payload.length > 60 ? payload.slice(0, 60) + '...' : payload
  return JSON.stringify(payload).slice(0, 60) + (JSON.stringify(payload).length > 60 ? '...' : '')
}

const fetchActions = async () => {
  actionsLoading.value = true
  try {
    const res: any = await plotEvolutionActionsApi.list(novelId.value, { limit: 100 })
    actions.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载动作日志失败') }
  finally { actionsLoading.value = false }
}

// ===== Tab 3: 门禁检查 =====
const gateChapter = ref<number | null>(null)
const gateOutline = ref('')
const gateChecking = ref(false)
const gateResult = ref<any>(null)

const runGateCheck = async () => {
  if (!gateOutline.value.trim()) { ElMessage.warning('请输入章节大纲'); return }
  gateChecking.value = true
  gateResult.value = null
  try {
    const res: any = await plotEvolutionGateApi.check(novelId.value, {
      chapterOutline: gateOutline.value.trim(),
      chapter: gateChapter.value || undefined,
    })
    gateResult.value = res?.data || res
    ElMessage.success('门禁检查完成')
  } catch { ElMessage.error('门禁检查失败') }
  finally { gateChecking.value = false }
}

// ===== Tab 4: 补丁 =====
const patchJson = ref('{\n  \n}')
const patchApplying = ref(false)

const resetPatch = () => { patchJson.value = '{\n  \n}' }

const applyPatch = async () => {
  let patches: any
  try { patches = JSON.parse(patchJson.value) } catch { ElMessage.error('JSON 格式错误'); return }
  patchApplying.value = true
  try {
    await plotEvolutionPatchApi.apply(novelId.value, { patches, note: '人工手动覆盖' })
    ElMessage.success('补丁已应用')
    resetPatch()
  } catch { ElMessage.error('补丁应用失败') }
  finally { patchApplying.value = false }
}

const showPatchHistory = ref(false)
const patchHistoryLoading = ref(false)
const patchHistory = ref<any[]>([])

const fetchPatchHistory = async () => {
  showPatchHistory.value = true
  patchHistoryLoading.value = true
  try {
    const res: any = await plotEvolutionPatchApi.history(novelId.value)
    patchHistory.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载补丁历史失败') }
  finally { patchHistoryLoading.value = false }
}

// ===== 导航 =====
const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch { }
}
const fetchChapters = async () => {
  try { const res: any = await plotChaptersApi.list(novelId.value); chapters.value = Array.isArray(res) ? res : (res?.data || []) } catch { }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchChapters(); fetchActions()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

// ===== 状态面板 =====
.state-panels { display: flex; flex-direction: column; gap: 16px; }
.state-card {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px;
  border-left: 3px solid #06b6d4;
}
.state-title { font-size: 15px; font-weight: 500; color: #fff; margin-bottom: 14px; }
.state-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.state-field {
  padding: 12px; background: rgba(0,0,0,0.15); border-radius: 8px;
  label { display: block; font-size: 11px; color: rgba(255,255,255,0.3); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 1px; }
  span { font-size: 14px; color: rgba(255,255,255,0.75); }
}
.state-empty { font-size: 13px; color: rgba(255,255,255,0.3); }

// 情感残留
.emotional-list { display: flex; flex-direction: column; gap: 10px; }
.emotional-item { display: flex; align-items: center; gap: 10px; }
.emo-character { font-size: 13px; color: rgba(255,255,255,0.6); width: 70px; flex-shrink: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.emo-bar-bg { flex: 1; height: 8px; border-radius: 4px; background: rgba(255,255,255,0.08); overflow: hidden; }
.emo-bar-fill { height: 100%; border-radius: 4px; transition: width 0.6s ease; }
.emo-label { font-size: 11px; color: rgba(255,255,255,0.35); width: 50px; flex-shrink: 0; text-align: right; }

// 已完成事件
.events-count { display: flex; align-items: baseline; gap: 8px; margin-bottom: 16px; }
.count-number { font-size: 32px; font-weight: 700; color: #10b981; }
.count-label { font-size: 14px; color: rgba(255,255,255,0.4); }
.recent-events { h5 { font-size: 13px; color: rgba(255,255,255,0.4); margin-bottom: 8px; } }
.event-row { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.03);
  &:last-child { border-bottom: none; }
}
.event-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.event-name { font-size: 13px; color: rgba(255,255,255,0.6); flex: 1; }

// ===== 工具栏右侧 =====
.toolbar-right { display: flex; gap: 8px; align-items: center; }

// ===== 门禁检查 =====
.gate-check-section { margin-bottom: 24px; }
.gate-title { font-size: 14px; color: #fff; margin-bottom: 12px; }
.gate-form { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }

.gate-result { }
.gate-verdict {
  display: flex; align-items: center; gap: 16px; padding: 20px 24px; border-radius: 14px; margin-bottom: 20px;
  &.passed { background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.2); }
  &.blocked { background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2); }
  .verdict-icon { font-size: 32px; }
  .verdict-text strong { font-size: 16px; color: #fff; display: block; margin-bottom: 4px; }
  .verdict-text p { font-size: 13px; color: rgba(255,255,255,0.45); }
}

.gate-violations { margin-bottom: 20px;
  h4 { font-size: 14px; color: #fff; margin-bottom: 12px; }
}
.violation-card {
  padding: 14px; background: rgba(239,68,68,0.06); border: 1px solid rgba(239,68,68,0.15); border-radius: 10px; margin-bottom: 8px;
}
.violation-header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.violation-severity { font-size: 11px; padding: 2px 8px; border-radius: 4px;
  &.critical { background: rgba(239,68,68,0.2); color: #ef4444; }
  &.warning { background: rgba(245,158,11,0.2); color: #f59e0b; }
  &.info { background: rgba(6,182,212,0.2); color: #06b6d4; }
}
.violation-desc { font-size: 13px; color: rgba(255,255,255,0.5); line-height: 1.6; }

.gate-fix-plan { margin-bottom: 20px;
  h4 { font-size: 14px; color: #fff; margin-bottom: 10px; }
  .fix-content pre { font-size: 13px; color: rgba(255,255,255,0.55); background: rgba(0,0,0,0.2); padding: 16px; border-radius: 10px; white-space: pre-wrap; line-height: 1.7; }
}
.gate-no-issues p { font-size: 14px; color: rgba(16,185,129,0.7); }

// ===== 补丁 =====
.patch-editor-section {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px;
}
.patch-editor-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;
  span:first-child { font-size: 14px; color: #fff; font-weight: 500; }
}
.patch-hint { font-size: 12px; color: rgba(255,255,255,0.3); }
.patch-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }

// 补丁历史弹窗
.patch-history-list { display: flex; flex-direction: column; gap: 12px; }
.patch-history-item {
  padding: 14px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px;
}
.history-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.history-time { font-size: 12px; color: rgba(255,255,255,0.3); }
.history-note { font-size: 12px; color: rgba(255,255,255,0.4); }
.history-patches { font-size: 11px; color: rgba(255,255,255,0.45); background: rgba(0,0,0,0.2); padding: 10px; border-radius: 6px; white-space: pre-wrap; max-height: 200px; overflow-y: auto; }

// Element 暗色
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-select .el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); font-family: 'Consolas', 'Courier New', monospace; font-size: 13px; }
::deep(.dark-dialog .el-dialog) { background: #12122a; border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; }
::deep(.dark-dialog .el-dialog__header) { border-bottom: 1px solid rgba(255,255,255,0.06); }
::deep(.dark-dialog .el-dialog__title) { color: #fff; }

@media (max-width: 768px) {
  .state-grid { grid-template-columns: 1fr; }
  .gate-form { flex-direction: column; }
}
</style>
