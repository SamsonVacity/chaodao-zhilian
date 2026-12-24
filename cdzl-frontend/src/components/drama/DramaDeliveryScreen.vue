<script setup lang="ts">
/**
 * 文本图片交付台（三屏之一）：
 *  - 一键导出全季提示词包（含 MUSIC 文本与已绑定图片）并打 zip 下载
 *  - 打包下载全季已确认图片 zip
 *  - 导出前统一质检报告（门禁、未绑定图、MUSIC 缺类、首帧覆盖率、契约引用检查明细）
 *  - 成本质量周报与趋势
 */
import { computed, onMounted, ref, watch } from 'vue'
import { NButton, createDiscreteApi } from 'naive-ui'
import {
  dramaFileUrl,
  exportDramaEpisode,
  getDramaContractCheck,
  getDramaDeliveryReport,
  packDramaImagesZip,
  type DramaContractReport,
  type DramaDeliveryReport,
} from '@/api/drama'
import CostReportPanel from './CostReportPanel.vue'

const { message: msg } = createDiscreteApi(['message'])

const props = defineProps<{ pid: string; ep: string; refreshToken?: number }>()

const emit = defineEmits<{
  (e: 'go-images'): void
  (e: 'open-episode', ep: string): void
}>()

const report = ref<DramaDeliveryReport | null>(null)
const busy = ref(false)
const err = ref('')

const exportBusy = ref(false)
const packImgBusy = ref(false)
const lastExport = ref<{ text: string; zipRel?: string; warnings?: string[] } | null>(null)
const lastImgZip = ref<{ text: string; zipRel: string } | null>(null)

const openEpDetail = ref<string>('')
const contractDetail = ref<Record<string, DramaContractReport>>({})
const contractLoading = ref<Record<string, boolean>>({})

async function loadReport() {
  if (!props.pid || busy.value) return
  busy.value = true
  err.value = ''
  try {
    report.value = await getDramaDeliveryReport(props.pid)
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || '交付汇总加载失败'
  } finally {
    busy.value = false
  }
}

onMounted(loadReport)
watch(() => props.pid, () => { report.value = null; contractDetail.value = {}; void loadReport() })
watch(() => props.refreshToken, () => { void loadReport() })

