<script setup lang="ts">
/**
 * 统一设置抽屉（右侧滑出）：
 *  - 项目参数（画幅 / 计划集数 / 单集时长）
 *  - 推荐路由预设（省钱本地档 / 质量优先档，预览后确认套用）
 *  - 阶段模型与输出上限（含「提示词翻译」独立小模型行）
 *  - 阶段配图（图片模型 / 尺寸 / 自检 / 测试出图 / Seed / 风格后缀）
 *  - 云端增强、云端单价（元/百万 tokens，供周报算钱）、备用渠道
 *  - ComfyUI 工作流模板上传与节点映射
 */
import { computed, ref, watch } from 'vue'
import { NButton, NDrawer, NDrawerContent, NInput, NInputNumber, createDiscreteApi } from 'naive-ui'
import { useDramaTheme } from '@/composables/useDramaTheme'
import {
  getDramaLlmConfig,
  probeDramaImage,
  saveDramaComfyMapping,
  saveDramaComfyTemplate,
  saveDramaLlmStages,
  testDramaImage,
  updateDramaProject,
  previewDramaRoutePreset,
  type DramaImageProbeResult,
  type DramaLlmConfig,
  type RoutePresetPlan,
} from '@/api/drama'

const { message: msg } = createDiscreteApi(['message'])
const { theme } = useDramaTheme()

interface CfgRow { id: string; name: string; model: string; max_tokens: string }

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
const cfgRows = ref<CfgRow[]>([])
const cfgImageModel = ref('')
const cfgImageSize = ref('1024x1024')
const cfgImageBaseUrl = ref('')
const cfgImageSeed = ref('')
const cfgImageStyleSuffix = ref('')
const cfgCloudAllow = ref(false)
const cfgCloudMode = ref<'ask' | 'auto'>('ask')
const cfgCloudModel = ref('')
const cfgCloudBaseUrl = ref('')
const cfgCloudApiKey = ref('')
const cfgCloudPriceIn = ref('')
const cfgCloudPriceOut = ref('')
const cfgFailover = ref(true)
const cfgBackupBaseUrl = ref('')
const cfgBackupModel = ref('')
const cfgBackupApiKey = ref('')
const imgProbeBusy = ref(false)
const imgProbeRes = ref<DramaImageProbeResult | null>(null)
const imgTestBusy = ref(false)
const imgTestRes = ref<{ data_url: string; message: string; model: string } | null>(null)

// 项目参数
const bRatio = ref('9:16')
const bCount = ref(12)
const bSeconds = ref(60)
const briefSaving = ref(false)

// 路由预设
const rpPreset = ref<'local-first' | 'quality-first'>('local-first')
const rpSmall = ref('')
const rpMid = ref('')
const rpStrong = ref('')
const rpCoreMode = ref<'local' | 'cloud'>('local')
const rpCoreLocal = ref('')
const rpBusy = ref(false)
const rpPlan = ref<RoutePresetPlan | null>(null)

// ComfyUI
const tplBusy = ref(false)
const tplNodes = ref<string[]>([])
const mappingText = ref('{}')
const mappingBusy = ref(false)

const currentBrief = computed(() => ({ ...(props.brief || {}) }))

