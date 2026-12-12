<script setup lang="ts">
/**
 * 短剧工坊 · 成片（/drama/:id?tab=media 的内嵌面板）
 *
 * 只读展示台式机 SPTP 媒体目录服务（D:\SPTP，端口 8791）里的产出：
 *   <小说名>/images|videos|文档
 *
 * 文件永远留在台式机本地；本面板走后端同源代理 /api/v1/drama/sptp/*（解决 HTTPS
 * 页面直连 http:// 台式机被浏览器按混合内容拦截的问题），后端只做流式转发。
 *
 * 原来是独立的 /drama/outputs 整页（带自己的标题栏和 100vh 高度），
 * 合并进项目页后去掉整页外壳：高度交给外层栅格，自己内部滚动。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { NButton, NConfigProvider, NSpin, darkTheme } from 'naive-ui'
import { useDramaTheme } from '@/composables/useDramaTheme'

const props = withDefaults(
  defineProps<{
    /** 项目标题：同名小说目录自动展开，省得每次手点 */
    novelHint?: string
  }>(),
  { novelHint: '' }
)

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
const root = ref('')
const novels = ref<SptpNovel[]>([])
const preview = ref('')

/** 折叠状态：key = 小说|区块标识 */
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

const totalCount = computed(() =>
  novels.value.reduce((n, v) => n + v.images.length + v.videos.length + v.docs.length, 0)
)

async function load() {
  loading.value = true
  err.value = ''
  try {
    const resp = await fetch(SPTP_BASE + '/')
    if (!resp.ok) throw new Error(`代理返回 ${resp.status}`)
    const idx = (await resp.json()) as SptpIndex
    root.value = idx.root || ''
    novels.value = idx.novels || []
    autoExpand()
  } catch (e) {
    err.value =
      'SPTP 媒体服务不可达。确认台式机开着、sptp_server 已运行（8791），且后端能访问台式机的 8791 端口。'
    if (!/failed|network/i.test(String(e))) err.value += `（${String(e)}）`
  }
  loading.value = false
}

/** 同名小说自动展开：进这个项目的人多半就是想看这本书的片 */
function autoExpand() {
  const hint = (props.novelHint || '').replace(/\s+/g, '')
  if (!hint) return
  const hit = novels.value.find((n) => n.novel.replace(/\s+/g, '') === hint)
  if (hit) expanded.add(hit.novel)
}

watch(() => props.novelHint, autoExpand)

onMounted(load)
</script>

<template>
  <n-config-provider :theme="naiveTheme">
    <div class="dm drama-root" :data-drama-theme="theme">
      <div class="dm-bar">
        <span class="dm-bar-t">台式机产出</span>
        <code v-if="root" class="dm-root">{{ root }}</code>
        <span class="dm-cnt">{{ loading ? '扫描中…' : `${novels.length} 部 · ${totalCount} 项` }}</span>
        <n-button size="tiny" quaternary @click="load">重新扫描</n-button>
      </div>

      <n-spin v-if="loading" size="small" class="dm-spin" />

      <div v-else-if="err" class="dm-empty">{{ err }}</div>

      <div v-else-if="!novels.length" class="dm-empty">
        SPTP 目录下还没有小说产出文件夹（<code>D:\SPTP\&lt;小说名&gt;\images|videos|文档</code>）。
      </div>

      <div v-else class="dm-body">
        <section v-for="nv in novels" :key="nv.novel" class="dm-novel">
          <button class="dm-fold-hd dm-novel-hd" @click="toggle(nv.novel)">
            <span class="dm-arrow" :class="{ open: isOpen(nv.novel) }">▸</span>
            <span class="dm-novel-n">{{ nv.novel }}</span>
            <span class="dm-cnt">
              {{ nv.images.length }} 图 · {{ nv.videos.length }} 片 · {{ nv.docs.length }} 文档
            </span>
          </button>

          <template v-if="isOpen(nv.novel)">
            <div v-if="nv.videos.length" class="dm-fold">
              <button class="dm-fold-hd" @click="toggle(nv.novel + '|videos')">
                <span class="dm-arrow" :class="{ open: isOpen(nv.novel + '|videos') }">▸</span>
                视频（{{ nv.videos.length }}）
              </button>
              <div v-show="isOpen(nv.novel + '|videos')" class="dm-grid">
                <figure v-for="v in nv.videos" :key="v.url" class="dm-card">
                  <video :src="fullUrl(v)" controls preload="metadata" />
                  <figcaption>{{ v.file }} · {{ fmtSize(v.size) }}</figcaption>
                </figure>
              </div>
            </div>

            <div v-for="g in groupImages(nv.images)" :key="g.key" class="dm-fold">
              <button class="dm-fold-hd" @click="toggle(nv.novel + '|' + g.key)">
                <span class="dm-arrow" :class="{ open: isOpen(nv.novel + '|' + g.key) }">▸</span>
                {{ g.label }}（{{ g.items.length }}）
              </button>
              <div v-show="isOpen(nv.novel + '|' + g.key)" class="dm-grid">
                <figure v-for="im in g.items" :key="im.url" class="dm-card">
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

            <div v-if="nv.docs.length" class="dm-fold">
              <button class="dm-fold-hd" @click="toggle(nv.novel + '|docs')">
                <span class="dm-arrow" :class="{ open: isOpen(nv.novel + '|docs') }">▸</span>
                文档（{{ nv.docs.length }}）
              </button>
              <ul v-show="isOpen(nv.novel + '|docs')" class="dm-docs">
                <li v-for="d in nv.docs" :key="d.url">
                  <a :href="fullUrl(d)" target="_blank" rel="noopener">{{ d.file }}</a>
                  <span class="dm-size">{{ fmtSize(d.size) }}</span>
                </li>
              </ul>
            </div>
          </template>
        </section>
      </div>

      <div v-if="preview" class="dm-lightbox" @click="preview = ''">
        <img :src="preview" alt="预览" />
      </div>
    </div>
  </n-config-provider>
