<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">蓝图</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
    </header>

    <div class="subpage-content">
      <n-tabs v-model:value="activeTab" type="line" animated>
        <n-tab-pane name="structure" tab="故事结构">
          <el-card v-if="loading.structure" class="dark-card"><el-skeleton :rows="4" animated /></el-card>
          <el-card v-else-if="error.structure" class="dark-card"><el-result icon="error" title="加载失败" :sub-title="error.structure"><el-button @click="loadStructure">重试</el-button></el-result></el-card>
          <el-card v-else class="dark-card">
            <div class="card-header">
              <span>结构类型</span>
              <el-select v-model="structureForm.structureType" size="small" style="width:180px">
                <el-option v-for="t in ['THREE_ACT','FOUR_ACT','HERO_JOURNEY','WUXIA']" :key="t" :label="t" :value="t" />
              </el-select>
              <el-button type="primary" size="small" @click="saveStructure">保存</el-button>
            </div>
            <div v-if="structure" class="act-list">
              <div v-for="(act,i) in (structure.acts||[])" :key="i" class="act-card">
                <h4>第{{ i+1 }}幕</h4>
                <p v-if="act.name">{{ act.name }}</p>
                <p v-if="act.chapterRange">章节: {{ act.chapterRange }}</p>
              </div>
            </div>
            <div v-if="structure?.majorEvents?.length" class="events-section">
              <h4>关键事件</h4>
              <el-tag v-for="(ev,i) in structure.majorEvents" :key="i" class="event-tag">{{ ev.event || ev }}</el-tag>
            </div>
          </el-card>
        </n-tab-pane>

        <n-tab-pane name="act" tab="幕规划">
          <el-card class="dark-card">
            <div class="plan-form">
              <el-input-number v-model="planActForm.actNumber" :min="1" :max="5" size="small" style="width:100px" placeholder="幕号" />
              <el-input-number v-model="planActForm.startChapter" :min="1" size="small" style="width:120px" placeholder="起始章" />
              <el-input-number v-model="planActForm.endChapter" :min="1" size="small" style="width:120px" placeholder="结束章" />
              <el-button type="primary" :loading="loading.act" @click="planAct">规划此幕</el-button>
            </div>
          </el-card>
          <el-card v-if="actPlan" class="dark-card" style="margin-top:16px">
            <h4>{{ actPlan.act_number ? '第'+actPlan.act_number+'幕' : '规划结果' }}</h4>
            <div v-if="actPlan.major_events?.length" class="events-list">
              <div v-for="(ev,i) in actPlan.major_events" :key="i" class="event-item">
                <el-tag type="info">第{{ ev.chapter }}章</el-tag> {{ ev.event }}
              </div>
            </div>
          </el-card>
        </n-tab-pane>

        <n-tab-pane name="chapter" tab="章节蓝图">
          <el-card class="dark-card">
            <div class="plan-form">
              <el-input-number v-model="chapterForm.chapterNumber" :min="1" size="small" style="width:120px" placeholder="章节号" />
              <el-button type="primary" :loading="loading.chapter" @click="planChapter">生成蓝图</el-button>
            </div>
          </el-card>
          <el-card v-if="chapterPlan" class="dark-card" style="margin-top:16px">
            <h4>{{ chapterPlan.chapter_number ? '第'+chapterPlan.chapter_number+'章 蓝图' : '蓝图' }}</h4>
            <p v-if="chapterPlan.phase">阶段: {{ chapterPlan.phase }}</p>
            <p v-if="chapterPlan.word_budget">字数预算: {{ chapterPlan.word_budget }}</p>
            <div v-if="chapterPlan.beat_contract?.beats?.length" class="beats-list">
              <div v-for="(b,i) in chapterPlan.beat_contract.beats" :key="i" class="beat-item">
                <el-tag :type="beatTypeColor(b.type)" size="small">{{ b.type }}</el-tag>
                <span>{{ b.description }}</span>
              </div>
            </div>
          </el-card>
        </n-tab-pane>

        <n-tab-pane name="evaluate" tab="规划评估">
          <el-card class="dark-card">
            <div class="plan-form">
              <el-input-number v-model="evalForm.chapterNumber" :min="1" size="small" style="width:120px" />
              <el-input v-model="evalForm.chapterContent" type="textarea" :rows="3" placeholder="输入章节内容..." />
              <el-button type="primary" :loading="loading.eval" @click="evaluatePlan">评估</el-button>
            </div>
          </el-card>
          <el-card v-if="evalResult" class="dark-card" style="margin-top:16px">
            <h4>评估结果：<span :style="{color:scoreColor(evalResult.compliance_score)}">{{ evalResult.compliance_score || '--' }} 分</span></h4>
            <div v-if="evalResult.issues?.length" class="issues-list">
              <div v-for="(iss,i) in evalResult.issues" :key="i" class="issue-item">⚠️ {{ iss }}</div>
            </div>
          </el-card>
        </n-tab-pane>
      </n-tabs>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { blueprintApi } from '@/api/plot/blueprint';
