<!--
  云织梦 — 阅读模式
  纯净阅读界面 + 目录导航
-->
<template>
  <div class="reading-mode">
    <!-- 工具栏 -->
    <div class="reading-toolbar">
      <el-button link @click="showToc = !showToc">
        <el-icon><Menu /></el-icon>
      </el-button>
      <span class="reading-title">{{ currentProject?.title || '阅读' }}</span>
      <div class="toolbar-actions">
        <el-button link @click="fontSize = Math.max(14, fontSize - 2)">A-</el-button>
        <el-button link @click="fontSize = Math.min(24, fontSize + 2)">A+</el-button>
      </div>
    </div>

    <div class="reading-body">
      <!-- 目录 -->
      <transition name="slide">
        <aside class="toc-panel" v-show="showToc">
          <h3>目录</h3>
          <div class="toc-list">
            <div
              v-for="node in flatOutline"
              :key="node.id"
              :class="['toc-item', { active: activeChapterId === node.id }]"
              @click="activeChapterId = node.id"
            >
              {{ node.title }}
            </div>
            <div v-if="flatOutline.length === 0" class="toc-empty">
              <p>暂无章节</p>
              <router-link v-if="projectId" :to="`/cloudweave/project/${projectId}/workbench`" class="toc-go-workbench">
                去工作台创建章节 →
              </router-link>
            </div>
          </div>
        </aside>
      </transition>

      <!-- 内容 -->
      <main class="reading-content" :style="{ fontSize: fontSize + 'px' }">
        <div v-if="chapterContent" class="content-body" v-html="chapterContent" />
        <div v-else class="content-placeholder">
          <el-icon :size="48"><Reading /></el-icon>
          <p>选择左侧章节开始阅读</p>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Menu, Reading } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'

const route = useRoute()
const cwStore = useCloudWeaveStore()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)
const currentProject = computed(() => cwStore.currentProject)
const outline = computed(() => cwStore.outline)

const showToc = ref(true)
const fontSize = ref(18)
const activeChapterId = ref<string | null>(null)
const chapterContent = ref('')

// 扁平化大纲
const flatOutline = computed(() => {
  const result: { id: string; title: string }[] = []
  const walk = (nodes: any[]) => {
    for (const n of nodes) {
      result.push({ id: n.id, title: n.title })
      if (n.children) walk(n.children)
    }
  }
  walk(outline.value)
  return result
})

onMounted(() => {
  if (projectId.value) {
    cwStore.fetchProject(projectId.value)
    cwStore.fetchOutline(projectId.value)
  }
})
</script>

<style lang="scss" scoped>
.reading-mode {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 56px);
}

.reading-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 24px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(10, 10, 26, 0.6);
}

.reading-title {
  font-size: 15px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.75);
}

.toolbar-actions {
  display: flex;
  gap: 8px;
}

.reading-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.toc-panel {
  width: 260px;
  background: rgba(10, 10, 26, 0.5);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  overflow-y: auto;
  padding: 16px;

  h3 {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.7);
    margin: 0 0 12px;
  }
}

.toc-item {
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  cursor: pointer;
  transition: all 0.2s;
  margin-bottom: 2px;

  &:hover { background: rgba(99, 102, 241, 0.08); color: rgba(255, 255, 255, 0.85); }
  &.active {
    background: rgba(99, 102, 241, 0.15);
    color: #A5B4FC;
    font-weight: 500;
  }
}

.toc-empty {
  color: rgba(255, 255, 255, 0.25);
  font-size: 13px;
  text-align: center;
  padding: 24px;

  p { margin: 0 0 12px; }

  .toc-go-workbench {
    color: #A5B4FC;
    font-size: 13px;
    text-decoration: none;
    transition: color 0.2s;
    &:hover { color: #818CF8; text-decoration: underline; }
  }
}

.reading-content {
  flex: 1;
  overflow-y: auto;
  padding: 48px 64px;
  max-width: 800px;
  margin: 0 auto;
  line-height: 1.9;
  color: rgba(255, 255, 255, 0.8);
}

.content-body {
  :deep(p) { margin-bottom: 1.2em; text-indent: 2em; }
  :deep(h2) { font-size: 1.4em; font-weight: 600; color: #fff; margin: 2em 0 0.8em; }
  :deep(h3) { font-size: 1.2em; font-weight: 600; color: rgba(255, 255, 255, 0.9); margin: 1.5em 0 0.6em; }
}

.content-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: rgba(255, 255, 255, 0.2);
  p { margin-top: 16px; font-size: 15px; }
}

.slide-enter-active, .slide-leave-active { transition: transform 0.3s; }
.slide-enter-from, .slide-leave-to { transform: translateX(-100%); }

@media (max-width: 767px) {
  .toc-panel {
    position: fixed;
    left: 0;
    top: 104px;
    bottom: 0;
    z-index: 50;
    width: 80vw;
    max-width: 300px;
  }
  .reading-content { padding: 24px 16px; }
}
</style>
