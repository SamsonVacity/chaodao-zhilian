<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回详情</span>
      </button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">道具管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🎒 道具管理</h2>

        <!-- 筛选栏 -->
        <div class="filter-bar">
          <el-input v-model="filters.search" placeholder="搜索道具名称..." clearable style="width:240px" />
          <el-select v-model="filters.propType" placeholder="道具类型" clearable style="width:150px">
            <el-option label="物品" value="object" />
            <el-option label="武器" value="weapon" />
            <el-option label="宝物" value="artifact" />
            <el-option label="消耗品" value="consumable" />
            <el-option label="钥匙" value="key" />
            <el-option label="其他" value="other" />
          </el-select>
          <el-select v-model="filters.status" placeholder="状态" clearable style="width:130px">
            <el-option label="可用" value="available" />
            <el-option label="已用" value="used" />
            <el-option label="遗失" value="lost" />
            <el-option label="损毁" value="destroyed" />
          </el-select>
        </div>

        <div class="toolbar">
          <span class="toolbar-title">道具列表（共 {{ filteredProps.length }} 个）</span>
          <el-button type="primary" size="small" @click="openPropDialog()">
            <el-icon><Plus /></el-icon>添加道具
          </el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="filteredProps.length === 0" class="empty-area">
          <div class="empty-icon">🎒</div>
          <p>暂无道具</p>
        </div>
        <div v-else class="data-table-wrapper">
          <table class="data-table">
            <thead><tr><th>名称</th><th>类型</th><th>状态</th><th>重要度</th><th>所属角色</th><th>当前位置</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in filteredProps" :key="item.id" @click="showDetail(item)" style="cursor:pointer">
                <td class="td-name">{{ item.name }}</td>
                <td><n-tag size="tiny" :bordered="false" type="info">{{ propTypeLabel(item.propType) }}</n-tag></td>
                <td><n-tag size="tiny" :bordered="false" :type="item.status==='available'?'success':item.status==='used'?'warning':'danger'">{{ statusLabel(item.status) }}</n-tag></td>
                <td>{{ item.significance || '--' }}</td>
                <td>{{ item.ownerCharacter?.name || '--' }}</td>
                <td>{{ item.currentLocation?.name || '--' }}</td>
                <td class="td-actions">
                  <el-button size="small" text type="primary" @click.stop="openPropDialog(item)">编辑</el-button>
                  <el-button size="small" text type="danger" @click.stop="handleDelete(item.id)">删除</el-button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 道具详情卡片 -->
        <el-dialog v-model="showDetailDialog" :title="detailProp?.name || '道具详情'" width="650px" destroy-on-close>
          <div v-if="detailProp" class="prop-detail">
            <div class="detail-grid">
              <div class="detail-field"><label>名称</label><span>{{ detailProp.name }}</span></div>
              <div class="detail-field"><label>类型</label><n-tag size="tiny" :bordered="false" type="info">{{ propTypeLabel(detailProp.propType) }}</n-tag></div>
              <div class="detail-field"><label>状态</label><n-tag size="tiny" :bordered="false" :type="detailProp.status==='available'?'success':'warning'">{{ statusLabel(detailProp.status) }}</n-tag></div>
              <div class="detail-field"><label>重要度</label><span>{{ detailProp.significance || '--' }}</span></div>
              <div class="detail-field"><label>所属角色</label><span>{{ detailProp.ownerCharacter?.name || '--' }}</span></div>
              <div class="detail-field"><label>当前位置</label><span>{{ detailProp.currentLocation?.name || '--' }}</span></div>
              <div class="detail-field"><label>首次出现</label><span>第{{ detailProp.firstAppearanceChapter?.order || '--' }}章</span></div>
              <div class="detail-field"><label>创建时间</label><span>{{ formatTime(detailProp.createdAt) }}</span></div>
            </div>
            <div class="detail-field" style="margin-top:16px"><label>描述</label><p style="color:rgba(255,255,255,0.5);margin-top:4px">{{ detailProp.description || '暂无描述' }}</p></div>
            <div class="detail-field" style="margin-top:12px" v-if="detailProp.properties && Object.keys(detailProp.properties).length">
              <label>属性</label>
              <div class="props-list">
                <div v-for="(v,k) in detailProp.properties" :key="k" class="prop-kv"><span class="pk">{{ k }}</span><span class="pv">{{ v }}</span></div>
              </div>
            </div>
            <!-- 事件时间线 -->
            <div style="margin-top:20px">
              <h4 style="color:#fff;font-size:15px;margin-bottom:12px">事件时间线</h4>
              <div v-if="propEvents.length === 0" style="color:rgba(255,255,255,0.3)">暂无事件记录</div>
              <el-timeline v-else>
                <el-timeline-item v-for="evt in propEvents" :key="evt.id" :timestamp="formatTime(evt.createdAt)" placement="top">
                  <n-tag size="tiny" :bordered="false" type="primary">{{ evt.eventType }}</n-tag>
                  <span style="color:rgba(255,255,255,0.6);margin-left:8px;font-size:13px">{{ evt.description || '无描述' }}</span>
                  <div v-if="evt.fromCharacter || evt.toCharacter" style="margin-top:4px;font-size:12px;color:rgba(255,255,255,0.35)">
                    <span v-if="evt.fromCharacter">从 {{ evt.fromCharacter.name }}</span>
                    <span v-if="evt.toCharacter"> → {{ evt.toCharacter.name }}</span>
                  </div>
                </el-timeline-item>
              </el-timeline>
            </div>
          </div>
        </el-dialog>

        <!-- 添加/编辑道具弹窗 -->
        <el-dialog v-model="showPropDialog" :title="editingProp ? '编辑道具' : '添加道具'" width="550px" destroy-on-close>
          <el-form ref="propFormRef" :model="propForm" label-width="80px">
            <el-form-item label="名称" required><el-input v-model="propForm.name" placeholder="道具名称" maxlength="100" /></el-form-item>
            <el-form-item label="类型"><el-select v-model="propForm.propType" style="width:100%"><el-option label="物品" value="object" /><el-option label="武器" value="weapon" /><el-option label="宝物" value="artifact" /><el-option label="消耗品" value="consumable" /><el-option label="钥匙" value="key" /><el-option label="其他" value="other" /></el-select></el-form-item>
            <el-form-item label="描述"><el-input v-model="propForm.description" type="textarea" :rows="3" placeholder="道具描述" /></el-form-item>
            <el-form-item label="重要度"><el-select v-model="propForm.significance" style="width:100%"><el-option label="背景" value="background" /><el-option label="次要" value="minor" /><el-option label="重要" value="important" /><el-option label="核心" value="critical" /></el-select></el-form-item>
            <el-form-item label="状态"><el-select v-model="propForm.status" style="width:100%"><el-option label="可用" value="available" /><el-option label="已用" value="used" /><el-option label="遗失" value="lost" /><el-option label="损毁" value="destroyed" /></el-select></el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="showPropDialog = false">取消</el-button>
            <el-button type="primary" :loading="propSaving" @click="handleSaveProp">
              {{ editingProp ? '保存修改' : '添加道具' }}
            </el-button>
          </template>
        </el-dialog>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotPropsApi } from '@/api/plot/prop'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')

