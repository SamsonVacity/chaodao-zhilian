<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">沙盒对话</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🎭 沙盒对话实验室</h2>

        <div class="sandbox-panels">
          <!-- 左侧：角色选择 + 锚点 -->
          <div class="left-panel">
            <h3>角色心理锚点</h3>
            <el-select v-model="selectedCharId" placeholder="选择角色" @change="loadAnchor" style="width:100%">
              <el-option v-for="c in characters" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
            <div v-if="anchor" class="anchor-card">
              <div v-if="anchor.verbal_tics?.length" class="anchor-row"><strong>口头禅：</strong>{{ anchor.verbal_tics.join('、') }}</div>
              <div v-if="anchor.catchphrases?.length" class="anchor-row"><strong>经典台词：</strong>{{ anchor.catchphrases.join('、') }}</div>
              <div v-if="anchor.speech_patterns?.length" class="anchor-row"><strong>说话模式：</strong>{{ anchor.speech_patterns.join('、') }}</div>
              <div v-if="anchor.psychological_state" class="anchor-row"><strong>心理状态：</strong>{{ anchor.psychological_state }}</div>
            </div>
            <div v-else-if="selectedCharId" class="empty-area">暂无锚点数据</div>
          </div>

          <!-- 右侧：对话生成 -->
          <div class="right-panel">
            <h3>AI 对话生成</h3>
            <el-form label-position="top">
              <el-form-item label="对话者">
                <el-select v-model="genForm.interlocutor_id" placeholder="选择对话对象" style="width:100%">
                  <el-option v-for="c in characters" :key="c.id" :label="c.name" :value="c.id" />
                </el-select>
              </el-form-item>
              <el-form-item label="场景"><el-input v-model="genForm.scene" placeholder="场景描述" /></el-form-item>
              <el-form-item label="语气"><el-select v-model="genForm.tone"><el-option v-for="t in tones" :key="t" :label="t" :value="t" /></el-select></el-form-item>
              <el-form-item label="上下文"><el-input v-model="genForm.context" type="textarea" :rows="2" /></el-form-item>
              <el-button type="primary" @click="generateDialogue" :loading="generating" style="width:100%">✨ 生成对话</el-button>
            </el-form>

            <div v-if="generatedDialogue" class="generated-box">
              <div class="dialogue-speaker">{{ generatedDialogue.speaker }}：</div>
              <div class="dialogue-text">{{ generatedDialogue }}</div>
            </div>
          </div>
        </div>

        <!-- 对话白名单 -->
        <div class="dialogue-list-section">
          <h3>📋 对话白名单</h3>
          <div class="toolbar">
            <el-input-number v-model="filterChapter" :min="0" placeholder="章节号" size="small" />
            <el-button size="small" @click="loadWhitelist">筛选</el-button>
          </div>
          <div v-if="dialogues.length === 0" class="empty-area">暂无对话记录</div>
          <div v-for="d in dialogues" :key="d.id" class="dialogue-row">
            <span class="dlg-chapter">#{{ d.chapter_number }}</span>
            <strong>{{ d.speaker }}：</strong>
            <span>{{ d.text }}</span>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loading } from '@element-plus/icons-vue'
import { sandboxApi, type DialogueEntry, type CharacterAnchor } from '@/api/plot/sandbox'
import { bibleCharacterApi } from '@/api/plot-bible'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const characters = ref<any[]>([])
const selectedCharId = ref('')
const anchor = ref<CharacterAnchor | null>(null)
const dialogues = ref<DialogueEntry[]>([])
const filterChapter = ref(0)
const generating = ref(false)
const generatedDialogue = ref('')
const tones = ['友好', '紧张', '浪漫', '敌对', '幽默', '严肃', '悲伤']
const genForm = ref({ interlocutor_id: '', scene: '', tone: '友好', context: '' })

async function load() {
  try {
    const [novel, chars] = await Promise.all([
      novelApi.get(novelId), bibleCharacterApi.listByNovel(novelId)
    ])
    novelTitle.value = novel.title
    characters.value = chars
    await loadWhitelist()
  } catch (e: any) { ElMessage.error(e.message || '加载失败') }
}

async function loadAnchor() {
  if (!selectedCharId.value) { anchor.value = null; return }
  try { anchor.value = await sandboxApi.getCharacterAnchor(novelId, selectedCharId.value) }
  catch { anchor.value = null }
}

async function loadWhitelist() {
  try {
    const params: any = {}
    if (filterChapter.value > 0) params.chapter_number = filterChapter.value
    dialogues.value = await sandboxApi.getDialogueWhitelist(novelId, params)
  } catch {}
}

async function generateDialogue() {
  generating.value = true
  try {
    const res = await sandboxApi.generateDialogue(novelId, {
      character_id: selectedCharId.value,
      ...genForm.value,
    })
    generatedDialogue.value = res.dialogue
  } catch (e: any) { ElMessage.error(e.message || '生成失败') }
  finally { generating.value = false }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.sandbox-panels { display: flex; gap: 24px; margin-bottom: 32px; }
.left-panel { flex: 0 0 280px; }
.right-panel { flex: 1; }
.anchor-card { margin-top: 12px; padding: 12px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.anchor-row { margin-bottom: 6px; font-size: 13px; }
.generated-box { margin-top: 16px; padding: 16px; background: rgba(167,139,250,0.08); border-radius: 8px; }
.dialogue-speaker { font-weight: 700; margin-bottom: 4px; color: #a78bfa; }
.dialogue-text { font-size: 15px; line-height: 1.7; }
.dialogue-list-section { margin-top: 20px; }
.dialogue-row { padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.04); font-size: 13px; }
.dlg-chapter { color: #666; margin-right: 8px; }
</style>
