<template>
  <div class="character-psyche-panel">
    <div class="psyche-header">
      <span strong style="font-size: 14px">角色心理画像</span>
      <el-button size="small" :loading="loading" @click="load">刷新</el-button>
    </div>

    <el-loading :show="loading">
      <!-- 角色列表 -->
      <div v-if="characters.length > 0" class="psyche-list">
        <div
          v-for="ch in characters"
          :key="ch.name"
          class="psyche-item"
          :class="{ 'psyche-item--active': selectedName === ch.name }"
          @click="selectCharacter(ch.name)"
        >
          <div class="psyche-item-header">
            <span strong>{{ ch.name }}</span>
            <el-tag size="small" border="false">{{ ch.role }}</el-tag>
          </div>
          <div v-if="ch.core_belief" class="psyche-belief">
            <span depth="3" style="font-size: 11px">信念：{{ ch.core_belief }}</span>
          </div>
        </div>
      </div>

      <el-empty v-else-if="!loading" description="暂无角色信息，请在「世界观」中添加角色" size="small" style="margin-top: 24px" />
    </el-loading>

    <!-- 选中角色详情 -->
    <el-card v-if="detail" size="small" border="true" class="psyche-detail-card">
      <template #header>
        <span class="card-title">🧠 {{ detail.name }} — 心理画像</span>
      </template>
      <el-space vertical :size="10">
        <!-- 4D 模型 -->
        <div class="psyche-grid">
          <div class="psyche-field">
            <span depth="3" style="font-size: 11px">核心信念</span>
            <span style="font-size: 12px">{{ detail.core_belief || '未设定' }}</span>
          </div>
          <div class="soul-field">
            <span depth="3" style="font-size: 11px">禁忌</span>
            <span style="font-size: 12px">{{ detail.taboo || '未设定' }}</span>
          </div>
          <div class="soul-field">
            <span depth="3" style="font-size: 11px">声线标签</span>
            <span style="font-size: 12px">{{ detail.voice_tag || '未设定' }}</span>
          </div>
          <div class="soul-field">
            <span depth="3" style="font-size: 11px">创伤</span>
            <span style="font-size: 12px">{{ detail.wound || '未设定' }}</span>
          </div>
        </div>

        <!-- 面具摘要 -->
        <el-alert v-if="detail.mask_summary" type="info" :show-icon="false" size="small">
          {{ detail.mask_summary }}
        </el-alert>

        <!-- 行为验证 -->
        <el-collapse class="validate-collapse">
          <el-collapse-item title="🧪 行为验证" name="validate">
            <el-space vertical :size="8">
              <span depth="3" style="font-size: 12px">
                输入一段行为描写，检验是否符合该角色心理画像设定。
              </span>
              <el-input
                v-model:value="validateAction"
                type="textarea"
                placeholder="例如：他毫不犹豫地相信了那个陌生人"
                :autosize="{ minRows: 2, maxRows: 4 }"
                size="small"
              />
              <el-button
                size="small"
                type="primary"
                :loading="validating"
                :disabled="!validateAction.trim()"
                @click="runValidate"
              >
                验证
              </el-button>
              <div v-if="validateResult">
                <el-alert
                  :type="validateResult.valid ? 'success' : 'warning'"
                  :show-icon="true"
                  size="small"
                  style="margin-bottom: 6px"
                >
                  {{ validateResult.valid ? '行为符合设定' : '行为可能不符合设定' }}
                </el-alert>
                <div v-if="validateResult.warnings.length > 0">
                  <span depth="3" style="font-size: 12px; display: block; margin-bottom: 4px">⚠️ 警告：</span>
                  <ul class="validate-list">
                    <li v-for="(w, i) in validateResult.warnings" :key="i">{{ w }}</li>
                  </ul>
                </div>
                <div v-if="validateResult.suggestions.length > 0">
                  <span depth="3" style="font-size: 12px; display: block; margin-bottom: 4px">💡 建议：</span>
                  <ul class="validate-list">
                    <li v-for="(s, i) in validateResult.suggestions" :key="i">{{ s }}</li>
                  </ul>
                </div>
              </div>
            </el-space>
          </el-collapse-item>
        </el-collapse>
      </el-space>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { useMessage } from '@/plotpilot/compat/naive-el'
import { ref, onMounted } from 'vue'
import {
  characterPsycheApi,
  type CharacterPsycheDTO,
  type CharacterPsycheDetailDTO,
  type ValidateBehaviorResponse,
} from '@plotpilot/api/engineCore'

const props = defineProps<{ slug: string }>()
const message = useMessage()

const loading = ref(false)
const characters = ref<CharacterPsycheDTO[]>([])
const selectedName = ref<string | null>(null)
const detail = ref<CharacterPsycheDetailDTO | null>(null)

// 行为验证
const validateAction = ref('')
const validating = ref(false)
const validateResult = ref<ValidateBehaviorResponse | null>(null)

async function load() {
  if (!props.slug) return
  loading.value = true
  try {
    const res = await characterPsycheApi.list(props.slug)
    characters.value = res.characters || []
    // 默认选中第一个
    if (characters.value.length > 0 && !selectedName.value) {
      selectCharacter(characters.value[0].name)
    }
  } catch {
    characters.value = []
  } finally {
    loading.value = false
  }
}

async function selectCharacter(name: string) {
  selectedName.value = name
  validateResult.value = null
  validateAction.value = ''
  try {
    detail.value = await characterPsycheApi.get(props.slug, name)
  } catch {
    detail.value = null
  }
}

async function runValidate() {
  if (!selectedName.value || !validateAction.value.trim()) return
  validating.value = true
  try {
    validateResult.value = await characterPsycheApi.validate(props.slug, selectedName.value, {
      action: validateAction.value,
    })
  } catch {
    message.error('验证失败')
  } finally {
    validating.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.character-psyche-panel {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.psyche-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.psyche-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.psyche-item {
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s ease;
}

.psyche-item:hover {
  background: var(--n-color-hover);
  border-color: var(--n-border-color);
}

.psyche-item--active {
  background: var(--n-color-hover);
  border-color: var(--n-primary-color);
}

.psyche-item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.psyche-belief {
  margin-top: 2px;
}

.psyche-detail-card {
  transition: all 0.2s ease;
}

.card-title {
  font-size: 13px;
  font-weight: 600;
}

.psyche-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.psyche-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.validate-collapse {
  border-top: 1px solid var(--n-border-color);
  padding-top: 4px;
}

.validate-list {
  margin: 0;
  padding-left: 1.2em;
  font-size: 12px;
  line-height: 1.55;
}

.validate-list li + li {
  margin-top: 4px;
}
</style>
