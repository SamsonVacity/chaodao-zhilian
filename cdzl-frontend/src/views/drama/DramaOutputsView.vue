<script setup lang="ts">
/**
 * 短剧工坊 · 制作成果（/drama/outputs）
 *
 * 只读展示台式机 SPTP 媒体目录服务（D:\SPTP，端口 8791）里的产出：
 *   <小说名>/images|videos|文档
 * 文件永远留在台式机本地；本页走后端同源代理 /api/drama/sptp/*（解决 HTTPS
 * 页面直连 http:// 台式机被浏览器按混合内容拦截的问题），后端只做流式转发。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { NButton, NConfigProvider, NSpin, darkTheme } from 'naive-ui'
import DramaThemeToggle from '@/components/drama/DramaThemeToggle.vue'
import { useDramaTheme } from '@/composables/useDramaTheme'

const { theme } = useDramaTheme()
const naiveTheme = computed(() => (theme.value === 'dark' ? darkTheme : null))

/** 后端同源代理前缀（全局前缀 /api/v1 + drama.controller.ts sptp 路由） */
const SPTP_BASE = '/api/v1/drama/sptp'

interface SptpFile {
  file: string
  url: string
  size: number
  mtime: number
  /** 缩略图地址（仅图片，sptp_server 现场生成 JPEG 缓存） */
  thumb?: string
}
interface SptpNovel {
  novel: string
  images: SptpFile[]
  videos: SptpFile[]
  docs: SptpFile[]
}
interface SptpIndex {
  root: string
  novels: SptpNovel[]
}

/** 图片按文件名前缀「NN-分类名-」分组，无前缀归入「其他」 */
interface ImageGroup {
  key: string
  label: string
  items: SptpFile[]
}

function groupImages(images: SptpFile[]): ImageGroup[] {
  const order: string[] = []
  const map = new Map<string, ImageGroup>()
  for (const im of images) {
    const m = /^(\d{2})-([^-]+)-/.exec(im.file)
    const key = m ? m[1] : 'zz'
    const label = m ? m[2] : '其他图片'
    if (!map.has(key)) {
      map.set(key, { key, label, items: [] })
      order.push(key)
    }
    map.get(key)!.items.push(im)
  }
  return order.map((k) => map.get(k)!)
}

const loading = ref(true)
const err = ref('')
const activeBase = ref('')
const novels = ref<SptpNovel[]>([])
const preview = ref('')

/** 折叠状态：默认全部收起，key = 小说|区块标识 */
const expanded = reactive(new Set<string>())
function toggle(key: string) {
  if (expanded.has(key)) expanded.delete(key)
  else expanded.add(key)
}
function isOpen(key: string) {
  return expanded.has(key)
}

function fmtSize(n: number): string {
  if (n >= 1 << 20) return (n / (1 << 20)).toFixed(1) + ' MB'
  if (n >= 1 << 10) return (n / (1 << 10)).toFixed(0) + ' KB'
  return n + ' B'
}

function fullUrl(f: SptpFile): string {
  return SPTP_BASE + f.url
}

/** 网格用缩略图（无缩略图时回退原图），点击预览仍走原图 */
function thumbUrl(f: SptpFile): string {
  return SPTP_BASE + (f.thumb || f.url)
}

async function load() {
  loading.value = true
  err.value = ''
  try {
    const resp = await fetch(SPTP_BASE + '/')
    if (!resp.ok) throw new Error(`代理返回 ${resp.status}`)
    const idx = (await resp.json()) as SptpIndex
    activeBase.value = SPTP_BASE
    novels.value = idx.novels || []
  } catch (e) {
    err.value =
      'SPTP 媒体服务不可达。确认台式机开着、sptp_server 已运行（8791），且后端能访问 192.168.31.188:8791。'
    if (!/failed|network/i.test(String(e))) err.value += `（${String(e)}）`
  }
  loading.value = false
}

onMounted(load)
</script>