function fillFromConfig(cfg: DramaLlmConfig) {
  const stages = cfg.llm_stages || {}
  const models = cfg.llm_stage_models || {}
  const tokens = cfg.llm_stage_max_tokens || {}
  const ids = Array.from(new Set([...Object.keys(stages), ...Object.keys(models)]))
  cfgRows.value = ids.map((id) => ({
    id,
    name: (stages[id] as any)?.name || (id === 'translate' ? '提示词翻译' : id),
    model: models[id] || '',
    max_tokens: tokens[id] ? String(tokens[id]) : '',
  }))
  cfgImageModel.value = cfg.image_model || ''
  cfgImageSize.value = cfg.image_size || '1024x1024'
  cfgImageBaseUrl.value = cfg.image_base_url_override ?? ''
  cfgImageSeed.value = cfg.image_seed !== null && cfg.image_seed !== undefined ? String(cfg.image_seed) : ''
  cfgImageStyleSuffix.value = cfg.image_style_suffix || ''
  cfgCloudAllow.value = !!cfg.cloud_allow
  cfgCloudMode.value = cfg.cloud_mode === 'auto' ? 'auto' : 'ask'
  cfgCloudModel.value = cfg.cloud_model || ''
  cfgCloudBaseUrl.value = cfg.cloud_base_url_override ?? ''
  cfgCloudApiKey.value = ''
  cfgCloudPriceIn.value = cfg.cloud_price_in ? String(cfg.cloud_price_in) : ''
  cfgCloudPriceOut.value = cfg.cloud_price_out ? String(cfg.cloud_price_out) : ''
  cfgFailover.value = cfg.llm_failover !== false
  cfgBackupBaseUrl.value = cfg.llm_backup_base_url || ''
  cfgBackupModel.value = cfg.llm_backup_model || ''
  cfgBackupApiKey.value = ''
}

async function loadLatest() {
  try {
    const cfg = await getDramaLlmConfig()
    fillFromConfig(cfg)
    emit('saved', cfg)
  } catch {
    if (props.llmCfg) fillFromConfig(props.llmCfg)
  }
}

watch(
  () => props.show,
  (open) => {
    if (!open) return
    if (props.llmCfg) fillFromConfig(props.llmCfg)
    imgProbeRes.value = null
    imgTestRes.value = null
    rpPlan.value = null
    const b = props.brief || {}
    bRatio.value = b.aspect_ratio || '9:16'
    bCount.value = Number(b.episode_count || 12)
    bSeconds.value = Number(b.target_seconds || 60)
    mappingText.value = JSON.stringify(props.comfyMapping || {}, null, 2)
    void loadLatest()
  },
)

const saveModelSettings = async (opts?: { keepOpen?: boolean; silent?: boolean }) => {
  if (cfgSaving.value) return false
  const seedText = cfgImageSeed.value.trim()
  if (seedText && (!/^\d+$/.test(seedText) || !Number.isSafeInteger(Number(seedText)))) {
    msg.warning('默认 Seed 要是非负整数，留空表示不固定')
    return false
  }
  if (cfgCloudAllow.value && !props.llmCfg?.cloud_allow) {
    const tip =
      '开启「允许云端增强」后，触发质量升级或手动选择时会调用云端强模型，按实际 token 计费。\n\n' +
      (cfgCloudMode.value === 'auto'
        ? '当前选的是「自动切换」：满足 4 个硬信号且未夹带原著原文时，不再逐次询问就会发云端请求，请确认预算可控。\n\n'
        : '当前选的是「询问后再切」：每次切云端前都会弹卡片写明原因与预计 tokens，等你确认才发。\n\n') +
      '原著原文不出本机（服务端强制扫描）；云端产出与本地过同一套门禁；覆盖前自动存快照可回退。\n\n确定开启？'
    if (!window.confirm(tip)) return false
  }
  const pin = parseFloat(cfgCloudPriceIn.value)
  const pout = parseFloat(cfgCloudPriceOut.value)
  if ((cfgCloudPriceIn.value.trim() && (!Number.isFinite(pin) || pin < 0)) || (cfgCloudPriceOut.value.trim() && (!Number.isFinite(pout) || pout < 0))) {
    msg.warning('云端单价要是 ≥0 的数字（元 / 百万 tokens），留空表示未填')
    return false
  }
  cfgSaving.value = true
  try {
    const stage_models: Record<string, string> = {}
    const stage_max_tokens: Record<string, number> = {}
    for (const r of cfgRows.value) {
      const m = (r.model || '').trim()
      if (m) stage_models[r.id] = m
      const n = parseInt(String(r.max_tokens || '').trim(), 10)
      if (Number.isFinite(n) && n > 0) stage_max_tokens[r.id] = n
    }
    const r = await saveDramaLlmStages({
      stage_models,
      stage_max_tokens,
      image_model: cfgImageModel.value.trim(),
      image_size: cfgImageSize.value.trim() || '1024x1024',
      image_base_url: cfgImageBaseUrl.value.trim(),
      image_seed: seedText ? Number(seedText) : null,
      image_style_suffix: cfgImageStyleSuffix.value,
      cloud_allow: cfgCloudAllow.value,
      cloud_mode: cfgCloudMode.value,
      cloud_model: cfgCloudModel.value.trim(),
      cloud_base_url: cfgCloudBaseUrl.value.trim(),
      llm_failover: cfgFailover.value,
      llm_backup_base_url: cfgBackupBaseUrl.value.trim(),
      llm_backup_model: cfgBackupModel.value.trim(),
      cloud_price_in: cfgCloudPriceIn.value.trim() ? pin : 0,
      cloud_price_out: cfgCloudPriceOut.value.trim() ? pout : 0,
      ...(cfgCloudApiKey.value.trim() ? { cloud_api_key: cfgCloudApiKey.value.trim() } : {}),
      ...(cfgBackupApiKey.value.trim() ? { llm_backup_api_key: cfgBackupApiKey.value.trim() } : {}),
    })
    if (r?.config) {
      emit('saved', r.config)
      fillFromConfig(r.config)
    }
    if (!opts?.keepOpen) emit('update:show', false)
    if (!opts?.silent) msg.success('已保存设置，下一次生成起按新配置执行')
    return true
  } catch (e: any) {
    msg.error('保存失败：' + (e?.response?.data?.message || e?.message || e))
    return false
  } finally {
    cfgSaving.value = false
  }
}

