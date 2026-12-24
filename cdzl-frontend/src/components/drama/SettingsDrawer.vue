<script setup lang="ts">
/**
 * 统一设置抽屉（右侧滑出）—— 模型设置精简为四槽位并与令牌管理闭环：
 *  - 本地推理：文本 / 图片
 *  - 云端API：文本 / 图片
 * 密钥不手填、不经过前端：只选模型与令牌，由模型网关按令牌鉴权并直接下发给工坊。
 * 令牌在「令牌管理」里停用/删除时，网关立即拒绝调用并自动清理工坊对应配置。
 * 其余非模型设置：项目参数（画幅/集数/时长）、折叠的高级项（ComfyUI 模板）。
 */
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NDrawer, NDrawerContent, NInputNumber, NSelect, createDiscreteApi } from 'naive-ui'
import request from '@/api/request'
import { useDramaTheme } from '@/composables/useDramaTheme'
import {
  getDramaLlmConfig,
  probeDramaLlm,
  probeDramaImage,
  saveDramaComfyMapping,
  saveDramaComfyTemplate,
  updateDramaProject,
  type DramaLlmConfig,
} from '@/api/drama'

const { message: msg } = createDiscreteApi(['message'])
const { theme } = useDramaTheme()
const router = useRouter()

type SlotKey = 'local_text' | 'cloud_text' | 'local_image' | 'cloud_image'

interface ModelPoolItem { name: string; ready: boolean; channel_id: number }
interface TokenBrief {
  id: number
  name: string
  status: number
  models: string
  modelName: string
  unlimitedQuota: boolean
  remainQuota: string
  usedQuota: string
  expiredTime: number
}
interface DramaOptionsResp {
  data: {
    pools: {
      localText: ModelPoolItem[]
      cloudText: ModelPoolItem[]
      localImage: ModelPoolItem[]
      cloudImage: ModelPoolItem[]
    }
    tokens: TokenBrief[]
    activeGrant: { tokenId: number; model: string; baseUrl?: string } | null
  }
}

const props = defineProps<{
  show: boolean
  pid: string
  llmCfg: DramaLlmConfig | null
  brief: Record<string, any>
  hasTemplate?: boolean
  comfyMapping?: Record<string, any>
}>()

const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'saved', cfg: DramaLlmConfig): void
  (e: 'brief-saved', oldBrief: Record<string, any>, newBrief: Record<string, any>): void
  (e: 'comfy-saved'): void
}>()

const cfgSaving = ref(false)
const optionsLoading = ref(false)
const optionsError = ref('')
const tokens = ref<TokenBrief[]>([])
const pools = ref<DramaOptionsResp['data']['pools']>({ localText: [], cloudText: [], localImage: [], cloudImage: [] })

const slotModel = ref<Record<SlotKey, string>>({
  local_text: '',
  cloud_text: '',
  local_image: '',
  cloud_image: '',
})
/** 各槽位手动指定的令牌 id；0 = 自动匹配 */
const slotTokenId = ref<Record<SlotKey, number>>({
  local_text: 0,
  cloud_text: 0,
  local_image: 0,
  cloud_image: 0,
})
const cloudAllow = ref(true)
const imageSource = ref<'local' | 'cloud'>('local')

const creatingToken = ref(false)

// 项目参数
const bRatio = ref('9:16')
const bCount = ref(12)
const bSeconds = ref(60)
const briefSaving = ref(false)

// ComfyUI（收进默认折叠的高级区）
const advancedOpen = ref(false)
const tplBusy = ref(false)
const tplNodes = ref<string[]>([])
const mappingText = ref('{}')
const mappingBusy = ref(false)

const currentBrief = computed(() => ({ ...(props.brief || {}) }))

const modelOptions = (list: ModelPoolItem[]) =>
  list.map((m) => ({ label: m.ready ? m.name : `${m.name}（保存时接入渠道）`, value: m.name }))

