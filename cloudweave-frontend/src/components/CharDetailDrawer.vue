<template>
  <el-drawer v-model="visible" title="角色详情" size="360px">
    <template v-if="character">
      <div class="char-detail">
        <div class="char-header">
          <div class="char-avatar-large">{{ character.name?.[0] }}</div>
          <div>
            <h3>{{ character.name }}</h3>
            <el-tag size="small">{{ character.role }}</el-tag>
          </div>
        </div>
        <div class="char-section">
          <h4>性格特征</h4>
          <p>{{ character.personality }}</p>
        </div>
        <div class="char-section">
          <h4>背景故事</h4>
          <p>{{ character.background }}</p>
        </div>
        <div class="char-section" v-if="character.appearances">
          <h4>出场章节</h4>
          <div class="appearance-list">
            <el-tag v-for="ch in character.appearances" :key="ch" size="small" type="info">
              第{{ ch }}章
            </el-tag>
          </div>
        </div>
      </div>
    </template>
    <template v-else>
      <el-empty description="暂无角色数据" />
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ modelValue: boolean; character: any | null }>();
const emit = defineEmits(['update:modelValue']);

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
});
</script>

<style scoped>
.char-detail { padding: 4px; }
.char-header { display: flex; gap: 16px; align-items: center; margin-bottom: 24px; }
.char-avatar-large {
  width: 56px; height: 56px; border-radius: 50%; background: #409eff;
  color: #fff; font-size: 24px; display: flex; align-items: center; justify-content: center;
}
.char-header h3 { margin: 0 0 4px; }
.char-section { margin-bottom: 16px; }
.char-section h4 { margin: 0 0 8px; font-size: 13px; color: #606266; }
.char-section p { margin: 0; font-size: 14px; line-height: 1.6; color: #303133; }
.appearance-list { display: flex; gap: 4px; flex-wrap: wrap; }
</style>
