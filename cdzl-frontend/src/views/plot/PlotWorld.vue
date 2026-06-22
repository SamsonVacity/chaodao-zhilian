<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">世界观</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
    </header>

    <div class="subpage-content">
      <n-tabs v-model:value="activeTab" type="line" animated>
        <!-- 设定 -->
        <n-tab-pane name="settings" tab="设定">
          <el-card class="dark-card">
            <div class="category-tabs">
              <el-radio-group v-model="filterCategory" size="small">
                <el-radio-button v-for="c in categories" :key="c" :value="c">{{ c }}</el-radio-button>
              </el-radio-group>
              <el-button type="primary" size="small" @click="showSettingDialog=true">新增</el-button>
            </div>
          </el-card>
          <div v-if="loading.settings" class="dark-card"><el-skeleton :rows="3" animated /></div>
          <div v-else class="settings-grid">
            <el-card v-for="s in filteredSettings" :key="s.id" class="dark-card setting-card">
              <h4>{{ s.name }}</h4>
              <el-tag size="small" type="info">{{ s.category }}</el-tag>
              <p v-if="s.description" class="setting-desc">{{ s.description }}</p>
              <span v-if="s.chapterIntroduced" class="chapter-info">第{{ s.chapterIntroduced }}章引入</span>
            </el-card>
            <el-empty v-if="!filteredSettings.length" description="暂无设定" />
          </div>
        </n-tab-pane>

        <!-- 知识图谱 -->
        <n-tab-pane name="kg" tab="知识图谱">
          <el-card class="dark-card">
            <div class="plan-form">
              <el-input v-model="kgForm.entityId" size="small" placeholder="实体ID" style="width:120px" />
              <el-input v-model="kgForm.entityName" size="small" placeholder="实体名" style="width:120px" />
              <el-input v-model="kgForm.targetId" size="small" placeholder="目标ID" style="width:120px" />
              <el-input v-model="kgForm.relation" size="small" placeholder="关系描述" style="width:150px" />
              <el-button type="primary" size="small" @click="addRelation">添加关系</el-button>
            </div>
          </el-card>
          <el-card v-if="kgData.length" class="dark-card" style="margin-top:8px">
            <div v-for="(k,i) in kgData" :key="i" class="kg-row">
              <span class="entity-name">{{ k.entityName }}</span>
              <span v-for="(r,j) in k.relations" :key="j" class="relation-link">→ {{ r.relation || r }} → {{ r.targetId }}</span>
            </div>
          </el-card>
          <el-empty v-else description="暂无知识图谱" />
        </n-tab-pane>

        <!-- 编年史 -->
        <n-tab-pane name="chronicles" tab="编年史">
          <el-card class="dark-card">
            <div class="plan-form">
              <el-input v-model="chForm.eventName" size="small" placeholder="事件名" style="width:150px" />
              <el-input-number v-model="chForm.chapterNumber" :min="1" size="small" style="width:100px" />
              <el-input v-model="chForm.description" size="small" placeholder="描述" style="width:200px" />
              <el-button type="primary" size="small" @click="addChronicle">添加</el-button>
            </div>
          </el-card>
          <div v-if="chronicles.length" class="chronicle-list">
            <div v-for="c in chronicles" :key="c.id" class="chronicle-row">
              <el-tag size="small" type="info">第{{ c.chapterNumber }}章</el-tag>
              <span class="chronicle-name">{{ c.eventName }}</span>
              <span v-if="c.description" class="chronicle-desc">{{ c.description }}</span>
            </div>
          </div>
          <el-empty v-else description="暂无编年史" />
        </n-tab-pane>

        <!-- 角色阵容 -->
        <n-tab-pane name="cast" tab="角色阵容">
          <el-card v-if="cast.length" class="dark-card">
            <el-table :data="cast" style="width:100%" class="dark-table">
              <el-table-column prop="characterName" label="角色" width="120" />
              <el-table-column prop="role" label="定位" width="120"><template #default="{row}"><el-tag :type="roleColor(row.role)" size="small">{{ row.role }}</el-tag></template></el-table-column>
              <el-table-column prop="archetype" label="原型" width="100" />
              <el-table-column prop="introduction" label="简介" min-width="200" show-overflow-tooltip />
              <el-table-column prop="status" label="状态" width="80"><template #default="{row}"><el-tag :type="row.status==='ACTIVE'?'success':'info'" size="small">{{ row.status }}</el-tag></template></el-table-column>
            </el-table>
          </el-card>
          <el-empty v-else description="暂无角色阵容" />
          <el-card v-if="castStats" class="dark-card" style="margin-top:8px">
            <div class="cast-stats">
              <div v-for="(v,k) in castStats.byRole" :key="k" class="stat-badge">
                <span>{{ k }}</span><strong>{{ v }}</strong>
              </div>
            </div>
          </el-card>
        </n-tab-pane>
      </n-tabs>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { worldApi } from '@/api/plot/world';