</template>

<style scoped>
.dm {
  --dm-line: var(--dr-line);
  --dm-line-2: var(--dr-line-2);
  --dm-t1: var(--dr-text-1);
  --dm-t2: var(--dr-text-2);
  --dm-t3: var(--dr-text-3);
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  background: var(--dr-bg);
  color: var(--dm-t1);
  overflow: hidden;
}

/* 顶条：服务地址 + 数量 + 刷新 */
.dm-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--dm-line-2);
  flex: none;
}
.dm-bar-t { font-size: 12px; font-weight: 600; color: var(--dm-t1); }
.dm-root {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  color: var(--dm-t3);
  background: var(--dr-code-bg);
  border-radius: 4px;
  padding: 1px 6px;
}
.dm-cnt { font-size: 11px; color: var(--dm-t3); font-variant-numeric: tabular-nums; }
.dm-bar .dm-cnt { margin-left: auto; }

.dm-spin { margin: 48px auto; display: block; }
.dm-empty {
  margin: 24px 16px;
  border: 1px dashed var(--dm-line);
  border-radius: 10px;
  padding: 28px 20px;
  text-align: center;
  font-size: 12.5px;
  line-height: 1.8;
  color: var(--dm-t3);
}
.dm-empty code {
  background: var(--dr-code-bg);
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 11.5px;
}

.dm-body { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 14px 24px; }

.dm-novel {
  border: 1px solid var(--dm-line);
  border-radius: 10px;
  background: var(--dr-surface);
  padding: 6px 12px 10px;
  margin-bottom: 12px;
}
.dm-fold-hd {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--dm-t1);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  padding: 8px 6px;
  border-radius: 7px;
  cursor: pointer;
  text-align: left;
}
.dm-fold-hd:hover { background: var(--dr-hover); }
.dm-novel-hd .dm-novel-n { font-size: 13.5px; }
.dm-novel-hd .dm-cnt { font-weight: 400; }
.dm-arrow {
  display: inline-block;
  color: var(--dr-text-4);
  font-size: 11px;
  transition: transform 0.15s ease;
}
.dm-arrow.open { transform: rotate(90deg); }

.dm-fold { border-top: 1px solid var(--dm-line-2); }
.dm-fold:first-of-type { border-top: none; }
.dm-grid,
.dm-docs { margin: 4px 6px 10px; }
.dm-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 10px;
}
.dm-card {
  margin: 0;
  background: var(--dr-surface-3);
  border: 1px solid var(--dm-line);
  border-radius: 8px;
  overflow: hidden;
}
.dm-card img {
  width: 100%;
  aspect-ratio: 4 / 5;
  object-fit: cover;
  display: block;
  cursor: zoom-in;
}
.dm-card video {
  width: 100%;
  aspect-ratio: 9 / 16;
  display: block;
  background: var(--dr-video-bg);
}
.dm-card figcaption {
  font-size: 10.5px;
  color: var(--dm-t3);
  padding: 5px 7px;
  word-break: break-all;
  line-height: 1.5;
}

.dm-docs { list-style: none; padding: 0; }
.dm-docs li {
  font-size: 12px;
  padding: 5px 0;
  border-bottom: 1px solid var(--dm-line-2);
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.dm-docs li:last-child { border-bottom: none; }
.dm-docs a { color: var(--dr-accent); text-decoration: none; word-break: break-all; }
.dm-docs a:hover { text-decoration: underline; }
.dm-size { margin-left: auto; color: var(--dm-t3); font-size: 11px; white-space: nowrap; }

.dm-lightbox {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.74);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  cursor: zoom-out;
}
.dm-lightbox img {
  max-width: 92vw;
  max-height: 92vh;
  border-radius: 8px;
}
</style>
