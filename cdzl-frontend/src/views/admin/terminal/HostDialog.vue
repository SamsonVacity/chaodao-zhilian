<!--
  主机编辑弹窗
  创建/编辑 SSH 主机配置
-->
<template>
  <el-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    :title="host ? '编辑主机' : '新建主机'"
    width="520px"
    :close-on-click-modal="false"
    class="host-dialog"
    @open="initForm"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-width="80px" label-position="left">
      <el-form-item label="名称" prop="name">
        <el-input v-model="form.name" placeholder="如：云服务器、NAS" />
      </el-form-item>

      <el-form-item label="主机地址" prop="hostname">
        <el-input v-model="form.hostname" placeholder="IP 或域名" />
      </el-form-item>

      <el-form-item label="端口" prop="port">
        <el-input-number v-model="form.port" :min="1" :max="65535" style="width: 100%" />
      </el-form-item>

      <el-form-item label="用户名" prop="username">
        <el-input v-model="form.username" placeholder="SSH 用户名" />
      </el-form-item>

      <el-form-item label="分组">
        <el-input v-model="form.group_name" placeholder="default" />
      </el-form-item>

      <el-form-item label="认证方式">
        <el-radio-group v-model="form.auth_type">
          <el-radio value="password">密码</el-radio>
          <el-radio value="key">密钥</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item v-if="form.auth_type === 'password'" label="密码" prop="password">
        <el-input v-model="form.password" type="password" show-password placeholder="SSH 密码" />
      </el-form-item>

      <el-form-item v-if="form.auth_type === 'key'" label="密钥">
        <el-select v-model="form.key_id" placeholder="选择密钥" clearable style="width: 100%">
          <el-option
            v-for="key in keys"
            :key="key.id"
            :label="`${key.name} (${key.type})`"
            :value="key.id"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="收藏">
        <el-switch v-model="form.is_favorite" />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="saving" @click="handleSave">
        {{ host ? '保存' : '创建' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, reactive, watch } from 'vue'
import type { FormInstance, FormRules } from 'element-plus'
import { ElMessage } from 'element-plus'
import { parseApiError } from '@/utils/api-error'
import { createHost, updateHost, type SshHost, type SshKey } from '@/api/terminal'

const props = defineProps<{
  modelValue: boolean
  host: SshHost | null
  keys: SshKey[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

const formRef = ref<FormInstance>()
const saving = ref(false)

const form = reactive({
  name: '',
  hostname: '',
  port: 22,
  username: 'root',
  group_name: 'default',
  auth_type: 'password' as 'password' | 'key',
  password: '',
  key_id: '',
  is_favorite: false,
})

const rules: FormRules = {
  name: [{ required: true, message: '请输入主机名称', trigger: 'blur' }],
  hostname: [
    { required: true, message: '请输入主机地址', trigger: 'blur' },
    { pattern: /^[a-zA-Z0-9.\-:]+$/, message: '请输入有效的 IP 或域名', trigger: 'blur' },
  ],
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{
    validator: (_rule: any, value: string, callback: any) => {
      if (form.auth_type === 'password' && !value && !props.host) {
        callback(new Error('请输入密码'))
      } else {
        callback()
      }
    },
    trigger: 'blur',
  }],
  key_id: [{
    validator: (_rule: any, value: string, callback: any) => {
      if (form.auth_type === 'key' && !value && !props.host) {
        callback(new Error('请选择密钥'))
      } else {
        callback()
      }
    },
    trigger: 'change',
  }],
}

const initForm = () => {
  if (props.host) {
    form.name = props.host.name
    form.hostname = props.host.hostname
    form.port = props.host.port
    form.username = props.host.username
    form.group_name = props.host.group_name
    form.auth_type = props.host.auth_type as 'password' | 'key'
    form.password = props.host.password || ''
    form.key_id = props.host.key_id || ''
    form.is_favorite = props.host.is_favorite
  } else {
    form.name = ''
    form.hostname = ''
    form.port = 22
    form.username = 'root'
    form.group_name = 'default'
    form.auth_type = 'password'
    form.password = ''
    form.key_id = ''
    form.is_favorite = false
  }
}

const handleSave = async () => {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    const data = {
      name: form.name,
      hostname: form.hostname,
      port: form.port,
      username: form.username,
      group_name: form.group_name || 'default',
      auth_type: form.auth_type,
      password: form.auth_type === 'password' ? form.password : undefined,
      key_id: form.auth_type === 'key' ? form.key_id || undefined : undefined,
      is_favorite: form.is_favorite,
    }

    if (props.host) {
      await updateHost(props.host.id, data)
      ElMessage.success('主机已更新')
    } else {
      await createHost(data)
      ElMessage.success('主机已创建')
    }
    emit('saved')
  } catch (err: any) {
    ElMessage.error(parseApiError(err) || '操作失败')
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
.host-dialog {
  :deep(.el-dialog) {
    background: rgba(20, 20, 40, 0.98);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 16px;

    .el-dialog__header {
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      padding: 16px 20px;

      .el-dialog__title {
        color: #fff;
        font-size: 16px;
        font-weight: 600;
      }
    }

    .el-dialog__body {
      padding: 20px;
    }

    .el-dialog__footer {
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      padding: 12px 20px;
    }
  }

  :deep(.el-form-item__label) {
    color: rgba(255, 255, 255, 0.65);
  }

  :deep(.el-input__wrapper) {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;

    &:hover, &.is-focus {
      border-color: rgba(99, 102, 241, 0.4);
    }
  }

  :deep(.el-input__inner) {
    color: rgba(255, 255, 255, 0.85);
    &::placeholder { color: rgba(255, 255, 255, 0.3); }
  }

  :deep(.el-radio__label) {
    color: rgba(255, 255, 255, 0.65);
  }

  :deep(.el-input-number) {
    .el-input-number__decrease,
    .el-input-number__increase {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.1);
      color: rgba(255, 255, 255, 0.6);

      &:hover {
        color: #A5B4FC;
      }
    }
  }
}
</style>
