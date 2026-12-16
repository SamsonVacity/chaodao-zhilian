<!--
  密钥管理页面
  密钥列表、上传、生成、删除
-->
<template>
  <div class="key-manager">
    <div class="page-header">
      <div>
        <h2><el-icon><Key /></el-icon> 密钥管理</h2>
        <p class="subtitle">管理 SSH 密钥对</p>
      </div>
      <el-button circle @click="fetchKeys">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <el-tabs v-model="activeTab" class="page-tabs">
      <el-tab-pane label="密钥列表" name="keys">
        <div class="km-actions">
          <el-button type="primary" @click="showGenerateDialog = true">
            <el-icon><Plus /></el-icon>
            生成密钥
          </el-button>
          <el-button @click="showUploadDialog = true">
            <el-icon><Upload /></el-icon>
            上传密钥
          </el-button>
        </div>

        <div class="km-table-wrap" v-loading="loading">
          <el-table :data="keys" class="km-table" empty-text="暂无密钥">
            <el-table-column label="名称" min-width="160">
              <template #default="{ row }">
                <div class="km-key-name">
                  <el-icon class="km-key-icon" :class="`km-type-${row.type}`"><Key /></el-icon>
                  {{ row.name }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="row.type === 'ed25519' ? 'success' : row.type === 'rsa' ? 'primary' : 'info'">
                  {{ row.type }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="指纹" min-width="200">
              <template #default="{ row }">
                <code class="km-fingerprint">{{ row.fingerprint || '-' }}</code>
              </template>
            </el-table-column>
            <el-table-column label="公钥" min-width="300">
              <template #default="{ row }">
                <div class="km-pubkey" :title="row.public_key">{{ row.public_key }}</div>
              </template>
            </el-table-column>
            <el-table-column label="创建时间" width="160">
              <template #default="{ row }">
                {{ formatTime(row.created_at) }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="80" fixed="right">
              <template #default="{ row }">
                <el-popconfirm title="确定删除此密钥？" @confirm="handleDelete(row.id)">
                  <template #reference>
                    <el-button type="danger" link size="small">
                      <el-icon><Delete /></el-icon>
                    </el-button>
                  </template>
                </el-popconfirm>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <el-tab-pane label="使用统计" name="stats">
        <div class="km-stats">
          <div class="km-stat-card">
            <div class="km-stat-value">{{ keys.length }}</div>
            <div class="km-stat-label">密钥总数</div>
          </div>
          <div class="km-stat-card" v-for="(count, type) in keysByType" :key="type">
            <div class="km-stat-value">{{ count }}</div>
            <div class="km-stat-label">{{ type }} 类型</div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 生成密钥弹窗 -->
    <el-dialog v-model="showGenerateDialog" title="生成密钥对" width="440px" class="km-dialog">
      <el-form label-width="80px">
        <el-form-item label="密钥名称">
          <el-input v-model="genForm.name" placeholder="如：deploy-key" />
        </el-form-item>
        <el-form-item label="密钥类型">
          <el-radio-group v-model="genForm.type">
            <el-radio value="ed25519">Ed25519</el-radio>
            <el-radio value="rsa">RSA (4096)</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showGenerateDialog = false">取消</el-button>
        <el-button type="primary" :loading="generating" @click="handleGenerate">生成</el-button>
      </template>
    </el-dialog>

    <!-- 上传密钥弹窗 -->
    <el-dialog v-model="showUploadDialog" title="上传公钥" width="500px" class="km-dialog">
      <el-form label-width="80px">
        <el-form-item label="密钥名称">
          <el-input v-model="uploadForm.name" placeholder="如：my-key" />
        </el-form-item>
        <el-form-item label="公钥内容">
          <el-input
            v-model="uploadForm.public_key"
            type="textarea"
            :rows="4"
            placeholder="粘贴 ssh-rsa ... 或 ssh-ed25519 ..."
          />
        </el-form-item>
        <el-form-item label="私钥文件">
          <el-input v-model="uploadForm.private_key_path" placeholder="私钥文件路径（可选）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showUploadDialog = false">取消</el-button>
        <el-button type="primary" :loading="uploading" @click="handleUpload">上传</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Key, Plus, Upload, Delete, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { getKeys, createKey, deleteKey, generateKey, type SshKey } from '@/api/terminal'

const keys = ref<SshKey[]>([])
const loading = ref(false)
const generating = ref(false)
const uploading = ref(false)

const activeTab = ref('keys')

const showGenerateDialog = ref(false)
const showUploadDialog = ref(false)

const genForm = ref({ name: 'Generated Key', type: 'ed25519' })
const uploadForm = ref({ name: '', public_key: '', private_key_path: '' })

const keysByType = computed(() => {
  const map: Record<string, number> = {}
  for (const k of keys.value) {
    map[k.type] = (map[k.type] || 0) + 1
  }
  return map
})

const formatTime = (t: string) => {
  if (!t) return '-'
  try {
    return new Date(t).toLocaleString('zh-CN')
  } catch {
    return t
  }
}

const fetchKeys = async () => {
  loading.value = true
  try {
    const res = await getKeys()
    keys.value = res.data
  } catch {
    // ignore
  } finally {
    loading.value = false
  }
}

const handleGenerate = async () => {
  generating.value = true
  try {
    await generateKey(genForm.value.name || undefined, genForm.value.type)
    ElMessage.success('密钥已生成')
    showGenerateDialog.value = false
    fetchKeys()
  } catch {
    ElMessage.error('生成失败')
  } finally {
    generating.value = false
  }
}

const handleUpload = async () => {
  if (!uploadForm.value.name || !uploadForm.value.public_key) {
    ElMessage.warning('请填写名称和公钥内容')
    return
  }
  uploading.value = true
  try {
    const keyType = uploadForm.value.public_key.startsWith('ssh-ed25519') ? 'ed25519'
      : uploadForm.value.public_key.startsWith('ssh-rsa') ? 'rsa' : 'unknown'
    await createKey({
      name: uploadForm.value.name,
      type: keyType,
      public_key: uploadForm.value.public_key.trim(),
      private_key_encrypted: uploadForm.value.private_key_path || undefined,
    })
    ElMessage.success('密钥已上传')
    showUploadDialog.value = false
    uploadForm.value = { name: '', public_key: '', private_key_path: '' }
    fetchKeys()
  } catch {
    ElMessage.error('上传失败')
  } finally {
    uploading.value = false
  }
}

const handleDelete = async (id: string) => {
  try {
    await deleteKey(id)
    ElMessage.success('密钥已删除')
    fetchKeys()
  } catch {
    ElMessage.error('删除失败')
  }
}

onMounted(() => fetchKeys())
</script>

<style lang="scss" scoped>
/* 密钥管理在终端主区内展开：以前限宽 1200 且没有内边距，
   内容贴着左侧标签栏、右侧留一大块空白。现在铺满并统一 24px 内边距。 */
.key-manager {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 28px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 20px;

  h2 {
    font-size: 20px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }

  .subtitle {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.45);
    margin: 0;
  }
}

.page-tabs {
  :deep(.el-tabs__header) { margin-bottom: 20px; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) { color: rgba(255, 255, 255, 0.55); font-size: 14px; height: 44px; line-height: 44px; &.is-active { color: #A5B4FC; font-weight: 500; } &:hover { color: rgba(255, 255, 255, 0.75); } }
  :deep(.el-tabs__active-bar) { background: linear-gradient(90deg, #6366F1, #818CF8); height: 3px; border-radius: 2px; }
}

.km-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.km-table-wrap {
  background: rgba(255, 255, 255, 0.03);
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  overflow: hidden;
}

.km-table {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.06);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.7);
  --el-table-header-text-color: rgba(255, 255, 255, 0.5);
}

.km-key-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
}

.km-key-icon {
  font-size: 16px;

  &.km-type-ed25519 { color: #34D399; }
  &.km-type-rsa { color: #60A5FA; }
  &.km-type-ecdsa { color: #C084FC; }
}

.km-fingerprint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
  font-family: monospace;
}

.km-pubkey {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  font-family: monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.km-stats {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.km-stat-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 24px 32px;
  min-width: 160px;
  text-align: center;
}

.km-stat-value {
  font-size: 28px;
  font-weight: 700;
  color: #A5B4FC;
  margin-bottom: 8px;
}

.km-stat-label {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
}

.km-dialog {
  :deep(.el-dialog) {
    background: rgba(20, 20, 40, 0.98);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;

    .el-dialog__title { color: #fff; }
    .el-form-item__label { color: rgba(255, 255, 255, 0.65); }
  }

  :deep(.el-input__wrapper) {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }

  :deep(.el-input__inner) {
    color: rgba(255, 255, 255, 0.85);
    &::placeholder { color: rgba(255, 255, 255, 0.3); }
  }

  :deep(.el-textarea__inner) {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.85);
    font-family: monospace;
  }

  :deep(.el-radio__label) {
    color: rgba(255, 255, 255, 0.65);
  }
}
</style>