import { useStarfield } from '@/composables/useStarfield';

const route = useRoute(); const router = useRouter();
const novelId = route.params.novelId as string;
const novelTitle = ref('');
const bgCanvas = ref<HTMLCanvasElement>();
onMounted(() => { if (bgCanvas.value) useStarfield(bgCanvas.value); loadAll(); });

const goBack = () => router.push(`/plot/novel/${novelId}`);
const goToList = () => router.push('/plot');
const activeTab = ref('settings');
const loading = reactive({ settings: false });
const showSettingDialog = ref(false);

const categories = ['全部','GEOGRAPHY','HISTORY','CULTURE','MAGIC','TECHNOLOGY','POLITICS'];
const filterCategory = ref('全部');
const settings = ref<any[]>([]);
const filteredSettings = computed(() => filterCategory.value==='全部'?settings.value:settings.value.filter(s=>s.category===filterCategory.value));

const kgData = ref<any[]>([]);
const kgForm = reactive({ entityId:'', entityName:'', entityType:'CHARACTER', targetId:'', targetType:'CHARACTER', relation:'' });

const chronicles = ref<any[]>([]);
const chForm = reactive({ eventName:'', chapterNumber:1, description:'', participants:[], significance:'' });

const cast = ref<any[]>([]);
const castStats = ref<any>(null);

const roleColor = (r:string) => r==='PROTAGONIST'?'danger':r==='ANTAGONIST'?'warning':r==='SUPPORTING'?'success':'info';

const loadAll = async () => {
  try { const r=await worldApi.getSettings(novelId); settings.value=r.data||[]; } catch(e){}
  try { const r=await worldApi.getKnowledgeGraph(novelId); kgData.value=r.data||[]; } catch(e){}
  try { const r=await worldApi.getChronicles(novelId); chronicles.value=r.data||[]; } catch(e){}
  try { const r=await worldApi.getCast(novelId); cast.value=r.data||[]; } catch(e){}
  try { const r=await worldApi.getCastStats(novelId); castStats.value=r.data||r; } catch(e){}
};

const addRelation = async () => {
  await worldApi.addRelation(novelId, kgForm);
  const r = await worldApi.getKnowledgeGraph(novelId); kgData.value = r.data || [];
};

const addChronicle = async () => {
  await worldApi.addChronicle(novelId, chForm);
  const r = await worldApi.getChronicles(novelId); chronicles.value = r.data || [];
};
</script>

<style lang="scss" scoped>
@import './plot-subpage-common.scss';
.category-tabs { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.settings-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:12px; margin-top:12px; }
.setting-card { h4 {margin:0 0 8px; color:#6c5ce7;} .setting-desc {font-size:13px; color:rgba(255,255,255,0.6); margin:8px 0;} .chapter-info {font-size:12px; color:rgba(255,255,255,0.3);} }
.plan-form { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.kg-row { padding:8px 0; font-size:13px; border-bottom:1px solid rgba(255,255,255,0.05); }
.entity-name { color:#6c5ce7; margin-right:12px; }
.relation-link { color:rgba(255,255,255,0.5); margin-right:8px; }
.chronicle-list { margin-top:12px; }
.chronicle-row { display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.05); }
.chronicle-name { color:#fff; font-size:14px; } .chronicle-desc { font-size:12px; color:rgba(255,255,255,0.4); flex:1; }
.cast-stats { display:flex; gap:16px; flex-wrap:wrap; }
.stat-badge { display:flex; flex-direction:column; align-items:center; padding:8px 16px; background:rgba(255,255,255,0.04); border-radius:8px; font-size:12px; color:rgba(255,255,255,0.5); }
.stat-badge strong { font-size:20px; color:#6c5ce7; }
.dark-card { background:rgba(20,20,40,0.9); border:1px solid rgba(255,255,255,0.06); color:#fff; }
:deep(.dark-table) { --el-table-bg-color:transparent; --el-table-tr-bg-color:transparent; --el-table-header-bg-color:rgba(255,255,255,0.04); --el-table-text-color:rgba(255,255,255,0.85); --el-table-border-color:rgba(255,255,255,0.06); }
</style>