const localTextOptions = computed(() => modelOptions(pools.value.localText))
const cloudTextOptions = computed(() => modelOptions(pools.value.cloudText))
const localImageOptions = computed(() => modelOptions(pools.value.localImage))
const cloudImageOptions = computed(() => modelOptions(pools.value.cloudImage))

const enabledTokens = computed(() => {
  const now = Date.now()
  return tokens.value.filter(
    (t) => t.status === 1 && (!t.expiredTime || t.expiredTime <= 0 || t.expiredTime * 1000 > now),
  )
})

const tokenOptions = computed(() => [
  { label: '自动匹配可用令牌', value: 0 },
  ...enabledTokens.value.map((t) => ({ label: t.name, value: t.id })),
])

function tokenAllowedModels(t: TokenBrief): string[] {
  return String(t.models || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** 自动匹配令牌：优先白名单已包含该模型的令牌，再退回任意启用令牌（后端会补白名单） */
function autoPickToken(model: string): TokenBrief | undefined {
  const list = enabledTokens.value
  if (!list.length) return undefined
  const withModel = list.filter((t) => {
    const allow = tokenAllowedModels(t)
    return allow.length === 0 || allow.includes(model)
  })
  return (withModel.length ? withModel : list)[0]
}

const tokenHint = (key: SlotKey): { text: string; warn: boolean } => {
  const model = slotModel.value[key]
  if (!model) return { text: '', warn: false }
  const manual = slotTokenId.value[key]
  if (manual) {
    const t = tokens.value.find((x) => x.id === manual)
    if (t && t.status !== 1) return { text: `令牌「${t.name}」已停用，请换一个或到令牌管理启用`, warn: true }
    if (t) return { text: `令牌：${t.name}`, warn: false }
    return { text: '原指定令牌已不存在，保存时将自动匹配', warn: true }
  }
  const t = autoPickToken(model)
  if (!t) return { text: '还没有可用令牌：保存时会自动创建一枚令牌，或先点下方「新建令牌」', warn: true }
  return { text: `自动使用令牌：${t.name}`, warn: false }
}

/** 已绑定过的槽位在打开时优先恢复其指定令牌 */
function fillFromConfig(cfg: DramaLlmConfig | null, opts?: { activeGrant?: { tokenId: number; model: string } | null }) {
  const mb = cfg?.model_bindings
  const grant = opts?.activeGrant
  slotModel.value = {
    local_text: mb?.local_text?.model || '',
    cloud_text: mb?.cloud_text?.model || '',
    local_image: mb?.local_image?.model || '',
    cloud_image: mb?.cloud_image?.model || '',
  }
  slotTokenId.value = {
    local_text: mb?.local_text?.token_id || 0,
    cloud_text: mb?.cloud_text?.token_id || 0,
    local_image: mb?.local_image?.token_id || 0,
    cloud_image: mb?.cloud_image?.token_id || 0,
  }
  cloudAllow.value = cfg?.cloud_allow !== false

  // 若读到的是令牌虚拟别名（modelName），映射回其白名单里对应池中的真实模型名
  const normToPool = (key: SlotKey, list: ModelPoolItem[]) => {
    const cur = slotModel.value[key]
    if (!cur || list.some((x) => x.name === cur)) return
    const tid = slotTokenId.value[key]
    const t = tokens.value.find((x) => x.id === tid)
    const allow = t ? tokenAllowedModels(t) : []
    const real = allow.find((m) => list.some((x) => x.name === m)) || list.find((x) => x.name === cur)?.name
    if (real) slotModel.value[key] = real
  }
  normToPool('local_text', pools.value.localText)
  normToPool('cloud_text', pools.value.cloudText)
  normToPool('local_image', pools.value.localImage)
  normToPool('cloud_image', pools.value.cloudImage)

  // 兼容老授权：从未用四槽位保存过，但令牌管理页给工坊下发过主模型
  if (!mb && grant && grant.tokenId) {
    const t = tokens.value.find((x) => x.id === grant.tokenId)
    const allow = t ? tokenAllowedModels(t) : []
    const realModel =
      (pools.value.localText.some((x) => x.name === grant.model) || pools.value.cloudText.some((x) => x.name === grant.model)
        ? grant.model
        : allow.find((m) => pools.value.localText.some((x) => x.name === m)) ||
          allow.find((m) => pools.value.cloudText.some((x) => x.name === m)) ||
          allow[0] ||
          grant.model)
    if (pools.value.localText.some((x) => x.name === realModel)) {
      slotModel.value.local_text = realModel
      slotTokenId.value.local_text = grant.tokenId
    } else if (pools.value.cloudText.some((x) => x.name === realModel)) {
      slotModel.value.cloud_text = realModel
      slotTokenId.value.cloud_text = grant.tokenId
      slotModel.value.local_text = ''
    }
  }

  imageSource.value =
    mb?.image_source === 'cloud'
      ? 'cloud'
      : mb?.image_source === 'local'
        ? 'local'
        : slotModel.value.local_image
          ? 'local'
          : 'cloud'
}

async function loadOptions() {
  optionsLoading.value = true
  optionsError.value = ''
  try {
    const r = await request.get<DramaOptionsResp>('/models/grants/drama-options', { timeout: 15000 })
    const d = r?.data
    if (!d) throw new Error('未取到模型选项')
    pools.value = d.pools || { localText: [], cloudText: [], localImage: [], cloudImage: [] }
    tokens.value = d.tokens || []
    let cfg: DramaLlmConfig | null = props.llmCfg || null
    try {
      cfg = await getDramaLlmConfig()
    } catch { /* 保留 props 里的 */ }
    fillFromConfig(cfg, { activeGrant: d.activeGrant || null })
    if (cfg) emit('saved', cfg)
  } catch (e: any) {
    optionsError.value = e?.response?.data?.message || e?.message || '模型选项加载失败'
  } finally {
    optionsLoading.value = false
  }
}

watch(
  () => props.show,
  (open) => {
    if (!open) return
    if (props.llmCfg) fillFromConfig(props.llmCfg)
    const b = props.brief || {}
    bRatio.value = b.aspect_ratio || '9:16'
    bCount.value = Number(b.episode_count || 12)
    bSeconds.value = Number(b.target_seconds || 60)
    mappingText.value = JSON.stringify(props.comfyMapping || {}, null, 2)
    advancedOpen.value = false
    void loadOptions()
  },
)

/** 若用户还没有任何启用令牌，自动创建一枚（linkedUserId 由网关自动绑定当前用户） */
async function ensureUsableToken(): Promise<void> {
  if (enabledTokens.value.length > 0) return
  await createToken()
}

async function createToken() {
  if (creatingToken.value) return
  creatingToken.value = true
  try {
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '')
    await request.post<any>('/models/tokens', {
      name: `短剧工坊-${stamp}`,
      unlimitedQuota: true,
      models: '',
    })
    msg.success('已创建令牌，额度与白名单可在「令牌管理」调整')
    await loadOptions()
  } catch (e: any) {
    if (!e?.response) msg.error('创建令牌失败：' + (e?.message || e))
  } finally {
    creatingToken.value = false
  }
}

function goTokens() {
  router.push({ path: '/admin/models', query: { tab: 'tokens' } })
}

const saveModelSettings = async () => {
  if (cfgSaving.value) return
  if (!slotModel.value.local_text && !slotModel.value.cloud_text) {
    msg.warning('请至少选择一个文本模型（本地推理或云端API）')
    return
  }
  cfgSaving.value = true
  try {
    // 没有任何可用令牌时先自动建一枚，保证闭环可用
    await ensureUsableToken()
    if (!enabledTokens.value.length) return

    const resolveTokenId = (key: SlotKey): number | undefined => {
      const model = slotModel.value[key]
      if (!model) return undefined
      const manual = slotTokenId.value[key]
      if (manual) {
        const t = tokens.value.find((x) => x.id === manual && x.status === 1)
        if (!t) throw new Error(`所选模型「${model}」指定的令牌不可用，请更换令牌`)
        return manual
      }
      return autoPickToken(model)?.id
    }

    const body: Record<string, any> = {
      cloud_allow: cloudAllow.value,
      image_source: imageSource.value,
    }
    const pairs: Array<[SlotKey, string]> = [
      ['local_text', 'local_text'],
      ['cloud_text', 'cloud_text'],
      ['local_image', 'local_image'],
      ['cloud_image', 'cloud_image'],
    ]
    for (const [key, field] of pairs) {
      const model = slotModel.value[key].trim()
      body[field] = model ? { token_id: resolveTokenId(key), model } : null
    }

    const r = await request.post<any>('/models/grants/drama-apply', body, { timeout: 60000 })
    const data = r?.data || {}
    try {
      const cfg = await getDramaLlmConfig()
      emit('saved', cfg)
    } catch { /* emit 失败不阻塞 */ }

    const extra: string[] = []
    if (data.added_token_models?.length) extra.push(`已更新 ${data.added_token_models.length} 枚令牌的可用模型`)
    if (data.added_channel_models?.length) extra.push(`已接入 ${data.added_channel_models.length} 个图片模型到网关渠道`)
    msg.success('模型设置已保存并生效' + (extra.length ? '（' + extra.join('，') + '）' : ''))
    emit('update:show', false)

    // 保存后后台自动探活文本与图片渠道，结果直接反馈给用户
    void (async () => {
      try {
        const p = await probeDramaLlm()
        if (p.ok) msg.success(`文本模型已连通（${slotModel.value.local_text || slotModel.value.cloud_text}）`)
        else msg.warning('文本渠道自检未通过：' + (p.error || '请到令牌管理检查令牌额度/状态'))
      } catch { /* 探活失败不反复弹 */ }
      if (slotModel.value.local_image || slotModel.value.cloud_image) {
        try {
          const im = await probeDramaImage()
          if (im.ok) msg.success('图片渠道自检可用')
          else msg.warning('图片渠道自检提示：' + (im.message || im.suggestion || '请确认所选图片模型支持网关出图'))
        } catch { /* 忽略 */ }
      }
    })()
  } catch (e: any) {
    if (!e?.response) msg.error('保存失败：' + (e?.message || e))
  } finally {
    cfgSaving.value = false
  }
}

async function saveBrief() {
  if (!props.pid || briefSaving.value) return
  briefSaving.value = true
  const oldBrief = currentBrief.value
  try {
    const nextBrief: Record<string, any> = {
      aspect_ratio: bRatio.value,
      episode_count: Number(bCount.value) || undefined,
      target_seconds: Number(bSeconds.value) || undefined,
    }
    await updateDramaProject(props.pid, { brief: nextBrief as any })
    msg.success('项目参数已保存')
    emit('brief-saved', oldBrief, { ...oldBrief, ...nextBrief })
  } catch (e: any) {
    msg.error('项目参数保存失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    briefSaving.value = false
  }
}

async function onTemplateFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !props.pid) return
  tplBusy.value = true
  try {
    const obj = JSON.parse(await file.text())
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('不是 ComfyUI API 格式的 JSON 对象（节点 ID → 节点参数）')
    const r = await saveDramaComfyTemplate(props.pid, obj)
    tplNodes.value = r.nodes || []
    msg.success(`ComfyUI 模板已上传（识别 ${r.nodes?.length || Object.keys(obj).length} 个节点）`)
    emit('comfy-saved')
  } catch (err: any) {
    msg.error('模板导入失败：' + (err?.response?.data?.message || err?.message || err))
  } finally {
    tplBusy.value = false
  }
}