const doImageProbe = async () => {
  if (imgProbeBusy.value) return
  imgProbeBusy.value = true
  try {
    const ok = await saveModelSettings({ keepOpen: true, silent: true })
    if (!ok) return
    imgProbeRes.value = await probeDramaImage()
  } catch (e: any) {
    msg.error('图片自检失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    imgProbeBusy.value = false
  }
}

const doImageTest = async () => {
  if (imgTestBusy.value) return
  if (!window.confirm('测试会真实调用图片接口生成 1 张图（纯预览，不进项目图库、不花文档生成的钱）。继续？')) return
  imgTestBusy.value = true
  try {
    const ok = await saveModelSettings({ keepOpen: true, silent: true })
    if (!ok) return
    imgTestRes.value = await testDramaImage()
  } catch (e: any) {
    msg.error('测试出图失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    imgTestBusy.value = false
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

function rpBody(apply: boolean) {
  return {
    preset: rpPreset.value,
    small_model: rpSmall.value.trim(),
    mid_model: rpMid.value.trim(),
    strong_model: rpStrong.value.trim(),
    core_mode: rpCoreMode.value,
    core_local_model: rpCoreLocal.value.trim(),
    apply,
  }
}

async function previewPreset() {
  if (rpBusy.value) return
  rpBusy.value = true
  try {
    rpPlan.value = await previewDramaRoutePreset(rpBody(false))
  } catch (e: any) {
    msg.error('预设预览失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    rpBusy.value = false
  }
}

async function applyPreset() {
  if (rpBusy.value) return
  if (!window.confirm('套用会整表替换「阶段模型覆盖」（各阶段输出上限不动）。确定按当前填写的模型应用这套预设？')) return
  rpBusy.value = true
  try {
    const r = await previewDramaRoutePreset(rpBody(true))
    rpPlan.value = r
    msg.success('路由预设已套用（阶段输出上限未改动）')
    await loadLatest()
    if (r.config) emit('saved', r.config)
  } catch (e: any) {
    msg.error('套用失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    rpBusy.value = false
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
    :width="780"
    style="max-width: 96vw"
    @update:show="(v: boolean) => emit('update:show', v)"
  >
    <n-drawer-content title="统一设置（模型 · 路由 · 项目参数 · 模板）" closable>
      <div class="sd-wrap drama-root" :data-drama-theme="theme">
        <!-- 1. 项目参数 -->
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
          <div class="sd-hint">单集时长（秒）。改画幅 / 计划集数保存后，若已有相关文档会询问是否一键重跑受影响阶段。</div>
          <div class="sd-act"><n-button size="small" type="primary" secondary :loading="briefSaving" @click="saveBrief">保存项目参数</n-button></div>
        </section>

        <!-- 2. 路由预设 -->
        <section class="sd-sec">
          <h4>推荐路由预设（省钱本地档 / 质量优先档）</h4>
          <div class="sd-rp-presets">
            <label class="sd-chk"><input v-model="rpPreset" type="radio" value="local-first" /> 省钱本地档：高频轻任务给小模型，核心创作本地+质量升级</label>
            <label class="sd-chk"><input v-model="rpPreset" type="radio" value="quality-first" /> 质量优先档：8 个长输出强约束必需阶段全走强模型</label>
          </div>
          <div class="sd-grid2">
            <label class="sd-lb">本地小模型（逐章拆解 extract / 翻译 translate）<n-input v-model:value="rpSmall" size="small" placeholder="例如 qwen2.5-7b-instruct" /></label>
            <label class="sd-lb">{{ rpPreset === 'local-first' ? '本地中模型（视觉/图提示词/分析等）' : '中模型（原著/对标分析）' }}<n-input v-model:value="rpMid" size="small" placeholder="例如 qwen2.5-32b-instruct" /></label>
          </div>
          <div class="sd-grid2">
            <label class="sd-lb">{{ rpPreset === 'local-first' ? '云端强模型（核心创作走云端时填）' : '云端强模型（8 个核心阶段）' }}<n-input v-model:value="rpStrong" size="small" placeholder="例如 deepseek-chat / 强模型别名" /></label>
            <label class="sd-lb">本地核心模型（可选，不填跟随全局）<n-input v-model:value="rpCoreLocal" size="small" placeholder="留空 = 核心 5 阶段跟随全局模型" /></label>
          </div>
          <div v-if="rpPreset === 'local-first'" class="sd-row">
            <span>核心 5 阶段（开发/剧本/导演/分镜/视频提示词）：</span>
            <select v-model="rpCoreMode" class="sd-sel">
              <option value="local">本地模型（允许质量升级兜底）</option>
              <option value="cloud">云端强模型</option>
            </select>
          </div>
          <div class="sd-act">
            <n-button size="small" :loading="rpBusy" @click="previewPreset">预览分配与模型校验</n-button>
            <n-button size="small" type="primary" :loading="rpBusy" :disabled="!!rpPlan && rpPlan.errors.length > 0" @click="applyPreset">确认套用（整表替换模型覆盖）</n-button>
          </div>
          <div v-if="rpPlan" class="sd-rp-box">
            <div v-for="(er, i) in rpPlan.errors" :key="'e' + i" class="sd-err">{{ er }}</div>
            <div v-for="(w, i) in rpPlan.warnings" :key="'w' + i" class="sd-warn">{{ w }}</div>
            <table class="sd-tbl">
              <thead><tr><th>阶段</th><th>模型</th><th>来源组</th><th>网关核对</th></tr></thead>
              <tbody>
                <tr v-for="r in rpPlan.rows" :key="r.stage">
                  <td>{{ r.name }}</td>
                  <td>{{ r.follow_global ? `${r.model}（跟随全局）` : r.model }}</td>
                  <td class="sd-dim">{{ r.group_label }}</td>
                  <td>{{ r.in_gateway === true ? '✓ 在网关列表' : r.in_gateway === false ? '✗ 列表未见' : '未核对' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 3. 阶段模型与上限 -->
        <section class="sd-sec">
          <h4>阶段模型与输出上限</h4>
          <p class="sd-hint">
            留空 = 跟随全局默认（当前 {{ llmCfg?.llm_model || '—' }}）。「提示词翻译」可单独配本地小模型别名；输出上限不随路由预设清空。
          </p>
          <div class="sd-cfg-tbl">
            <div class="sd-cfg-row sd-cfg-head"><span>阶段</span><span>模型（留空跟随全局）</span><span>输出上限 tokens</span></div>
            <div v-for="r in cfgRows" :key="r.id" class="sd-cfg-row">
              <span class="sd-name">{{ r.name }}</span>
              <n-input v-model:value="r.model" size="small" :placeholder="llmCfg?.llm_model || '模型名'" />
              <n-input v-model:value="r.max_tokens" size="small" placeholder="例如 8192" />
            </div>
          </div>
        </section>

        <!-- 4. 阶段配图 -->
        <section class="sd-sec">
          <h4>阶段配图（图片生成）</h4>
          <div class="sd-grid2">
            <label class="sd-lb">图片模型名<n-input v-model:value="cfgImageModel" size="small" placeholder="网关里 type=image 的模型" /></label>
            <label class="sd-lb">尺寸<n-input v-model:value="cfgImageSize" size="small" placeholder="1024x1024" /></label>
          </div>
          <label class="sd-lb">图片接口地址（留空跟随文本模型网关）<n-input v-model:value="cfgImageBaseUrl" size="small" :placeholder="llmCfg?.llm_base_url || 'https://…/v1'" /></label>
          <div class="sd-act">
            <n-button size="small" :loading="imgProbeBusy" :disabled="cfgSaving || imgTestBusy" @click="doImageProbe">渠道自检（免费，先保存）</n-button>
            <n-button size="small" type="warning" secondary :loading="imgTestBusy" :disabled="cfgSaving || imgProbeBusy" @click="doImageTest">测试出 1 张（仅预览）</n-button>
          </div>
          <div v-if="imgProbeRes" class="sd-note" :style="{ color: imgProbeRes.ok ? 'var(--wb-ok)' : 'var(--wb-warn)' }">
            {{ imgProbeRes.ok ? '✓ 渠道可用：' : '自检提示：' }}{{ imgProbeRes.message || imgProbeRes.suggestion }}
            <div v-if="imgProbeRes.image_candidates.length" class="sd-cands">
              <span>点选填入：</span>
              <button v-for="m in imgProbeRes.image_candidates" :key="m" type="button" class="sd-chip" @click="cfgImageModel = m">{{ m }}</button>
            </div>
          </div>
          <div v-if="imgTestRes" class="sd-prev">
            <img :src="imgTestRes.data_url" alt="测试图预览" />
            <p class="sd-hint">{{ imgTestRes.message }}（模型：{{ imgTestRes.model }}）</p>
          </div>
          <div class="sd-grid2">
            <label class="sd-lb">默认 Seed（留空随机）<n-input v-model:value="cfgImageSeed" size="small" placeholder="例如 20261206；多候选按 +1 递增" /></label>
            <label class="sd-lb">默认风格后缀（拼到提示词末尾）<n-input v-model:value="cfgImageStyleSuffix" size="small" placeholder="如 cinematic lighting, film grain" /></label>
          </div>
        </section>

        <!-- 5. 云端增强与备用渠道 -->
        <section class="sd-sec">
          <h4>云端强模型质量升级与单价</h4>
          <label class="sd-chk"><input v-model="cfgCloudAllow" type="checkbox" /> 允许云端增强（总开关默认关；从关拨到开保存时会弹费用提示）</label>
          <div class="sd-grid2">
            <label class="sd-lb">切换模式
              <select v-model="cfgCloudMode" class="sd-sel">
                <option value="ask">询问后再切（默认）：弹卡片写原因与预计 token</option>
                <option value="auto">自动切换：硬触发且未夹带原著原文时自动重跑</option>
              </select>
            </label>
            <label class="sd-lb">云端强模型名（留空跟随当前模型）<n-input v-model:value="cfgCloudModel" size="small" :placeholder="llmCfg?.llm_model || '模型名'" /></label>
          </div>
          <div class="sd-grid2">
            <label class="sd-lb">云端接口地址（留空用当前 LLM 网关）<n-input v-model:value="cfgCloudBaseUrl" size="small" :placeholder="llmCfg?.llm_base_url || 'https://…/v1'" /></label>
            <label class="sd-lb">云端密钥（留空不改{{ llmCfg?.cloud_key_set ? '，当前已可用' : '' }}）<n-input v-model:value="cfgCloudApiKey" type="password" show-password-on="click" size="small" placeholder="留空沿用原密钥" /></label>
          </div>
          <div class="sd-grid2">
            <label class="sd-lb">云端输入单价（元 / 百万 tokens）<n-input v-model:value="cfgCloudPriceIn" size="small" placeholder="未填则不估算费用，如 2" /></label>
            <label class="sd-lb">云端输出单价（元 / 百万 tokens）<n-input v-model:value="cfgCloudPriceOut" size="small" placeholder="未填则不估算费用，如 8" /></label>
          </div>
          <div class="sd-hint">云端产出与本地过同一套门禁；覆盖前自动快照可一键回退。单价用于交付台「成本质量周报」估算云端花费。</div>

          <h4 style="margin-top: 14px">网关传输层故障备用渠道</h4>
          <label class="sd-chk"><input v-model="cfgFailover" type="checkbox" /> 主渠道超时 / 连接失败 / 5xx 时自动切备用渠道（4xx 不乱切）</label>
          <div class="sd-grid2">
            <label class="sd-lb">备用渠道接口地址<n-input v-model:value="cfgBackupBaseUrl" size="small" placeholder="https://backup…/v1" /></label>
            <label class="sd-lb">备用模型名<n-input v-model:value="cfgBackupModel" size="small" placeholder="备用渠道上的模型名" /></label>
          </div>
          <label class="sd-lb">备用渠道密钥（留空不改{{ llmCfg?.llm_backup_key_set ? '，当前已可用' : '' }}）<n-input v-model:value="cfgBackupApiKey" type="password" show-password-on="click" size="small" placeholder="留空沿用原密钥 / 主网关令牌" /></label>
        </section>

        <!-- 6. ComfyUI 模板与映射 -->
        <section class="sd-sec">
          <h4>ComfyUI 工作流模板与映射（文本/图片交付用）</h4>
          <p class="sd-hint">当前模板：{{ hasTemplate ? '已上传（项目根目录 模板.json）' : '未上传' }}。上传 API 格式 JSON（Save (API Format)）后导出会渲染对应工作流。</p>
          <div class="sd-act">
            <label class="sd-file-btn">
              {{ tplBusy ? '上传中…' : '上传 ComfyUI 模板 JSON' }}
              <input type="file" accept=".json,application/json" :disabled="tplBusy" @change="onTemplateFile" />
            </label>
          </div>
          <div v-if="tplNodes.length" class="sd-hint">节点：{{ tplNodes.slice(0, 16).join(', ') }}</div>
          <label class="sd-lb" style="margin-top: 8px">字段映射（JSON 对象：字段名 → 模板内路径，如 "prompt": "6.inputs.text"）</label>
          <textarea v-model="mappingText" class="sd-textarea" rows="5" spellcheck="false" />
          <div class="sd-act"><n-button size="small" :loading="mappingBusy" @click="saveMapping">保存字段映射</n-button></div>
        </section>
      </div>
      <template #footer>
        <div class="sd-foot">
          <n-button size="small" quaternary @click="emit('update:show', false)">关闭</n-button>
          <n-button size="small" type="primary" :loading="cfgSaving" @click="saveModelSettings()">保存模型与云端设置</n-button>
        </div>
      </template>
    </n-drawer-content>
  </n-drawer>
</template>

<style scoped>
.sd-wrap {
  /* 抽屉 teleport 到 body 后脱离工作台 .wb 作用域，--wb-* 会丢失；
     这里在自带 .drama-root 的根节点上把 --wb-* 显式映射到 --dr-*，避免深字压深底 */
  --wb-t1: var(--dr-text-1);
  --wb-t2: var(--dr-text-2);
  --wb-t3: var(--dr-text-3);
  --wb-line: var(--dr-line);
  --wb-line-2: var(--dr-line-2);
  --wb-accent: var(--dr-accent);
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 12.5px;
  color: var(--dr-text-1);
}
.sd-sec { border: 1px solid var(--wb-line, #dcdfe6); border-radius: 10px; padding: 12px 14px; background: var(--dr-surface-2, transparent); }
.sd-sec h4 { margin: 0 0 10px; font-size: 13px; font-weight: 600; color: var(--wb-t1, #1f2328); }
.sd-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px; }
.sd-grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-bottom: 8px; }
.sd-grid2.sd-nums { align-items: end; }
.sd-lb { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--wb-t2, #555); }
.sd-sel { border: 1px solid var(--wb-line, #dcdfe6); border-radius: 6px; background: var(--dr-surface, transparent); color: var(--wb-t1, #1f2328); padding: 5px 8px; font-size: 12px; }
.sd-sel option { background: var(--dr-surface, #ffffff); color: var(--dr-text-1, #1f2937); }
.sd-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 6px 0 10px; }
.sd-hint { font-size: 11.5px; color: var(--wb-t3, #888); line-height: 1.6; margin: 6px 0; }
.sd-act { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.sd-chk { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; margin: 6px 0; line-height: 1.5; cursor: pointer; }
.sd-rp-presets { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; }
.sd-rp-box { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.sd-err { color: var(--dr-bad-text, #c42b1c); font-size: 12px; }
.sd-warn { color: var(--dr-warn-text, #b76e00); font-size: 12px; }
.sd-tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.sd-tbl th, .sd-tbl td { border-bottom: 1px solid var(--wb-line-2, #eee); text-align: left; padding: 4px 6px; }
.sd-dim { color: var(--wb-t3, #888); }
.sd-cfg-tbl { display: flex; flex-direction: column; gap: 6px; }
.sd-cfg-row { display: grid; grid-template-columns: 110px 1fr 140px; gap: 8px; align-items: center; }
.sd-cfg-head { font-size: 11.5px; color: var(--wb-t3, #888); }
.sd-name { font-size: 12px; }
.sd-cands { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-top: 4px; }
.sd-chip { border: 1px solid var(--wb-line, #ddd); background: transparent; border-radius: 10px; padding: 1px 8px; font-size: 11px; cursor: pointer; color: var(--wb-t1, #333); }
.sd-prev img { max-width: 240px; border-radius: 8px; margin-top: 8px; }
.sd-file-btn { display: inline-flex; align-items: center; padding: 5px 12px; border: 1px solid var(--wb-accent, #4f6ef7); color: var(--wb-accent, #4f6ef7); border-radius: 6px; cursor: pointer; font-size: 12px; }
.sd-file-btn input { display: none; }
.sd-textarea { width: 100%; box-sizing: border-box; margin-top: 6px; border: 1px solid var(--wb-line, #ddd); border-radius: 8px; background: transparent; color: var(--wb-t1, #222); font-family: ui-monospace, Consolas, monospace; font-size: 12px; padding: 8px; }
.sd-foot { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 640px) { .sd-grid2, .sd-cfg-row { grid-template-columns: 1fr; } }
</style>
