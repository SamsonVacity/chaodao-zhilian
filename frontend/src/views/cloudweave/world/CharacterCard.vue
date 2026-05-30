<!--
  人物卡片组件
-->
<template>
  <div class="character-card" @click="$emit('click')">
    <div class="card-avatar" :style="{ background: avatarGradient }">
      {{ character.name[0] }}
    </div>
    <div class="card-body">
      <h4 class="char-name">{{ character.name }}</h4>
      <p class="char-alias" v-if="character.alias">「{{ character.alias }}」</p>
      <p class="char-desc">{{ character.description }}</p>
      <div class="char-tags" v-if="character.tags?.length">
        <el-tag v-for="tag in character.tags" :key="tag" size="small" effect="plain">{{ tag }}</el-tag>
      </div>
    </div>
    <div class="card-actions" @click.stop>
      <el-dropdown trigger="click" @command="handleCmd">
        <el-icon class="more-btn"><MoreFilled /></el-icon>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="edit">编辑</el-dropdown-item>
            <el-dropdown-item command="delete" divided>删除</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { MoreFilled } from '@element-plus/icons-vue'
import type { Character } from '@/api/cloudweave'

const props = defineProps<{ character: Character }>()
const emit = defineEmits<{ click: []; edit: []; delete: [] }>()

const gradients = [
  'linear-gradient(135deg, #6366F1, #818CF8)',
  'linear-gradient(135deg, #059669, #34D399)',
  'linear-gradient(135deg, #F59E0B, #FBBF24)',
  'linear-gradient(135deg, #EC4899, #F472B6)',
  'linear-gradient(135deg, #3B82F6, #60A5FA)',
  'linear-gradient(135deg, #EF4444, #F87171)',
]

const avatarGradient = computed(() => {
  const idx = props.character.name.charCodeAt(0) % gradients.length
  return gradients[idx]
})

const handleCmd = (cmd: string) => {
  if (cmd === 'edit') emit('edit')
  if (cmd === 'delete') emit('delete')
}
</script>

<style lang="scss" scoped>
.character-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  padding: 20px;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;

  &:hover {
    transform: translateY(-3px);
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.2);
    box-shadow: 0 8px 24px rgba(99, 102, 241, 0.1);
  }
}

.card-avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 22px;
  font-weight: 700;
  margin-bottom: 14px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.card-body { padding-right: 24px; }

.char-name {
  font-size: 16px;
  font-weight: 600;
  color: #fff;
  margin: 0 0 4px;
}

.char-alias {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin: 0 0 8px;
}

.char-desc {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  margin: 0 0 12px;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.char-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  .el-tag {
    --el-tag-bg-color: rgba(99, 102, 241, 0.1);
    --el-tag-border-color: rgba(99, 102, 241, 0.2);
    --el-tag-text-color: #A5B4FC;
  }
}

.card-actions {
  position: absolute;
  top: 14px;
  right: 14px;
}

.more-btn {
  color: rgba(255, 255, 255, 0.3);
  cursor: pointer;
  padding: 4px;
  border-radius: 6px;
  transition: all 0.2s;
  &:hover { color: rgba(255, 255, 255, 0.7); background: rgba(255, 255, 255, 0.06); }
}
</style>