// 星空背景 (same pattern)
const bgCanvas = ref<HTMLCanvasElement | null>(null)
let animFrame: number | null = null
let W = 0, H = 0
interface BgStar { x: number; y: number; r: number; alpha: number; speed: number; phase: number }
const bgStars: BgStar[] = []
const initBg = () => {
  const c = bgCanvas.value; if (!c) return
  W = c.width = window.innerWidth; H = c.height = window.innerHeight
  bgStars.length = 0
  for (let i = 0; i < 100; i++) bgStars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.3, alpha: Math.random() * 0.5 + 0.2, speed: Math.random() * 0.0003 + 0.0001, phase: Math.random() * Math.PI * 2 })
}
const drawBg = (t: number) => {
  const c = bgCanvas.value; if (!c) return
  const ctx = c.getContext('2d'); if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H / 2, pulse = 1 + 0.1 * Math.sin(t * 0.0005), glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)'); glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)'); glow.addColorStop(1, 'transparent')
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill()
  bgStars.forEach(s => { const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill() })
}
const animate = (t: number) => { drawBg(t); animFrame = requestAnimationFrame(animate) }

// 数据
interface PropItem { id: string; name: string; propType: string; description?: string; significance?: string; status: string; ownerCharacter?: any; currentLocation?: any; firstAppearanceChapter?: any; properties?: any; createdAt?: string }
interface PropEventItem { id: string; eventType: string; description?: string; fromCharacter?: any; toCharacter?: any; createdAt?: string }