async function saveMapping() {
  if (mappingBusy.value || !props.pid) return
  mappingBusy.value = true
  try {
    const m = JSON.parse(mappingText.value || '{}')
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('映射必须是 JSON 对象，如 {"prompt":"6.inputs.text"}')
    await saveDramaComfyMapping(props.pid, m)
    msg.success('ComfyUI 字段映射已保存')
    emit('comfy-saved')
  } catch (err: any) {
    msg.error('映射保存失败：' + (err?.message || err))
  } finally {
    mappingBusy.value = false
  }
}
</script>

<template>
  <n-drawer
    :show="show"
    placement="right"
    :width="580"
    style="max-width: 96vw"
    @update:show="(v: boolean) => emit('update:show', v)"
  >
    <n-drawer-content title="统一设置" closable>
      <div class="sd-wrap drama-root" :data-drama-theme="theme">
        <!-- 本地推理 -->
        <section class="sd-sec">
          <div class="sd-sec-head">
            <h4>本地推理</h4>
            <span class="sd-sec-sub">本机 / 局域网模型，不计云端 token 费用</span>
          </div>
          <div class="sd-slot">
            <label class="sd-lb">
              文本
              <n-select
                v-model:value="slotModel.local_text"
                :options="localTextOptions"
                :loading="optionsLoading"
                size="small"
                filterable
                placeholder="选择本地文本模型"
              />
            </label>
            <div v-if="slotModel.local_text" class="sd-token-row">
              <span class="sd-token-lb">令牌</span>
              <n-select
                v-model:value="slotTokenId.local_text"
                :options="tokenOptions"
                size="tiny"
                class="sd-token-sel"
              />
            </div>
            <div v-if="tokenHint('local_text').text" class="sd-tk-hint" :class="{ warn: tokenHint('local_text').warn }">
              {{ tokenHint('local_text').text }}
            </div>
          </div>
          <div class="sd-slot">
            <label class="sd-lb">
              图片
              <n-select
                v-model:value="slotModel.local_image"
                :options="localImageOptions"
                :loading="optionsLoading"
                size="small"
                filterable
                clearable
                placeholder="不使用本地图片模型"
              />
            </label>
            <div v-if="slotModel.local_image" class="sd-token-row">
              <span class="sd-token-lb">令牌</span>
              <n-select
                v-model:value="slotTokenId.local_image"
                :options="tokenOptions"
                size="tiny"
                class="sd-token-sel"
              />
            </div>
            <div v-if="tokenHint('local_image').text" class="sd-tk-hint" :class="{ warn: tokenHint('local_image').warn }">
              {{ tokenHint('local_image').text }}
            </div>
          </div>
          <p v-if="!pools.localText.length && !optionsLoading" class="sd-hint">
            网关里暂未接入本地推理渠道的文本模型；可在「模型管理 → 渠道」添加本地渠道（type=local），或改用下方云端 API。
          </p>
        </section>

        <!-- 云端 API -->
        <section class="sd-sec">
          <div class="sd-sec-head">
            <h4>云端API</h4>
            <span class="sd-sec-sub">走网关外部渠道，按所选令牌计额度</span>
          </div>
          <div class="sd-slot">
            <label class="sd-lb">
              文本
              <n-select
                v-model:value="slotModel.cloud_text"
                :options="cloudTextOptions"
                :loading="optionsLoading"
                size="small"
                filterable
                clearable
                placeholder="不启用云端文本模型"
              />
            </label>
            <template v-if="slotModel.cloud_text">
              <div class="sd-token-row">
                <span class="sd-token-lb">令牌</span>
                <n-select
                  v-model:value="slotTokenId.cloud_text"
                  :options="tokenOptions"
                  size="tiny"
                  class="sd-token-sel"
                />
              </div>
              <div class="sd-tk-hint" :class="{ warn: tokenHint('cloud_text').warn }">
                {{ tokenHint('cloud_text').text }}
              </div>
              <label class="sd-chk" style="margin-top: 6px">
                <input v-model="cloudAllow" type="checkbox" />
                <span>允许云端增强兜底（本地多次不过关时可用云端重跑，每次先询问确认；原著原文不发云端）</span>
              </label>
            </template>
          </div>
          <div class="sd-slot">
            <label class="sd-lb">
              图片
              <n-select
                v-model:value="slotModel.cloud_image"
                :options="cloudImageOptions"
                :loading="optionsLoading"
                size="small"
                filterable
                clearable
                placeholder="不使用云端图片模型"
              />
            </label>
            <div v-if="slotModel.cloud_image" class="sd-token-row">
              <span class="sd-token-lb">令牌</span>
              <n-select
                v-model:value="slotTokenId.cloud_image"
                :options="tokenOptions"
                size="tiny"
                class="sd-token-sel"
              />
            </div>
            <div v-if="tokenHint('cloud_image').text" class="sd-tk-hint" :class="{ warn: tokenHint('cloud_image').warn }">
              {{ tokenHint('cloud_image').text }}
            </div>
          </div>

          <div v-if="slotModel.local_image && slotModel.cloud_image" class="sd-img-src">
            <span>出图使用：</span>
            <label><input v-model="imageSource" type="radio" value="local" /> 本地推理</label>
            <label><input v-model="imageSource" type="radio" value="cloud" /> 云端API</label>
          </div>
        </section>

        <!-- 令牌闭环入口 -->
        <div class="sd-token-bar">
          <div class="sd-token-bar-text">
            密钥统一取自「令牌管理」，不在此手填；在令牌管理中停用令牌会立即断开对应调用。
          </div>
          <div class="sd-act" style="margin-top: 6px">
            <n-button size="tiny" secondary type="primary" :loading="creatingToken" @click="createToken()">+ 新建令牌</n-button>
            <n-button size="tiny" quaternary @click="goTokens">去「令牌管理」充值 / 改额度 / 停用 →</n-button>
            <n-button size="tiny" quaternary :loading="optionsLoading" @click="loadOptions">刷新</n-button>
          </div>
          <div v-if="optionsError" class="sd-warn">{{ optionsError }}</div>
        </div>

        <!-- 项目参数 -->
        <section class="sd-sec">
          <h4>项目参数（画幅 / 集数 / 时长）</h4>
          <div class="sd-grid3">
            <label class="sd-lb">
              画幅
              <select v-model="bRatio" class="sd-sel">
                <option value="9:16">竖屏 9:16</option>
                <option value="16:9">横屏 16:9</option>
                <option value="1:1">方形 1:1</option>
              </select>
            </label>
            <label class="sd-lb">计划集数（集）<n-input-number v-model:value="bCount" size="small" :min="1" :max="200" /></label>
            <label class="sd-lb">单集时长（秒）<n-input-number v-model:value="bSeconds" size="small" :min="5" :max="1800" /></label>
          </div>
          <div class="sd-act"><n-button size="small" secondary type="primary" :loading="briefSaving" @click="saveBrief">保存项目参数</n-button></div>
        </section>

        <!-- 高级：ComfyUI 模板（默认折叠） -->
        <section class="sd-sec">
          <div class="sd-adv-head" @click="advancedOpen = !advancedOpen">
            <h4 style="margin: 0">高级：ComfyUI 工作流模板</h4>
            <span class="sd-hint" style="margin: 0">{{ advancedOpen ? '收起 ▲' : '展开 ▼' }}</span>
          </div>
          <template v-if="advancedOpen">
            <p class="sd-hint" style="margin-top: 8px">
              当前模板：{{ hasTemplate ? '已上传（项目根目录 模板.json）' : '未上传' }}。上传 API 格式 JSON 后导出可渲染对应工作流。
            </p>
            <div class="sd-act">
              <label class="sd-file-btn">
                {{ tplBusy ? '上传中…' : '上传 ComfyUI 模板 JSON' }}
                <input type="file" accept=".json,application/json" :disabled="tplBusy" @change="onTemplateFile" />
              </label>
            </div>
            <div v-if="tplNodes.length" class="sd-hint">节点：{{ tplNodes.slice(0, 16).join(', ') }}</div>
            <label class="sd-lb" style="margin-top: 8px">字段映射（JSON 对象，如 {"prompt":"6.inputs.text"}）</label>
            <textarea v-model="mappingText" class="sd-textarea" rows="4" spellcheck="false" />
            <div class="sd-act"><n-button size="small" :loading="mappingBusy" @click="saveMapping">保存字段映射</n-button></div>
          </template>
        </section>
      </div>
      <template #footer>
        <div class="sd-foot">
          <n-button size="small" quaternary @click="emit('update:show', false)">取消</n-button>
          <n-button size="small" type="primary" :loading="cfgSaving" :disabled="optionsLoading" @click="saveModelSettings">保存并应用</n-button>
        </div>
      </template>
    </n-drawer-content>
  </n-drawer>
