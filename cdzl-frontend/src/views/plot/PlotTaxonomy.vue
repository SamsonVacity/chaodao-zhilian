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
          <n-breadcrumb-item><span class="breadcrumb-current">分类体系</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🗂️ 分类体系</h2>
        <p class="page-desc">网文流派分类树 & 开篇模式画像，为创作提供参考坐标系。</p>

        <!-- Tab -->
        <div class="tab-bar">
          <button :class="['tab-btn', { active: activeTab === 'genres' }]" @click="activeTab = 'genres'">📚 流派分类</button>
          <button :class="['tab-btn', { active: activeTab === 'openings' }]" @click="activeTab = 'openings'">🚀 开篇模式</button>
        </div>

        <!-- ===== 流派分类 ===== -->
        <div v-if="activeTab === 'genres'">
          <div v-if="loading.genres" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="genres.length === 0" class="empty-area">
            <div class="empty-icon">📚</div>
            <p>暂无流派数据</p>
          </div>
          <div v-else class="genre-grid">
            <div v-for="g in genres" :key="g.id || g.name" class="genre-card" @click="selectGenre(g)">
              <div class="genre-icon">{{ genreIcon(g.name || g.title) }}</div>
              <div class="genre-info">
                <h4 class="genre-name">{{ g.name || g.title }}</h4>
                <p class="genre-desc">{{ g.description || '--' }}</p>
              </div>
              <div v-if="g.subGenres?.length" class="genre-count">{{ g.subGenres.length }} 子类</div>
            </div>
          </div>
        </div>

        <!-- ===== 开篇模式 ===== -->
        <div v-if="activeTab === 'openings'">
          <div v-if="loading.openings" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="openingProfiles.length === 0" class="empty-area">
            <div class="empty-icon">🚀</div>
            <p>暂无开篇模式数据</p>
          </div>
          <div v-else class="opening-grid">
            <div v-for="p in openingProfiles" :key="p.id || p.name" class="opening-card" @click="showOpeningDetail(p)">
              <div class="opening-header">
                <h4 class="opening-name">{{ p.name || p.title }}</h4>
                <n-tag v-if="p.genre" size="tiny" :bordered="false" type="info">{{ p.genre }}</n-tag>
              </div>
              <p class="opening-desc">{{ p.description || '--' }}</p>
              <div v-if="p.keyElements?.length" class="opening-elements">
                <n-tag v-for="(el, i) in p.keyElements" :key="i" size="tiny" :bordered="false" type="info">{{ el }}</n-tag>
              </div>
              <div class="opening-footer">
                <span v-if="p.difficulty" class="opening-diff">难度：{{ '⭐'.repeat(Math.min(p.difficulty, 5)) }}</span>
                <span v-if="p.popularity" class="opening-pop">热度：{{ p.popularity }}/10</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 流派详情弹窗 -->
        <el-dialog v-model="showGenreDetail" :title="selectedGenre?.name || selectedGenre?.title || '流派详情'" width="600px" destroy-on-close class="dark-dialog">
          <div v-if="selectedGenre" class="detail-content">
            <p class="detail-desc">{{ selectedGenre.description }}</p>
            <div v-if="selectedGenre.subGenres?.length" class="detail-subgenres">
              <h4>子分类</h4>
              <div class="subgenre-list">
                <div v-for="sg in selectedGenre.subGenres" :key="sg.id || sg.name" class="subgenre-item">
                  <span class="sg-name">{{ sg.name || sg.title }}</span>
                  <span v-if="sg.description" class="sg-desc">{{ sg.description }}</span>
                </div>
              </div>
            </div>
            <div v-if="selectedGenre.traits?.length" class="detail-traits">
              <h4>特征标签</h4>
              <div class="trait-tags">
                <n-tag v-for="t in selectedGenre.traits" :key="t" size="small" :bordered="false" type="info">{{ t }}</n-tag>
              </div>
            </div>
          </div>
        </el-dialog>

        <!-- 开篇模式详情弹窗 -->
        <el-dialog v-model="showOpeningDetailDialog" :title="selectedOpening?.name || selectedOpening?.title || '开篇模式'" width="600px" destroy-on-close class="dark-dialog">
          <div v-if="selectedOpening" class="detail-content">
            <p class="detail-desc">{{ selectedOpening.description }}</p>
            <div v-if="selectedOpening.genre" class="detail-meta"><span class="meta-label">适用流派：</span><n-tag size="small" :bordered="false" type="info">{{ selectedOpening.genre }}</n-tag></div>
            <div v-if="selectedOpening.keyElements?.length" class="detail-section">
              <h4>核心要素</h4>
              <ul class="element-list">
                <li v-for="(el, i) in selectedOpening.keyElements" :key="i">{{ el }}</li>
              </ul>
            </div>
            <div v-if="selectedOpening.example" class="detail-section">
              <h4>示例</h4>
              <div class="example-box">{{ selectedOpening.example }}</div>
            </div>
            <div class="detail-stats-row">
              <div class="ds-item"><span class="ds-label">难度</span><span class="ds-val">{{ '⭐'.repeat(Math.min(selectedOpening.difficulty || 0, 5)) || '--' }}</span></div>
              <div class="ds-item"><span class="ds-label">热度</span><span class="ds-val">{{ selectedOpening.popularity ?? '--' }}/10</span></div>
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
import { ElMessage } from 'element-plus'
import { Loading } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotTaxonomyApi } from '@/api/plot/taxonomy'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')
const activeTab = ref('genres')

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

