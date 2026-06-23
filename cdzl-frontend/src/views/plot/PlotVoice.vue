<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">文风金库</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🎨 文风金库</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- 文风样本 -->
        <template v-if="activeTab === 'samples'">
          <div class="toolbar">
            <span class="toolbar-title">样本库（共 {{ samples.length }} 篇）</span>
            <el-button size="small" type="primary" @click="showSampleDialog = true"><el-icon><Plus /></el-icon>添加样本</el-button>
          </div>
          <div v-if="samples.length === 0" class="empty-area"><div class="empty-icon">📝</div><p>暂无样本</p></div>
          <div v-else class="sample-grid">
            <div v-for="s in samples" :key="s.id" class="sample-card">
              <strong>{{ s.title }}</strong>
              <span class="sample-meta">{{ s.source_type }}{{ s.author ? ' · ' + s.author : '' }} · {{ s.word_count || 0 }}字</span>
              <p class="sample-preview">{{ s.content.slice(0, 120) }}...</p>
              <el-button size="small" text type="danger" @click="deleteSample(s.id)">删除</el-button>
            </div>
          </div>
        </template>

        <!-- 风格指纹 -->
        <template v-if="activeTab === 'fingerprint'">
          <div class="toolbar">
            <span class="toolbar-title">风格指纹</span>
            <el-button size="small" type="primary" @click="generateFingerprint" :loading="genFpLoading">生成指纹</el-button>
          </div>
          <div v-if="fingerprint" class="fp-card">
            <div class="fp-metric" v-for="m in fpMetrics" :key="m.key">
              <div class="fp-label">{{ m.label }}</div>
              <div class="fp-bar"><div class="fp-fill" :style="{ width: m.value * 100 + '%' }"></div></div>
              <div class="fp-val">{{ (m.value * 100).toFixed(0) }}%</div>
            </div>
            <div class="fp-version">Fingerprinter: {{ fingerprint.fingerprinter_version || 'v1' }}</div>
          </div>
          <div v-else class="empty-area"><p>暂无指纹，点击上方按钮生成</p></div>
        </template>

        <!-- 风格漂移 -->
        <template v-if="activeTab === 'drift'">
          <div class="toolbar">
            <span class="toolbar-title">漂移检测</span>
            <el-input-number v-model="driftChapter" :min="1" size="small" />
            <el-button size="small" type="warning" @click="scoreDrift" :loading="driftLoading">检测本章</el-button>
          </div>
          <div v-if="driftCurrent" class="drift-card" :class="driftClass">
            <div class="drift-score">{{ (driftCurrent.drift_score * 100).toFixed(1) }}%</div>
            <div v-for="(v,k) in driftCurrent.dimensions" :key="k" class="drift-dim">{{ k }}: {{ (v * 100).toFixed(0) }}%</div>
          </div>
          <div v-if="driftHistory.length > 0">
            <h4 style="margin-top:16px">历史记录</h4>
            <div v-for="d in driftHistory" :key="d.id" class="drift-row">
              <span>第{{ d.chapter_number }}章</span>
              <span>漂移: {{ (d.drift_score * 100).toFixed(1) }}%</span>
              <span class="drift-date">{{ d.created_at.slice(0,10) }}</span>
            </div>
          </div>
        </template>
      </main>
    </div>

    <!-- 添加样本弹窗 -->
    <el-dialog v-model="showSampleDialog" title="添加文风样本" width="480px">
      <el-form :model="sampleForm" label-position="top">
        <el-form-item label="标题"><el-input v-model="sampleForm.title" /></el-form-item>
        <el-form-item label="内容"><el-input v-model="sampleForm.content" type="textarea" :rows="5" /></el-form-item>
        <el-form-item label="来源类型"><el-select v-model="sampleForm.sourceType"><el-option v-for="s in ['original','reference','target']" :key="s" :label="s" :value="s" /></el-select></el-form-item>
        <el-form-item label="作者"><el-input v-model="sampleForm.author" /></el-form-item>
        <el-form-item label="标签（逗号分隔）"><el-input v-model="sampleForm.tags" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showSampleDialog = false">取消</el-button>
        <el-button type="primary" @click="addSample" :loading="addingSample">添加</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { voiceApi, type VoiceSample, type VoiceFingerprint, type StyleDrift } from '@/api/plot/voice'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const activeTab = ref('samples')
const tabs = [{ key: 'samples', label: '文风样本' }, { key: 'fingerprint', label: '风格指纹' }, { key: 'drift', label: '漂移检测' }]

const samples = ref<VoiceSample[]>([])
const fingerprint = ref<VoiceFingerprint | null>(null)
const driftCurrent = ref<StyleDrift | null>(null)
const driftHistory = ref<StyleDrift[]>([])
const driftChapter = ref(1)
const driftLoading = ref(false)
const genFpLoading = ref(false)