</template>

<style scoped>
.sd-wrap {
  /* 抽屉 teleport 到 body 后脱离工作台 .wb 作用域，--wb-* 映射回 --dr-* */
  --wb-t1: var(--dr-text-1);
  --wb-t2: var(--dr-text-2);
  --wb-t3: var(--dr-text-3);
  --wb-line: var(--dr-line);
  --wb-accent: var(--dr-accent);
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 12.5px;
  color: var(--dr-text-1);
}
.sd-sec { border: 1px solid var(--wb-line, #dcdfe6); border-radius: 10px; padding: 12px 14px; background: var(--dr-surface-2, transparent); }
.sd-sec h4 { margin: 0 0 10px; font-size: 13px; font-weight: 600; color: var(--wb-t1, #1f2328); }
.sd-sec-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
.sd-sec-head h4 { margin: 0; }
.sd-sec-sub { font-size: 11px; color: var(--wb-t3, #888); }
.sd-slot { padding: 8px 0; border-top: 1px dashed var(--wb-line, #eee); }
.sd-slot:first-of-type { border-top: none; padding-top: 0; }
.sd-grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-bottom: 8px; }
.sd-lb { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--wb-t2, #555); font-weight: 500; }
.sd-sel { border: 1px solid var(--wb-line, #dcdfe6); border-radius: 6px; background: var(--dr-surface, transparent); color: var(--wb-t1, #1f2328); padding: 5px 8px; font-size: 12px; }
.sd-sel option { background: var(--dr-surface, #ffffff); color: var(--dr-text-1, #1f2937); }
.sd-token-row { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.sd-token-lb { font-size: 11.5px; color: var(--wb-t3, #888); flex: none; }
.sd-token-sel { flex: 1; }
.sd-tk-hint { font-size: 11px; color: var(--wb-t3, #888); margin-top: 3px; line-height: 1.4; }
.sd-tk-hint.warn { color: var(--dr-warn-text, #b76e00); }
.sd-hint { font-size: 11.5px; color: var(--wb-t3, #888); line-height: 1.6; margin: 6px 0; }
.sd-act { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.sd-chk { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; line-height: 1.5; cursor: pointer; color: var(--wb-t2, #555); }
.sd-warn { color: var(--dr-warn-text, #b76e00); font-size: 11.5px; margin-top: 4px; }
.sd-img-src { display: flex; align-items: center; gap: 14px; font-size: 12px; padding: 6px 0 2px; color: var(--wb-t1, #333); }
.sd-img-src label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
.sd-token-bar { border: 1px solid var(--wb-line, #e5e7eb); border-radius: 10px; padding: 10px 12px; background: var(--dr-surface-1, transparent); }
.sd-token-bar-text { font-size: 11.5px; color: var(--wb-t3, #888); line-height: 1.5; }
.sd-adv-head { display: flex; align-items: center; justify-content: space-between; cursor: pointer; user-select: none; }
.sd-file-btn { display: inline-flex; align-items: center; padding: 5px 12px; border: 1px solid var(--wb-accent, #b45309); color: var(--wb-accent, #b45309); border-radius: 6px; cursor: pointer; font-size: 12px; }
.sd-file-btn:hover { background: var(--dr-accent-soft); }
.sd-file-btn input { display: none; }
.sd-textarea { width: 100%; box-sizing: border-box; margin-top: 6px; border: 1px solid var(--wb-line, #ddd); border-radius: 8px; background: transparent; color: var(--wb-t1, #222); font-family: ui-monospace, Consolas, monospace; font-size: 12px; padding: 8px; }
.sd-foot { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 640px) { .sd-grid3 { grid-template-columns: 1fr; } }
</style>