const genreIcon = (name: string) => {
  const m: any = { '仙侠': '⚔️', '玄幻': '🐉', '都市': '🏙️', '历史': '📜', '科幻': '🚀', '言情': '💕', '悬疑': '🔍', '游戏': '🎮', '武侠': '🗡️', '军事': '🎖️' }
  for (const [k, v] of Object.entries(m)) { if (name?.includes(k)) return v }
  return '📚'
}

// ===== 数据 =====
const loading = ref({ genres: false, openings: false })

// 流派
interface GenreItem { id?: string; name?: string; title?: string; description?: string; subGenres?: any[]; traits?: string[] }
const genres = ref<GenreItem[]>([])
const showGenreDetail = ref(false)
const selectedGenre = ref<GenreItem | null>(null)

const fetchGenres = async () => {
  loading.value.genres = true
  try {
    const res: any = await plotTaxonomyApi.getTree()
    const data = res?.data || res
    genres.value = Array.isArray(data) ? data : (data?.genres || data?.items || [])
  } catch { genres.value = getDefaultGenres() }
  finally { loading.value.genres = false }
}

const selectGenre = (g: GenreItem) => { selectedGenre.value = g; showGenreDetail.value = true }

// 开篇模式
interface OpeningProfile { id?: string; name?: string; title?: string; description?: string; genre?: string; keyElements?: string[]; example?: string; difficulty?: number; popularity?: number }
const openingProfiles = ref<OpeningProfile[]>([])
const showOpeningDetailDialog = ref(false)
const selectedOpening = ref<OpeningProfile | null>(null)

const fetchOpenings = async () => {
  loading.value.openings = true
  try {
    const res: any = await plotTaxonomyApi.getOpeningProfiles()
    const data = res?.data || res
    openingProfiles.value = Array.isArray(data) ? data : (data?.profiles || data?.items || [])
  } catch { openingProfiles.value = getDefaultOpenings() }
  finally { loading.value.openings = false }
}

const showOpeningDetail = (p: OpeningProfile) => { selectedOpening.value = p; showOpeningDetailDialog.value = true }

