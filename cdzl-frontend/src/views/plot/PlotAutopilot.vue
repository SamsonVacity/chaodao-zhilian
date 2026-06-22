<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">自动驾驶</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
    </header>

    <div class="subpage-content">
      <!-- 状态指示 -->
      <el-card class="dark-card">
        <div class="status-section" :class="statusClass">
          <div class="status-dot"></div>
          <span class="status-text">{{ statusText }}</span>
          <span v-if="lifecycle" class="lifecycle-badge">{{ lifecycle.state }}</span>
        </div>
      </el-card>

      <!-- 控制面板 -->
      <el-card class="dark-card" style="margin-top:16px">
        <h4>控制面板</h4>
        <div class="control-row">
          <el-input-number v-model="totalChapters" :min="1" :max="200" size="small" style="width:140px" placeholder="总章节数" />
          <el-popconfirm title="确认启动自动写作？" @confirm="startWriting"><template #reference><el-button type="success" :disabled="status==='writing'">▶ 启动</el-button></template></el-popconfirm>
          <el-button :disabled="status!=='writing'" @click="pauseWriting">⏸ 暂停</el-button>
          <el-button :disabled="status!=='paused'" @click="resumeWriting">▶ 恢复</el-button>
          <el-popconfirm title="确认停止？进度将保留" @confirm="stopWriting"><template #reference><el-button type="danger" :disabled="status==='idle'">⏹ 停止</el-button></template></el-popconfirm>
        </div>
        <div v-if="lastError" class="error-banner"><span>{{ lastError }}</span></div>
      </el-card>

      <!-- 进度 -->
      <el-card class="dark-card" style="margin-top:16px">
        <h4>写作进度</h4>
        <div class="progress-bar-row">
          <span>第 {{ currentChapter }} / {{ totalChapters }} 章</span>
        </div>
        <el-progress :percentage="progressPct" :color="'#6c5ce7'" :stroke-width="12" />
      </el-card>

      <!-- 手动触发 -->
      <el-card class="dark-card" style="margin-top:16px">
        <h4>手动操作</h4>
        <div class="control-row">
          <el-input-number v-model="manualChapter" :min="1" size="small" style="width:120px" placeholder="章节号" />
          <el-button type="primary" @click="writeChapter">写此章</el-button>
          <el-button @click="planNextChapter">规划下一章</el-button>
        </div>
      </el-card>

      <!-- 轮询状态 -->
      <el-card class="dark-card" style="margin-top:16px">
        <div class="polling-row">
          <span class="polling-label">最后更新:</span>
          <span class="polling-time">{{ lastUpdateText }}</span>
          <span v-if="status==='writing'" class="auto-refresh">🔄 自动刷新 (3s)</span>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { autopilotApi } from '@/api/plot/autopilot';
import { useStarfield } from '@/composables/useStarfield';

const route = useRoute(); const router = useRouter();
const novelId = route.params.novelId as string;
const novelTitle = ref('');

const bgCanvas = ref<HTMLCanvasElement>();
onMounted(() => { if (bgCanvas.value) useStarfield(bgCanvas.value); startPolling(); });
onUnmounted(() => stopPolling());

const goBack = () => router.push(`/plot/novel/${novelId}`);
const goToList = () => router.push('/plot');

const status = ref('idle');
const currentChapter = ref(0);
const totalChapters = ref(50);
const manualChapter = ref(1);
const lastError = ref('');
const lastUpdate = ref(0);
const lifecycle = ref<any>(null);

const statusClass = computed(() => status.value);
const statusText = computed(() => ({idle:'空闲',writing:'写作中...',paused:'已暂停',error:'异常',completed:'已完成'}[status.value]||status.value));
const progressPct = computed(() => totalChapters.value ? Math.round(currentChapter.value/totalChapters.value*100) : 0);
const lastUpdateText = computed(() => lastUpdate.value ? new Date(lastUpdate.value*1000).toLocaleTimeString() : '--');

let pollTimer: any = null;
const pollStatus = async () => {
  try {
    const res = await autopilotApi.getStatus(novelId);
    const d = res.data;
    status.value = d.status||'idle';
    currentChapter.value = d.current_chapter||0;
    totalChapters.value = d.total_chapters||totalChapters.value;
    lastError.value = d.last_error||'';
    lastUpdate.value = d.last_update||0;
  } catch(e) {}
};
const startPolling = () => { stopPolling(); pollTimer = setInterval(pollStatus, 3000); pollStatus(); };
const stopPolling = () => { if(pollTimer) clearInterval(pollTimer); };

const startWriting = async () => { await autopilotApi.start(novelId, totalChapters.value); pollStatus(); };
const pauseWriting = async () => { await autopilotApi.pause(novelId); pollStatus(); };
const resumeWriting = async () => { await autopilotApi.resume(novelId); pollStatus(); };
const stopWriting = async () => { await autopilotApi.stop(novelId); pollStatus(); };
const writeChapter = async () => { await autopilotApi.writeChapter(novelId, manualChapter.value); pollStatus(); };
const planNextChapter = async () => { await autopilotApi.planNext(novelId, currentChapter.value+1); };
</script>

<style lang="scss" scoped>
@import './plot-subpage-common.scss';
.status-section { display:flex; align-items:center; gap:12px; .status-dot{width:20px;height:20px;border-radius:50%;} .status-text{font-size:20px;font-weight:600;color:#fff;} }
.status-section.idle .status-dot { background:rgba(255,255,255,0.3); } .status-section.idle .status-text{color:rgba(255,255,255,0.5);}
.status-section.writing .status-dot { background:#10b981; box-shadow:0 0 16px rgba(16,185,129,0.5); animation:pulse 1.5s infinite; } .status-section.writing .status-text{color:#10b981;}
.status-section.paused .status-dot { background:#f59e0b; } .status-section.paused .status-text{color:#f59e0b;}
.status-section.error .status-dot { background:#ef4444; } .status-section.error .status-text{color:#ef4444;}
.lifecycle-badge { background:rgba(108,92,231,0.2); color:#6c5ce7; padding:2px 10px; border-radius:12px; font-size:12px; }
.control-row { display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:8px; }
.progress-bar-row { display:flex; justify-content:space-between; margin-bottom:8px; color:rgba(255,255,255,0.6); font-size:13px; }
.error-banner { margin-top:12px; padding:10px 14px; background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.3); border-radius:8px; color:#ef4444; font-size:13px; }
.polling-row { display:flex; align-items:center; gap:8px; font-size:12px; }
.polling-label { color:rgba(255,255,255,0.3); } .polling-time{color:rgba(255,255,255,0.5);}
.auto-refresh { color:#10b981; background:rgba(16,185,129,0.1); padding:2px 8px; border-radius:4px; font-size:11px; }
.dark-card { background:rgba(20,20,40,0.9); border:1px solid rgba(255,255,255,0.06); color:#fff; }
@keyframes pulse { 0%,100%{box-shadow:0 0 16px rgba(16,185,129,0.5);} 50%{box-shadow:0 0 32px rgba(16,185,129,0.8);} }
@media(max-width:768px){ .control-row{flex-direction:column;} }
</style>
