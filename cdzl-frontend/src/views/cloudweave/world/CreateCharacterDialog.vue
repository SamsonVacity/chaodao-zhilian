<!--
  创建/编辑人物弹窗
-->
<template>
  <el-dialog
    :model-value="visible"
    :title="isEdit ? '编辑人物' : '新增人物'"
    width="560px"
    @close="$emit('close')"
  >
    <el-form :model="form" label-width="80px">
      <el-form-item label="姓名" required>
        <el-input v-model="form.name" placeholder="人物姓名" />
      </el-form-item>
      <el-form-item label="别名">
        <el-input v-model="form.alias" placeholder="字号/外号/代号" />
      </el-form-item>
      <el-row :gutter="16">
        <el-col :span="12">
          <el-form-item label="角色定位">
            <el-select v-model="form.role" placeholder="选择角色" clearable style="width:100%">
              <el-option v-for="r in roleOptions" :key="r.value" :label="r.label" :value="r.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="性别">
            <el-select v-model="form.gender" placeholder="选择" clearable style="width:100%">
              <el-option label="男" value="male" />
              <el-option label="女" value="female" />
              <el-option label="其他" value="other" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="描述" required>
        <el-input v-model="form.description" type="textarea" :rows="3" placeholder="人物简介" />
      </el-form-item>
      <el-form-item label="性格">
        <el-input v-model="form.personality" type="textarea" :rows="2" placeholder="性格特点" />
      </el-form-item>
      <el-form-item label="背景">
        <el-input v-model="form.background" type="textarea" :rows="3" placeholder="背景故事" />
      </el-form-item>
      <el-form-item label="标签">
        <div class="tags-input">
          <el-tag
            v-for="tag in form.tags"
            :key="tag"
            closable
            @close="removeTag(tag)"
          >{{ tag }}</el-tag>
          <el-input
            v-model="newTag"
            size="small"
            placeholder="输入后回车"
            style="width:120px"
            @keyup.enter="addTag"
          />
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="$emit('close')">取消</el-button>
      <el-button type="primary" :loading="saving" @click="handleSubmit">
        {{ isEdit ? '保存' : '创建' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, reactive, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { Character } from '@/api/cloudweave'

interface Props {
  visible: boolean
  character?: Character | null  // 编辑时传入
  saving?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  character: null,
  saving: false,
})

const emit = defineEmits<{
  close: []
  submit: [data: Partial<Character>]
}>()

const isEdit = ref(false)
const newTag = ref('')

const roleOptions = [
  { value: 'protagonist', label: '主角' },
  { value: 'antagonist', label: '反派' },
  { value: 'supporting', label: '配角' },
  { value: 'minor', label: '次要' },
]

const form = reactive({
  name: '',
  alias: '',
  role: '',
  gender: '',
  age: '',
  description: '',
  personality: '',
  background: '',
  tags: [] as string[],
})

watch(() => props.visible, (val) => {
  if (val && props.character) {
    isEdit.value = true
    Object.assign(form, {
      name: props.character.name || '',
      alias: props.character.alias || '',
      role: props.character.role || '',
      gender: props.character.gender || '',
      age: props.character.age || '',
      description: props.character.description || '',
      personality: props.character.personality || '',
      background: props.character.background || '',
      tags: [...(props.character.tags || [])],
    })
  } else if (val) {
    isEdit.value = false
    Object.assign(form, {
      name: '', alias: '', role: '', gender: '', age: '',
      description: '', personality: '', background: '', tags: [],
    })
  }
})

const addTag = () => {
  const tag = newTag.value.trim()
  if (tag && !form.tags.includes(tag)) {
    form.tags.push(tag)
  }
  newTag.value = ''
}

const removeTag = (tag: string) => {
  form.tags = form.tags.filter(t => t !== tag)
}

const handleSubmit = () => {
  if (!form.name.trim()) return ElMessage.warning('请输入姓名')
  if (!form.description.trim()) return ElMessage.warning('请输入描述')
  emit('submit', { ...form })
}
</script>

<style lang="scss" scoped>
.tags-input {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
</style>
