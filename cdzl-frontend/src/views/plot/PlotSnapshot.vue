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
          <n-breadcrumb-item><span class="breadcrumb-current">快照管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📸 统一快照</h2>
        <p class="page-desc">保存小说全状态快照，随时回滚到任意历史版本。</p>

        <div class="toolbar">
          <span class="toolbar-title">快照列表（共 {{ snapshots.length }} 个）</span>
          <el-button type="primary" size="small" @click="openCreateDialog">
            <el-icon><Camera /></el-icon>创建快照
          </el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="snapshots.length === 0" class="empty-area">
          <div class="empty-icon">📸</div>
          <p>暂无快照</p>
          <p style="font-size:12px;color:rgba(255,255,255,0.3)">创建快照保存当前所有状态</p>
        </div>
        <div v-else class="snapshot-grid">
          <div v-for="s in snapshots" :key="s.id" class="snapshot-card" @click="showDetail(s)">
            <div class="snap-top">
              <div class="snap-icon">📸</div>
              <div class="snap-info">
                <h4 class="snap-label">{{ s.label || '未命名快照' }}</h4>
                <p class="snap-desc">{{ s.description || '无描述' }}</p>
              </div>
            </div>
            <div class="snap-stats">
              <span class="snap-stat">📖 {{ s.chapterCount || 0 }} 章</span>
              <span class="snap-stat">👤 {{ s.characterCount || 0 }} 角色</span>
              <span class="snap-stat">📝 {{ s.foreshadowCount || 0 }} 伏笔</span>
            </div>
            <div class="snap-footer">
              <span class="snap-time">{{ formatTime(s.createdAt) }}</span>
              <div class="snap-actions">
                <el-button size="small" text type="primary" @click.stop="rollback(s.id)">回滚</el-button>
                <el-popconfirm title="确定删除此快照？" @confirm="deleteSnapshot(s.id)" @click.stop>
                  <template #reference><el-button size="small" text type="danger">删除</el-button></template>
                </el-popconfirm>
              </div>
            </div>
          </div>
        </div>

        <!-- 创建快照弹窗 -->
        <el-dialog v-model="showCreateDialog" title="创建快照" width="450px" destroy-on-close class="dark-dialog">
          <el-form ref="createFormRef" :model="createForm" label-width="80px" class="dark-form">
            <el-form-item label="标签"><el-input v-model="createForm.label" placeholder="如：第3章完成后" maxlength="100" /></el-form-item>
            <el-form-item label="描述"><el-input v-model="createForm.description" type="textarea" :rows="3" placeholder="快照说明..." /></el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="showCreateDialog = false">取消</el-button>
            <el-button type="primary" :loading="creating" @click="createSnapshot">创建</el-button>
          </template>
        </el-dialog>

        <!-- 快照详情弹窗 -->
        <el-dialog v-model="showDetailDialog" title="快照详情" width="600px" destroy-on-close class="dark-dialog">
          <div v-if="detailSnapshot" class="detail-content">
            <div class="detail-header">
              <h3>{{ detailSnapshot.label || '未命名快照' }}</h3>
              <span class="detail-time">{{ formatTime(detailSnapshot.createdAt) }}</span>
            </div>
            <p v-if="detailSnapshot.description" class="detail-desc">{{ detailSnapshot.description }}</p>
            <div class="detail-stats">
              <div class="dstat"><span class="dstat-val">{{ detailSnapshot.chapterCount || 0 }}</span><span class="dstat-label">章节</span></div>
              <div class="dstat"><span class="dstat-val">{{ detailSnapshot.characterCount || 0 }}</span><span class="dstat-label">角色</span></div>
              <div class="dstat"><span class="dstat-val">{{ detailSnapshot.foreshadowCount || 0 }}</span><span class="dstat-label">伏笔</span></div>
            </div>
            <div v-if="detailSnapshot.chapterPointers?.length" class="detail-chapters">
              <h4>包含章节</h4>
              <div class="chapter-tags">
                <n-tag v-for="ch in detailSnapshot.chapterPointers" :key="ch" size="small" :bordered="false" type="info">{{ ch }}</n-tag>
              </div>
            </div>
            <div class="detail-actions">
              <el-button type="warning" @click="rollback(detailSnapshot.id)">回滚到此快照</el-button>
              <el-popconfirm title="确定删除？" @confirm="deleteSnapshot(detailSnapshot.id); showDetailDialog = false">
                <template #reference><el-button type="danger">删除</el-button></template>
              </el-popconfirm>
            </div>
          </div>
        </el-dialog>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Camera } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotSnapshotsApi } from '@/api/plot/snapshot'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')