const props = ref<PropItem[]>([])
const loading = ref(true)
const filters = ref({ search: '', propType: '', status: '' })
const filteredProps = computed(() => {
  let list = props.value
  if (filters.value.search) { const q = filters.value.search.toLowerCase(); list = list.filter(p => p.name.toLowerCase().includes(q)) }
  if (filters.value.propType) list = list.filter(p => p.propType === filters.value.propType)
  if (filters.value.status) list = list.filter(p => p.status === filters.value.status)
  return list
})

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const propTypeLabel = (t: string) => ({ object: '物品', weapon: '武器', artifact: '宝物', consumable: '消耗品', key: '钥匙', other: '其他' } as any)[t] || t
const statusLabel = (s: string) => ({ available: '可用', used: '已用', lost: '遗失', destroyed: '损毁' } as any)[s] || s

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchProps = async () => {
  loading.value = true
  try { const res: any = await plotPropsApi.list(novelId.value); props.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载道具失败') }
  finally { loading.value = false }
}

// 详情
const showDetailDialog = ref(false)
const detailProp = ref<PropItem | null>(null)
const propEvents = ref<PropEventItem[]>([])
const showDetail = async (item: PropItem) => {
  detailProp.value = item
  propEvents.value = []
  showDetailDialog.value = true
  try { const res: any = await plotPropsApi.listEvents(item.id); propEvents.value = Array.isArray(res) ? res : (res?.data || []) } catch {}
}

// 添加/编辑
const showPropDialog = ref(false)
const propSaving = ref(false)
const propFormRef = ref<any>(null)
const editingProp = ref<PropItem | null>(null)
const propForm = ref({ name: '', propType: 'object', description: '', significance: 'minor', status: 'available' })

const openPropDialog = (item?: PropItem) => {
  editingProp.value = item || null
  if (item) propForm.value = { name: item.name, propType: item.propType, description: item.description || '', significance: item.significance || 'minor', status: item.status }
  else propForm.value = { name: '', propType: 'object', description: '', significance: 'minor', status: 'available' }
  showPropDialog.value = true
}
const handleSaveProp = async () => {
  if (!propForm.value.name) { ElMessage.warning('请输入道具名称'); return }
  propSaving.value = true
  try {
    const data = { novelId: novelId.value, ...propForm.value }
    if (editingProp.value) await plotPropsApi.update(editingProp.value.id, data)
    else await plotPropsApi.create(data)
    ElMessage.success(editingProp.value ? '道具已更新' : '道具已添加')
    showPropDialog.value = false
    await fetchProps()
  } catch { ElMessage.error('保存失败') }
  finally { propSaving.value = false }
}

const handleDelete = (id: string) => {
  ElMessageBox.confirm('确定删除此道具吗？', '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    .then(async () => { try { await plotPropsApi.delete(id); ElMessage.success('道具已删除'); await fetchProps() } catch { ElMessage.error('删除失败') } }).catch(() => {})
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchProps()
})
onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', initBg)
})
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.filter-bar { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }

.prop-detail { .detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } }
.detail-field { label { display: block; font-size: 12px; color: rgba(255,255,255,0.4); margin-bottom: 4px; } span { color: rgba(255,255,255,0.75); font-size: 14px; } }
.props-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.prop-kv { display: flex; align-items: center; background: rgba(255,255,255,0.04); border-radius: 6px; padding: 4px 10px; font-size: 12px; .pk { color: rgba(6,182,212,0.7); margin-right: 6px; } .pv { color: rgba(255,255,255,0.5); } }

::deep(.el-dialog) { --el-dialog-bg-color: #12122a; --el-dialog-border-radius: 16px;
  .el-dialog__header { border-bottom: 1px solid rgba(255,255,255,0.06); padding: 20px 24px; .el-dialog__title { color:#fff; font-size:18px; font-weight:500; } }
  .el-dialog__body { padding: 24px; }
  .el-dialog__footer { border-top: 1px solid rgba(255,255,255,0.06); padding: 16px 24px; }
}
::deep(.el-form-item__label) { color: rgba(255,255,255,0.6); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow:none; &:hover { border-color: rgba(6,182,212,0.3); } &.is-focus { border-color:#06b6d4; box-shadow:0 0 0 1px rgba(6,182,212,0.25); } }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); }
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
::deep(.el-timeline-item__timestamp) { color: rgba(255,255,255,0.35) !important; font-size: 12px; }
::deep(.el-timeline-item__node) { background: #06b6d4; }
</style>
