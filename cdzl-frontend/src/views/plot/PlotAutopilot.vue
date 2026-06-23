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
      <StatusIndicator
        :status="status"
        :lifecycle="lifecycle"
        :meta="statusMeta"
        :error="lastError"
      />

      <ControlPanel
        v-model:total-chapters="totalChapters"
        :status="status"
        style="margin-top: 12px"
        @start="startWriting"
        @pause="pauseWriting"
        @resume="resumeWriting"
        @stop="stopWriting"
      />

      <ProgressPanel
        :current="currentChapter"
        :total="totalChapters"
        :status="status"
        :last-update="lastUpdateText"
        style="margin-top: 12px"
      />

      <ManualActions
        v-model:chapter-num="manualChapter"
        style="margin-top: 12px"
        @write="writeChapter"
        @plan="planNextChapter"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { autopilotApi } from '@/api/plot/autopilot';
import { useStarfield } from '@/composables/useStarfield';
import StatusIndicator from '@/components/plot/autopilot/StatusIndicator.vue';
import ControlPanel from '@/components/plot/autopilot/ControlPanel.vue';
import ProgressPanel from '@/components/plot/autopilot/ProgressPanel.vue';
import ManualActions from '@/components/plot/autopilot/ManualActions.vue';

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

const statusMeta = computed(() => ({
  currentChapter: currentChapter.value,
  totalChapters: totalChapters.value,
  elapsed: status.value === 'writing' ? '进行中' : undefined,
}));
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
</style>
