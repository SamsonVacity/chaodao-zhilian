<template>
  <div class="unified-workspace" :class="`mode-${currentMode}`">
    <!-- 顶部工具栏 -->
    <header class="workspace-header">
      <div class="header-left">
        <div class="mode-switcher">
          <button v-for="m in modes" :key="m.key"
            :class="{ active: currentMode === m.key }"
            @click="currentMode = m.key">
            {{ m.icon }} {{ m.label }}
          </button>
        </div>
        <el-divider direction="vertical" />
        <h3 class="project-title">{{ project?.title || '选择或创建项目' }}</h3>
      </div>
      <div class="header-right">
        <el-button v-if="!projectId" @click="showQuickStart = true" type="primary">
          🚀 快速创建
        </el-button>
        <template v-else>
          <el-button @click="triggerSave" :loading="saving" size="small">💾 保存</el-button>
          <el-button @click="triggerAnalyze" :loading="analyzing" size="small">🔍 分析</el-button>
        </template>
      </div>
    </header>

    <!-- 三栏主体 -->
    <div class="workspace-body" v-if="projectId">
      <!-- 左栏 -->
      <aside class="left-panel" :class="{ collapsed: leftCollapsed }">
        <div class="panel-toggle" @click="leftCollapsed = !leftCollapsed">
          {{ leftCollapsed ? '▶' : '◀' }}
        </div>
        <div v-show="!leftCollapsed" class="panel-content">
          <div class="panel-section">
            <h4>📖 大纲</h4>
            <div v-for="(item, i) in outlineItems" :key="i"
              class="outline-node" :class="{ active: activeChapter === i + 1 }"
              @click="jumpToChapter(i + 1)">
              <span class="node-dot" :class="getNodeStatus(i + 1)"></span>
              <div>
                <div class="node-title">第{{ i + 1 }}章 · {{ item.title }}</div>
                <div class="node-summary">{{ item.summary }}</div>
              </div>
            </div>
          </div>
          <div class="panel-section">
            <h4>👤 角色 ({{ characters.length }})</h4>
            <div v-for="char in characters" :key="char.id"
              class="character-chip" @click="showCharDetail(char)">
              <span class="char-avatar">{{ char.name[0] }}</span>
              <span>{{ char.name }}</span>
              <span class="char-role">{{ char.role }}</span>
            </div>
          </div>
        </div>
      </aside>

      <!-- 中栏：编辑器 -->
      <main class="editor-panel">
        <div class="chapter-selector">
          <el-select v-model="activeChapter" placeholder="选择章节" @change="loadChapter">
            <el-option v-for="ch in chapters" :key="ch.id"
              :label="'第' + ch.orderIndex + '章 · ' + ch.title"
              :value="ch.orderIndex" />
          </el-select>
          <span class="word-count">{{ wordCount }} 字</span>
        </div>
        <template v-if="currentMode === 'write'">
          <textarea ref="editorRef" class="content-editor"
            v-model="currentContent" placeholder="开始创作..."
            @mouseup="onTextSelect"
            @input="onContentChange"
          ></textarea>
          <InlineAiMenu v-if="selectedText"
            :selected-text="selectedText" :position="menuPosition"
            @action="handleAiAction" @close="selectedText = ''" />
        </template>
        <template v-else-if="currentMode === 'review'">
          <div class="review-panel">
            <div class="review-original">
              <h4>📄 原文</h4>
              <div class="review-content">{{ currentContent }}</div>
            </div>
            <div class="review-ai">
              <h4>🤖 AI 建议</h4>
              <div class="review-content" v-if="aiSuggestion">{{ aiSuggestion }}</div>
              <div v-else class="review-empty">选中文字后点击 AI 助手获取修改建议</div>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="brainstorm-panel">
            <div class="brainstorm-grid">
              <div class="brainstorm-card" v-for="item in brainstormItems" :key="item.id">
                <div class="card-type">{{ item.type }}</div>
                <div class="card-content">{{ item.content }}</div>
              </div>
            </div>
            <el-button @click="generateIdeas" :loading="brainstorming">
              💡 生成灵感碎片
            </el-button>
          </div>
        </template>
      </main>

      <!-- 右栏 -->
      <aside class="right-panel" :class="{ collapsed: rightCollapsed }">
        <div class="panel-toggle" @click="rightCollapsed = !rightCollapsed">
          {{ rightCollapsed ? '◀' : '▶' }}
        </div>
        <div v-show="!rightCollapsed" class="panel-content">
          <el-tabs>
            <el-tab-pane label="AI 助手">
              <div class="ai-chat-area">
                <div class="quick-tasks">
                  <el-button size="small" @click="aiTask('expand')">📝 扩写</el-button>
                  <el-button size="small" @click="aiTask('polish')">✨ 润色</el-button>
                  <el-button size="small" @click="aiTask('continue')">▶ 续写</el-button>
                </div>
                <el-input v-model="aiPrompt" type="textarea" rows="3"
                  placeholder="输入指令，AI 自动带入当前章节上下文..."
                  @keyup.enter.ctrl="sendAiPrompt" />
                <el-button type="primary" size="small" @click="sendAiPrompt"
                  :loading="aiLoading" style="margin-top:8px;width:100%">
                  发送
                </el-button>
                <div v-if="aiResponse" class="ai-response">
                  <div class="ai-response-text">{{ aiResponse }}</div>
                  <div class="ai-response-actions">
                    <el-button size="small" @click="insertAiToEditor">📥 插入光标</el-button>
                    <el-button size="small" @click="appendAiToChapter">➕ 追加章末</el-button>
                  </div>
                </div>
              </div>
            </el-tab-pane>
            <el-tab-pane label="AI 洞察">
              <AiInsightCard :issues="issues" @issue-click="jumpToChapter" />
            </el-tab-pane>
          </el-tabs>
        </div>
      </aside>
    </div>

    <!-- 空状态 -->
    <div class="workspace-empty" v-else>
      <div class="empty-icon">📖</div>
      <h2>开始你的创作之旅</h2>
      <p>输入一个想法，AI 帮你自动搭建项目骨架</p>
      <el-button type="primary" size="large" @click="showQuickStart = true">
        🚀 快速创建项目
      </el-button>
    </div>

    <QuickStartDialog v-model="showQuickStart" @created="onProjectCreated" />
    <CharDetailDrawer v-model="showChar" :character="selectedChar" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router';