import { useStarfield } from '@/composables/useStarfield';

const route = useRoute();
const router = useRouter();
const novelId = route.params.novelId as string;
const novelTitle = ref('');

const bgCanvas = ref<HTMLCanvasElement>();
onMounted(() => { if (bgCanvas.value) useStarfield(bgCanvas.value); });

const activeTab = ref('structure');
const loading = reactive({ structure: false, act: false, chapter: false, eval: false });
const error = reactive({ structure: '', act: '', chapter: '', eval: '' });

const structure = ref<any>(null);
const structureForm = reactive({ structureType: 'THREE_ACT' });
const actPlan = ref<any>(null);
const planActForm = reactive({ actNumber: 1, startChapter: 1, endChapter: 10 });
const chapterPlan = ref<any>(null);
const chapterForm = reactive({ chapterNumber: 1 });
const evalResult = ref<any>(null);
const evalForm = reactive({ chapterNumber: 1, chapterContent: '' });

const goBack = () => router.push(`/plot/novel/${novelId}`);
const goToList = () => router.push('/plot');

const scoreColor = (s: number) => s >= 80 ? '#67c23a' : s >= 60 ? '#e6a23c' : '#f56c6c';
const beatTypeColor = (t: string) => {
  const map: Record<string,string> = { opening_hook:'', conflict_escalation:'danger', revelation:'warning', character_moment:'success', cliffhanger:'danger', resolution:'info' };
  return map[t] || '';
};

const loadStructure = async () => {
  loading.structure = true; error.structure = '';
  try {
    const res = await blueprintApi.getStructure(novelId);
    structure.value = res.data;
    if (res.data?.structureType) structureForm.structureType = res.data.structureType;
  } catch(e:any) { error.structure = e.message||'加载失败'; }
  finally { loading.structure = false; }
};

const saveStructure = async () => {
  try {
    const res = await blueprintApi.upsertStructure(novelId, { structureType: structureForm.structureType });
    structure.value = res.data;
  } catch(e:any) { error.structure = e.message||'保存失败'; }
};

const planAct = async () => {
  loading.act = true;
  try {
    const res = await blueprintApi.planAct(novelId, planActForm);
    actPlan.value = res.data;
  } catch(e:any) { error.act = e.message||'规划失败'; }
  finally { loading.act = false; }
};

const planChapter = async () => {
  loading.chapter = true;
  try {
    const res = await blueprintApi.planChapter(novelId, chapterForm);
    chapterPlan.value = res.data;
  } catch(e:any) { error.chapter = e.message||'规划失败'; }
  finally { loading.chapter = false; }
};

const evaluatePlan = async () => {
  loading.eval = true;
  try {
    const res = await blueprintApi.evaluate(novelId, evalForm);
    evalResult.value = res.data;
  } catch(e:any) { error.eval = e.message||'评估失败'; }
  finally { loading.eval = false; }
};

loadStructure();
</script>

<style lang="scss" scoped>
@import './plot-subpage-common.scss';
.plan-form { display:flex; gap:12px; align-items:center; flex-wrap:wrap; }
.act-list { margin-top:16px; }
.act-card { padding:12px; background:rgba(255,255,255,0.03); border-radius:8px; margin-bottom:8px; }
.act-card h4 { margin:0 0 4px; color:#6c5ce7; }
.act-card p { margin:0; color:rgba(255,255,255,0.6); font-size:13px; }
.events-section { margin-top:16px; }
.events-section h4 { margin:0 0 8px; color:#fff; }
.event-tag { margin-right:6px; margin-bottom:6px; }
.beats-list { margin-top:12px; }
.beat-item { display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.05); font-size:13px; }
.issues-list { margin-top:12px; }
.issue-item { padding:6px 0; color:rgba(255,255,255,0.7); font-size:13px; }
.events-list { margin-top:12px; }
.event-item { padding:6px 0; font-size:13px; color:rgba(255,255,255,0.7); }
.dark-card { background:rgba(20,20,40,0.9); border:1px solid rgba(255,255,255,0.06); color:#fff; margin-bottom:8px; }
.card-header { display:flex; align-items:center; gap:12px; margin-bottom:16px; }
</style>