<template>
  <n-config-provider :theme="naiveTheme">
    <div class="dp-outputs">
      <header class="dp-head">
        <div>
          <h1 class="dp-title">制作成果</h1>
          <p class="dp-sub">
            台式机 D:\SPTP 产出 · 服务
            <code v-if="activeBase">{{ activeBase }}</code>
            <span v-else>未连接</span>
          </p>
        </div>
        <div class="dp-actions">
          <n-button size="small" quaternary @click="load">刷新</n-button>
          <n-button size="small" quaternary @click="$router.push('/drama')">创作列表</n-button>
          <DramaThemeToggle />
        </div>
      </header>

      <n-spin v-if="loading" size="small" class="dp-spin" />

      <div v-else-if="err" class="dp-empty">{{ err }}</div>

      <div v-else-if="!novels.length" class="dp-empty">
        D:\SPTP 下还没有小说产出文件夹。
      </div>

      <section v-for="nv in novels" :key="nv.novel" class="dp-novel">
        <button
          class="dp-fold-head dp-novel-fold"
          @click="toggle(nv.novel)"
        >
          <span class="dp-arrow" :class="{ open: isOpen(nv.novel) }">▸</span>
          <span class="dp-novel-name">{{ nv.novel }}</span>
          <span class="dp-count">{{ nv.images.length + nv.videos.length + nv.docs.length }} 项</span>
        </button>

        <template v-if="isOpen(nv.novel)">
          <div v-if="nv.docs.length" class="dp-fold">
            <button class="dp-fold-head" @click="toggle(nv.novel + '|docs')">
              <span class="dp-arrow" :class="{ open: isOpen(nv.novel + '|docs') }">▸</span>
              文档（{{ nv.docs.length }}）
            </button>
            <ul v-show="isOpen(nv.novel + '|docs')" class="dp-docs">
              <li v-for="d in nv.docs" :key="d.url">
                <a :href="fullUrl(d)" target="_blank" rel="noopener">{{ d.file }}</a>
                <span class="dp-size">{{ fmtSize(d.size) }}</span>
              </li>
            </ul>
          </div>

          <div v-for="g in groupImages(nv.images)" :key="g.key" class="dp-fold">
            <button class="dp-fold-head" @click="toggle(nv.novel + '|' + g.key)">
              <span class="dp-arrow" :class="{ open: isOpen(nv.novel + '|' + g.key) }">▸</span>
              {{ g.label }}（{{ g.items.length }}）
            </button>
            <div v-show="isOpen(nv.novel + '|' + g.key)" class="dp-grid">
              <figure v-for="im in g.items" :key="im.url" class="dp-card">
                <img
                  :src="thumbUrl(im)"
                  :alt="im.file"
                  loading="lazy"
                  @click="preview = fullUrl(im)"
                />
                <figcaption>{{ im.file }} · {{ fmtSize(im.size) }}</figcaption>
              </figure>
            </div>
          </div>

          <div v-if="nv.videos.length" class="dp-fold">
            <button class="dp-fold-head" @click="toggle(nv.novel + '|videos')">
              <span class="dp-arrow" :class="{ open: isOpen(nv.novel + '|videos') }">▸</span>
              视频（{{ nv.videos.length }}）
            </button>
            <div v-show="isOpen(nv.novel + '|videos')" class="dp-grid">
              <figure v-for="v in nv.videos" :key="v.url" class="dp-card">
                <video :src="fullUrl(v)" controls preload="metadata"></video>
                <figcaption>{{ v.file }} · {{ fmtSize(v.size) }}</figcaption>
              </figure>
            </div>
          </div>
        </template>
      </section>

      <div v-if="preview" class="dp-lightbox" @click="preview = ''">
        <img :src="preview" alt="预览" />
      </div>
    </div>
  </n-config-provider>
</template>

<style scoped>
.dp-outputs {
  --dpo-bg: #f5f6f8;
  --dpo-card: #ffffff;
  --dpo-line: #e3e5e8;
  --dpo-text: #1c1e21;
  --dpo-sub: #8a8f99;
  min-height: 100vh;
  background: var(--dpo-bg);
  color: var(--dpo-text);
  padding: 20px 24px 48px;
}
.dp-outputs:global(.dark),
:global(.dark) .dp-outputs {
  --dpo-bg: #14161a;
  --dpo-card: #1d2025;
  --dpo-line: #2c3037;
  --dpo-text: #e8eaed;
  --dpo-sub: #8a8f99;
}
.dp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.dp-title {
  font-size: 20px;
  font-weight: 700;
  margin: 0;
}
.dp-sub {
  font-size: 12px;
  color: var(--dpo-sub);
  margin: 4px 0 0;
}
.dp-sub code {
  background: var(--dpo-card);
  border: 1px solid var(--dpo-line);
  border-radius: 4px;
  padding: 1px 6px;
}
.dp-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dp-spin {
  margin: 48px auto;
  display: block;
}
.dp-empty {
  background: var(--dpo-card);
  border: 1px dashed var(--dpo-line);
  border-radius: 10px;
  padding: 32px;
  text-align: center;
  color: var(--dpo-sub);
  font-size: 13px;
}
.dp-novel {
  background: var(--dpo-card);
  border: 1px solid var(--dpo-line);
  border-radius: 12px;
  padding: 10px 20px 16px;
  margin-bottom: 20px;
}
.dp-fold {
  margin-top: 4px;
}
.dp-fold-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--dpo-text);
  font-size: 14px;
  font-weight: 600;
  padding: 10px 8px;
  margin: 0;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
}
.dp-fold-head:hover {
  background: var(--dpo-bg);
}
.dp-arrow {
  display: inline-block;
  color: var(--dpo-sub);
  transition: transform 0.15s ease;
  font-size: 12px;
}
.dp-arrow.open {
  transform: rotate(90deg);
}
.dp-count {
  color: var(--dpo-sub);
  font-size: 12px;
  font-weight: 400;
}
.dp-novel-fold .dp-novel-name {
  font-size: 16px;
  margin: 0;
}
.dp-sec {
  font-size: 12px;
  color: var(--dpo-sub);
  margin: 16px 0 8px;
  text-transform: none;
}
.dp-fold .dp-grid,
.dp-fold .dp-docs {
  margin: 4px 8px 12px;
}
.dp-docs {
  list-style: none;
  margin: 0;
  padding: 0;
}
.dp-docs li {
  font-size: 13px;
  padding: 4px 0;
  border-bottom: 1px solid var(--dpo-line);
}
.dp-docs a {
  color: #2563eb;
  text-decoration: none;
}
.dp-docs a:hover {
  text-decoration: underline;
}
.dp-size {
  color: var(--dpo-sub);
  font-size: 11px;
  margin-left: 8px;
}
.dp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 12px;
}
.dp-card {
  margin: 0;
  background: var(--dpo-bg);
  border: 1px solid var(--dpo-line);
  border-radius: 8px;
  overflow: hidden;
}
.dp-card img {
  width: 100%;
  aspect-ratio: 4 / 5;
  object-fit: cover;
  display: block;
  cursor: zoom-in;
}
.dp-card video {
  width: 100%;
  aspect-ratio: 9 / 16;
  display: block;
  background: #000;
}
.dp-card figcaption {
  font-size: 11px;
  color: var(--dpo-sub);
  padding: 6px 8px;
  word-break: break-all;
}
.dp-lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  cursor: zoom-out;
}
.dp-lightbox img {
  max-width: 92vw;
  max-height: 92vh;
  border-radius: 8px;
}
</style>
