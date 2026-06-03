<template>
  <el-dialog v-model="visible" title="🚀 快速创建项目" width="500px" :close-on-click-modal="false">
    <div class="quick-start">
      <p class="qs-desc">输入一个创作想法，AI 自动为你创建项目、大纲、角色和第一章</p>
      <el-input v-model="idea" type="textarea" rows="4"
        placeholder="例如：我想写一个赛博朋克背景的侦探悬疑故事，主角是一位失忆的AI工程师..."
      />
      <div class="qs-presets">
        <span class="preset-label">或选择预设：</span>
        <el-tag v-for="p in presets" :key="p" @click="idea = p" class="preset-tag">{{ p }}</el-tag>
      </div>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="handleStart" :loading="loading" :disabled="!idea.trim()">
        开始创作
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { ElMessage } from 'element-plus';
import { cloudweaveApi } from '@/api/cloudweave';

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits(['update:modelValue', 'created']);

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
});

const idea = ref('');
const loading = ref(false);
const presets = [
  '赛博朋克侦探故事，主角是失忆的AI工程师',
  '古风仙侠，一个凡人与剑灵签订契约的成长故事',
  '都市悬疑，一栋楼里所有住户共享同一个秘密',
  '末世科幻，人类在废墟中发现了外星文明的遗迹',
];

const handleStart = async () => {
  if (!idea.value.trim()) return;
  loading.value = true;
  try {
    const res = await cloudweaveApi.quickStart(idea.value);
    ElMessage.success(`《${res.project.title}》创建成功！`);
    emit('created', res);
    idea.value = '';
  } catch (e: any) {
    ElMessage.error(e?.message || '创建失败，请重试');
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
.qs-desc { color: #909399; font-size: 13px; margin-bottom: 12px; }
.qs-presets { margin-top: 12px; }
.preset-label { font-size: 12px; color: #909399; margin-right: 8px; }
.preset-tag { cursor: pointer; margin-right: 4px; margin-bottom: 4px; }
</style>
