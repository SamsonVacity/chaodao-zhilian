<template>
  <div class="bible-panel">
    <!-- Header -->
    <header class="pp-panel-header">
      <div class="pp-panel-header-main">
        <div class="bible-title-row">
          <div class="wb-icon-badge" style="background:#4f46e5">
            <n-icon size="14"><DocumentTextOutline /></n-icon>
          </div>
          <span class="pp-panel-title">作品设定</span>
          <n-tag size="small" round :bordered="false" class="bible-badge">Story Bible</n-tag>
        </div>
        <div class="bible-header-stats">
          <span class="status-chip" :class="premiseOk ? 'ok' : 'muted'">梗概 {{ premiseOk ? '✓ 已填' : '待填' }}</span>
          <span class="status-chip" :class="styleOk ? 'ok' : 'muted'">文风 {{ styleOk ? '✓ 已填' : '待填' }}</span>
        </div>
      </div>
      <div class="pp-panel-actions">
        <n-button size="small" secondary :loading="generating" @click="generateBible">✦ AI 生成</n-button>
        <n-button size="small" type="primary" :loading="saving" @click="save">保存</n-button>
      </div>
    </header>

    <!-- Body -->
    <div class="pp-panel-content bible-body">
      <!-- 梗概锁定 -->
      <div class="pp-section">
        <div class="pp-section-header">
          <div class="wb-icon-badge" style="background:#7c3aed">
            <n-icon size="14"><BookmarkOutline /></n-icon>
          </div>
          <span class="pp-section-label">梗概锁定</span>
          <n-button size="tiny" secondary :loading="generatingKnowledge" @click="generatePremiseKnowledge" style="margin-left:auto">✦ AI 生成</n-button>
        </div>
        <div class="pp-section-body">
          <n-input
            v-model:value="premiseLock" type="textarea"
            :autosize="{ minRows: 6, maxRows: 20 }"
            placeholder="主线、不可违背设定、结局走向（防百万字跑篇）…"
            show-count :maxlength="24000" class="bible-textarea"
          />
        </div>
      </div>

      <!-- 文风预设 -->
      <div class="pp-section">
        <div class="pp-section-header">
          <div class="wb-icon-badge" style="background:#0ea5e9">
            <n-icon size="14"><ColorPaletteOutline /></n-icon>
          </div>
          <span class="pp-section-label">文风预设</span>
          <n-tag size="tiny" :bordered="false" type="info" style="margin-left:8px">{{ stylePresetLabel }}</n-tag>
          <n-button size="tiny" secondary @click="showStylePicker = !showStylePicker" style="margin-left:auto">选择预设</n-button>
        </div>
        <div v-if="showStylePicker" class="pp-section-body">
          <div class="style-preset-grid">
            <div
              v-for="preset in MARKET_STYLE_PRESETS" :key="preset.value"
              class="style-preset-card" :class="{ active: selectedStylePreset === preset.value }"
              @click="selectPreset(preset.value)"
            >
              <span class="preset-icon">{{ preset.icon }}</span>
              <span class="preset-label">{{ preset.label }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Footer -->
    <footer class="pp-panel-footer">
      <span class="pp-panel-footer-note">
        {{ premiseOk && styleOk ? '创作契约已就绪' : '梗概或文风公约待完善' }}
      </span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { DocumentTextOutline, BookmarkOutline, ColorPaletteOutline } from '@vicons/ionicons5'
import { bibleApi } from '@/api/plot-bible-unified'
import { knowledgeApi } from '@/api/plot-knowledge'
import { novelApi } from '@/api/plot-novel'
import { MARKET_STYLE_PRESETS, matchPresetValue } from '@/constants/market-style-presets'
import { formatApiError } from '@/utils/plot-api-error'

const props = defineProps<{ slug: string }>()
const message = useMessage()

const state = ref({
  characters: [] as any[],
  locations: [] as any[],
  style_notes: '',
})
const premiseLock = ref('')
const saving = ref(false)
const generating = ref(false)
const generatingKnowledge = ref(false)
const showStylePicker = ref(false)
const selectedStylePreset = ref('')

const stylePresetLabel = computed(() => {
  const p = MARKET_STYLE_PRESETS.find(x => x.value === selectedStylePreset.value)
  return p?.label || (state.value.style_notes?.trim() ? '自定义' : '未设置')
})

const premiseOk = computed(() => premiseLock.value.trim().length >= 20)
const styleOk = computed(() => state.value.style_notes?.trim().length >= 20 || !!selectedStylePreset.value)

const selectPreset = (value: string) => {
  selectedStylePreset.value = value
  const p = MARKET_STYLE_PRESETS.find(x => x.value === value)
  if (p) state.value.style_notes = p.body
  showStylePicker.value = false
}

const load = async () => {
  try {
    const [bible, novelRow, knowledgeRow] = await Promise.all([
      bibleApi.getBible(props.slug).catch(() => ({ id: '', novel_id: props.slug, characters: [], locations: [], world_settings: [], timeline_notes: [], style_notes: [] })),
      novelApi.get(props.slug).catch(() => null),
      knowledgeApi.getKnowledge(props.slug).catch(() => ({ version: 0, premise_lock: '', facts: [] })),
    ])

    state.value = {
      characters: bible.characters || [],
      locations: bible.locations || [],
      style_notes: (bible.style_notes || []).map((s: any) => s.content || '').join('\n\n') || '',
    }

    if (novelRow) {
      ;(state.value as any).novel = novelRow
    }

    premiseLock.value = typeof (knowledgeRow as any).premise_lock === 'string' ? (knowledgeRow as any).premise_lock : ''

    const matched = matchPresetValue(state.value.style_notes)
    if (matched) selectedStylePreset.value = matched
    else if (!state.value.style_notes?.trim()) {
      selectedStylePreset.value = MARKET_STYLE_PRESETS[0]?.value || 'xianxia_hot'
      const p = MARKET_STYLE_PRESETS.find(x => x.value === selectedStylePreset.value)
      if (p) state.value.style_notes = p.body
    }
  } catch { }
}

const save = async () => {
  saving.value = true
  try {
    const styleNotes = selectedStylePreset.value
      ? MARKET_STYLE_PRESETS.find(x => x.value === selectedStylePreset.value)?.body || state.value.style_notes
      : state.value.style_notes

    await bibleApi.updateBible(props.slug, {
      characters: state.value.characters,
      locations: state.value.locations,
      style_notes: styleNotes ? [{ id: 'style-1', category: 'general', content: styleNotes }] : [],
    })

    const k = await knowledgeApi.getKnowledge(props.slug)
    await knowledgeApi.updateKnowledge(props.slug, {
      ...k,
      premise_lock: premiseLock.value.trim(),
    })

    message.success('设定与梗概锁定已保存')
  } catch (e: any) { message.error(formatApiError(e, '保存失败')) }
  finally { saving.value = false }
}

const generateBible = async () => {
  generating.value = true
  try {
    const res = await bibleApi.generateBible(props.slug)
    message.success(res.message || 'Bible 生成成功')
    await load()
  } catch (e: any) { message.error(formatApiError(e, 'AI 生成失败'))
  } finally { generating.value = false }
}

const generatePremiseKnowledge = async () => {
  generatingKnowledge.value = true
  try {
    const res = await knowledgeApi.generateKnowledge(props.slug)
    message.success(res.message || '梗概已生成')
    await load()
  } catch (e: any) { message.error(formatApiError(e, 'AI 生成失败'))
  } finally { generatingKnowledge.value = false }
}

watch(() => props.slug, () => { if (props.slug) load() }, { immediate: true })
</script>

<style scoped>
.bible-panel { height: 100%; display: flex; flex-direction: column; overflow: hidden; }
.pp-panel-header {
  flex-shrink: 0; display: flex; justify-content: space-between; align-items: flex-start;
  padding: 12px 14px; border-bottom: 1px solid rgba(148,163,184,0.08);
  background: rgba(15,23,42,0.3); gap: 8px;
}
.pp-panel-header-main { min-width: 0; }
.bible-title-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.bible-badge {
  font-size: 11px; font-weight: 600; letter-spacing: 0.06em;
  background: rgba(79,70,229,0.15) !important; color: #818cf8 !important;
}
.bible-header-stats { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
.pp-panel-title { font-size: 14px; font-weight: 600; color: #e2e8f0; }
.pp-panel-actions { display: flex; gap: 6px; flex-shrink: 0; }
.pp-panel-content { flex: 1; overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.pp-panel-footer {
  flex-shrink: 0; padding: 8px 14px; border-top: 1px solid rgba(148,163,184,0.08);
  background: rgba(15,23,42,0.3); display: flex; justify-content: space-between; align-items: center;
}
.pp-panel-footer-note { font-size: 11px; color: #64748b; }
.wb-icon-badge {
  width: 26px; height: 26px; border-radius: 6px; display: flex;
  align-items: center; justify-content: center; color: #fff;
}
.pp-section {
  border: 1px solid rgba(148,163,184,0.08); border-radius: 8px;
  background: rgba(15,23,42,0.2); overflow: hidden;
}
.pp-section-header {
  display: flex; align-items: center; gap: 8px; padding: 10px 12px;
  border-bottom: 1px solid rgba(148,163,184,0.06); background: rgba(15,23,42,0.15);
}
.pp-section-label { font-size: 13px; font-weight: 600; color: #cbd5e1; }
.pp-section-body { padding: 10px 12px; }
.bible-textarea :deep(textarea) { line-height: 1.6; background: rgba(15,23,42,0.5); color: #cbd5e1; }
.status-chip {
  font-size: 10px; padding: 2px 8px; border-radius: 999px;
  border: 1px solid rgba(148,163,184,0.12); background: rgba(148,163,184,0.06);
  color: #64748b;
}
.status-chip.ok { color: #34d399; border-color: rgba(52,211,153,0.2); background: rgba(52,211,153,0.08); }

.style-preset-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.style-preset-card {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  padding: 8px 4px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.1);
  background: rgba(15,23,42,0.3); cursor: pointer; transition: all 0.15s;
}
.style-preset-card:hover { background: rgba(59,130,246,0.1); border-color: rgba(59,130,246,0.3); }
.style-preset-card.active { background: rgba(59,130,246,0.15); border-color: rgba(59,130,246,0.4); }
.preset-icon { font-size: 18px; }
.preset-label { font-size: 10px; color: #94a3b8; text-align: center; }
</style>