import { useCloudweaveStore } from '@/stores/cloudweave';
import { ElMessage } from 'element-plus';
import InlineAiMenu from '@/components/InlineAiMenu.vue';
import AiInsightCard from '@/components/AiInsightCard.vue';
import QuickStartDialog from '@/components/QuickStartDialog.vue';
import CharDetailDrawer from '@/components/CharDetailDrawer.vue';
import { cloudweaveApi } from '@/api/cloudweave';

const route = useRoute();
const router = useRouter();
const store = useCloudweaveStore();

const projectId = computed(() => route.params.id as string);
const project = ref<any>(null);
const chapters = ref<any[]>([]);
const outlineItems = ref<any[]>([]);
const characters = ref<any[]>([]);
const issues = ref<any[]>([]);

const currentMode = ref<'brainstorm' | 'write' | 'review'>('write');
const modes = [
  { key: 'brainstorm', icon: '💡', label: '构思' },
  { key: 'write', icon: '✍️', label: '写作' },
  { key: 'review', icon: '🔍', label: '修改' },
];

const leftCollapsed = ref(false);
const rightCollapsed = ref(false);
const activeChapter = ref(1);
const currentContent = ref('');
const saving = ref(false);
const analyzing = ref(false);
const showQuickStart = ref(false);
const showChar = ref(false);
const selectedChar = ref<any>(null);

// AI 聊天
const aiPrompt = ref('');
const aiResponse = ref('');
const aiLoading = ref(false);
const aiSuggestion = ref('');

// 内联 AI 菜单
const selectedText = ref('');
const menuPosition = ref({ x: 0, y: 0 });

// 构思模式
const brainstorming = ref(false);
const brainstormItems = ref<any[]>([]);

const wordCount = computed(() => currentContent.value.length);

// 自动保存
let saveTimer: any = null;
const onContentChange = () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => triggerSave(), 5000);
};

const triggerSave = async () => {
  if (!currentContent.value || !activeChapter.value) return;
  saving.value = true;
  try {
    const chapter = chapters.value.find(c => c.orderIndex === activeChapter.value);
    if (chapter) {
      await cloudweaveApi.updateChapter(projectId.value, chapter.id, { content: currentContent.value });
      ElMessage.success('已保存');
    }
  } catch (e) {
    ElMessage.error('保存失败');
  } finally {
    saving.value = false;
  }
};

const triggerAnalyze = async () => {
  analyzing.value = true;
  try {
    const res = await cloudweaveApi.aiAnalyze(projectId.value);
    issues.value = res;
    if (res.length === 0) ElMessage.success('未发现一致性问题');
    else ElMessage.warning(`发现 ${res.length} 个潜在问题`);
  } catch (e) {
    ElMessage.error('分析失败');
  } finally {
    analyzing.value = false;
  }
};

