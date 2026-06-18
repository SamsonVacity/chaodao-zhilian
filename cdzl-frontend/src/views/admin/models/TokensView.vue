<!--
  ????
  ???? Key
-->
<template>
  <div class="tokens-view">
    <!-- ???? -->
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(99, 102, 241, 0.15);">
          <el-icon :size="22" color="#6366F1"><Key /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ total }}</div>
          <div class="stat-label">????</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(16, 185, 129, 0.15);">
          <el-icon :size="22" color="#10B981"><CircleCheckFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ activeCount }}</div>
          <div class="stat-label">??</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(245, 158, 11, 0.15);">
          <el-icon :size="22" color="#F59E0B"><Timer /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ expiredCount }}</div>
          <div class="stat-label">???</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(168, 85, 247, 0.15);">
          <el-icon :size="22" color="#A855F7"><Coin /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ formatQuota(totalUsedQuota) }}</div>
          <div class="stat-label">?????</div>
        </div>
      </div>
    </div>

    <!-- ??? -->
    <div class="action-bar">
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>
        ????
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="??????..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-button circle @click="fetchTokens" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- ???? -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="tokens"
        stripe
        border
        v-loading="loading"
        empty-text="??????"
      >
        <template #empty>
          <el-empty description="??????">
            <el-button type="primary" @click="handleAdd">
              <el-icon><Plus /></el-icon> ???????
            </el-button>
          </el-empty>
        </template>
        <el-table-column prop="name" label="????" min-width="150" />
        <el-table-column label="????" width="150">
          <template #default="{ row }">
            <div v-if="row.userId" class="user-cell clickable" @click.stop="goToUser(row.userId)">
              <el-tag size="small" type="primary" class="user-link-tag">
                <el-icon style="margin-right:2px;"><User /></el-icon>
                {{ getUserName(row.userId) }}
              </el-tag>
            </div>
            <span v-else class="no-user">
              <el-tag size="small" type="info" effect="plain">???</el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="key" label="?? Key" min-width="200">
          <template #default="{ row }">
            <div class="key-cell">
              <code>{{ row.key?.substring(0, 8) }}****</code>
              <el-tooltip :content="row.key" placement="top">
                <el-button type="primary" link size="small">
                  <el-icon><View /></el-icon>
                </el-button>
              </el-tooltip>
              <el-button type="primary" link size="small" @click="handleCopy(row.key)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="models" label="????" min-width="180">
          <template #default="{ row }">
            <template v-if="getModelList(row).length === 0">
              <el-tag size="small" type="warning">????</el-tag>
            </template>
            <template v-else>
              <el-tag
                v-for="model in getModelList(row).slice(0, 2)"
                :key="model"
                size="small"
                class="model-tag"
              >
                {{ getModelDisplay(model) }}
              </el-tag>
              <el-tag v-if="getModelList(row).length > 2" size="small" type="info">
                +{{ getModelList(row).length - 2 }}
              </el-tag>
            </template>
          </template>
        </el-table-column>
        <el-table-column label="????" width="180">
          <template #default="{ row }">
            <div v-if="row.unlimitedQuota" class="quota-unlimited">????</div>
            <div v-else class="quota-progress-cell">
              <el-progress
                :percentage="getQuotaPercent(row)"
                :color="getQuotaColor(row)"
                :stroke-width="6"
                :show-text="false"
                style="flex: 1;"
              />
              <span class="quota-text">{{ formatQuota(row.usedQuota) }} / {{ formatQuota((row.remainQuota || 0) + (row.usedQuota || 0)) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="expiresAt" label="????" width="160">
          <template #default="{ row }">
            <el-tag v-if="isExpired(row)" size="small" type="danger" effect="plain">???</el-tag>
            <span v-else>{{ getExpiryText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="??" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">
              {{ row.status === 1 ? '??' : '??' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="??" width="200" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="showDetail(row)">
              <el-icon><View /></el-icon>
              ??
            </el-button>
            <el-button type="primary" link size="small" @click="handleEdit(row)">
              <el-icon><Edit /></el-icon>
              ??
            </el-button>
            <el-button type="danger" link size="small" @click="handleDelete(row)">
              <el-icon><Delete /></el-icon>
              ??
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- ?? -->
      <div class="pagination-box">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>

    <!-- ??/????? -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogType === 'add' ? '????' : '????'"
      width="600px"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
      >
        <el-form-item label="????" prop="name">
          <el-input v-model="formData.name" placeholder="???????" />
        </el-form-item>
        <el-form-item label="????">
          <el-select
            v-model="formData.userId"
            filterable
            clearable
            placeholder="??????(??)"
            :loading="usersLoading"
          >
            <el-option
              v-for="user in usersList"
              :key="user.id"
              :label="`${user.username} (${user.role})`"
              :value="user.id"
            />
          </el-select>
          <div class="form-hint">???????????</div>
        </el-form-item>
        <el-form-item label="????">
          <el-select
            v-model="formData.models"
            multiple
            filterable
            allow-create
            default-first-option
            placeholder="????????,???????"
          >
            <el-option
              v-for="model in availableModels"
              :key="model"
              :label="model"
              :value="model"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="??">
          <el-input-number
            v-model="formData.quota"
            :min="-1"
            :max="1000000"
            :step="1000"
          />
          <span class="quota-hint">-1 ??????</span>
        </el-form-item>
        <el-form-item label="????">
          <div class="rate-limit-row">
            <div class="rate-limit-item">
              <span class="rate-label">RPM</span>
              <el-input-number
                v-model="formData.rpmLimit"
                :min="0"
                :max="10000"
                :step="100"
                size="small"
              />
              <span class="rate-hint">?/??</span>
            </div>
            <div class="rate-limit-item">
              <span class="rate-label">TPM</span>
              <el-input-number
                v-model="formData.tpmLimit"
                :min="0"
                :max="10000000"
                :step="10000"
                size="small"
              />
              <span class="rate-hint">Token/??</span>
            </div>
          </div>
          <div class="form-hint">0 ?????</div>
        </el-form-item>
        <el-form-item label="????">
          <el-select v-model="formData.routingStrategy" style="width: 220px;">
            <el-option label="?? Auto(??)" value="auto" />
            <el-option label="????(??)" value="weighted-random" />
            <el-option label="????" value="latency-based" />
            <el-option label="????" value="least-busy" />
            <el-option label="????" value="cost-based" />
          </el-select>
          <div class="form-hint">??????????????????</div>
        </el-form-item>
        <el-form-item label="????">
          <el-date-picker
            v-model="formData.expiresAt"
            type="datetime"
            placeholder="????????"
            format="YYYY-MM-DD HH:mm:ss"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
        <el-form-item label="IP ???">
          <el-input v-model="formData.subnet" placeholder="???????,? 192.168.1.0/24" />
          <div class="form-hint">?????? IP ???????</div>
        </el-form-item>
        <el-form-item label="??">
          <el-switch
            v-model="formData.status"
            :active-value="1"
            :inactive-value="0"
            active-text="??"
            inactive-text="??"
          />
        </el-form-item>
        <el-form-item label="??">
          <el-input v-model="formData.remark" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">??</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">
          {{ dialogType === 'add' ? '??' : '??' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- ??????? -->
    <el-dialog
      v-model="detailVisible"
      :title="currentToken?.name || '????'"
      width="700px"
    >
      <div v-if="currentToken" class="token-detail">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="?? ID">{{ currentToken.id }}</el-descriptions-item>
          <el-descriptions-item label="??">
            <el-tag :type="currentToken.status === 1 ? 'success' : 'danger'" size="small">
              {{ currentToken.status === 1 ? '??' : '??' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="?? Key">
            <div class="key-cell">
              <code>{{ currentToken.key }}</code>
              <el-button type="primary" link size="small" @click="handleCopy(currentToken.key)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="????">
            {{ currentToken.linkedUserId ? getUserName(Number(currentToken.linkedUserId)) : '???' }}
          </el-descriptions-item>
          <el-descriptions-item label="????">{{ formatTime(currentToken.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="????">
            {{ currentToken.expiredTime === -1 ? '????' : formatTime(new Date(currentToken.expiredTime * 1000)) }}
          </el-descriptions-item>
          <el-descriptions-item label="????">
            {{ currentToken.lastUsedAt ? formatTime(currentToken.lastUsedAt) : '????' }}
          </el-descriptions-item>
          <el-descriptions-item label="IP ???">
            {{ currentToken.subnet || '???' }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- ???? -->
        <div class="detail-section">
          <h4>????</h4>
          <el-row :gutter="16">
            <el-col :span="8">
              <div class="quota-card">
                <div class="quota-label">???</div>
                <div class="quota-value">{{ currentToken.unlimitedQuota ? '??' : formatQuota(currentToken.remainQuota + currentToken.usedQuota) }}</div>
              </div>
            </el-col>
            <el-col :span="8">
              <div class="quota-card">
                <div class="quota-label">???</div>
                <div class="quota-value used">{{ formatQuota(currentToken.usedQuota) }}</div>
              </div>
            </el-col>
            <el-col :span="8">
              <div class="quota-card">
                <div class="quota-label">????</div>
                <div class="quota-value remain">{{ currentToken.unlimitedQuota ? '??' : formatQuota(currentToken.remainQuota) }}</div>
              </div>
            </el-col>
          </el-row>
          <el-row :gutter="16" style="margin-top: 12px;">
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">????</div>
                <div class="quota-value">{{ formatQuota(currentToken.dailyUsed) }} / {{ currentToken.dailyQuota > 0 ? formatQuota(currentToken.dailyQuota) : '??' }}</div>
                <el-progress
                  v-if="currentToken.dailyQuota > 0"
                  :percentage="Math.min(100, Math.round((currentToken.dailyUsed / currentToken.dailyQuota) * 100))"
                  :color="currentToken.dailyUsed / currentToken.dailyQuota > 0.9 ? '#EF4444' : '#10B981'"
                  :stroke-width="4"
                  :show-text="false"
                  style="margin-top: 8px;"
                />
              </div>
            </el-col>
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">????</div>
                <div class="quota-value">{{ formatQuota(currentToken.monthlyUsed) }} / {{ currentToken.monthlyQuota > 0 ? formatQuota(currentToken.monthlyQuota) : '??' }}</div>
                <el-progress
                  v-if="currentToken.monthlyQuota > 0"
                  :percentage="Math.min(100, Math.round((currentToken.monthlyUsed / currentToken.monthlyQuota) * 100))"
                  :color="currentToken.monthlyUsed / currentToken.monthlyQuota > 0.9 ? '#EF4444' : '#10B981'"
                  :stroke-width="4"
                  :show-text="false"
                  style="margin-top: 8px;"
                />
              </div>
            </el-col>
          </el-row>
        </div>

        <!-- ???? -->
        <div class="detail-section">
          <h4>????</h4>
          <el-row :gutter="16">
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">RPM (??/??)</div>
                <div class="quota-value">{{ currentToken.rpmLimit > 0 ? currentToken.rpmLimit : '???' }}</div>
              </div>
            </el-col>
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">TPM (Token/??)</div>
                <div class="quota-value">{{ currentToken.tpmLimit > 0 ? formatQuota(currentToken.tpmLimit) : '???' }}</div>
              </div>
            </el-col>
          </el-row>
        </div>

        <!-- ???? -->
        <div class="detail-section">
          <h4>????</h4>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="????">
              <div v-if="currentToken.models" class="model-tags">
                <el-tag v-for="model in (Array.isArray(currentToken.models) ? currentToken.models : currentToken.models.split(','))" :key="model" size="small" class="model-tag">
                  {{ model.trim() }}
                </el-tag>
              </div>
              <span v-else>????</span>
            </el-descriptions-item>
            <el-descriptions-item label="IP ???">
              {{ currentToken.subnet || '???' }}
            </el-descriptions-item>
          </el-descriptions>
        </div>
      </div>
    </el-dialog>

    <!-- ?????? - ?? Key -->
    <el-dialog
      v-model="createdDialogVisible"
      title="??????"
      width="500px"
      :close-on-click-modal="false"
    >
      <div class="created-content">
        <div class="created-icon">
          <el-icon :size="48" color="#10B981"><CircleCheckFilled /></el-icon>
        </div>
        <p class="created-tip">????????? Key,???????????? Key</p>
        <div class="created-key-box">
          <code class="created-key">{{ createdTokenKey }}</code>
          <el-button type="primary" size="small" @click="handleCopy(createdTokenKey)">
            <el-icon><CopyDocument /></el-icon> ??
          </el-button>
        </div>
      </div>
      <template #footer>
        <el-button type="primary" @click="createdDialogVisible = false">????,??</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { Plus, Search, Edit, Delete, CopyDocument, User, Refresh, View, Key, CircleCheckFilled, Timer, Coin } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { handleApiError } from '@/utils/api-error'
import { logAudit } from '@/utils/audit-log'
import { formatQuota, formatTime } from '@/utils/format'

const router = useRouter()

/** ?????? */
interface Token {
  id: number
  name: string
  key: string
  userId?: number
  linkedUserId?: string
  status: number
  unlimitedQuota: boolean
  remainQuota: number
  usedQuota: number
  dailyQuota: number
  dailyUsed: number
  monthlyQuota: number
  monthlyUsed: number
  rpmLimit: number
  tpmLimit: number
  routingStrategy?: string
  expiredTime: number
  lastUsedAt?: string | Date
  models?: string | string[]
  subnet?: string
  expiresAt?: string
  createdAt: string
  updatedAt: string
}

/** ?????? */
interface UserOption {
  id: number
  username: string
  nickname?: string
  email?: string
  role?: string
}

// ????
const usersList = ref<UserOption[]>([])
const usersLoading = ref(false)

const fetchUsers = async () => {
  usersLoading.value = true
  try {
    const res = await request.get('/admin/users', { params: { pageSize: 200 } })
    const data = res?.data ?? res
    usersList.value = Array.isArray(data) ? data : (data?.data || data?.list || data?.items || [])
  } catch (error) {
    handleApiError(error, '????????')
  } finally {
    usersLoading.value = false
  }
}

// ?????
const getUserName = (userId: number) => {
  const user = usersList.value.find((u: any) => u.id === userId)
  return user ? (user.nickname || user.username) : `?? #${userId}`
}

// ??????
const goToUser = (userId: number) => {
  router.push({ name: 'AdminUserDetail', params: { id: userId } })
}

// ????(? API ????)
const availableModels = ref<string[]>([])

// ??????:??????????
const modelNameMap = ref<Record<string, string>>({})

const fetchAvailableModels = async () => {
  try {
    const res = await request.get('/models/channels', { params: { pageSize: 1000 } })
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.list || data?.items || [])
    const modelSet = new Set<string>()
    for (const ch of list) {
      if (ch.status !== 1) continue
      const models = typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || [])
      for (const model of models) {
        if (model) modelSet.add(model)
      }
    }
    availableModels.value = Array.from(modelSet)
    const map: Record<string, string> = {}
    for (const model of availableModels.value) {
      map[model] = model
    }
    modelNameMap.value = map
  } catch (error) {
    handleApiError(error, '????????')
  }
}
const getModelDisplay = (model: string) => modelNameMap.value[model] || model

// ? models (??????) ??????
const getModelList = (row: Token): string[] => {
  if (!row.models) return []
  if (Array.isArray(row.models)) return row.models
  return row.models.split(',').map(m => m.trim()).filter(Boolean)
}

// ????
const tokens = ref<Token[]>([])
const loading = ref(false)
const searchQuery = ref('')
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

// ??
const activeCount = computed(() => tokens.value.filter(t => t.status === 1).length)
const expiredCount = computed(() => tokens.value.filter(t => isExpired(t)).length)
const totalUsedQuota = computed(() => tokens.value.reduce((sum, t) => sum + (t.usedQuota || 0), 0))

// ??????
const isExpired = (row: Token) => {
  if (!row.expiredTime || row.expiredTime <= 0) return false
  return row.expiredTime * 1000 < Date.now()
}

// ??????
const getExpiryText = (row: Token) => {
  if (!row.expiredTime || row.expiredTime <= 0) return '????'
  return formatTime(new Date(row.expiredTime * 1000))
}

// ????????
const getQuotaPercent = (row: Token) => {
  if (row.unlimitedQuota) return 0
  const total = (row.remainQuota || 0) + (row.usedQuota || 0)
  if (total <= 0) return 0
  return Math.min(100, Math.round(((row.usedQuota || 0) / total) * 100))
}

// ???????
const getQuotaColor = (row: Token) => {
  const pct = getQuotaPercent(row)
  if (pct > 95) return '#EF4444'
  if (pct > 80) return '#F59E0B'
  return '#10B981'
}

// ???
const dialogVisible = ref(false)
const dialogType = ref<'add' | 'edit'>('add')
const formRef = ref<FormInstance>()
const submitting = ref(false)

// ??????
const createdDialogVisible = ref(false)
const createdTokenKey = ref('')

// ????
const formData = reactive({
  id: null as number | null,
  name: '',
  userId: null as number | null,
  models: [] as string[],
  quota: -1,
  rpmLimit: 0,
  tpmLimit: 0,
  routingStrategy: 'weighted-random',
  expiresAt: '',
  subnet: '',
  status: 1,
  remark: ''
})

// ??????
const formRules: FormRules = {
  name: [
    { required: true, message: '???????', trigger: 'blur' }
  ]
}

// ?????
const detailVisible = ref(false)
const currentToken = ref<Token | null>(null)

const showDetail = (row: Token) => {
  currentToken.value = row
  detailVisible.value = true
}

// ??????
const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('???????')
  } catch (error) {
    ElMessage.error('????')
  }
}

// ??????
const fetchTokens = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/tokens', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value
      }
    })
    const data = res?.data ?? res
    tokens.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
    total.value = data?.total ?? tokens.value.length
  } catch (error) {
    handleApiError(error, '????????')
  } finally {
    loading.value = false
  }
}

// ??
const handleSearch = () => {
  currentPage.value = 1
  fetchTokens()
}

// ??
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchTokens()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchTokens()
}

// ??
const handleAdd = () => {
  dialogType.value = 'add'
  formData.id = null
  formData.name = ''
  formData.userId = null
  formData.models = []
  formData.quota = -1
  formData.rpmLimit = 0
  formData.tpmLimit = 0
  formData.routingStrategy = 'weighted-random'
  formData.expiresAt = ''
  formData.subnet = ''
  formData.status = 1
  formData.remark = ''
  dialogVisible.value = true
}

// ??
const handleEdit = (row: any) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.userId = row.userId || null
  // models ?????????????
  const modelsVal = row.models
  if (typeof modelsVal === 'string') {
    formData.models = modelsVal ? modelsVal.split(',').map((m: string) => m.trim()).filter(Boolean) : []
  } else if (Array.isArray(modelsVal)) {
    formData.models = modelsVal
  } else {
    formData.models = []
  }
  // ?????
  formData.quota = row.unlimitedQuota ? -1 : (row.remainQuota || 0)
  formData.rpmLimit = row.rpmLimit || 0
  formData.tpmLimit = row.tpmLimit || 0
  formData.routingStrategy = row.routingStrategy || 'weighted-random'
  // ???????:??? ? ???
  if (row.expiredTime && row.expiredTime > 0) {
    formData.expiresAt = new Date(row.expiredTime * 1000).toISOString().replace('T', ' ').substring(0, 19)
  } else {
    formData.expiresAt = ''
  }
  formData.subnet = row.subnet || ''
  formData.status = row.status
  dialogVisible.value = true
}

// ????
const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return

    submitting.value = true
    try {
      if (dialogType.value === 'add') {
        // ??????? CreateTokenDto ??
        const dto: any = {
          name: formData.name,
          userId: formData.userId || undefined,
          models: formData.models.length > 0 ? formData.models.join(',') : undefined,
          subnet: formData.subnet || undefined,
          rpmLimit: formData.rpmLimit || 0,
          tpmLimit: formData.tpmLimit || 0,
          routingStrategy: formData.routingStrategy || 'weighted-random',
        }
        // ????:quota ? -1 ????
        if (formData.quota === -1) {
          dto.unlimitedQuota = true
          dto.remainQuota = 0
        } else {
          dto.unlimitedQuota = false
          dto.remainQuota = formData.quota
        }
        // ????:??? ? ???
        if (formData.expiresAt) {
          dto.expiredTime = Math.floor(new Date(formData.expiresAt).getTime() / 1000)
        }
        const res = await request.post('/models/tokens', dto)
        ElMessage.success('??????')
        logAudit({ module: 'tokens', action: 'create', targetName: formData.name })
        dialogVisible.value = false
        // ????? Key
        const newKey = (res as any)?.key || (res as any)?.data?.key
        if (newKey) {
          createdTokenKey.value = newKey
          createdDialogVisible.value = true
        }
        fetchTokens()
      } else {
        // ????????
        const dto: any = {
          name: formData.name,
          models: formData.models.length > 0 ? formData.models.join(',') : undefined,
          subnet: formData.subnet || undefined,
          rpmLimit: formData.rpmLimit || 0,
          tpmLimit: formData.tpmLimit || 0,
          routingStrategy: formData.routingStrategy || 'weighted-random',
        }
        if (formData.quota === -1) {
          dto.unlimitedQuota = true
          dto.remainQuota = 0
        } else {
          dto.unlimitedQuota = false
          dto.remainQuota = formData.quota
        }
        if (formData.expiresAt) {
          dto.expiredTime = Math.floor(new Date(formData.expiresAt).getTime() / 1000)
        }
        // ??
        if (formData.status !== undefined) {
          dto.status = formData.status
        }
        await request.put(`/models/tokens/${formData.id}`, dto)
        ElMessage.success('??????')
        logAudit({ module: 'tokens', action: 'update', targetName: formData.name, targetId: formData.id || undefined })
        dialogVisible.value = false
        fetchTokens()
      }
    } catch (error) {
      handleApiError(error, '????')
    } finally {
      submitting.value = false
    }
  })
}