// ===== 星空背景 =====
const bgCanvas = ref<HTMLCanvasElement | null>(null)
let animFrame: number | null = null
let W = 0, H = 0
interface BgStar { x: number; y: number; r: number; alpha: number; speed: number; phase: number }
const bgStars: BgStar[] = []
const initBg = () => {
  const c = bgCanvas.value; if (!c) return; W = c.width = window.innerWidth; H = c.height = window.innerHeight
  bgStars.length = 0
  for (let i = 0; i < 100; i++) bgStars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.3, alpha: Math.random() * 0.5 + 0.2, speed: Math.random() * 0.0003 + 0.0001, phase: Math.random() * Math.PI * 2 })
}
const drawBg = (t: number) => {
  const c = bgCanvas.value; if (!c) return
  const ctx = c.getContext('2d'); if (!ctx) return; ctx.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H / 2, pulse = 1 + 0.1 * Math.sin(t * 0.0005), glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)'); glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)'); glow.addColorStop(1, 'transparent')
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill()
  bgStars.forEach(s => { const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill() })
}
const animate = (t: number) => { drawBg(t); animFrame = requestAnimationFrame(animate) }

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

// ===== 数据 =====
interface SnapshotItem {
  id: string; label?: string; description?: string; chapterCount?: number; characterCount?: number;
  foreshadowCount?: number; chapterPointers?: string[]; createdAt?: string;
}
const snapshots = ref<SnapshotItem[]>([])
const loading = ref(false)

const fetchSnapshots = async () => {
  loading.value = true
  try { const res: any = await plotSnapshotsApi.list(novelId.value); snapshots.value = Array.isArray(res) ? res : (res?.data || []) }
  catch { ElMessage.error('加载快照失败') }
  finally { loading.value = false }
}

// 创建
const showCreateDialog = ref(false)
const creating = ref(false)
const createFormRef = ref<any>(null)
const createForm = ref({ label: '', description: '' })

const openCreateDialog = () => { createForm.value = { label: '', description: '' }; showCreateDialog.value = true }

const createSnapshot = async () => {
  creating.value = true
  try {
    await plotSnapshotsApi.create(novelId.value, createForm.value)
    ElMessage.success('快照已创建')
    showCreateDialog.value = false
    await fetchSnapshots()
  } catch { ElMessage.error('创建失败') }
  finally { creating.value = false }
}

// 详情
const showDetailDialog = ref(false)
const detailSnapshot = ref<SnapshotItem | null>(null)
const showDetail = (s: SnapshotItem) => { detailSnapshot.value = s; showDetailDialog.value = true }

// 回滚
const rollback = async (id: string) => {
  try {
    await ElMessageBox.confirm('回滚将恢复到此快照状态，当前未保存的修改将丢失。确定继续？', '确认回滚', { type: 'warning', confirmButtonText: '确定回滚', cancelButtonText: '取消' })
    await plotSnapshotsApi.rollback(novelId.value, id)
    ElMessage.success('已回滚')
    showDetailDialog.value = false
    await fetchSnapshots()
  } catch { /* 用户取消 */ }
}

// 删除
const deleteSnapshot = async (id: string) => {
  try {
    await plotSnapshotsApi.delete(novelId.value, id)
    ElMessage.success('已删除')
    await fetchSnapshots()
  } catch { ElMessage.error('删除失败') }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchSnapshots()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

.snapshot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
.snapshot-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px;
  cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); transform: translateY(-2px); }
}
.snap-top { display: flex; gap: 14px; margin-bottom: 14px; }
.snap-icon { font-size: 32px; flex-shrink: 0; }
.snap-info { flex: 1; min-width: 0; }
.snap-label { font-size: 15px; font-weight: 600; color: #fff; margin-bottom: 4px; }
.snap-desc { font-size: 13px; color: rgba(255,255,255,0.4); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.snap-stats { display: flex; gap: 16px; margin-bottom: 14px; }
.snap-stat { font-size: 12px; color: rgba(255,255,255,0.45); }
.snap-footer { display: flex; align-items: center; justify-content: space-between; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.05); }
.snap-time { font-size: 11px; color: rgba(255,255,255,0.25); }
.snap-actions { display: flex; gap: 4px; }

// 详情弹窗
.detail-content { color: rgba(255,255,255,0.7); }
.detail-header { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px;
  h3 { font-size: 18px; color: #fff; }
}
.detail-time { font-size: 12px; color: rgba(255,255,255,0.3); }
.detail-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 18px; }
.detail-stats { display: flex; gap: 20px; margin-bottom: 18px; }
.dstat { text-align: center; padding: 14px 24px; background: rgba(255,255,255,0.04); border-radius: 10px; border: 1px solid rgba(255,255,255,0.04); }
.dstat-val { font-size: 24px; font-weight: 700; color: #06b6d4; display: block; }
.dstat-label { font-size: 12px; color: rgba(255,255,255,0.35); }
.detail-chapters { margin-bottom: 16px;
  h4 { font-size: 13px; color: rgba(255,255,255,0.5); margin-bottom: 8px; }
}
.chapter-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.detail-actions { display: flex; gap: 10px; margin-top: 20px; padding-top: 16px; border-top: 1px solid rgba(255,255,255,0.06); }
</style>
