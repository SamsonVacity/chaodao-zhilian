<script setup lang="ts">
/**
 * 文本图片交付台（三屏之一）：
 *  - 一键导出全季提示词包（含 MUSIC 文本）并打 zip 下载、打包全季已确认图片
 *  - 导出前统一质检报告（门禁、图片绑定与首帧、MUSIC 缺类、契约引用检查明细）
 *  - 成本质量周报（默认折叠，展开时才加载）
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
const costOpen = ref(false)

// 发布前人工合规自检（记忆在本浏览器按项目保存，软件不代替实际发布平台审核）
const COMPLIANCE_ITEMS = [
  { key: 'ai_label', title: '已做 AI 生成显式标识', desc: '成片画面已按《人工智能生成合成内容标识办法》加显著提示，发布文案/平台勾选也如实声明 AI 生成。' },
  { key: 'portrait_voice', title: '无未授权真人脸 / 真人声音', desc: '角色形象与配音音色均非未获授权的真人肖像、声音复刻；剧本与改编素材版权链清晰。' },
  { key: 'model_license', title: '已核对所用模型的商用许可证', desc: '若使用 MiniMax H3 等开放权重模型：确认符合社区许可证（如年营收门槛、署名要求）或已另取商业授权；云模型按服务条款使用。' },
  { key: 'lyrics_music', title: '台词、音乐与素材无侵权', desc: '全剧配乐与插曲提示词未指定模仿具体受保护歌曲旋律；台词、图片与参考素材来源合规。' },
] as const
const complianceChecks = ref<Record<string, boolean>>({})

function loadCompliance() {
  try {
    const raw = localStorage.getItem(`drama-compliance-${props.pid}`)
    complianceChecks.value = raw ? JSON.parse(raw) : {}
  } catch {
    complianceChecks.value = {}
  }
}
function toggleCompliance(key: string, ev: Event) {
  const checked = !!(ev.target as HTMLInputElement)?.checked
  const next = { ...complianceChecks.value, [key]: checked }
  complianceChecks.value = next
  try {
    localStorage.setItem(`drama-compliance-${props.pid}`, JSON.stringify(next))
  } catch { /* 隐私模式下忽略持久化失败 */ }
}
const complianceDone = computed(() => COMPLIANCE_ITEMS.filter((x) => complianceChecks.value[x.key]).length)
onMounted(loadCompliance)
watch(() => props.pid, loadCompliance)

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
watch(() => props.pid, () => { report.value = null; contractDetail.value = {}; openEpDetail.value = ''; void loadReport() })
watch(() => props.refreshToken, () => { void loadReport() })

