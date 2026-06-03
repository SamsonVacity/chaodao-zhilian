<!--
  人物详情抽屉
-->
<template>
  <el-drawer
    :model-value="visible"
    :title="character?.name || '人物详情'"
    direction="rtl"
    size="420px"
    @close="$emit('close')"
  >
    <div class="detail-content" v-if="character">
      <!-- 头部 -->
      <div class="detail-header">
        <div class="avatar" :style="{ background: avatarGradient }">
          {{ character.name[0] }}
        </div>
        <div class="header-info">
          <h2>{{ character.name }}</h2>
          <p v-if="character.alias" class="alias">「{{ character.alias }}」</p>
        </div>
      </div>

      <!-- 基本信息 -->
      <div class="info-section">
        <h4>基本信息</h4>
        <div class="info-grid">
          <div class="info-item" v-if="character.gender">
            <span class="label">性别</span>
            <span class="value">{{ character.gender }}</span>
          </div>
          <div class="info-item" v-if="character.age">
            <span class="label">年龄</span>
            <span class="value">{{ character.age }}</span>
          </div>
        </div>
      </div>

      <!-- 描述 -->
      <div class="info-section">
        <h4>描述</h4>
        <p class="desc-text">{{ character.description }}</p>
      </div>

      <!-- 性格 -->
      <div class="info-section" v-if="character.personality">
        <h4>性格</h4>
        <p class="desc-text">{{ character.personality }}</p>
      </div>

      <!-- 背景 -->
      <div class="info-section" v-if="character.background">
        <h4>背景故事</h4>
        <p class="desc-text">{{ character.background }}</p>
      </div>

      <!-- 标签 -->
      <div class="info-section" v-if="character.tags?.length">
        <h4>标签</h4>
        <div class="tags-list">
          <el-tag v-for="tag in character.tags" :key="tag" effect="plain">{{ tag }}</el-tag>
        </div>
      </div>

      <!-- 关系 -->
      <div class="info-section" v-if="relations.length > 0">
        <h4>人物关系</h4>
        <div class="relation-list">
          <div v-for="rel in relations" :key="rel.id" class="relation-item">
            <span class="rel-target">{{ getCharName(rel.fromId === character.id ? rel.toId : rel.fromId) }}</span>
            <el-tag size="small" type="warning">{{ rel.relation }}</el-tag>
          </div>
        </div>
      </div>

      <!-- 操作 -->
      <div class="detail-actions">
        <el-button type="primary" @click="$emit('edit')">编辑</el-button>
        <el-button @click="$emit('close')">关闭</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Character, CharacterRelation } from '@/api/cloudweave'

interface Props {
  visible: boolean
  character: Character | null
  relations: CharacterRelation[]
  allCharacters: Character[]
}

const props = defineProps<Props>()
defineEmits<{ close: []; edit: [] }>()

const gradients = [
  'linear-gradient(135deg, #6366F1, #818CF8)',
  'linear-gradient(135deg, #059669, #34D399)',
  'linear-gradient(135deg, #F59E0B, #FBBF24)',
  'linear-gradient(135deg, #EC4899, #F472B6)',
  'linear-gradient(135deg, #3B82F6, #60A5FA)',
  'linear-gradient(135deg, #EF4444, #F87171)',
]

const avatarGradient = computed(() => {
  if (!props.character) return gradients[0]
  return gradients[props.character.name.charCodeAt(0) % gradients.length]
})

const getCharName = (id: string) => {
  const c = props.allCharacters.find(ch => ch.id === id)
  return c?.name || '未知'
}
</script>

<style lang="scss" scoped>
.detail-content {
  padding: 0 4px;
}

.detail-header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 28px;
}

.avatar {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 28px;
  font-weight: 700;
  flex-shrink: 0;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
}

.header-info {
  h2 { font-size: 22px; font-weight: 700; color: #1a1a2e; margin: 0 0 4px; }
  .alias { font-size: 14px; color: #909399; margin: 0; }
}

.info-section {
  margin-bottom: 24px;

  h4 {
    font-size: 14px;
    font-weight: 600;
    color: #303133;
    margin: 0 0 10px;
    padding-bottom: 6px;
    border-bottom: 1px solid #ebeef5;
  }
}

.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.info-item {
  .label { display: block; font-size: 12px; color: #909399; margin-bottom: 4px; }
  .value { font-size: 14px; color: #303133; font-weight: 500; }
}

.desc-text {
  font-size: 14px;
  color: #606266;
  line-height: 1.7;
  margin: 0;
  white-space: pre-wrap;
}

.tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.relation-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.relation-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: #f5f7fa;
  border-radius: 8px;

  .rel-target { font-size: 14px; color: #303133; font-weight: 500; }
}

.detail-actions {
  margin-top: 32px;
  padding-top: 16px;
  border-top: 1px solid #ebeef5;
  display: flex;
  gap: 8px;
}
</style>
