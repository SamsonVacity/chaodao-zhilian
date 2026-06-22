<script setup lang="ts">
/**
 * PlotPilot 人物关系网
 * 原版 Cast.vue 的 1:1 复刻
 */
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NIcon, NSpin, NEmpty, NInput, NTag, NCard, useMessage } from 'naive-ui'
import { ArrowBackOutline, SearchOutline, PeopleOutline } from '@vicons/ionicons5'
import { bibleCharacterApi, bibleRelationApi, type BibleCharacter, type BibleRelation } from '@/api/plot-bible'

const route = useRoute()
const router = useRouter()
const message = useMessage()

const novelId = ref(route.params.novelId as string)
const characters = ref<BibleCharacter[]>([])
const relations = ref<BibleRelation[]>([])
const loading = ref(true)
const searchQuery = ref('')
const selectedChar = ref<BibleCharacter | null>(null)

const filteredChars = computed(() => {
  if (!searchQuery.value) return characters.value
  const q = searchQuery.value.toLowerCase()
  return characters.value.filter(c =>
    c.name.toLowerCase().includes(q) || c.role?.toLowerCase().includes(q)
  )
})

const charRelations = computed(() => {
  if (!selectedChar.value) return []
  return relations.value.filter(r =>
    r.sourceId === selectedChar.value!.id || r.targetId === selectedChar.value!.id
  )
})

const relationLabelFor = (rel: BibleRelation) => {
  const otherId = rel.sourceId === selectedChar.value?.id ? rel.targetId : rel.sourceId
  const other = characters.value.find(c => c.id === otherId)
  return `${rel.type} → ${other?.name || otherId}`
}

const fetchData = async () => {
  loading.value = true
  try {
    const [chars, rels] = await Promise.all([
      bibleCharacterApi.listByNovel(novelId.value),
      bibleRelationApi.listByNovel(novelId.value)
    ])
    characters.value = chars
    relations.value = rels
  } catch {
    message.error('加载人物数据失败')
  } finally {
    loading.value = false
  }
}

const goBack = () => router.push(`/plot/book/${novelId.value}/workbench`)

onMounted(fetchData)
</script>

<template>
  <div class="plot-cast">
    <!-- Header -->
    <header class="cast-header">
      <div class="header-left">
        <NButton quaternary size="small" @click="goBack">
          <template #icon><NIcon><ArrowBackOutline /></NIcon></template>
          返回工作台
        </NButton>
        <span class="header-title">人物关系网</span>
      </div>
      <NInput
        v-model:value="searchQuery"
        placeholder="搜索角色..."
        size="small"
        clearable
        class="search-input"
        round
      >
        <template #prefix><NIcon :size="14"><SearchOutline /></NIcon></template>
      </NInput>
    </header>

    <div class="cast-body">
      <NSpin :show="loading">
        <div v-if="characters.length" class="cast-grid">
          <!-- 角色卡片 -->
          <div
            v-for="char in filteredChars"
            :key="char.id"
            class="char-card"
            :class="{ selected: selectedChar?.id === char.id }"
            @click="selectedChar = char"
          >
            <div class="char-avatar">
              <NIcon size="20"><PeopleOutline /></NIcon>
            </div>
            <div class="char-info">
              <span class="char-name">{{ char.name }}</span>
              <span class="char-role" v-if="char.role">{{ char.role }}</span>
              <span class="char-desc" v-if="char.description">{{ char.description }}</span>
            </div>
          </div>
        </div>
        <NEmpty v-else description="暂无角色，先去世界观设定中添加吧" />
      </NSpin>
    </div>

    <!-- 关系侧栏 -->
    <aside class="cast-sidebar" v-if="selectedChar">
      <div class="sidebar-header">
        {{ selectedChar.name }} 的关系
        <NButton quaternary size="tiny" circle @click="selectedChar = null">×</NButton>
      </div>
      <div class="sidebar-body">
        <div v-for="rel in charRelations" :key="rel.id" class="relation-row">
          <NTag size="tiny" :bordered="false" type="info">{{ rel.type }}</NTag>
          <span>{{ relationLabelFor(rel) }}</span>
        </div>
        <div v-if="!charRelations.length" class="empty-hint">暂无关系</div>
      </div>
    </aside>
  </div>
</template>

<script lang="ts">
import { computed } from 'vue'
</script>

<style scoped>
.plot-cast {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #0a0a1a;
  position: relative;
}

.cast-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255,255,255,0.05);
  flex-shrink: 0;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}
.header-title {
  font-size: 15px;
  font-weight: 600;
  color: rgba(255,255,255,0.75);
}
.search-input {
  width: 240px;
}

.cast-body {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

.cast-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.char-card {
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.05);
  border-radius: 8px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  gap: 12px;
  transition: all 0.2s;
}
.char-card:hover {
  background: rgba(6,182,212,0.04);
  border-color: rgba(6,182,212,0.15);
}
.char-card.selected {
  border-color: #06b6d4;
  background: rgba(6,182,212,0.06);
}

.char-avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(6,182,212,0.15);
  color: #06b6d4;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.char-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.char-name {
  font-size: 14px;
  font-weight: 600;
  color: rgba(255,255,255,0.85);
}
.char-role {
  font-size: 11px;
  color: #06b6d4;
}
.char-desc {
  font-size: 12px;
  color: rgba(255,255,255,0.35);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

/* 关系侧栏 */
.cast-sidebar {
  position: absolute;
  right: 0;
  top: 53px;
  bottom: 0;
  width: 280px;
  background: rgba(15,15,35,0.95);
  border-left: 1px solid rgba(255,255,255,0.06);
  backdrop-filter: blur(12px);
}
.sidebar-header {
  padding: 12px 16px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(255,255,255,0.75);
  border-bottom: 1px solid rgba(255,255,255,0.06);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.sidebar-body {
  padding: 12px;
  overflow-y: auto;
}
.relation-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  font-size: 12px;
  color: rgba(255,255,255,0.55);
}
.empty-hint {
  text-align: center;
  color: rgba(255,255,255,0.2);
  font-size: 12px;
  padding: 24px;
}
</style>
