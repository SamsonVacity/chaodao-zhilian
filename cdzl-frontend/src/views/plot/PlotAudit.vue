<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">审计</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
    </header>

    <div class="subpage-content">
      <n-tabs v-model:value="activeTab" type="line" animated>
        <n-tab-pane name="full" tab="全面审计">
          <el-card class="dark-card">
            <div class="audit-form">
              <el-input-number v-model="auditChapter" :min="1" size="small" style="width:120px" />
              <el-input v-model="auditContent" type="textarea" :rows="4" placeholder="输入章节内容..." />
              <el-button type="primary" :loading="loading.audit" @click="runAudit">运行审计</el-button>
            </div>
          </el-card>
          <el-card v-if="auditResult" class="dark-card" style="margin-top:16px">
            <h4>总体评分：<span :style="{color:scoreColor(auditResult.overall_score)}">{{ auditResult.overall_score || '--' }}</span></h4>
            <div class="sub-scores">
              <div v-for="(v,k) in subScores" :key="k" class="sub-score-row">
                <span>{{ k }}</span>
                <el-progress :percentage="v" :color="scoreColor(v)" :stroke-width="8" style="flex:1;margin:0 12px" />
                <span :style="{color:scoreColor(v)}">{{ v }}</span>
              </div>
            </div>
          </el-card>
        </n-tab-pane>

        <n-tab-pane name="ai" tab="AI检测">
          <el-card class="dark-card">
            <div class="audit-form">
              <el-input-number v-model="aiChapter" :min="1" size="small" style="width:100px" />
              <el-input v-model="aiContent" type="textarea" :rows="3" placeholder="输入待检测文本..." />
              <el-button type="primary" :loading="loading.ai" @click="runAntiAI">检测</el-button>
            </div>
          </el-card>
          <el-card v-if="aiResult" class="dark-card" style="margin-top:16px">
            <h4>AI概率: <span :style="{color:scoreColor(100-aiResult.ai_probability)}">{{ aiResult.ai_probability }}%</span></h4>
            <el-tag v-for="(p,i) in aiResult.flagged_phrases" :key="i" type="warning" class="result-tag">{{ p }}</el-tag>
          </el-card>
        </n-tab-pane>

        <n-tab-pane name="cliches" tab="陈词扫描">
          <el-card class="dark-card">
            <div class="audit-form">
              <el-input-number v-model="clChapter" :min="1" size="small" style="width:100px" />
              <el-input v-model="clContent" type="textarea" :rows="3" placeholder="输入待扫描文本..." />
              <el-button type="primary" :loading="loading.cl" @click="runCliches">扫描</el-button>
            </div>
          </el-card>
          <el-card v-if="clResult" class="dark-card" style="margin-top:16px">
            <h4>陈词密度: {{ clResult.cliche_density }}</h4>
            <div v-for="(c,i) in clResult.cliches" :key="i" class="result-item">
              <el-tag size="small" type="info">{{ c.type }}</el-tag>
              <span>"{{ c.phrase }}"</span>
              <span class="suggestion">→ {{ c.suggestion }}</span>
            </div>
          </el-card>
        </n-tab-pane>

        <n-tab-pane name="conflicts" tab="冲突诊断">
          <el-card class="dark-card">
            <div class="audit-form">
              <el-input-number v-model="cfChapter" :min="1" size="small" style="width:100px" />
              <el-input v-model="cfContent" type="textarea" :rows="3" placeholder="输入章节内容..." />
              <el-button type="primary" :loading="loading.cf" @click="runConflicts">诊断</el-button>
            </div>
          </el-card>
          <el-card v-if="cfResult" class="dark-card" style="margin-top:16px">
            <h4>张力评分: {{ cfResult.tension_score }}/100 | 解决质量: {{ cfResult.resolution_quality }}/10</h4>
          </el-card>
        </n-tab-pane>
      </n-tabs>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { auditApi } from '@/api/plot/audit';
import { useStarfield } from '@/composables/useStarfield';

const route = useRoute(); const router = useRouter();
const novelId = route.params.novelId as string;
const novelTitle = ref('');
const bgCanvas = ref<HTMLCanvasElement>();
onMounted(() => { if (bgCanvas.value) useStarfield(bgCanvas.value); });

const goBack = () => router.push(`/plot/novel/${novelId}`);
const goToList = () => router.push('/plot');
const activeTab = ref('full');
const loading = reactive({ audit: false, ai: false, cl: false, cf: false });

const auditChapter = ref(1); const auditContent = ref(''); const auditResult = ref<any>(null);
const aiChapter = ref(1); const aiContent = ref(''); const aiResult = ref<any>(null);
const clChapter = ref(1); const clContent = ref(''); const clResult = ref<any>(null);
const cfChapter = ref(1); const cfContent = ref(''); const cfResult = ref<any>(null);

const scoreColor = (s: number) => s >= 80 ? '#67c23a' : s >= 60 ? '#e6a23c' : '#f56c6c';

const subScores = computed(() => {
  if (!auditResult.value) return {};
  const result: Record<string,number> = {};
  if (auditResult.value.prose_quality?.score !== undefined) result['文笔质量'] = auditResult.value.prose_quality.score;
  if (auditResult.value.character_consistency?.score !== undefined) result['角色一致'] = auditResult.value.character_consistency.score;
  if (auditResult.value.plot_coherence?.score !== undefined) result['情节连贯'] = auditResult.value.plot_coherence.score;
  if (auditResult.value.pacing?.score !== undefined) result['节奏'] = auditResult.value.pacing.score;
  return result;
});

const runAudit = async () => { loading.audit=true; try{const r=await auditApi.run(novelId,{chapterNumber:auditChapter.value,chapterContent:auditContent.value}); auditResult.value=r.data||r;}finally{loading.audit=false;}};
const runAntiAI = async () => { loading.ai=true; try{const r=await auditApi.antiAI(novelId,{chapterNumber:aiChapter.value,chapterContent:aiContent.value}); aiResult.value=r.data||r;}finally{loading.ai=false;}};
const runCliches = async () => { loading.cl=true; try{const r=await auditApi.scanCliches(novelId,{chapterNumber:clChapter.value,chapterContent:clContent.value}); clResult.value=r.data||r;}finally{loading.cl=false;}};
const runConflicts = async () => { loading.cf=true; try{const r=await auditApi.diagnoseConflicts(novelId,{chapterNumber:cfChapter.value,chapterContent:cfContent.value}); cfResult.value=r.data||r;}finally{loading.cf=false;}};
</script>

<style lang="scss" scoped>
@import './plot-subpage-common.scss';
.audit-form { display:flex; flex-direction:column; gap:10px; }
.sub-scores { margin-top:12px; }
.sub-score-row { display:flex; align-items:center; padding:4px 0; font-size:13px; color:rgba(255,255,255,0.6); }
.result-tag { margin:4px 6px 4px 0; }
.result-item { display:flex; align-items:center; gap:8px; padding:6px 0; font-size:13px; border-bottom:1px solid rgba(255,255,255,0.05); }
.suggestion { color:rgba(255,255,255,0.4); font-size:12px; }
.dark-card { background:rgba(20,20,40,0.9); border:1px solid rgba(255,255,255,0.06); color:#fff; }
</style>
