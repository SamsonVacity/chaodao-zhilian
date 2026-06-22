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
          <n-breadcrumb-item><span class="breadcrumb-current">LLM 配置</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">⚙️ LLM 配置中心</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">
            {{ t.label }}
          </button>
        </div>

        <!-- 模型配置 -->
        <div v-if="activeTab === 'profiles'" class="tab-content">
          <div class="toolbar">
            <n-button type="primary" @click="showProfileDialog = true">+ 新建配置</n-button>
          </div>
          <n-data-table :columns="profileColumns" :data="profiles" :loading="loadingProfiles" :row-key="(r: any) => r.id" />
          <n-empty v-if="!loadingProfiles && profiles.length === 0" description="暂无模型配置" />
        </div>

        <!-- 全局配置 -->
        <div v-if="activeTab === 'config'" class="tab-content">
          <div class="config-card" v-if="llmConfig">
            <n-form label-placement="left" label-width="140">
              <n-form-item label="默认模型">
                <n-input v-model:value="llmConfig.defaultModel" placeholder="gpt-4o-mini" />
              </n-form-item>
              <n-form-item label="API Base URL">
                <n-input v-model:value="llmConfig.baseUrl" placeholder="https://api.openai.com/v1" />
              </n-form-item>
              <n-form-item label="API Key">
                <n-input v-model:value="llmConfig.apiKey" type="password" show-password-on="click" placeholder="sk-..." />
              </n-form-item>
              <n-form-item label="最大 Token">
                <n-input-number v-model:value="llmConfig.maxTokens" :min="256" :max="128000" />
              </n-form-item>
              <n-form-item label="默认温度">
                <n-slider v-model:value="llmConfig.temperature" :min="0" :max="2" :step="0.1" />
                <span class="slider-val">{{ llmConfig.temperature }}</span>
              </n-form-item>
              <n-form-item label="超时 (秒)">
                <n-input-number v-model:value="llmConfig.timeout" :min="10" :max="600" />
              </n-form-item>
              <n-form-item label="最大重试">
                <n-input-number v-model:value="llmConfig.maxRetries" :min="0" :max="10" />
              </n-form-item>
              <n-button type="primary" @click="saveConfig" :loading="savingConfig">保存配置</n-button>
            </n-form>
          </div>
          <n-empty v-else description="加载中..." />
        </div>

        <!-- 提示词模板 -->
        <div v-if="activeTab === 'prompts'" class="tab-content">
          <div class="toolbar">
            <n-button type="primary" @click="showPromptDialog = true">+ 新建模板</n-button>
          </div>
          <n-data-table :columns="promptColumns" :data="prompts" :loading="loadingPrompts" :row-key="(r: any) => r.id" />
        </div>

        <!-- 变量注册表 -->
        <div v-if="activeTab === 'variables'" class="tab-content">
          <div class="toolbar">
            <n-button type="primary" @click="showVarDialog = true">+ 新建变量</n-button>
          </div>
          <n-data-table :columns="varColumns" :data="variables" :loading="loadingVars" :row-key="(r: any) => r.id" />
        </div>
      </main>
    </div>

    <!-- 新建/编辑 Profile 对话框 -->
    <n-modal v-model:show="showProfileDialog" title="模型配置">
      <n-form :model="profileForm" label-placement="left" label-width="100">
        <n-form-item label="名称"><n-input v-model:value="profileForm.name" /></n-form-item>
        <n-form-item label="模型"><n-input v-model:value="profileForm.model" /></n-form-item>
        <n-form-item label="Base URL"><n-input v-model:value="profileForm.baseUrl" /></n-form-item>
        <n-form-item label="API Key"><n-input v-model:value="profileForm.apiKey" type="password" /></n-form-item>
        <n-button type="primary" @click="saveProfile">保存</n-button>
      </n-form>
    </n-modal>

    <!-- 新建/编辑 Prompt 对话框 -->
    <n-modal v-model:show="showPromptDialog" title="提示词模板">
      <n-form :model="promptForm" label-placement="left" label-width="100">
        <n-form-item label="节点 Key"><n-input v-model:value="promptForm.nodeKey" /></n-form-item>
        <n-form-item label="名称"><n-input v-model:value="promptForm.name" /></n-form-item>
        <n-form-item label="分类"><n-input v-model:value="promptForm.category" /></n-form-item>
        <n-form-item label="描述"><n-input v-model:value="promptForm.description" type="textarea" /></n-form-item>
        <n-button type="primary" @click="savePrompt">保存</n-button>
      </n-form>
    </n-modal>

    <!-- 新建/编辑 变量对话框 -->
    <n-modal v-model:show="showVarDialog" title="变量注册">
      <n-form :model="varForm" label-placement="left" label-width="100">
        <n-form-item label="变量名"><n-input v-model:value="varForm.name" /></n-form-item>
        <n-form-item label="类型"><n-select v-model:value="varForm.type" :options="varTypeOptions" /></n-form-item>
        <n-form-item label="默认值"><n-input v-model:value="varForm.defaultValue" /></n-form-item>
        <n-button type="primary" @click="saveVariable">保存</n-button>
      </n-form>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NDataTable, NForm, NFormItem, NInput, NInputNumber, NSelect, NSlider, NModal, NBreadcrumb, NBreadcrumbItem, NEmpty } from 'naive-ui'