const showSampleDialog = ref(false)
const addingSample = ref(false)
const sampleForm = ref({ title: '', content: '', sourceType: 'original', author: '', tags: '' })

const fpMetrics = computed(() => fingerprint.value ? [
  { key: 'avg_sentence_length', label: '平均句长', value: Math.min(fingerprint.value.avg_sentence_length / 50, 1) },
  { key: 'vocab_diversity', label: '词汇多样性', value: fingerprint.value.vocab_diversity },
  { key: 'dialogue_ratio', label: '对话比例', value: fingerprint.value.dialogue_ratio },
  { key: 'avg_paragraph_length', label: '段落长度', value: Math.min(fingerprint.value.avg_paragraph_length / 200, 1) },
  { key: 'adverb_frequency', label: '副词频率', value: fingerprint.value.adverb_frequency },
  { key: 'passive_voice_ratio', label: '被动语态', value: fingerprint.value.passive_voice_ratio },
  { key: 'sentiment_variance', label: '情感变化', value: fingerprint.value.sentiment_variance },
] : [])
const driftClass = computed(() => driftCurrent.value ? (driftCurrent.value.drift_score > 0.5 ? 'drift-high' : driftCurrent.value.drift_score > 0.2 ? 'drift-mid' : 'drift-low') : '')

async function load() {
  try { novelTitle.value = (await novelApi.get(novelId)).title; await Promise.all([loadSamples(), loadFingerprint(), loadDrift()]) }
  catch (e: any) { ElMessage.error(e.message || '加载失败') }
}
async function loadSamples() { try { samples.value = await voiceApi.listSamples(novelId) } catch {} }
async function loadFingerprint() { try { fingerprint.value = await voiceApi.getFingerprint(novelId) } catch { fingerprint.value = null } }
async function loadDrift() { try { driftHistory.value = await voiceApi.getDriftReport(novelId) } catch {} }

async function addSample() {
  addingSample.value = true
  try {
    await voiceApi.createSample(novelId, { ...sampleForm.value, tags: sampleForm.value.tags ? sampleForm.value.tags.split(',').map(t => t.trim()) : [] })
    showSampleDialog.value = false; ElMessage.success('已添加'); loadSamples()
  } catch (e: any) { ElMessage.error(e.message || '添加失败') }
  finally { addingSample.value = false }
}
async function deleteSample(id: string) { try { await voiceApi.deleteSample(novelId, id); ElMessage.success('已删除'); loadSamples() } catch (e: any) { ElMessage.error(e.message) } }
async function generateFingerprint() { genFpLoading.value = true; try { fingerprint.value = await voiceApi.generateFingerprint(novelId); ElMessage.success('指纹已生成') } catch (e: any) { ElMessage.error(e.message) } finally { genFpLoading.value = false } }
async function scoreDrift() { driftLoading.value = true; try { driftCurrent.value = await voiceApi.scoreDrift(novelId, { chapterNumber: driftChapter.value }); loadDrift() } catch (e: any) { ElMessage.error(e.message) } finally { driftLoading.value = false } }

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.tab-bar { display: flex; gap: 4px; margin-bottom: 16px; }
.tab-btn { padding: 6px 16px; border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; background: transparent; color: #ccc; cursor: pointer; }
.tab-btn.active { background: rgba(167,139,250,0.15); border-color: #a78bfa; color: #a78bfa; }
.sample-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.sample-card { padding: 14px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.sample-meta { display: block; font-size: 11px; color: #777; margin: 4px 0; }
.sample-preview { font-size: 12px; color: #999; margin: 6px 0; }
.fp-card { padding: 16px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.fp-metric { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.fp-label { width: 100px; font-size: 13px; color: #aaa; }
.fp-bar { flex: 1; height: 8px; background: rgba(255,255,255,0.06); border-radius: 4px; overflow: hidden; }
.fp-fill { height: 100%; background: linear-gradient(90deg, #a78bfa, #60a5fa); border-radius: 4px; transition: width .3s; }
.fp-val { width: 40px; font-size: 12px; color: #ccc; text-align: right; }
.fp-version { font-size: 11px; color: #555; margin-top: 8px; }
.drift-card { padding: 16px; border-radius: 8px; margin-bottom: 12px; }
.drift-low { background: rgba(34,197,94,0.08); border: 1px solid rgba(34,197,94,0.2); }
.drift-mid { background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); }
.drift-high { background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2); }
.drift-score { font-size: 24px; font-weight: 700; }
.drift-dim { font-size: 12px; color: #999; margin-top: 4px; }
.drift-row { display: flex; gap: 16px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.04); font-size: 13px; }
.drift-date { color: #666; }
</style>