// ??
const handleDelete = async (row: any) => {
  try {
    await ElMessageBox.confirm('??????????', '??', {
      type: 'warning'
    })
    await request.delete(`/models/tokens/${row.id}`)
    ElMessage.success('????')
    logAudit({ module: 'tokens', action: 'delete', targetName: row.name, targetId: row.id })
    fetchTokens()
  } catch (error) {
    if (error !== 'cancel') {
      handleApiError(error, '????')
    }
  }
}

// ???
onMounted(() => {
  fetchAvailableModels()
  fetchTokens()
  fetchUsers()
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})

const handleKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault()
    const searchInput = document.querySelector('.search-box input') as HTMLInputElement
    searchInput?.focus()
  }
}
</script>

<style lang="scss" scoped>
.tokens-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

// ===== ???? =====
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(99, 102, 241, 0.3);
    transform: translateY(-1px);
  }

  .stat-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .stat-info {
    .stat-value {
      font-size: 22px;
      font-weight: 700;
      color: #fff;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
    }

    .stat-label {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.45);
      margin-top: 2px;
    }
  }
}

// ???
.action-bar {
  display: flex;
  align-items: center;
  gap: 12px;

  .search-box {
    margin-left: auto;
    width: 300px;
  }
}

// ??????
.rate-limit-row {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}