import { plotNovelsApi, plotLlmProfilesApi, plotLlmConfigApi, plotLlmPromptsApi, plotLlmVariablesApi } from '@/api/plot'

const route = useRoute()
const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('LLM 配置')

const tabs = [
  { key: 'profiles', label: '模型配置' },
  { key: 'config', label: '全局设置' },
  { key: 'prompts', label: '提示词模板' },
  { key: 'variables', label: '变量注册表' },
]
const activeTab = ref('profiles')

// Profiles
const profiles = ref<any[]>([])
const loadingProfiles = ref(false)
const showProfileDialog = ref(false)
const profileForm = ref({ name: '', model: '', baseUrl: '', apiKey: '' })
const profileColumns = [
  { title: '名称', key: 'name' },
  { title: '模型', key: 'model' },
  { title: 'Base URL', key: 'baseUrl', ellipsis: true },
  { title: '默认', key: 'isDefault', render: (r: any) => r.isDefault ? '✅' : '' },
]

// Config
const llmConfig = ref<any>(null)
const savingConfig = ref(false)

// Prompts
const prompts = ref<any[]>([])
const loadingPrompts = ref(false)
const showPromptDialog = ref(false)
const promptForm = ref({ nodeKey: '', name: '', category: 'generation', description: '' })
const promptColumns = [
  { title: '节点 Key', key: 'nodeKey' },
  { title: '名称', key: 'name' },
  { title: '分类', key: 'category' },
]

// Variables
const variables = ref<any[]>([])
const loadingVars = ref(false)
const showVarDialog = ref(false)
const varForm = ref({ name: '', type: 'string', defaultValue: '' })
const varColumns = [
  { title: '变量名', key: 'name' },
  { title: '类型', key: 'type' },
  { title: '默认值', key: 'defaultValue' },
]
const varTypeOptions = [
  { label: '字符串', value: 'string' },
  { label: '数字', value: 'number' },
  { label: '布尔', value: 'boolean' },
  { label: '数组', value: 'array' },
]

async function loadProfiles() {
  loadingProfiles.value = true
  try { profiles.value = await plotLlmProfilesApi.list() as any }
  catch { profiles.value = [] }
  loadingProfiles.value = false
}

async function loadConfig() {
  try { llmConfig.value = await plotLlmConfigApi.getAllMeta() as any }
  catch { llmConfig.value = { defaultModel: '', baseUrl: '', apiKey: '', maxTokens: 4096, temperature: 0.7, timeout: 60, maxRetries: 3 } }
}

async function loadPrompts() {
  loadingPrompts.value = true
  try { prompts.value = await plotLlmPromptsApi.listNodes() as any }
  catch { prompts.value = [] }
  loadingPrompts.value = false
}

async function loadVariables() {
  loadingVars.value = true
  try { variables.value = await plotLlmVariablesApi.list() as any }
  catch { variables.value = [] }
  loadingVars.value = false
}

async function saveProfile() {
  await plotLlmProfilesApi.create(profileForm.value)
  showProfileDialog.value = false
  profileForm.value = { name: '', model: '', baseUrl: '', apiKey: '' }
  loadProfiles()
}

async function saveConfig() {
  savingConfig.value = true
  try {
    // 保存每个配置项为单独的 meta key
    const config = llmConfig.value
    const keys = ['defaultModel', 'baseUrl', 'apiKey', 'maxTokens', 'temperature', 'timeout', 'maxRetries']
    for (const key of keys) {
      if (config[key] !== undefined && config[key] !== null) {
        await plotLlmConfigApi.setMeta(key, String(config[key]))
      }
    }
  } catch {}
  savingConfig.value = false
}

async function savePrompt() {
  await plotLlmPromptsApi.createNode(promptForm.value)
  showPromptDialog.value = false
  promptForm.value = { nodeKey: '', name: '', category: 'generation', description: '' }
  loadPrompts()
}

async function saveVariable() {
  await plotLlmVariablesApi.createOrUpdate(varForm.value.name, varForm.value)
  showVarDialog.value = false
  varForm.value = { name: '', type: 'string', defaultValue: '' }
  loadVariables()
}

function goBack() { router.push(`/plot/novel/${novelId}`) }
function goToList() { router.push('/plot') }

onMounted(async () => {
  try { const novel: any = await plotNovelsApi.get(novelId); novelTitle.value = novel?.title || 'LLM 配置' } catch {}
  loadProfiles()
  loadConfig()
  loadPrompts()
  loadVariables()
})
</script>

<style scoped lang="scss">
@import './plot-subpage-common.scss';
.tab-content { margin-top: 20px; }
.toolbar { margin-bottom: 16px; }
.config-card { max-width: 600px; }
.slider-val { margin-left: 12px; color: #aaa; }
</style>