async function exportAllZip() {
  if (exportBusy.value || !props.pid) return
  exportBusy.value = true
  try {
    const r = await exportDramaEpisode(props.pid, props.ep, { all_episodes: true, zip: true })
    const okEps = (r.results || []).filter((x: any) => x.ok).length
    const badEps = (r.results || []).filter((x: any) => !x.ok).map((x: any) => x.episode)
    const cb = (r.results || []).reduce((s: number, x: any) => s + (x.contract_blockers || 0), 0)
    lastExport.value = {
      text: `已导出 ${okEps}/${r.episodes} 集提示词包（含配乐提示词与已绑定图片、清单文件）` +
        (cb ? `；契约引用还有 ${cb} 个需改项` : '') +
        (badEps.length ? `。未成功导出的集：${badEps.join('、')}` : '') +
        (r.results?.some((x: any) => x.note) ? '。未上传 ComfyUI 模板时不渲染工作流，不影响提示词包下载。' : ''),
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
      text: `${ep} 已导出（图片提示词 ${r.counts?.images || 0} 条 · 视频提示词 ${r.counts?.videos || 0} 条 · 配乐 ${r.counts?.music || 0} 条 · 打包图片 ${(r.images_copied || []).length} 张）`,
      zipRel: r.zip_rel || undefined,
      warnings: r.contract_blockers ? [`该集契约引用还有 ${r.contract_blockers} 个需改项，建议点该行「明细」查看后再使用`] : [],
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
    lastImgZip.value = { text: `已打包 ${r.count} 张已确认保存的图片（附图片清单 images-manifest.json）`, zipRel: r.rel }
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

const passedEps = computed(() => (report.value?.episodes || []).filter((e) => e.all_required_passed).length)
const totalUnbound = computed(() => (report.value?.episodes || []).reduce((s, e) => s + (e.unbound_count || 0), 0))
const totalBlockers = computed(() => (report.value?.episodes || []).reduce((s, e) => s + (e.contract_blockers || 0), 0))
</script>

<template>
  <div class="dl-screen">
    <!-- 1. 概览指标 + 刷新 -->
    <div class="dl-topbar">
      <div class="dl-kpis">
        <div class="dl-kpi"><span>分集</span><b>{{ report?.totals.episodes ?? '—' }}</b></div>
        <div class="dl-kpi" :class="{ ok: report && passedEps === report.episodes.length }">
          <span>门禁全过</span><b>{{ report ? `${passedEps}/${report.episodes.length}` : '—' }}</b>
        </div>
        <div class="dl-kpi" :class="{ warn: totalUnbound > 0 }">
          <span>待绑图条目</span><b>{{ report ? totalUnbound : '—' }}</b>
        </div>
        <div class="dl-kpi" :class="{ bad: totalBlockers > 0 }">
          <span>契约需改</span><b>{{ report ? totalBlockers : '—' }}</b>
        </div>
        <div class="dl-kpi">
          <span>已导出</span><b>{{ report ? `${report.totals.exported_episodes}/${report.episodes.length}` : '—' }}</b>
        </div>
      </div>
      <n-button size="small" quaternary :loading="busy" @click="loadReport">刷新质检汇总</n-button>
    </div>

    <!-- 2. 导出与打包 -->
    <section class="dl-card">
      <div class="dl-card-hd">
        <b>导出与打包下载</b>
        <span>仅交付文本与图片（配乐为全剧共用曲库，每集包内附同一份），不含视频与音频文件；每集附引用清单</span>
      </div>
      <div class="dl-ops">
        <n-button size="small" type="primary" :loading="exportBusy" @click="exportAllZip">导出全季提示词包 ZIP</n-button>
        <n-button size="small" :loading="packImgBusy" @click="packAllImages">打包全季已确认图片</n-button>
        <n-button size="small" :loading="exportBusy" :disabled="!ep" @click="exportOneZip(ep)">导出当前集 {{ ep || '' }}</n-button>
        <n-button size="small" quaternary class="dl-go-img" @click="emit('go-images')">去「图片交付」补图 ›</n-button>
      </div>

      <div v-if="lastExport" class="dl-res">
        <div class="dl-res-main">
          <div class="dl-res-text">{{ lastExport.text }}</div>
          <div v-for="(w, i) in lastExport.warnings || []" :key="i" class="dl-warn">{{ w }}</div>
        </div>
        <a
          v-if="lastExport.zipRel"
          :href="dramaFileUrl(pid, lastExport.zipRel)"
          :title="lastExport.zipRel"
          download
          target="_blank"
          class="dl-dl-btn"
        >下载提示词包 ZIP</a>
      </div>
      <div v-if="lastImgZip" class="dl-res">
        <div class="dl-res-main"><div class="dl-res-text">{{ lastImgZip.text }}</div></div>
        <a :href="dramaFileUrl(pid, lastImgZip.zipRel)" :title="lastImgZip.zipRel" download target="_blank" class="dl-dl-btn">下载图片 ZIP</a>
      </div>
    </section>

    <!-- 3. 导出前质检表 -->
    <section class="dl-card">
      <div class="dl-card-hd">
        <b>导出前质检</b>
        <span>悬停查看缺漏明细；点「明细」按需拉取该集跨条目引用检查（不影响原门禁判定）</span>
      </div>
      <div v-if="err" class="dl-err">{{ err }}</div>
      <div v-else-if="!report" class="dl-loading">正在生成各集质检汇总…</div>
      <div v-else-if="!report.episodes.length" class="dl-loading">项目还没有分集</div>
      <div v-else class="dl-scroll">
        <table class="dl-tbl">
          <thead>
            <tr>
              <th class="c-ep">分集</th>
              <th class="c-gate">必需门禁</th>
              <th>图片与首帧</th>
              <th class="c-music" title="全剧统一曲库，所有分集共用">全剧配乐</th>
              <th class="c-ct">契约引用</th>
              <th class="c-op">操作</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="e in report.episodes" :key="e.ep">
              <tr>
                <td>
                  <a href="javascript:void(0)" class="dl-lnk" :title="`打开 ${e.ep} 流水线`" @click="emit('open-episode', e.ep)">{{ e.ep }}</a>
                </td>
                <td>
                  <span class="dl-pill" :class="e.all_required_passed ? 'ok' : 'warn'">
                    {{ e.required_passed }}/{{ e.required_total }}
                  </span>
                  <span class="dl-muted">{{ e.all_required_passed ? '全过' : '未全过' }}</span>
                </td>
                <td>
                  <div class="dl-cell-line">
                    <span class="dl-pill" :class="e.unbound_count ? 'bad' : 'ok'">{{ e.unbound_count ? `缺图 ${e.unbound_count}` : '图已齐' }}</span>
                    <span class="dl-muted">已存 {{ e.image_saved_count }} 张</span>
                  </div>
                  <div v-if="e.shot_first_total" class="dl-cell-sub" title="有绑定首帧的 SHOT 数 / SHOT 总数">
                    首帧 {{ e.shot_first_bound }}/{{ e.shot_first_total }}（{{ Math.round((e.first_frame_coverage || 0) * 100) }}%）
                  </div>
                </td>
                <td>
                  <span v-if="report?.totals?.project_music_ready" class="dl-pill ok" title="全剧共用一份《配乐方案.md》，每个分集导出包都附带这套曲库">共用 {{ report.totals.project_music_count }} 首</span>
                  <span v-else-if="e.music_count" class="dl-pill dim" title="尚未建立全剧配乐方案，当前附带本集旧《视频提示词.md》里的配乐">旧稿 {{ e.music_count }}</span>
                  <span v-else class="dl-pill dim" title="配乐可选：去工作台「音乐」页可生成全剧统一配乐方案">未建</span>
                </td>
                <td>
                  <span v-if="e.contract_blockers" class="dl-pill bad">需改 {{ e.contract_blockers }}</span>
                  <span v-else class="dl-pill ok">无阻断</span>
                  <span v-if="e.contract_warnings" class="dl-muted warn-t" :title="`${e.contract_warnings} 条提醒（不拦导出）`">+{{ e.contract_warnings }} 提醒</span>
                </td>
                <td class="dl-ops-cell">
                  <n-button size="tiny" secondary :loading="contractLoading[e.ep]" @click="toggleContract(e.ep)">
                    {{ openEpDetail === e.ep ? '收起' : '明细' }}
                  </n-button>
                  <n-button size="tiny" quaternary type="primary" :disabled="exportBusy" @click="exportOneZip(e.ep)">导出</n-button>
                </td>
              </tr>
              <tr v-if="openEpDetail === e.ep" class="dl-detail-row">
                <td colspan="6">
                  <div v-if="contractDetail[e.ep]" class="dl-ct">
                    <div class="dl-ct-note">{{ contractDetail[e.ep].rules_note }}</div>
                    <div v-if="contractDetail[e.ep].blockers.length" class="dl-ct-sec">
                      <b class="dl-bad">必须改（{{ contractDetail[e.ep].blockers.length }}）</b>
                      <div v-for="(b, i) in contractDetail[e.ep].blockers" :key="'b' + i" class="dl-ct-item">
                        <div class="dl-ct-line"><code>{{ b.code }}</code><b>{{ b.item_id }}</b><span>{{ b.message }}</span></div>
                        <div class="dl-ct-fix">改法：{{ b.fix }}</div>
                      </div>
                    </div>
                    <div v-if="contractDetail[e.ep].warnings.length" class="dl-ct-sec">
                      <b class="dl-warn-t">提醒（{{ contractDetail[e.ep].warnings.length }}，不拦导出）</b>
                      <div v-for="(w, i) in contractDetail[e.ep].warnings.slice(0, 20)" :key="'w' + i" class="dl-ct-item">
                        <div class="dl-ct-line"><code>{{ w.code }}</code><b>{{ w.item_id }}</b><span>{{ w.message }}</span></div>
                      </div>
                    </div>
                    <div v-if="!contractDetail[e.ep].blockers.length && !contractDetail[e.ep].warnings.length" class="dl-ok">
                      引用完整性检查全部干净，清单已刷新 ✓
                    </div>
                  </div>
                  <div v-else class="dl-loading">读取中…</div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 4. 发布合规人工自检 -->
    <section class="dl-card">
      <div class="dl-card-hd">
        <b>发布前合规自检（人工核对）</b>
        <span>
          已完成 {{ complianceDone }}/{{ COMPLIANCE_ITEMS.length }} 项
          <template v-if="complianceDone === COMPLIANCE_ITEMS.length"> · 可安心导出发布</template>
        </span>
      </div>
      <p class="dl-cp-note">
        门禁与契约检查只保证剧本文档格式与一致性，代替不了法规与版权核查。发布到国内平台或接商单前，请逐条对照实际成片勾选（勾选记录按项目保存在本浏览器）。
      </p>
      <div class="dl-cp-list">
        <label v-for="item in COMPLIANCE_ITEMS" :key="item.key" class="dl-cp-item" :class="{ done: complianceChecks[item.key] }">
          <input type="checkbox" :checked="!!complianceChecks[item.key]" @change="toggleCompliance(item.key, $event)" />
          <div>
            <b>{{ item.title }}</b>
            <p>{{ item.desc }}</p>
          </div>
        </label>
      </div>
    </section>

    <!-- 5. 成本质量周报：默认收起，展开才加载 -->
    <section class="dl-card dl-cost-card">
      <button type="button" class="dl-cost-hd" @click="costOpen = !costOpen">
        <span class="dl-cost-title"><b>成本与质量周报</b><span class="dl-cost-sub">一次通过率、人工干预、截断率、token 与云端费用趋势</span></span>
        <span class="dl-cost-arrow">{{ costOpen ? '收起 ▲' : '展开 ▼' }}</span>
      </button>
      <div v-if="costOpen" class="dl-cost-body">
        <CostReportPanel :pid="pid" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.dl-screen { display: flex; flex-direction: column; gap: 12px; color: var(--wb-t1); max-width: 1400px; margin: 0 auto; }

.dl-topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.dl-kpis { display: flex; gap: 8px; flex-wrap: wrap; flex: 1; }
.dl-kpi {
  display: flex; align-items: baseline; gap: 7px;
  padding: 6px 12px; border-radius: 8px;
  background: var(--dr-surface); border: 1px solid var(--wb-line);
}
.dl-kpi span { font-size: 11.5px; color: var(--wb-t2); }
.dl-kpi b { font-size: 15px; font-weight: 650; font-variant-numeric: tabular-nums; color: var(--wb-t1); }
.dl-kpi.ok b { color: var(--dr-ok-text); }
.dl-kpi.warn b { color: var(--dr-warn-text); }
.dl-kpi.bad b { color: var(--dr-bad-text); }

.dl-card {
  border: 1px solid var(--wb-line);
  border-radius: 12px;
  background: var(--dr-surface);
  padding: 16px;
}
.dl-card-hd { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 11px; }
.dl-card-hd b { font-size: 13.5px; color: var(--wb-t1); font-weight: 600; }
.dl-card-hd > span { font-size: 11.5px; color: var(--wb-t3); }

.dl-ops { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.dl-go-img { margin-left: auto; }

.dl-res {
  margin-top: 10px; padding: 8px 12px; border-radius: 8px;
  background: var(--dr-ok-bg); border: 1px solid var(--dr-ok-bd);
  font-size: 12px; line-height: 1.6;
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
}
.dl-res-main { flex: 1; min-width: 220px; }
.dl-res-text { color: var(--dr-ok-text); }
.dl-warn { color: var(--dr-warn-text); font-size: 11.5px; margin-top: 2px; }
.dl-dl-btn {
  flex: none; display: inline-flex; align-items: center;
  padding: 4px 12px; border-radius: 8px; font-size: 12px; font-weight: 500;
  background: var(--dr-surface); color: var(--wb-accent); border: 1px solid var(--dr-sel-bd);
  text-decoration: none;
}
.dl-dl-btn:hover { opacity: 0.9; }

.dl-err { color: var(--dr-bad-text); font-size: 12px; }
.dl-loading { padding: 20px 0; text-align: center; font-size: 12px; color: var(--wb-t3); }
.dl-scroll { overflow-x: auto; border: 1px solid var(--wb-line-2); border-radius: 8px; }
.dl-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.dl-tbl th, .dl-tbl td { padding: 8px 12px; border-bottom: 1px solid var(--wb-line-2); text-align: left; }
.dl-tbl tbody tr:last-child td { border-bottom: none; }
.dl-tbl tbody tr:not(.dl-detail-row):hover td { background: var(--dr-surface-2); }
.dl-tbl th { color: var(--wb-t2); font-weight: 500; font-size: 11.5px; background: var(--dr-surface-2); white-space: nowrap; }
.c-ep { width: 86px; } .c-gate { width: 140px; } .c-music { width: 120px; } .c-ct { width: 170px; } .c-op { width: 130px; }
.dl-tbl td { font-variant-numeric: tabular-nums; }
.dl-ops-cell { white-space: nowrap; }
.dl-ops-cell .n-button + .n-button { margin-left: 6px; }
.dl-cell-line { display: flex; align-items: center; gap: 7px; white-space: nowrap; }
.dl-cell-sub { font-size: 10.5px; color: var(--wb-t3); margin-top: 3px; }
.dl-muted { font-size: 11px; color: var(--wb-t3); margin-left: 5px; white-space: nowrap; }
.warn-t { color: var(--dr-warn-text); }

.dl-pill { display: inline-block; font-size: 11px; padding: 1px 7px; border-radius: 6px; font-weight: 500; white-space: nowrap; }
.dl-pill.ok { color: var(--wb-t2); background: var(--wb-line-2); }
.dl-pill.warn { color: var(--dr-warn-text); background: var(--dr-warn-bg); }
.dl-pill.bad { color: var(--dr-bad-text); background: var(--dr-bad-bg); }
.dl-pill.dim { color: var(--wb-t3); background: var(--wb-line-2); }

.dl-lnk { color: var(--wb-accent); text-decoration: none; font-weight: 600; font-size: 12.5px; }
.dl-bad { color: var(--dr-bad-text); font-size: 12px; }
.dl-warn-t { color: var(--dr-warn-text); font-size: 12px; }
.dl-ok { color: var(--dr-ok-text); font-size: 12px; }

.dl-detail-row td { background: var(--dr-surface-2) !important; padding: 10px 12px; }
.dl-ct { display: flex; flex-direction: column; gap: 8px; }
.dl-ct-note { font-size: 11px; color: var(--wb-t3); }
.dl-ct-sec { display: flex; flex-direction: column; gap: 5px; max-height: 280px; overflow-y: auto; }
.dl-ct-sec > b { margin-bottom: 2px; }
.dl-ct-item { background: var(--dr-surface); border: 1px solid var(--wb-line-2); border-radius: 7px; padding: 6px 10px; }
.dl-ct-line { display: flex; align-items: baseline; gap: 7px; flex-wrap: wrap; font-size: 12px; line-height: 1.5; color: var(--wb-t1); }
.dl-ct-line code { font-size: 10.5px; padding: 1px 5px; border-radius: 4px; background: var(--wb-line-2); color: var(--wb-t2); }
.dl-ct-fix { font-size: 11px; color: var(--wb-t3); margin-top: 3px; line-height: 1.5; }

.dl-cp-note { margin: 0 0 10px; font-size: 12px; color: var(--wb-t3); line-height: 1.6; }
.dl-cp-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 10px; }
.dl-cp-item { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 1px solid var(--wb-line-2); border-radius: 8px; background: var(--dr-surface-2); cursor: pointer; }
.dl-cp-item.done { border-color: var(--dr-sel-bd); background: var(--dr-surface); }
.dl-cp-item input { margin-top: 3px; flex: none; }
.dl-cp-item b { font-size: 12.5px; color: var(--wb-t1); font-weight: 600; }
.dl-cp-item p { margin: 4px 0 0; font-size: 11.5px; color: var(--wb-t3); line-height: 1.55; }
.dl-cost-card { padding: 0; overflow: hidden; }
.dl-cost-hd {
  width: 100%; border: none; background: transparent; color: inherit; cursor: pointer;
  padding: 11px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: left;
}
.dl-cost-hd:hover { background: var(--dr-surface-2); }
.dl-cost-title { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.dl-cost-title b { font-size: 13px; color: var(--wb-t1); font-weight: 600; }
.dl-cost-sub { font-size: 11.5px; color: var(--wb-t3); }
.dl-cost-arrow { font-size: 11.5px; color: var(--wb-t3); flex: none; }
.dl-cost-body { padding: 0 16px 14px; border-top: 1px solid var(--wb-line-2); }
</style>