.rate-limit-item {
  display: flex;
  align-items: center;
  gap: 8px;

  .rate-label {
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
    min-width: 32px;
  }

  .rate-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
  }
}

.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin-top: 4px;
}

// ????
.table-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

// ????
:deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);

  .el-table__header th {
    font-weight: 500;
  }
}

// Key ???
.key-cell {
  display: flex;
  align-items: center;
  gap: 6px;

  code {
    background: rgba(255, 255, 255, 0.06);
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.75);
    font-family: 'SF Mono', Monaco, monospace;
  }
}

// ?????
.quota-unlimited {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.quota-progress-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;

  .quota-text {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.5);
    font-variant-numeric: tabular-nums;
  }
}

// ?????
.user-cell {
  display: flex;
  align-items: center;
  gap: 4px;

  &.clickable {
    cursor: pointer;

    .user-link-tag {
      transition: all 0.15s;
    }

    &:hover .user-link-tag {
      background: rgba(99, 102, 241, 0.25);
      border-color: rgba(99, 102, 241, 0.5);
    }
  }
}

.no-user {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

// ????
.model-tag {
  margin-right: 4px;
  margin-bottom: 4px;
}

// ??
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

// ????
.quota-hint {
  margin-left: 12px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

// ????
.detail-section {
  margin-top: 20px;

  h4 {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin-bottom: 12px;
  }
}

.quota-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  padding: 12px;
  text-align: center;

  .quota-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    margin-bottom: 4px;
  }

  .quota-value {
    font-size: 18px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);

    &.used { color: #F59E0B; }
    &.remain { color: #10B981; }
  }
}

.model-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

// ??????
.created-content {
  text-align: center;
  padding: 16px 0;
}

.created-icon {
  margin-bottom: 16px;
}

.created-tip {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: 20px;
}

.created-key-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 16px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
}

.created-key {
  font-size: 14px;
  font-family: 'SF Mono', Monaco, monospace;
  color: #A5B4FC;
  word-break: break-all;
}

// ?????
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .el-dialog__title {
    color: #fff;
  }

  .el-dialog__body {
    padding: 20px;
  }

  .el-form-item__label {
    color: rgba(255, 255, 255, 0.75);
  }

  .el-input__wrapper,
  .el-textarea__inner {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;

    &:hover,
    &:focus {
      border-color: rgba(99, 102, 241, 0.4);
    }
  }

  .el-select__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
}

// ===== ????? =====
@media (max-width: 767px) {
  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .action-bar {
    flex-wrap: wrap;

    .search-box {
      width: 100%;
      margin-left: 0;
      margin-top: 8px;
    }
  }
}
</style>