const loadChapter = async (index: number) => {
  const chapter = chapters.value.find(c => c.orderIndex === index);
  if (chapter) {
    currentContent.value = chapter.content || '';
    aiResponse.value = '';
  }
};

const jumpToChapter = (index: number) => {
  activeChapter.value = index;
  loadChapter(index);
};

const onTextSelect = (e: MouseEvent) => {
  const selection = window.getSelection();
  const text = selection?.toString().trim();
  if (text && text.length > 0) {
    selectedText.value = text;
    menuPosition.value = { x: e.clientX, y: e.clientY };
  }
};

const handleAiAction = async (action: string) => {
  const tasks: Record<string, string> = {
    polish: `请润色以下文字，保持原意但让文笔更优美：\n\n${selectedText.value}`,
    expand: `请扩写以下内容，增加细节和描写：\n\n${selectedText.value}`,
    shorten: `请缩写以下内容，保留核心信息：\n\n${selectedText.value}`,
    continue: `请续写以下内容，接续剧情发展：\n\n${selectedText.value}\n\n续写：`,
  };
  aiPrompt.value = tasks[action] || tasks.polish;
  sendAiPrompt();
  selectedText.value = '';
};

const sendAiPrompt = async () => {
  if (!aiPrompt.value.trim()) return;
  aiLoading.value = true;
  try {
    const chapter = chapters.value.find(c => c.orderIndex === activeChapter.value);
    const context = {
      chapterTitle: chapter?.title || '',
      chapterContent: (currentContent.value || '').substring(0, 500),
      characters: characters.value.map(c => c.name).join('、'),
    };
    const res = await cloudweaveApi.aiChat(projectId.value, aiPrompt.value, context);
    aiResponse.value = res.content || res;
  } catch (e) {
    ElMessage.error('AI请求失败');
  } finally {
    aiLoading.value = false;
  }
};

const insertAiToEditor = () => {
  currentContent.value += '\n\n' + aiResponse.value;
  aiResponse.value = '';
};

const appendAiToChapter = () => {
  currentContent.value = (currentContent.value || '') + '\n\n' + aiResponse.value;
  aiResponse.value = '';
};

const aiTask = (task: string) => {
  const prompts: Record<string, string> = {
    expand: '请扩写当前章节，增加场景描写和人物心理活动',
    polish: '请润色当前章节的文笔，让语言更流畅优美',
    continue: '请根据当前剧情，续写下一段内容',
  };
  aiPrompt.value = prompts[task] || '';
  sendAiPrompt();
};

const generateIdeas = async () => {
  brainstorming.value = true;
  try {
    const res = await cloudweaveApi.aiChat(projectId.value,
      '为当前项目生成5个创意灵感碎片，包括：场景设定、情节转折、人物冲突、世界观细节。每个碎片30-50字，JSON数组格式。',
      {});
    const raw = typeof res === 'string' ? res : res.content;
    const items = JSON.parse(raw.replace(/```json\n?/g, '').replace(/```/g, ''));
    brainstormItems.value = items.map((c: string, i: number) => ({
      id: i, type: ['场景', '情节', '冲突', '世界观', '细节'][i] || '灵感', content: typeof c === 'string' ? c : c.content || JSON.stringify(c)
    }));
  } catch (e) {
    ElMessage.error('生成灵感失败');
  } finally {
    brainstorming.value = false;
  }
};

const showCharDetail = (char: any) => {
  selectedChar.value = char;
  showChar.value = true;
};

const onProjectCreated = (data: any) => {
  showQuickStart.value = false;
  router.push(`/cloudweave/workspace/${data.project.id}`);
};

const getNodeStatus = (index: number) => {
  const chapter = chapters.value.find(c => c.orderIndex === index);
  if (!chapter) return 'empty';
  if (chapter.content) return 'done';
  return 'pending';
};

// 数据加载
watch(projectId, async (id) => {
  if (!id) return;
  try {
    const [p, ch, ol, ct] = await Promise.all([
      cloudweaveApi.getProject(id),
      cloudweaveApi.getChapters(id),
      cloudweaveApi.getOutline(id),
      cloudweaveApi.getCharacters(id),
    ]);
    project.value = p;
    chapters.value = ch;
    outlineItems.value = ol?.items || [];
    characters.value = ct;
    if (ch.length > 0) {
      activeChapter.value = ch[0].orderIndex;
      currentContent.value = ch[0].content || '';
    }
  } catch (e) {
    ElMessage.error('加载项目失败');
  }
}, { immediate: true });

