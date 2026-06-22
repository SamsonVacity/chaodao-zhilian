<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">统计</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
    </header>

    <div class="subpage-content" v-if="!loading.overview">
      <div class="stat-cards">
        <el-card v-for="s in statCards" :key="s.label" class="dark-card stat-card">
          <div class="stat-icon">{{ s.icon }}</div>
          <div class="stat-number">{{ s.value }}</div>
          <div class="stat-label">{{ s.label }}</div>
        </el-card>
      </div>

      <el-card class="dark-card" style="margin-top:16px">
        <h4>章节进度</h4>
        <div class="bar-chart">
          <div v-for="(ch,i) in progressBars" :key="i" class="bar-row">
            <span class="bar-label">第{{ i+1 }}章</span>
            <div class="bar-track"><div class="bar-fill" :style="{width:ch+'%'}"></div></div>
            <span class="bar-val">{{ ch }}%</span>
          </div>
        </div>
      </el-card>

      <el-card class="dark-card" style="margin-top:16px">
        <h4>质量趋势</h4>
        <div class="bar-chart">
          <div v-for="(q,i) in qualityBars" :key="i" class="bar-row">
            <span class="bar-label">第{{ i+1 }}章</span>
            <div class="bar-track"><div class="bar-fill" :class="scoreClass(q)" :style="{width:q+'%'}"></div></div>
            <span class="bar-val" :class="scoreClass(q)">{{ q }}/100</span>
          </div>
        </div>
      </el-card>

      <el-card class="dark-card" style="margin-top:16px">
        <h4>故事线状态</h4>
        <div class="storylines">
          <div v-for="(sl,i) in storylines" :key="i" class="storyline-row">
            <span>{{ sl.name }}</span>
            <el-tag :type="sl.status==='active'?'success':'info'" size="small">{{ sl.status === 'active' ? '进行中' : '已完结' }}</el-tag>
          </div>
        </div>
      </el-card>
    </div>
    <el-card v-else class="dark-card"><el-skeleton :rows="6" animated /></el-card>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStarfield } from '@/composables/useStarfield';

const route = useRoute(); const router = useRouter();
const novelId = route.params.novelId as string;
const novelTitle = ref('');

const bgCanvas = ref<HTMLCanvasElement>();
onMounted(() => { if (bgCanvas.value) useStarfield(bgCanvas.value); loadData(); });

const goBack = () => router.push(`/plot/novel/${novelId}`);
const goToList = () => router.push('/plot');

const loading = reactive({ overview: false });
const overview = ref({ totalChapters: 1, totalWords: 0, avgChapterLength: 0, avgScore: 75 });

const statCards = computed(() => [
  { icon:'📖', value: overview.value.totalChapters||'--', label:'章节总数' },
  { icon:'📝', value: overview.value.totalWords||'--', label:'总字数' },
  { icon:'📏', value: overview.value.avgChapterLength||'--', label:'平均章长' },
  { icon:'⭐', value: overview.value.avgScore||'--', label:'平均评分' },
]);

const progressBars = ref([80,60,40,20,0,0,0,0,0,0]);
const qualityBars = ref([85,78,72,90]);
const storylines = ref([{name:'主线',status:'active'},{name:'爱情线',status:'active'},{name:'复仇线',status:'resolved'}]);

const scoreClass = (s:number) => s>=80?'green':s>=60?'yellow':'red';

const loadData = async () => { loading.overview = true; await new Promise(r=>setTimeout(r,300)); loading.overview = false; };
</script>

<style lang="scss" scoped>
@import './plot-subpage-common.scss';
.stat-cards { display:grid; grid-template-columns:repeat(4,1fr); gap:16px; }
.stat-card { text-align:center; padding:20px; }
.stat-icon { font-size:28px; margin-bottom:8px; }
.stat-number { font-size:28px; font-weight:700; color:#6c5ce7; }
.stat-label { font-size:13px; color:rgba(255,255,255,0.5); margin-top:4px; }
.bar-chart { margin-top:12px; }
.bar-row { display:flex; align-items:center; gap:8px; padding:4px 0; }
.bar-label { width:60px; font-size:12px; color:rgba(255,255,255,0.5); text-align:right; }
.bar-track { flex:1; height:16px; background:rgba(255,255,255,0.06); border-radius:8px; overflow:hidden; }
.bar-fill { height:100%; background:#6c5ce7; border-radius:8px; transition:width 0.5s; min-width:2px; &.green{background:#67c23a;} &.yellow{background:#e6a23c;} &.red{background:#f56c6c;} }
.bar-val { width:50px; font-size:12px; color:rgba(255,255,255,0.5); text-align:left; &.green{color:#67c23a;} &.yellow{color:#e6a23c;} &.red{color:#f56c6c;} }
.storylines { margin-top:8px; }
.storyline-row { display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.05); font-size:13px; }
.dark-card { background:rgba(20,20,40,0.9); border:1px solid rgba(255,255,255,0.06); color:#fff; }
@media (max-width:768px) { .stat-cards { grid-template-columns:repeat(2,1fr); } }
</style>