// 默认数据（后端不可用时的降级展示）
const getDefaultGenres = (): GenreItem[] => [
  { name: '仙侠', description: '修仙问道，长生逍遥。以中国传统道教文化为根基，讲述凡人逆天修仙的故事。', subGenres: [{ name: '古典仙侠', description: '传统修仙体系，宗门争斗' }, { name: '现代修仙', description: '现代背景下的修仙故事' }, { name: '洪荒流', description: '洪荒神话背景，圣人大道' }], traits: ['修炼体系', '渡劫飞升', '法宝灵兽', '宗门恩怨'] },
  { name: '玄幻', description: '天马行空的东方幻想世界，力量体系自由奔放。', subGenres: [{ name: '东方玄幻', description: '以东方文化为背景的幻想' }, { name: '异界大陆', description: '穿越到异世界的冒险' }, { name: '高武世界', description: '武道极致，破碎虚空' }], traits: ['斗气魔法', '血脉天赋', '学院竞技', '位面战争'] },
  { name: '都市', description: '现代都市背景下的人生百态，贴近现实的幻想与奋斗。', subGenres: [{ name: '都市异能', description: '隐藏在现代的异能者' }, { name: '重生逆袭', description: '重生回过去改变命运' }, { name: '商战职场', description: '商场如战场' }], traits: ['都市生活', '商战博弈', '系统流', '神豪'] },
  { name: '历史', description: '以历史为背景，演绎家国天下的宏大叙事。', subGenres: [{ name: '架空历史', description: '类似但不等于真实历史' }, { name: '穿越历史', description: '现代人穿越到古代' }, { name: '历史传奇', description: '真实历史人物传奇' }], traits: ['权谋智斗', '科举仕途', '战争史诗', '种田发展'] },
  { name: '科幻', description: '探索未来科技与人类命运的无限可能。', subGenres: [{ name: '星际文明', description: '宇宙尺度的文明碰撞' }, { name: '末日废土', description: '末日后的生存' }, { name: '赛博朋克', description: '高科技低生活' }], traits: ['星际航行', 'AI觉醒', '基因改造', '虚拟现实'] },
  { name: '言情', description: '细腻动人的爱情故事，直击心灵的情感共鸣。', subGenres: [{ name: '现代言情', description: '现代背景的爱情' }, { name: '古代言情', description: '古装背景的爱情' }, { name: '纯爱', description: '纯粹的爱情故事' }], traits: ['虐恋情深', '先婚后爱', '追妻火葬场', '甜宠'] },
  { name: '悬疑', description: '层层递进的谜题，扣人心弦的推理之旅。', subGenres: [{ name: '刑侦推理', description: '案件侦破' }, { name: '灵异惊悚', description: '超自然恐怖' }, { name: '心理悬疑', description: '人性与心理的博弈' }], traits: ['本格推理', '反转', '连环案件', '心理博弈'] },
  { name: '游戏', description: '以游戏世界为舞台的冒险与竞技。', subGenres: [{ name: '网游竞技', description: '网络游戏中的故事' }, { name: '电竞', description: '电子竞技职业赛场' }, { name: '游戏异界', description: '进入游戏世界的冒险' }], traits: ['升级打怪', '职业联赛', '虚拟现实游戏', '副本攻略'] },
  { name: '武侠', description: '刀光剑影的江湖，快意恩仇的侠义精神。', subGenres: [{ name: '传统武侠', description: '金古梁温式传统' }, { name: '新派武侠', description: '融合现代元素' }, { name: '国术', description: '现实向武术格斗' }], traits: ['内功心法', '江湖门派', '侠义精神', '恩怨情仇'] },
  { name: '军事', description: '铁血与硝烟中的英雄史诗。', subGenres: [{ name: '战争历史', description: '历史战争' }, { name: '特种兵', description: '现代特种作战' }, { name: '谍战', description: '隐蔽战线的较量' }], traits: ['战术策略', '铁血军魂', '装备科技', '家国情怀'] },
]