async function exportAllZip() {
  if (exportBusy.value || !props.pid) return
  exportBusy.value = true
  try {
    const r = await exportDramaEpisode(props.pid, props.ep, { all_episodes: true, zip: true })
    const okEps = (r.results || []).filter((x: any) => x.ok).length
    const badEps = (r.results || []).filter((x: any) => !x.ok).map((x: any) => x.episode)
    const cb = (r.results || []).reduce((s: number, x: any) => s + (x.contract_blockers || 0), 0)
    const cw = (r.results || []).reduce((s: number, x: any) => s + (x.contract_warnings || 0), 0)
    lastExport.value = {
      text: `已导出 ${okEps}/${r.episodes} 集提示词包（含 music 配乐提示词字段与已绑图）` +
        `，契约检查合计 B:${cb} / W:${cw}；每集目录含 prompt-pack.json 与 contract-manifest.json` +
        (badEps.length ? `。失败集：${badEps.join('、')}` : '') +
        (r.results?.some((x: any) => x.note) ? '。部分集未渲染 ComfyUI 工作流：未上传模板时不影响提示词包 JSON 下载。' : ''),
      zipRel: r.zip_rel || undefined,
    }
    msg.success('全季提示词包导出完成')
    void loadReport()
  } catch (e: any) {
    msg.error('全季导出失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    exportBusy.value = false
  }
}

async function exportOneZip(ep: string) {
  if (exportBusy.value || !props.pid) return
  exportBusy.value = true
  try {
    const r = await exportDramaEpisode(props.pid, ep, { zip: true })
    lastExport.value = {
      text: `${ep} 已导出（图片 ${r.counts?.images || 0} / 视频提示词 ${r.counts?.videos || 0} / 配乐 ${r.counts?.music || 0}，已复制图片 ${(r.images_copied || []).length} 张）`,
      zipRel: r.zip_rel || undefined,
      warnings: r.contract_blockers ? [`契约检查有 ${r.contract_blockers} 个必须改项，建议先看下方质检报告`] : [],
    }
    msg.success(`${ep} 导出完成`)
    void loadReport()
  } catch (e: any) {
    msg.error('导出失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    exportBusy.value = false
  }
}

async function packAllImages() {
  if (packImgBusy.value || !props.pid) return
  packImgBusy.value = true
  try {
    const r = await packDramaImagesZip(props.pid, undefined, true)
    lastImgZip.value = { text: `已打包 ${r.count} 张已确认保存图片（含 images-manifest.json）`, zipRel: r.rel }
    msg.success('全季已确认图片打包完成')
  } catch (e: any) {
    msg.error('图片打包失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    packImgBusy.value = false
  }
}

async function toggleContract(ep: string) {
  if (openEpDetail.value === ep) {
    openEpDetail.value = ''
    return
  }
  openEpDetail.value = ep
  if (!contractDetail.value[ep]) {
    contractLoading.value = { ...contractLoading.value, [ep]: true }
    try {
      const d = await getDramaContractCheck(props.pid, ep)
      contractDetail.value = { ...contractDetail.value, [ep]: d }
    } catch (e: any) {
      msg.error('契约检查读取失败：' + (e?.message || e))
    } finally {
      contractLoading.value = { ...contractLoading.value, [ep]: false }
    }
  }
}

const exportedCount = computed(() => report.value?.totals.exported_episodes || 0)
</script>

<template>
  <div class="dl-screen">
    <div class="dl-hd">
      <div>
        <h3>文本图片交付台</h3>
        <p>只做文本与图片交付：提示词包（含 MUSIC 配乐提示词文本）、已确认图片与质检报告；不产出视频或音频。</p>
      </div>
      <n-button size="small" quaternary :loading="busy" @click="loadReport">刷新质检汇总</n-button>
    </div>

    <!-- 1. 导出与下载 -->
    <div class="dl-block">
      <div class="dl-b-hd"><b>一键导出与打包下载</b><span>已导出 {{ exportedCount }} 集 · 所有导出包均附机器可读契约 manifest 清单</span></div>
      <div class="dl-ops">
        <n-button size="small" type="primary" :loading="exportBusy" @click="exportAllZip">一键导出全季提示词包 + ZIP</n-button>
        <n-button size="small" type="primary" secondary :loading="packImgBusy" @click="packAllImages">打包下载全季已确认图片</n-button>
        <n-button size="small" secondary :loading="exportBusy" :disabled="!ep" @click="exportOneZip(ep)">仅导出当前集 {{ ep }} + ZIP</n-button>
        <n-button size="small" quaternary @click="emit('go-images')">去「图片交付」逐条出图/绑图 →</n-button>
      </div>
      <div v-if="lastExport" class="dl-res">
        <div>{{ lastExport.text }}</div>
        <div v-for="(w, i) in lastExport.warnings || []" :key="i" class="dl-warn">{{ w }}</div>
        <a v-if="lastExport.zipRel" :href="dramaFileUrl(pid, lastExport.zipRel)" download target="_blank" class="dl-dl">⬇ 点击下载提示词包 ZIP（{{ lastExport.zipRel }}）</a>
      </div>
      <div v-if="lastImgZip" class="dl-res">
        <div>{{ lastImgZip.text }}</div>
        <a :href="dramaFileUrl(pid, lastImgZip.zipRel)" download target="_blank" class="dl-dl">⬇ 点击下载全季图片 ZIP（{{ lastImgZip.zipRel }}）</a>
      </div>
    </div>

    <!-- 2. 导出前统一质检报告 -->
    <div class="dl-block">
      <div class="dl-b-hd"><b>导出前统一质检报告</b><span>点「契约明细」按需拉取该集跨条目引用检查结果（不改动门禁状态）</span></div>
      <div v-if="err" class="dl-err">{{ err }}</div>
      <div v-else-if="!report" class="dl-sub">正在生成各集质检汇总…</div>
      <div v-else class="dl-scroll">
        <table class="dl-tbl">
          <thead>
            <tr>
              <th>分集</th><th>必需门禁</th><th>图片绑定（未绑数）</th><th>MUSIC 缺类</th><th>首帧覆盖</th><th>契约 B/W</th><th>已导出</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="e in report.episodes" :key="e.ep">
              <tr>
                <td><a href="javascript:void(0)" class="dl-lnk" @click="emit('open-episode', e.ep)">{{ e.ep }}</a></td>
                <td :class="{ 'dl-bad': !e.all_required_passed }">{{ e.required_passed }}/{{ e.required_total }}</td>
                <td :title="e.unbound_keys.join('、')">
                  {{ e.unbound_count ? `缺 ${e.unbound_count}` : '已齐' }}
                  <span class="dl-dim">（存 {{ e.image_saved_count }}）</span>
                </td>
                <td :class="{ 'dl-warn-t': e.music_missing_kinds.length && e.music_count > 0 }">{{ e.music_missing_kinds.length ? e.music_missing_kinds.join('、') : (e.music_count ? '齐' : '未写') }}</td>
                <td>{{ e.shot_first_bound }}/{{ e.shot_first_total }}（{{ Math.round((e.first_frame_coverage || 0) * 100) }}%）</td>
                <td :class="{ 'dl-bad': e.contract_blockers > 0 }">{{ e.contract_blockers }} / {{ e.contract_warnings }}</td>
                <td>{{ e.exported ? '是' : '否' }}</td>
                <td>
                  <n-button size="tiny" quaternary type="primary" :loading="contractLoading[e.ep]" @click="toggleContract(e.ep)">
                    {{ openEpDetail === e.ep ? '收起' : '契约明细' }}
                  </n-button>
                  <n-button size="tiny" quaternary :disabled="exportBusy" @click="exportOneZip(e.ep)">导出</n-button>
                </td>
              </tr>
              <tr v-if="openEpDetail === e.ep" class="dl-detail-row">
                <td colspan="8">
                  <div v-if="contractDetail[e.ep]" class="dl-ct">
                    <p class="dl-sub">{{ contractDetail[e.ep].rules_note }}</p>
                    <div v-if="contractDetail[e.ep].blockers.length" class="dl-ct-sec">
                      <b class="dl-bad">必须改（{{ contractDetail[e.ep].blockers.length }}，影响导出使用）</b>
                      <div v-for="(b, i) in contractDetail[e.ep].blockers" :key="'b' + i" class="dl-ct-item">
                        <code>{{ b.code }}</code> <b>{{ b.item_id }}</b>：{{ b.message }} —— <span class="dl-sub">改法：{{ b.fix }}</span>
                      </div>
                    </div>
                    <div v-if="contractDetail[e.ep].warnings.length" class="dl-ct-sec">
                      <b class="dl-warn-t">提醒（{{ contractDetail[e.ep].warnings.length }}，不拦导出）</b>
                      <div v-for="(w, i) in contractDetail[e.ep].warnings.slice(0, 20)" :key="'w' + i" class="dl-ct-item">
                        <code>{{ w.code }}</code> <b>{{ w.item_id }}</b>：{{ w.message }}
                      </div>
                    </div>
                    <div v-if="!contractDetail[e.ep].blockers.length && !contractDetail[e.ep].warnings.length" class="dl-ok">引用完整性检查全部干净 ✓（4 份 manifest 已刷新到 .cdzl-contract/）</div>
                  </div>
                  <span v-else class="dl-sub">读取中…</span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 3. 成本质量周报 -->
    <CostReportPanel :pid="pid" />
  </div>
</template>

<style scoped>
.dl-screen { padding: 4px 0 20px; display: flex; flex-direction: column; gap: 14px; color: var(--wb-t1, #1f2328); }
.dl-hd { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.dl-hd h3 { margin: 0; font-size: 16px; }
.dl-hd p { margin: 4px 0 0; font-size: 12px; color: var(--wb-t3, #888); }
.dl-block { border: 1px solid var(--wb-line, #e5e7eb); border-radius: 12px; padding: 14px 16px; background: var(--dr-surface, #fff); }
.dl-b-hd { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; font-size: 13.5px; }
.dl-b-hd span { font-size: 11.5px; color: var(--wb-t3, #888); font-weight: 400; }
.dl-ops { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.dl-res { margin-top: 10px; padding: 8px 12px; border-radius: 8px; background: var(--dr-ok-bg, rgba(22, 128, 58, 0.07)); font-size: 12px; line-height: 1.7; }
.dl-dl { display: inline-block; margin-top: 4px; color: var(--wb-accent, #4f6ef7); font-weight: 600; text-decoration: none; }
.dl-warn { color: var(--wb-warn, #b76e00); font-size: 11.5px; }
.dl-err { color: #c42b1c; font-size: 12px; }
.dl-sub { font-size: 11.5px; color: var(--wb-t3, #888); margin: 4px 0; }
.dl-scroll { overflow-x: auto; }
.dl-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.dl-tbl th, .dl-tbl td { padding: 7px 8px; border-bottom: 1px solid var(--wb-line-2, #eee); text-align: left; white-space: nowrap; }
.dl-tbl th { color: var(--wb-t3, #888); font-weight: 500; font-size: 11.5px; }
.dl-lnk { color: var(--wb-accent, #4f6ef7); text-decoration: none; font-weight: 600; }
.dl-bad { color: #c42b1c; font-weight: 600; }
.dl-warn-t { color: var(--wb-warn, #b76e00); font-size: 11.5px; }
.dl-dim { font-size: 11px; color: var(--wb-t3, #888); }
.dl-detail-row td { white-space: normal !important; background: var(--dr-surface-2, rgba(0, 0, 0, 0.02)); }
.dl-ct-sec { margin: 6px 0; display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.dl-ct-item { line-height: 1.6; word-break: break-word; }
.dl-ct-item code { font-size: 10.5px; background: rgba(0, 0, 0, 0.08); padding: 1px 4px; border-radius: 4px; margin-right: 4px; }
.dl-ok { color: var(--wb-ok, #16803a); font-size: 12px; }
</style>
