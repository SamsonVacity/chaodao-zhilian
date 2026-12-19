<template>
  <section class="activity" aria-label="设备与登录活动">
    <header>
      <h2>浏览器会话</h2>
      <el-button :loading="busy" :disabled="!!pending" @click="refresh">刷新</el-button>
    </header>
    <p>同一设备的不同浏览器可能分开显示。时间按本地时区显示，最近活动以会话续期为准。</p>
    <p v-if="sessionsError" role="alert">无法读取设备列表，请刷新重试。</p>
    <template v-else-if="sessions">
      <p v-if="!sessions.canRevoke && sessions.items.length">无法识别当前会话，请重新登录后管理其他设备。</p>
      <p v-if="!sessions.items.length">尚无可显示的浏览器会话。</p>
      <article v-for="item in sessions.items" :key="item.id">
        <div>
          <strong>{{ label(item) }}</strong>
          <el-tag v-if="item.current" size="small">当前会话</el-tag>
          <p>{{ item.ip || '地址未知' }} · 最近活动 {{ time(item.lastSeenAt) }}</p>
          <small>登记于 {{ time(item.createdAt) }} · 到期 {{ time(item.expiresAt) }}</small>
        </div>
        <el-button v-if="sessions.canRevoke && !item.current" type="danger" plain
          :loading="pending === item.id" :disabled="!!pending || busy" @click="revoke(item)">退出此会话</el-button>
      </article>
    </template>
    <p v-else role="status">正在读取设备…</p>
    <h2>登录历史</h2>
    <p>仅展示开始记录后可归属到本账号的登录事件，不含自动续期。</p>
    <p v-if="historyError" role="alert">登录记录读取失败，<el-button link type="primary" @click="loadHistory(requestedPage)">重新加载</el-button></p>
    <p v-else-if="historyBusy" role="status">正在读取登录记录…</p>
    <template v-else-if="history">
      <p v-if="!history.items.length">此页没有登录记录。</p>
      <article v-for="item in history.items" :key="item.id">
        <div>
          <strong>{{ time(item.occurredAt) }}</strong>
          <p>{{ label(item) }} · {{ item.ip || '地址未知' }} · {{ item.method === 'mfa' ? '两步验证' : '密码' }}</p>
        </div>
        <el-tag :type="item.result === 'success' ? 'success' : 'danger'">{{ item.result === 'success' ? '成功' : '失败' }}</el-tag>
      </article>
    </template>
    <footer v-if="history && !historyBusy">
      <el-button :disabled="history.page <= 1" @click="loadHistory(history.page - 1)">上一页</el-button>
      <span>第 {{ history.page }} 页</span>
      <el-button :disabled="!history.hasMore" @click="loadHistory(history.page + 1)">下一页</el-button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

interface Device { id: string; browser: string | null; os: string | null; ip: string | null }
interface Session extends Device { current: boolean; createdAt: string; lastSeenAt: string; expiresAt: string }
interface Login extends Device { occurredAt: string; method: 'password' | 'mfa'; result: 'success' | 'failure' }
interface SessionList { items: Session[]; canRevoke: boolean }
interface HistoryPage { items: Login[]; page: number; hasMore: boolean }
const props = defineProps<{
  readSessions: () => Promise<SessionList>
  readHistory: (page: number) => Promise<HistoryPage>
  revokeSession: (id: string) => Promise<{ revoked: boolean }>
}>()
const sessions = ref<SessionList>()
const history = ref<HistoryPage>()
const requestedPage = ref(1)
const sessionsError = ref(false)
const historyError = ref(false)
const historyBusy = ref(false)
const sessionsBusy = ref(false)
const busy = computed(() => historyBusy.value || sessionsBusy.value)
const pending = ref('')
let disposed = false
const label = (d: Device) => `${d.browser || '未知浏览器'} · ${d.os || '未知系统'}`
const time = (s: string) => Number.isFinite(Date.parse(s)) ? new Date(s).toLocaleString('zh-CN') : '时间未知'

async function loadSessions() {
  if (sessionsBusy.value) return
  sessionsBusy.value = true
  sessionsError.value = false
  sessions.value = undefined
  try {
    const data = await props.readSessions()
    if (!Array.isArray(data?.items) || typeof data.canRevoke !== 'boolean') throw new Error()
    sessions.value = data
  } catch { sessionsError.value = true }
  finally { sessionsBusy.value = false }
}
async function loadHistory(page: number) {
  if (historyBusy.value) return
  requestedPage.value = page
  historyBusy.value = true
  historyError.value = false
  try {
    const data = await props.readHistory(page)
    if (!Array.isArray(data?.items) || data.page !== page || typeof data.hasMore !== 'boolean') throw new Error()
    history.value = data
  } catch { historyError.value = true }
  finally { historyBusy.value = false }
}
function refresh() {
  if (!busy.value && !pending.value) void Promise.all([loadSessions(), loadHistory(1)])
}
async function revoke(item: Session) {
  if (busy.value || pending.value || item.current || !sessions.value?.canRevoke) return
  pending.value = item.id
  try {
    const confirmed = await ElMessageBox.confirm(`确认退出 ${label(item)}（${item.ip || '地址未知'}）？`, '退出其他会话', {
      type: 'warning', confirmButtonText: '确认退出', cancelButtonText: '取消',
    }).then(() => true, () => false)
    if (!confirmed || disposed) return
    const result = await props.revokeSession(item.id)
    if (disposed) return
    if (result?.revoked !== true) throw new Error()
    ElMessage.success('已撤销该会话')
    await loadSessions()
  } catch {
    if (!disposed) ElMessage.error('无法确认撤销结果，请刷新设备列表')
  } finally { pending.value = '' }
}
onMounted(refresh)
onBeforeUnmount(() => { disposed = true })
</script>

<style scoped>
.activity { font-size: 14px; overflow-wrap: anywhere; color: var(--text-primary); }
.activity header, .activity article, .activity footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
.activity article { padding: 16px 0; border-bottom: 1px solid var(--border-color); }
.activity article > div { min-width: 0; }
.activity h2 { font-size: 18px; margin: 0; }
.activity > h2 { margin-top: 32px; }
.activity strong { margin-right: 10px; }
.activity p, .activity small { color: var(--text-regular); line-height: 1.65; margin: 5px 0; }
.activity footer { margin-top: 18px; justify-content: center; }
</style>