const getDefaultOpenings = (): OpeningProfile[] => [
  { name: '废柴逆袭', description: '主角开局弱小，遭受欺凌，但通过奇遇或觉醒一步步变强，最终站在世界巅峰。', genre: '仙侠/玄幻', keyElements: ['低起点身份', '金手指获得', '打脸反派', '步步登顶'], difficulty: 2, popularity: 9 },
  { name: '重生复仇', description: '主角死后重生回到过去，利用前世记忆改变命运、报复仇敌。', genre: '都市/历史', keyElements: ['死亡重生', '前世记忆', '仇敌名单', '步步为营'], difficulty: 3, popularity: 8 },
  { name: '系统降临', description: '主角被系统选中，通过完成任务获得奖励，迅速崛起。', genre: '都市/玄幻', keyElements: ['系统绑定', '任务发布', '奖励机制', '属性面板'], difficulty: 1, popularity: 9 },
  { name: '扮猪吃虎', description: '主角隐藏实力，被人轻视后展现出碾压级别的力量，制造强烈反差。', genre: '全流派', keyElements: ['隐藏身份', '实力碾压', '众人震惊', '身份揭露'], difficulty: 3, popularity: 8 },
  { name: '退婚流', description: '开局被退婚/被抛弃，随后证明自己才是真正的天才/强者。', genre: '仙侠/玄幻', keyElements: ['退婚/被弃', '当众羞辱', '三年之约', '逆转证明'], difficulty: 2, popularity: 7 },
  { name: '穿越种田', description: '主角穿越到古代/异界，从零开始发展建设，过着温馨平实的日子。', genre: '历史/异界', keyElements: ['穿越设定', '技术引入', '经济发展', '日常温馨'], difficulty: 2, popularity: 7 },
  { name: '悬疑探案', description: '开篇出现神秘案件/死亡事件，主角卷入其中开始调查。', genre: '悬疑', keyElements: ['神秘事件', '线索碎片', '嫌疑人', '反转结局'], difficulty: 4, popularity: 6 },
  { name: '末世求生', description: '世界末日降临，主角在残酷环境中挣扎求生，建立新秩序。', genre: '科幻/都市', keyElements: ['末日降临', '资源匮乏', '人性考验', '基地建设'], difficulty: 3, popularity: 7 },
]

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchGenres(); fetchOpenings()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

// 流派网格
.genre-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.genre-card {
  display: flex; align-items: center; gap: 14px; padding: 18px 20px;
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px;
  cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); transform: translateY(-2px); }
}
.genre-icon { font-size: 32px; flex-shrink: 0; }
.genre-info { flex: 1; min-width: 0; }
.genre-name { font-size: 15px; font-weight: 600; color: #fff; margin-bottom: 4px; }
.genre-desc { font-size: 12px; color: rgba(255,255,255,0.4); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.genre-count { font-size: 12px; color: #06b6d4; white-space: nowrap; padding: 4px 10px; background: rgba(6,182,212,0.1); border-radius: 20px; }

// 开篇模式
.opening-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.opening-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px;
  cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); transform: translateY(-2px); }
}
.opening-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; gap: 8px; }
.opening-name { font-size: 15px; font-weight: 600; color: #fff; }
.opening-desc { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.5; margin-bottom: 12px; }
.opening-elements { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.opening-footer { display: flex; justify-content: space-between; align-items: center; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.05); }
.opening-diff { font-size: 12px; color: rgba(255,255,255,0.4); }
.opening-pop { font-size: 12px; color: #f59e0b; }

// 弹窗详情
.detail-content { color: rgba(255,255,255,0.7); }
.detail-desc { font-size: 14px; line-height: 1.7; margin-bottom: 18px; color: rgba(255,255,255,0.55); }
.detail-meta { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
.meta-label { font-size: 13px; color: rgba(255,255,255,0.4); }

.detail-subgenres, .detail-traits, .detail-section { margin-bottom: 18px;
  h4 { font-size: 13px; color: rgba(255,255,255,0.5); margin-bottom: 10px; }
}
.subgenre-list { display: flex; flex-direction: column; gap: 8px; }
.subgenre-item { padding: 10px 14px; background: rgba(0,0,0,0.2); border-radius: 8px; }
.sg-name { font-size: 14px; color: #fff; font-weight: 500; display: block; margin-bottom: 2px; }
.sg-desc { font-size: 12px; color: rgba(255,255,255,0.35); }
.trait-tags { display: flex; gap: 6px; flex-wrap: wrap; }

.element-list { list-style: none; padding: 0;
  li { padding: 8px 14px; background: rgba(0,0,0,0.2); border-radius: 6px; margin-bottom: 6px; font-size: 13px; color: rgba(255,255,255,0.6);
    &::before { content: '▸ '; color: #06b6d4; }
  }
}
.example-box { padding: 16px; background: rgba(0,0,0,0.25); border-radius: 8px; border: 1px solid rgba(255,255,255,0.05); font-size: 13px; color: rgba(255,255,255,0.55); line-height: 1.7; font-style: italic; }

.detail-stats-row { display: flex; gap: 24px; margin-top: 16px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.06); }
.ds-item { display: flex; align-items: center; gap: 8px; }
.ds-label { font-size: 13px; color: rgba(255,255,255,0.4); }
.ds-val { font-size: 14px; color: #fff; font-weight: 500; }
</style>
