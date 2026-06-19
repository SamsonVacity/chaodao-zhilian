<!--
  邀请码管理
  管理员生成、查看、停用邀请码
-->
<template>
  <div class="invites-view">
    <div class="page-header">
      <h2>邀请码管理</h2>
      <el-button type="primary" @click="openCreateDialog">
        <el-icon><Plus /></el-icon> 生成邀请码
      </el-button>
    </div>

    <el-table :data="invites" v-loading="loading" stripe border empty-text="暂无邀请码">
      <el-table-column prop="code" label="邀请码" width="140">
        <template #default="{ row }">
          <code class="invite-code">{{ row.code }}</code>
          <el-button type="primary" link size="small" @click="copyCode(row.code)">
            <el-icon><CopyDocument /></el-icon>
          </el-button>
        </template>
      </el-table-column>
      <el-table-column label="使用情况" width="120">
        <template #default="{ row }">
          {{ row.usedCount }} / {{ row.maxUses === 0 ? '∞' : row.maxUses }}
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="row.isActive ? 'success' : 'danger'" size="small">
            {{ row.isActive ? '启用' : '停用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="remark" label="备注" min-width="150" show-overflow-tooltip />
      <el-table-column label="过期时间" width="160">
        <template #default="{ row }">
          {{ row.expiresAt ? formatTime(row.expiresAt) : '永不过期' }}
        </template>
      </el-table-column>
      <el-table-column label="创建时间" width="160">
        <template #default="{ row }">
          {{ formatTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="toggleStatus(row)">
            {{ row.isActive ? '停用' : '启用' }}
          </el-button>
          <el-popconfirm title="确定删除此邀请码？" @confirm="handleDelete(row.id)">
            <template #reference>
              <el-button link type="danger" size="small">删除</el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>

    <div class="pagination-bar" v-if="total > 0">
      <el-pagination
        v-model:current-page="page"
        :page-size="20"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="fetchInvites"
      />
    </div>

    <!-- 创建对话框 -->
    <el-dialog v-model="createVisible" title="生成邀请码" width="440px">
      <el-form :model="createForm" label-width="80px">
        <el-form-item label="邀请码">
          <el-input v-model="createForm.code" placeholder="留空自动生成" maxlength="32" />
          <div class="form-hint">8 位大写字母+数字，留空则随机生成</div>
        </el-form-item>
        <el-form-item label="使用次数">
          <el-input-number v-model="createForm.maxUses" :min="0" :max="9999" />
          <span class="form-hint">0 = 不限制</span>
        </el-form-item>
        <el-form-item label="过期时间">
          <el-date-picker v-model="createForm.expiresAt" type="datetime" placeholder="留空永不过期" format="YYYY-MM-DD HH:mm:ss" value-format="YYYY-MM-DDTHH:mm:ss" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="createForm.remark" placeholder="可选" maxlength="200" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" @click="handleCreate" :loading="creating">生成</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Plus, CopyDocument } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { getInviteCodes, createInviteCode, updateInviteCode, deleteInviteCode, type InviteCode } from '@/api/admin'
import { parseApiError } from '@/utils/api-error'

const loading = ref(false)
const invites = ref<InviteCode[]>([])
const total = ref(0)
const page = ref(1)

const createVisible = ref(false)
const creating = ref(false)
const createForm = reactive({
  code: '',
  maxUses: 1,
  expiresAt: '',
  remark: '',
})

const fetchInvites = async () => {
  loading.value = true
  try {
    const res = await getInviteCodes({ page: page.value, pageSize: 20 })
    invites.value = res.data || []
    total.value = res.total || 0
  } catch (err) {
    ElMessage.error(parseApiError(err) || '获取失败')
  } finally {
    loading.value = false
  }
}

const openCreateDialog = () => {
  createForm.code = ''
  createForm.maxUses = 1
  createForm.expiresAt = ''
  createForm.remark = ''
  createVisible.value = true
}

const handleCreate = async () => {
  creating.value = true
  try {
    const res = await createInviteCode({
      code: createForm.code || undefined,
      maxUses: createForm.maxUses,
      expiresAt: createForm.expiresAt || undefined,
      remark: createForm.remark || undefined,
    })
    ElMessage.success(`邀请码已生成: ${res.code}`)
    createVisible.value = false
    fetchInvites()
  } catch (err) {
    ElMessage.error(parseApiError(err) || '生成失败')
  } finally {
    creating.value = false
  }
}

const toggleStatus = async (row: InviteCode) => {
  try {
    await updateInviteCode(row.id, { isActive: !row.isActive })
    ElMessage.success(row.isActive ? '已停用' : '已启用')
    fetchInvites()
  } catch (err) {
    ElMessage.error(parseApiError(err) || '操作失败')
  }
}

const handleDelete = async (id: number) => {
  try {
    await deleteInviteCode(id)
    ElMessage.success('已删除')
    fetchInvites()
  } catch (err) {
    ElMessage.error(parseApiError(err) || '删除失败')
  }
}

const copyCode = (code: string) => {
  navigator.clipboard.writeText(code)
  ElMessage.success('已复制')
}

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

onMounted(() => fetchInvites())
</script>

<style lang="scss" scoped>
.invites-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;

  h2 {
    font-size: 20px;
    font-weight: 700;
    color: #fff;
    margin: 0;
  }
}

.invite-code {
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 13px;
  color: #A5B4FC;
  background: rgba(99, 102, 241, 0.1);
  padding: 2px 8px;
  border-radius: 4px;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
}

.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin-top: 4px;
}

:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);
  .el-dialog__title { color: #fff; }
  .el-form-item__label { color: rgba(255, 255, 255, 0.75); }
  .el-input__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
}
</style>