onBeforeRouteLeave((to, from, next) => {
  if (saveTimer) { clearTimeout(saveTimer); triggerSave(); }
  next();
});

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer);
});
</script>

<style scoped lang="scss">
.unified-workspace {
  display: flex; flex-direction: column; height: calc(100vh - 60px);
  background: #f5f7fa;
}
.workspace-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 16px; height: 48px; background: #fff; border-bottom: 1px solid #e4e7ed;
  .header-left { display: flex; align-items: center; gap: 12px; }
  .project-title { margin: 0; font-size: 16px; }
}
.mode-switcher {
  display: flex; gap: 4px;
  button {
    padding: 4px 12px; border: 1px solid #dcdfe6; border-radius: 4px;
    background: #fff; cursor: pointer; font-size: 13px;
    &.active { background: #409eff; color: #fff; border-color: #409eff; }
  }
}
.workspace-body { display: flex; flex: 1; overflow: hidden; }
.left-panel, .right-panel {
  position: relative; background: #fff; border-right: 1px solid #e4e7ed;
  transition: width 0.2s;
  &.collapsed { width: 30px; }
}
.left-panel { width: 240px; }
.right-panel { width: 300px; border-right: none; border-left: 1px solid #e4e7ed; }
.panel-toggle {
  position: absolute; top: 8px; right: 4px; width: 20px; height: 20px;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; font-size: 10px; color: #909399; z-index: 1;
}
.panel-content { padding: 12px; overflow-y: auto; height: 100%; }
.panel-section { margin-bottom: 16px; h4 { margin: 0 0 8px; font-size: 13px; color: #606266; } }
.outline-node {
  padding: 6px 8px; border-radius: 4px; cursor: pointer; margin-bottom: 4px;
  display: flex; gap: 8px;
  &:hover { background: #ecf5ff; }
  &.active { background: #ecf5ff; border-left: 3px solid #409eff; }
  .node-dot {
    width: 8px; height: 8px; border-radius: 50%; margin-top: 4px; flex-shrink: 0;
    &.empty { background: #e4e7ed; }
    &.pending { background: #e6a23c; animation: pulse 1.5s infinite; }
    &.done { background: #67c23a; }
  }
  .node-title { font-size: 13px; font-weight: 500; }
  .node-summary { font-size: 11px; color: #909399; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
.character-chip {
  display: flex; align-items: center; gap: 6px; padding: 4px 8px;
  border-radius: 16px; background: #f0f2f5; margin-bottom: 4px; cursor: pointer;
  &:hover { background: #ecf5ff; }
  .char-avatar {
    width: 20px; height: 20px; border-radius: 50%; background: #409eff;
    color: #fff; font-size: 11px; display: flex; align-items: center; justify-content: center;
  }
  .char-role { font-size: 11px; color: #909399; }
}
.editor-panel { flex: 1; display: flex; flex-direction: column; padding: 12px; overflow: hidden; }
.chapter-selector { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; .word-count { font-size: 12px; color: #909399; } }
.content-editor {
  flex: 1; border: 1px solid #dcdfe6; border-radius: 4px; padding: 16px;
  font-size: 15px; line-height: 1.8; resize: none; outline: none;
  &:focus { border-color: #409eff; }
}
.review-panel { display: flex; gap: 12px; flex: 1; overflow: hidden;
  .review-original, .review-ai { flex: 1; overflow-y: auto; border: 1px solid #e4e7ed; border-radius: 4px; padding: 12px; }
  .review-empty { color: #909399; text-align: center; padding: 40px 0; }
}
.brainstorm-panel { flex: 1; overflow-y: auto; padding: 12px; }
.brainstorm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
.brainstorm-card {
  padding: 12px; background: #fff; border-radius: 8px; border: 1px solid #e4e7ed;
  .card-type { font-size: 11px; color: #409eff; margin-bottom: 4px; }
  .card-content { font-size: 13px; line-height: 1.6; }
}
.ai-chat-area { display: flex; flex-direction: column; gap: 8px; .quick-tasks { display: flex; gap: 4px; flex-wrap: wrap; } }
.ai-response { margin-top: 8px; padding: 8px; background: #f0f9eb; border-radius: 4px; .ai-response-text { font-size: 13px; line-height: 1.6; white-space: pre-wrap; } .ai-response-actions { margin-top: 8px; display: flex; gap: 4px; } }
.workspace-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; .empty-icon { font-size: 64px; } h2 { margin: 16px 0 8px; } p { color: #909399; margin-bottom: 24px; } }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
</style>
