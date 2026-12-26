/**
 * 短剧进度看板接口（只读）
 *
 * 数据由 .88 上的 cdzl-drama sidecar 扫描项目目录得出，经主后端 `/api/v1/drama/*` 透传。
 * 前端只做展示与筛选，**不复算任何状态** —— 否则「看板说的」和「门禁认的」会分叉。
 */
import axios from 'axios'
import { useAuthStore } from '@/stores/auth'

/**
 * 独立 axios 实例（不复用 api/config 里的 apiAxios）：
 * 那个实例的响应拦截器会把 response.data 直接返回，语义和这里要的 `{code,message,data}`
 * 叠在一起容易绕晕；看板只读、接口少，独立一份更清楚。
 */
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

http.interceptors.request.use((config) => {
  try {
    const token = useAuthStore().token
    if (token) config.headers.Authorization = `Bearer ${token}`
  } catch {
    /* pinia 还没就绪时忽略，靠 cookie 兜底 */
  }
  return config
})

http.interceptors.response.use(
  (response) => response,
  (err) => {
    // 令牌过期/被禁用：直接回登录页，别让看板停在「Request failed with status code 401」
    if (err?.response?.status === 401 && typeof window !== 'undefined') {
      window.location.href = '/login?redirect=/drama'
    }
    return Promise.reject(err)
  },
)

// ---------- 类型 ----------

export type ScanCellState = 'passed' | 'stale' | 'draft' | 'empty' | 'locked'

export interface ScanStageDef {
  id: string
  name: string
  doc: string
  deps: string[]
  optional: boolean
  min_chars: number
  min_entries: number
  entry_prefix: string | null
}

export interface ScanGate {
  ok?: boolean
  reasons: string[]
  blocked_by: string[]
  warnings: string[]
  /** 结构化问题单（含其它文档的问题，用 `stage` 字段区分）；老项目没有这个字段 */
  issues?: DramaGateIssue[]
  /** 还没写、因此相关跨文档规则没核对的官方文档 */
  missing?: string[]
}

export interface ScanCell {
  stage: string
  doc: string
  state: ScanCellState
  exists: boolean
  size: number
  chars: number
  entries: number
  mtime: number | null
  mtime_text: string | null
  conflict: boolean
  deps_ok: boolean
  min_chars: number
  min_entries: number
  entry_prefix: string | null
  recorded: { status?: string; at?: string; source?: string } | null
  gate: ScanGate | null
}

export interface ScanShot {
  id: string
  name: string
  has_video: boolean
}

export interface ScanVideo {
  episode: string
  name: string
  file: string
  shot?: string | null
  kind: string
  duration?: number | null
  host?: string
  location: 'local' | 'remote'
  size?: number | null
  thumb?: string | null
}

export interface ScanSummary {
  episode_count: number
  stage_count: number
  cells: number
  passed: number
  stale: number
  draft: number
  empty: number
  locked: number
  progress: number
  complete_episodes: number
  video_count: number
  video_bytes: number
}

export interface ScanNextAction {
  stage: string
  name: string
  doc: string
  state: ScanCellState
  hint: string
}

export interface ScanRow {
  episode: string
  cells: ScanCell[]
  next_action: ScanNextAction | null
  shots: ScanShot[]
}

/**
 * 原著拆解：章节目录。
 *
 * 章数、标题、每章字数来自 short-drama-novel-analyze 建的 `_index.json`；
 * 一章拆没拆 = `chapters/ch-N-extract.md` 在不在。全部由 sidecar 判定，这里只展示。
 */
export type SourceState = 'none' | 'unindexed' | 'broken' | 'ready'

export interface SourceChapter {
  /** 章序号（索引里的 sequence，唯一且连续） */
  seq: number
  /** 原著自己的章号；无序号的书为 null，界面退回显示 seq */
  number: number | null
  title: string
  /** 原著这一章的字数 */
  chars: number
  done: boolean
  size: number
  mtime: number | null
  mtime_text: string | null
}

/** 按「计划集数 × 单集时长」与已拆章节密度估算的建议拆解章数区间（只是参考，不是门槛） */
export interface SourceEstimate {
  episodes: number
  target_seconds: number
  low: number
  high: number
  per_ep_low: number
  per_ep_high: number
  /** 已拆章节平均情节点数；一章没拆过为 null（用经验值） */
  avg_points: number | null
  calibrated: boolean
  done: number
  chapter_count: number
  reached: boolean
}

export interface SourceScan {
  state: SourceState
  source_name: string | null
  source_chars: number
  source_bytes: number
  index_mtime_text: string | null
  chapter_unit: string | null
  chapter_count: number
  done: number
  remaining: number
  /** 推进沿之后的第一个未拆章；全部拆完为 null */
  current: number | null
  total_chars: number
  done_chars: number
  remaining_chars: number
  progress: number
  progress_chars: number
  latest: { seq: number; title: string; mtime_text: string | null } | null
  problems: string[]
  /** 有提取文件但索引里没这一章的个数 */
  orphans: number
  /** 汇总指纹：变了才需要重拉逐章清单 */
  signature: string
  /** 原著从哪来（plotpilot / upload）。手工建的索引没有这一项 */
  origin?: SourceOrigin | null
  /** 全量扫描（/drama/scan）里恒为空数组，逐章清单从 /drama/scan/:id/source 取 */
  chapters: SourceChapter[]
  /** 仅 /drama/scan/:id/source 返回：建议拆解范围估算 */
  estimate?: SourceEstimate | null
}

/** 原著的来源。kind: plotpilot = 从 PlotPilot 导入；upload = 上传的外部小说 */
export interface SourceOrigin {
  kind: string
  novel_id?: string
  title?: string
  stage?: string | null
  imported_at?: string
  /** 章节索引由谁建立：official（官方 novel_index.py）/ builtin（内置镜像）等 */
  indexer?: string
}

export interface SourceChapterDoc {
  seq: number
  number: number | null
  title: string
  source_chars: number
  path: string
  exists: boolean
  size: number
  mtime_text: string | null
  text: string
}

/** 原著某一章的原文（小说本身，不是拆解提取） */
export interface SourceOriginal {
  seq: number
  number: number | null
  title: string
  heading: string
  line_start: number
  line_end: number
  source_name: string | null
  /** 原著文件相对项目根的路径；文件不在项目里时为 null */
  path: string | null
  exists: boolean
  /** 本章全文（含标题行） */
  text: string
  /** 本章正文（去掉标题行，页面正文区直接显示这一份） */
  body: string
}

/** PlotPilot 里的一本小说（只带汇总，不带正文） */
export interface PlotPilotNovel {
  id: string
  title: string
  author: string
  stage: string | null
  autopilot_status: string | null
  target_chapters: number | null
  /** 有正文的章数（正文为空的章不计入） */
  chapter_count: number
  empty_chapters: number
  total_word_count: number
}

export interface PlotPilotNovels {
  url: string
  novels: PlotPilotNovel[]
}

/** 一次导入的结果（PlotPilot 导入与外部上传相同） */
export interface SourceImportResult {
  ok: boolean
  source_name: string
  chapter_count: number
  source_chars: number
  /** 同一本书同步时新增的章数；换书时等于 chapter_count */
  added: number
  /** 是否替换了项目里原有的原著 */
  replaced: boolean
  indexer: string
  origin: SourceOrigin
  problems: string[]
  warnings: string[]
}

export interface SourceUploadChunk {
  upload_id: string
  name: string
  seq: number
  text: string
  last: boolean
  confirm?: boolean
}

/** 项目当前原著在 PlotPilot 里的写作进度（不是 PlotPilot 来源时 available=false） */
export interface SourceBinding {
  kind: string | null
  source_name: string | null
  imported_chapters: number
  extract_done: number
  available: boolean
  checked_at: string
  novel_id?: string
  title?: string
  author?: string
  stage?: string | null
  autopilot_status?: string | null
  target_chapters?: number | null
  written?: number
  empty_chapters?: number
  total_word_count?: number
  /** 比导入时多出来的章：同步之后才拆得到 */
  new_chapters?: number
  imported_at?: string
  /** PlotPilot 里已经找不到这本书 */
  missing?: boolean
  error?: string
}

/** 一轮逐章拆解的范围；不传 from 时从当前进度所在章起，默认一次 20 章 */
export interface SourceExtractRequest {
  from?: number | null
  to?: number | null
  count?: number
  overwrite?: boolean
}

/** 单章的拆解结果 */
export interface SourceExtractChapter {
  seq: number
  number: number | null
  title: string
  status: 'ok' | 'failed' | ''
  chars: number
  attempts: number
  problems: string[]
  draft?: string | null
  duration_ms?: number
}

/** 逐章拆解的状态（最近一轮 + 全书口径） */
export interface SourceExtractStatus {
  running: boolean
  status: 'idle' | 'running' | 'done' | 'stopped' | 'error' | 'interrupted'
  message: string
  from: number | null
  to: number | null
  overwrite: boolean
  model: string
  max_tokens: number
  started_at: string | null
  finished_at: string | null
  current: { seq: number; number: number | null; title: string; chars: number } | null
  total: number
  done: number[]
  skipped: number[]
  failed: SourceExtractChapter[]
  chapters: SourceExtractChapter[]
  prompt_chars: number
  output_chars: number
  progress: number
  source: {
    state: string
    chapter_count: number
    done: number
    remaining: number
    current: number | null
  } | null
}

export interface ScanProject {
  id: string
  title: string
  path: string
  created?: string | null
  updated?: string | null
  brief?: Record<string, string>
  project_id?: string | null
  format?: Record<string, unknown>
  episodes: string[]
  rows: ScanRow[]
  videos: ScanVideo[]
  /** 没导入原著的项目为 null */
  source?: SourceScan | null
  summary: ScanSummary
  error?: string
}

export interface ScanAll {
  projects: ScanProject[]
  stages: ScanStageDef[]
  root: string
  root_exists: boolean
  allow_recheck: boolean
}

export interface ScanFile {
  rel: string
  name: string
  size: number
  mtime: number
  mtime_text: string
  ext: string
}

export interface ScanRecheck {
  project: string
  episode: string
  ok: boolean
  exit_code: number
  errors: { doc?: string; message: string }[]
  warnings: { doc?: string; message: string }[]
  stages: Record<string, { errors: string[]; warnings: string[]; ok: boolean }>
  unattributed: { errors: string[]; warnings: string[] }
  source: string
  raw: string
}

export interface DramaDoc {
  stage: string
  doc: string
  path: string
  text: string
}

// ---------- 请求 ----------

/**
 * 主后端有全局 TransformInterceptor，所有响应都包成 `{ code, message, data }`。
 * 看板沿用原 console 的写法（直接拿业务对象），所以在这里统一拆一层。
 */
const unwrap = <T>(body: any): T => {
  if (body && typeof body === 'object' && 'data' in body && 'code' in body) {
    return (body as { data: T }).data
  }
  return body as T
}

export const scanDramaAll = () =>
  http
    .get<ScanAll>('/drama/scan', { timeout: 30000 })
    .then((r) => unwrap<ScanAll>(r.data))

export const scanDramaProject = (id: string) =>
  http
    .get<ScanProject>(`/drama/scan/${encodeURIComponent(id)}`, { timeout: 30000 })
    .then((r) => unwrap<ScanProject>(r.data))

export const scanDramaFiles = (id: string) =>
  http
    .get<{ id: string; files: ScanFile[] }>(`/drama/scan/${encodeURIComponent(id)}/files`, {
      timeout: 30000,
    })
    .then((r) => unwrap<{ id: string; files: ScanFile[] }>(r.data).files)

/** 复核会跑官方脚本，可能几十秒（大项目要读全部文档），单独给长超时 */
export const scanDramaRecheck = (id: string, ep: string) =>
  http
    .post<ScanRecheck>(
      `/drama/scan/${encodeURIComponent(id)}/recheck`,
      {},
      { params: { ep }, timeout: 120000 },
    )
    .then((r) => unwrap<ScanRecheck>(r.data))

export const getDramaDoc = (id: string, stage: string, ep?: string) =>
  http
    .get<DramaDoc>(`/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}`, {
      params: { ep },
      timeout: 30000,
    })
    .then((r) => unwrap<DramaDoc>(r.data))

/** 原著章节目录（逐章清单）。全量扫描只带汇总数字，清单按需取。 */
export const scanDramaSource = (id: string) =>
  http
    .get<SourceScan>(`/drama/scan/${encodeURIComponent(id)}/source`, { timeout: 30000 })
    .then((r) => unwrap<SourceScan>(r.data))

/** 原著某一章的提取正文（没拆过时 exists=false、text 为空） */
export const getDramaChapter = (id: string, seq: number) =>
  http
    .get<SourceChapterDoc>(`/drama/scan/${encodeURIComponent(id)}/chapter/${seq}`, {
      timeout: 30000,
    })
    .then((r) => unwrap<SourceChapterDoc>(r.data))

/** 原著某一章的原文（小说本身）。索引里没有行号或原著文件不在项目里时 exists=false */
export const getDramaOriginal = (id: string, seq: number) =>
  http
    .get<SourceOriginal>(`/drama/scan/${encodeURIComponent(id)}/original/${seq}`, { timeout: 30000 })
    .then((r) => unwrap<SourceOriginal>(r.data))

// ---------- 原著导入 ----------
// 两条入口在 sidecar 那边落到同一个地方：项目根的「输入/<原著文件>」+
// 「项目开发/source-analysis/_index.json」。导入后看板照常从这两处扫描，不另存状态。

/** PlotPilot 里写好的小说清单。force=true 跳过服务端的 30 秒缓存 */
export const listPlotPilotNovels = (force = false) =>
  http
    .get<PlotPilotNovels>('/drama/plotpilot/novels', {
      params: force ? { force: '1' } : undefined,
      timeout: 120000,
    })
    .then((r) => unwrap<PlotPilotNovels>(r.data))

/**
 * 从 PlotPilot 导入一本小说。项目里已经是同一本时等于「同步最新章节」；
 * 换成别的书服务端会回 409，需要带上 confirm=true 重发。
 */
export const importPlotPilotNovel = (id: string, novelId: string, confirm = false) =>
  http
    .post<SourceImportResult>(
      `/drama/projects/${encodeURIComponent(id)}/source/import-plotpilot`,
      { novel_id: novelId, confirm },
      { timeout: 180000 },
    )
    .then((r) => unwrap<SourceImportResult>(r.data))

/**
 * 外部小说分片上传。后端请求体有 100KB 上限，整本书由调用方切片逐片发送；
 * 最后一片带 last=true，服务端这时才落盘并建索引（返回 SourceImportResult）。
 * 中间分片返回 { ok, received, chars }。
 */
export const uploadSourceChunk = (id: string, body: SourceUploadChunk) =>
  http
    .post<SourceImportResult | { ok: boolean; received: number; chars: number }>(
      `/drama/projects/${encodeURIComponent(id)}/source/upload`,
      body,
      { timeout: 60000 },
    )
    .then((r) => unwrap<SourceImportResult | { ok: boolean; received: number; chars: number }>(r.data))

/** 项目内文件的直链（图片/缩略图/文本）。走 <img> 的 src，不经过 axios。 */
export const dramaFileUrl = (id: string, rel: string) =>
  `/api/v1/drama/scan/${encodeURIComponent(id)}/file?rel=${encodeURIComponent(rel)}`

/** 图片矩阵专用小缩略图（服务端 ≤640px WebP，配 ETag 缓存；看大图/下载仍走原图 dramaFileUrl）。 */
export const dramaFileThumbUrl = (id: string, rel: string) =>
  `${dramaFileUrl(id, rel)}&thumb=1`

/** 逐章拆解的进度。拆解在服务端后台跑，页面轮询这里。 */
export const getSourceExtract = (id: string) =>
  http
    .get<SourceExtractStatus>(`/drama/scan/${encodeURIComponent(id)}/source/extract`)
    .then((r) => unwrap<SourceExtractStatus>(r.data))

/** 开始一轮逐章拆解。立即返回，不等拆完。 */
export const startSourceExtract = (id: string, body: SourceExtractRequest = {}) =>
  http
    .post<SourceExtractStatus>(`/drama/projects/${encodeURIComponent(id)}/source/extract`, body)
    .then((r) => unwrap<SourceExtractStatus>(r.data))

/** 停止逐章拆解。正在生成的那一章不落盘。 */
export const stopSourceExtract = (id: string) =>
  http
    .post<{ ok: boolean; running: boolean }>(`/drama/projects/${encodeURIComponent(id)}/source/extract/stop`)
    .then((r) => unwrap<{ ok: boolean; running: boolean }>(r.data))

/** 书级汇总产物（story-units / characters / world / adaptation-value / episode-candidates） */
export interface SourceBookOutput {
  exists: boolean
  chars: number
}

export interface SourceBookBrief {
  outputs: Record<string, SourceBookOutput>
  files: string[]
  ready: boolean
  candidates: number
  status: string
  message: string
}

/** 全书汇总（map-reduce）的请求：from/to 限定已拆章节范围，chunk 为每段章数（5–20） */
export interface SourceBookRequest {
  from?: number | null
  to?: number | null
  chunk?: number
  overwrite?: boolean
}

/** 全书汇总任务状态（后台线程在跑，页面轮询这里） */
export interface SourceBookStatus {
  running: boolean
  status: 'idle' | 'running' | 'done' | 'stopped' | 'error' | 'interrupted' | string
  phase: 'map' | 'docs' | 'jsonl' | 'done' | '' | string
  phase_label: string
  message: string
  from: number | null
  to: number | null
  chunk: number
  overwrite: boolean
  model: string
  max_tokens: number
  started_at: string | null
  finished_at: string | null
  current: { phase?: string; chunk?: number; from?: number; to?: number; chars?: number } | null
  chunks: { index: number; from: number; to: number; count: number; path: string; status: string; chars: number; cached?: boolean }[]
  total_chunks: number
  done_chunks: number
  done_chapters: number
  candidates: number | null
  outputs: Record<string, SourceBookOutput>
  products: string[]
  progress: number
}

/** 分集地图里单集的原著区间与拆解进度 */
export interface EpisodeMapItem {
  episode_id: string
  title?: string
  chapter_range?: string
  start?: number | null
  end?: number | null
  total?: number
  done?: number
  missing?: number[]
  locked?: boolean
  gate_locked?: boolean
  develop_passed?: boolean
  write_passed?: boolean
}

/** 全书汇总切出的分集候选（episode-candidates.jsonl）明细 */
export interface EpisodeCandidateItem {
  candidate_id: string
  chapter_range: string
  start?: number | null
  end?: number | null
  screen_judgement?: string
  promise_paid?: string
  exit_pressure?: string
  payoffs?: string[]
}

/** 分集地图（episode-map.jsonl）的摘要与校验结果 */
export interface EpisodeMapStatus {
  present: boolean
  valid: boolean
  episode_count: number
  episode_ids: string[]
  planned_count: number
  matches_plan: boolean
  problems: string[]
  warnings: string[]
  covered: string
  updated_at: string
  path: string
  items?: EpisodeMapItem[]
  candidates_list?: EpisodeCandidateItem[]
  locked_ids?: string[]
  chapter_episode?: Record<string, string>
  extract_impact?: {
    status?: string
    overwrite?: boolean
    done_count?: number
    started_at?: string | null
    finished_at?: string | null
    affected_episodes?: string[]
  } | null
  has_novel_index?: boolean
}

/** 修改某一集的原著章节区间；锁定集需 unlock=true */
export const updateEpisodeMapRange = (
  id: string,
  body: { episode_id: string; chapter_range: string; unlock?: boolean },
) =>
  http
    .post<{ ok: boolean; map?: EpisodeMapStatus }>(
      `/drama/projects/${encodeURIComponent(id)}/episode-map/range`,
      body,
      { timeout: 30000 },
    )
    .then((r) => unwrap<{ ok: boolean; map?: EpisodeMapStatus }>(r.data))

/** 解锁已过门禁集的区间锁定（解锁后重跑「故事开发」可重新切分这些集） */
export const unlockEpisodeMap = (
  id: string,
  body: { episode_id?: string; all?: boolean },
) =>
  http
    .post<{ ok: boolean; map?: EpisodeMapStatus }>(
      `/drama/projects/${encodeURIComponent(id)}/episode-map/unlock`,
      body,
      { timeout: 30000 },
    )
    .then((r) => unwrap<{ ok: boolean; map?: EpisodeMapStatus }>(r.data))

/** 全书汇总结论。任务在服务端后台跑，开始接口立即返回。 */
export const getSourceBook = (id: string) =>
  http
    .get<SourceBookStatus>(`/drama/scan/${encodeURIComponent(id)}/source/book`, { timeout: 30000 })
    .then((r) => unwrap<SourceBookStatus>(r.data))

/** 开始一轮全书汇总（逐章提取 → 分段局部摘要 → 四份文档 + 分集候选）。 */
export const startSourceBook = (id: string, body: SourceBookRequest = {}) =>
  http
    .post<SourceBookStatus>(`/drama/projects/${encodeURIComponent(id)}/source/book`, body, { timeout: 60000 })
    .then((r) => unwrap<SourceBookStatus>(r.data))

/** 停止全书汇总。已完成的局部摘要与文档保留。 */
export const stopSourceBook = (id: string) =>
  http
    .post<{ ok: boolean; running: boolean }>(`/drama/projects/${encodeURIComponent(id)}/source/book/stop`)
    .then((r) => unwrap<{ ok: boolean; running: boolean }>(r.data))

/** 原著在 PlotPilot 里的写作进度与新章节数。服务端有 30 秒缓存，不用频繁拉。 */
export const getSourceBinding = (id: string) =>
  http
    .get<SourceBinding>(`/drama/scan/${encodeURIComponent(id)}/source/binding`)
    .then((r) => unwrap<SourceBinding>(r.data))

/** .188 上 ComfyUI 产物的代理地址（成片在远端，.88 上只有清单）。 */
export const dramaVideoUrl = (ep: string, name: string) =>
  `/api/v1/drama/scan/video?ep=${encodeURIComponent(ep)}&name=${encodeURIComponent(name)}`

// ============================================================
// 创作工坊（增删改查 + AI 生产）
//
// 与上面的看板接口是两回事：
//   看板   = 只读观察，「现在到哪了」
//   工坊   = 动手，「改这一集的这一份文档」「让 AI 重写它」
// 底层仍然落在 sidecar 的文件系统里，前端不另存一份状态。
// ============================================================

export interface DramaBrief {
  language?: string
  prompt_language?: string
  aspect_ratio?: string
  episode_count?: number
  target_seconds?: number
  logline?: string
  [k: string]: any
}

export interface DramaStageDef {
  id: string
  name: string
  doc: string
  deps: string[]
  optional: boolean
  min_chars: number
  min_entries: number
  entry_prefix: string | null
}

/**
 * 门禁问题单的一条（sidecar `lint.py` 的 `Issue`）。
 *
 * 官方 creator_markdown_check.py 输出的只是自然语言句子，没有规则号、没有级别
 * 分层、没有定位。sidecar 把它解析成这个结构，前端才能按编号聚合、按定位跳转、
 * 告诉用户「怎么改」而不只是「不对」。
 */
export interface DramaGateIssue {
  /** 稳定编号：`OFF-<哈希>` 官方规则 / `DR-` 导演定调 / `RV-` 审查 / `GN-` 通用 */
  id: string
  /** `blocker` 拦门禁；`warning` 只提示，不挡推进 */
  level: 'blocker' | 'warning' | string
  /** `official` 来自官方 checker；`sidecar` 来自自有规则 */
  source: 'official' | 'sidecar' | string
  /** 文档名；整集级问题写「（整集）」 */
  doc: string
  /** 条目 ID（`SHOT-EP001-003` / `IMG-x` / `EP001-SC001`），没有则空串 */
  ref: string
  message: string
  /** 怎么改；认不出来时为空串（宁可不写，也不编一个错的） */
  fix: string
  /** 归属阶段 id，用于按阶段聚合 */
  stage: string
}

export interface DramaGate {
  ok: boolean
  /** 旧字段：拍平成字符串的问题列表（保留向后兼容） */
  reasons?: string[]
  blocked_by?: string[]
  warnings?: string[]
  /** 结构化问题单：含本阶段与其它文档的问题，用 `stage` 字段区分 */
  issues?: DramaGateIssue[]
  /** 还没写、因此相关跨文档规则这次没核对的官方文档 */
  missing?: string[]
  source?: string
  at?: string
}

export interface DramaStageState {
  id: string
  name: string
  doc: string
  deps: string[]
  optional: boolean
  hint: string
  status: 'ready' | 'draft' | 'passed' | 'locked' | 'stale' | string
  can_run: boolean
  /** 依赖之外拦住这一阶段的原因（例如原著分析要求先拆解）；能跑时为空 */
  block_reason?: string | null
  chars: number
  /** 老项目的 meta 里没有 issues 字段，读取时要做兜底 */
  gate?: DramaGate | null
  /** 上游内容在通过后有改动 */
  stale?: boolean
  /** 是否属于上游改动导致的需重跑（可被一键重跑自动刷新，人工改稿不算） */
  upstream_stale?: boolean
  stale_reasons?: string[]
  /** 技能已换版（只提醒，不自动进重跑计划） */
  skill_stale?: boolean
  skill_stale_reasons?: string[]
  /** 已绑定的参考图/首帧已变更，建议复核相关提示词 */
  image_changed?: boolean
}

export interface DramaProjectSummary {
  id: string
  title: string
  created?: string
  updated?: string
  brief?: DramaBrief
  episodes: string[]
  progress?: { episodes: number; passed: number; total: number }
}

/** 按（阶段, 技能指纹）聚合的门禁通过率——换一版 SKILL.md 前后一比就知道有没有用 */
export interface DramaSkillStat {
  stage: string
  skill_digest: string
  attempts: number
  passed: number
  pass_rate: number | null
  last_at: string
}

export interface DramaProjectDetail {
  id: string
  title: string
  brief: DramaBrief
  target_video_model?: string
  created?: string
  updated?: string
  episode: string
  episodes: string[]
  states: Record<string, string>
  stages: DramaStageState[]
  /** 项目导入过原著时的拆解进度摘要（没导入为 null/缺省） */
  source?: SourceScan | null
  /** 按计划集数 × 单集时长估算的建议拆解章数 */
  source_estimate?: SourceEstimate | null
  /** 书级汇总产物摘要（整本书一份，原著分析与故事开发共用） */
  source_book?: SourceBookBrief | null
  /** 分集地图（集 ↔ 原著章节区间）摘要与门禁校验结果 */
  episode_map?: EpisodeMapStatus | null
  comfy?: any
  has_template?: boolean
  progress?: { episodes: number; passed: number; total: number }
  skill_stats?: DramaSkillStat[]
  stale?: {
    count: number
    stale: string[]
    upstream_stale: string[]
    items: { stage: string; name: string; upstream_changed: boolean; own_modified: boolean; changed_deps: string[]; reasons: string[] }[]
  }
  music?: DramaMusicStatus
}

export interface DramaMusicEntry {
  id: string
  title: string
  label: string
  kind: string
  kind_bucket?: string
  usage?: string
  range: string
  role: string
  mood: string
  forbid: string
  prompt: string
  shots: string[]
  from_legacy?: boolean
  source_ep?: string
}

export interface DramaMusicStatus {
  scope?: string
  doc_rel?: string
  stage?: string
  exists?: boolean
  chars?: number
  overview?: string
  from_legacy?: boolean
  legacy_count?: number
  ep: string
  count: number
  by_kind: Record<string, number>
  kinds: string[]
  missing_kinds: string[]
  entries: DramaMusicEntry[]
  issues: DramaGateIssue[]
}

export interface DramaPreflightItem {
  code: string
  stage?: string
  message: string
  suggest?: number
  current?: number
  action?: { label: string; kind: string; tab?: string } | null
}

export interface DramaPreflightResult {
  ok: boolean
  steps: number
  stages: string[]
  planned_names: string[]
  blockers: DramaPreflightItem[]
  warnings: DramaPreflightItem[]
  notices: string[]
  summary_text: string
  estimate: {
    steps: number
    est_input_tokens: number
    est_output_tokens: number
    est_duration_ms: number
    low_ms: number
    high_ms: number
    basis: string
    pass_rate_adjusted?: boolean
    per_stage: { stage: string; name: string; max_tokens: number; est_output: number; hist_peak: number; est_ms: number; base_est_ms?: number; est_input: number; attempt_factor?: number; first_pass_rate?: number | null; pass_samples?: number }[]
  }
  probe: { ok: boolean; error: string; model_count: number }
  quota?: { status: 'ok' | 'low' | 'exhausted' | 'unlimited' | 'unknown' | string; message?: string; remaining_tokens?: number; capacity_tokens?: number; used_tokens?: number }
  preflight_ms: number
}

export const preflightDrama = (id: string, ep: string, body: Record<string, any> = {}) =>
  http
    .post<DramaPreflightResult>(
      `/drama/projects/${encodeURIComponent(id)}/preflight`,
      body || {},
      { params: { ep }, timeout: 60000 },
    )
    .then((r) => unwrap<DramaPreflightResult>(r.data))

export const getDramaMusic = (id: string, ep?: string) =>
  http
    .get<DramaMusicStatus>(`/drama/projects/${encodeURIComponent(id)}/music`, {
      params: { ep },
      timeout: 15000,
    })
    .then((r) => unwrap<DramaMusicStatus>(r.data))

/** 落位单条目（CUE-*）：曲库 MUSIC-* → 本集 SHOT-* 区间映射 */
export interface DramaCueEntry {
  id: string
  title: string
  shots: string[]
  shot_field: string
  duration: number | null
  music: string
  music_field: string
  music_kind?: string
  music_title?: string
  inout: string
  intensity: string
  trigger: string
}

/** 时间轴上的单个镜头（归属哪条 CUE、曲目五类着色） */
export interface DramaCueShot {
  id: string
  title: string
  seconds: number
  cue: string
  cue_title: string
  music: string
  music_kind: string
  music_title: string
}

/** 规则引擎预排槽位（未生成时也能预览、生成时作对照） */
export interface DramaCuePlanSlot {
  title: string
  rule: string
  shots: string[]
  seconds: number
  suggest: string
  reason: string
}

export interface DramaMusicCueStatus {
  scope: string
  stage: string
  doc: string
  ep: string
  exists: boolean
  book_exists: boolean
  count: number
  chars: number
  entries: DramaCueEntry[]
  issues: DramaGateIssue[]
  plan: DramaCuePlanSlot[]
  plan_notes: string[]
  shots: DramaCueShot[]
  total_seconds: number
  covered_seconds: number
  kinds: string[]
}

export const getDramaMusicCue = (id: string, ep?: string) =>
  http
    .get<DramaMusicCueStatus>(`/drama/projects/${encodeURIComponent(id)}/music-cue`, {
      params: { ep },
      timeout: 15000,
    })
    .then((r) => unwrap<DramaMusicCueStatus>(r.data))

export interface DramaHealth {
  ok: boolean
  /**
   * sidecar 的 `config.describe()`，与 DramaLlmConfig 同源，另带两个目录字段。
   * 以前这里手写了 5 个字段的子集，漏了 `llm_configured` —— 后端一直在返回，
   * 模板 `v-if="health.config.llm_configured"` 运行时是对的，只是类型报错。
   */
  config: DramaLlmConfig & { data_root: string; skills_home: string }
  skills: Record<string, boolean>
  missing: string[]
  stages: any[]
}

export interface DramaTrashItem {
  name: string
  path?: string
  files: number
  bytes: number
  mtime: string
  kind?: 'project' | 'episode' | 'doc' | 'other' | string
  pid?: string
  tag?: string
  title?: string
  project_title?: string
  episode?: string
  stage?: string
  stage_name?: string
  label?: string
  restorable?: boolean
}

/** 项目列表 */
export const listDramaProjects = () =>
  http.get<{ projects: DramaProjectSummary[] }>('/drama/projects', { timeout: 15000 }).then((r) => unwrap<{ projects: DramaProjectSummary[] }>(r.data))

/** 新建项目 */
export const createDramaProject = (body: { title: string; brief?: DramaBrief }) =>
  http.post<any>('/drama/projects', body, { timeout: 60000 }).then((r) => unwrap<any>(r.data))

/** 项目详情（含分集与各阶段状态） */
export const getDramaProject = (id: string, ep?: string) =>
  http.get<DramaProjectDetail>(`/drama/projects/${encodeURIComponent(id)}`, { params: { ep }, timeout: 30000 }).then((r) => unwrap<DramaProjectDetail>(r.data))

/** 改剧名 / 简报 */
export const updateDramaProject = (id: string, body: { title?: string; brief?: DramaBrief }) =>
  http.patch<any>(`/drama/projects/${encodeURIComponent(id)}`, body, { timeout: 30000 }).then((r) => unwrap<any>(r.data))

/** 删项目（软删除，进回收站） */
export const deleteDramaProject = (id: string) =>
  http.delete<any>(`/drama/projects/${encodeURIComponent(id)}`, { data: { confirm: true }, timeout: 60000 }).then((r) => unwrap<any>(r.data))

/** 新建分集 */
export const createDramaEpisode = (id: string, episode: string, title?: string) =>
  http.post<any>(`/drama/projects/${encodeURIComponent(id)}/episodes`, { episode, title }, { timeout: 60000 }).then((r) => unwrap<any>(r.data))

/** 删分集（软删除） */
export const deleteDramaEpisode = (id: string, ep: string) =>
  http.delete<any>(`/drama/projects/${encodeURIComponent(id)}/episodes/${encodeURIComponent(ep)}`, { timeout: 60000 }).then((r) => unwrap<any>(r.data))

/** 读文档 */
export const getDramaStageDoc = (id: string, stage: string, ep?: string) =>
  http.get<DramaDoc>(`/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}`, { params: { ep }, timeout: 30000 }).then((r) => unwrap<DramaDoc>(r.data))

/** 存文档 */
export const saveDramaStageDoc = (id: string, stage: string, ep: string | undefined, text: string) =>
  http.put<any>(`/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}`, { text }, { params: { ep }, timeout: 30000 }).then((r) => unwrap<any>(r.data))

/** 删文档（软删除） */
export const deleteDramaStageDoc = (id: string, stage: string, ep?: string) =>
  http.delete<any>(`/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}`, { params: { ep }, timeout: 30000 }).then((r) => unwrap<any>(r.data))

/** 跑门禁 */
export const gateDramaStage = (id: string, stage: string, ep?: string) =>
  http.post<any>(`/drama/projects/${encodeURIComponent(id)}/gate/${encodeURIComponent(stage)}`, {}, { params: { ep }, timeout: 60000 }).then((r) => unwrap<any>(r.data))

/** 云端质量升级建议（4 硬信号触发时由 sidecar 返回；前端确认后才发请求） */
export interface DramaUpgradeOffer {
  signal: string
  signal_label: string
  reason: string
  model: string
  local_model?: string
  max_tokens: number
  est_input_tokens: number
  est_output_tokens: number
  allow_enabled: boolean
  mode: 'ask' | 'auto' | string
  can_auto: boolean
  privacy_ok: boolean
  privacy_reason?: string
  privacy_snippet?: string
  cost_note?: string
  cloud_failed?: string
  cloud_error?: string
}

export interface DramaGateFixResult {
  ok: boolean
  stage: string
  name?: string
  doc?: string
  ep?: string
  chars?: number
  already?: boolean
  fixed?: boolean
  reasons?: string[]
  issues?: DramaGateIssue[]
  warnings?: string[]
  blocked_by?: string[]
  missing?: string[]
  at?: string
  used_cloud?: boolean
  model_used?: string
  upgrade_reason?: string
  rollback_version_id?: string | null
  upgrade?: DramaUpgradeOffer | null
}

/**
 * 门禁未通过时让 AI 按问题单修复文档并重跑门禁（SSE）。
 * 事件：delta {text}（修复正文实时流）/ fix_progress {phase, ...} / error {message} / fix_done（DramaGateFixResult）。
 * 走 SSE 是为了服务端心跳保活：修复要模型重写整份文档，可能几分钟。
 */
export const fixDramaGate = (
  id: string,
  stage: string,
  ep: string,
  instruction: string,
  onEvent: (e: DramaSseEvent) => void,
  signal?: AbortSignal,
  extraBlockers?: Record<string, any>[],
  cloudOpts?: { use_cloud?: boolean; upgrade_reason?: string },
): Promise<void> =>
  ssePost(
    `${apiBase()}/drama/projects/${encodeURIComponent(id)}/gate/${encodeURIComponent(stage)}/fix?ep=${encodeURIComponent(ep)}`,
    {
      instruction: instruction || '',
      ...(extraBlockers && extraBlockers.length ? { extra_blockers: extraBlockers } : {}),
      ...(cloudOpts?.use_cloud ? { use_cloud: true, upgrade_reason: cloudOpts.upgrade_reason || '' } : {}),
    },
    onEvent,
    signal,
  )

/**
 * 把单条英文提示词翻成中文（SSE；只用于界面阅读，不改文档）。
 * 事件：delta {text} / done {text, target} / error {message}。
 */
export const translateDramaText = (
  id: string,
  text: string,
  ep: string,
  onEvent: (e: DramaSseEvent) => void,
  signal?: AbortSignal,
): Promise<void> =>
  ssePost(
    `${apiBase()}/drama/projects/${encodeURIComponent(id)}/translate?ep=${encodeURIComponent(ep || '')}`,
    { text },
    onEvent,
    signal,
  )

/** 导出本集提示词包（写 `导出/EPxxx/prompt-pack.json`；有 `模板.json` 时同时渲染 ComfyUI 工作流） */
export const exportDramaEpisode = (id: string, ep?: string, body?: any) =>
  http
    .post<any>(`/drama/projects/${encodeURIComponent(id)}/export`, body || {}, {
      params: { ep },
      timeout: 120000,
    })
    .then((r) => unwrap<any>(r.data))

/** 服务健康（含模型接入情况） */
export const getDramaHealth = () =>
  http.get<DramaHealth>('/drama/health', { timeout: 10000 }).then((r) => unwrap<DramaHealth>(r.data))

/** 技能清单 */
export const getDramaSkills = () =>
  http.get<any>('/drama/skills', { timeout: 10000 }).then((r) => unwrap<any>(r.data))

/** 阶段定义 */
export const getDramaStages = () =>
  http.get<{ stages: DramaStageDef[] }>('/drama/stages', { timeout: 30000 }).then((r) => unwrap<{ stages: DramaStageDef[] }>(r.data))

/** 回收站 */
export const getDramaTrash = () =>
  http.get<{ trash: DramaTrashItem[] }>('/drama/trash', { timeout: 10000 }).then((r) => unwrap<{ trash: DramaTrashItem[] }>(r.data))

/** 从回收站恢复项目 / 分集 / 文档（overwrite=true 时旧文件先移入回收站备份） */
export const restoreDramaTrash = (name: string, overwrite = false) =>
  http
    .post<{ ok: boolean; message?: string; replaced_into_trash?: boolean }>(
      `/drama/trash/${encodeURIComponent(name)}/restore`,
      { overwrite },
      { timeout: 60000 },
    )
    .then((r) => unwrap<{ ok: boolean; message?: string; replaced_into_trash?: boolean }>(r.data))

/** 彻底删除回收站单项（永久删除，不可恢复） */
export const purgeDramaTrash = (name: string) =>
  http
    .delete<{ ok: boolean; bytes?: number }>(`/drama/trash/${encodeURIComponent(name)}`, {
      data: { confirm: true },
      timeout: 120000,
    })
    .then((r) => unwrap<{ ok: boolean; bytes?: number }>(r.data))

/** 清空当前账号回收站（永久删除全部内容） */
export const emptyDramaTrash = () =>
  http
    .post<{ ok: boolean; purged: number; bytes: number }>(
      '/drama/trash/empty',
      { confirm: true },
      { timeout: 120000 },
    )
    .then((r) => unwrap<{ ok: boolean; purged: number; bytes: number }>(r.data))

/** SSE 事件 */
export interface DramaSseEvent {
  event: string
  data: any
}

/**
 * 通用 SSE 调用（POST + 手动拆帧 + abort）。
 *
 * 为什么不用 EventSource：它带不了 Authorization 头。
 * 改用 fetch + ReadableStream 手动拆 SSE 帧，
 * 顺手也拿到了 abort 能力（用户点"停止"要能真的把上游请求掐断）。
 */
const ssePost = (
  url: string,
  body: any,
  onEvent: (e: DramaSseEvent) => void,
  signal?: AbortSignal,
): Promise<void> => {
  let token = ''
  try {
    // store 里是 string | null；null 时下面 `token ? ... : {}` 走 cookie 分支，行为不变
    token = useAuthStore().token || ''
  } catch {
    /* pinia 未就绪时靠 cookie */
  }
  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body || {}),
    signal,
  }).then(async (res) => {
    if (!res.ok) {
      const t = await res.text()
      let m = t
      try {
        m = JSON.parse(t)?.message || t
      } catch {
        /* 原文 */
      }
      throw new Error(m)
    }
    if (!res.body) throw new Error('浏览器不支持流式响应')
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buf = (buf + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n')
      // SSE 以空行分帧；兼容 CRLF 代理改写；最后一段不完整则留在 buf 里等下一批
      const frames = buf.split('\n\n')
      buf = frames.pop() || ''
      for (const frame of frames) {
        let ev = 'message'
        const dataLines: string[] = []
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) ev = line.slice(6).trim()
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
        if (!dataLines.length) continue
        const raw = dataLines.join('\n')
        let data: any = raw
        try {
          data = JSON.parse(raw)
        } catch {
          /* 不是 JSON 就按文本给 */
        }
        onEvent({ event: ev, data })
      }
    }
  })
}

const apiBase = () => import.meta.env.VITE_API_BASE_URL || '/api/v1'

/**
 * AI 生成某阶段（流式）。
 */
export const runDramaStage = (
  id: string,
  stage: string,
  ep: string,
  instruction: string,
  onEvent: (e: DramaSseEvent) => void,
  signal?: AbortSignal,
): Promise<void> =>
  ssePost(
    `${apiBase()}/drama/projects/${encodeURIComponent(id)}/run/${encodeURIComponent(stage)}?ep=${encodeURIComponent(ep)}`,
    { instruction },
    onEvent,
    signal,
  )

// ---------- 流水线编排 ----------

/** 流水线里一步的结果 */
export interface PipelineStep {
  stage: string
  name?: string
  status: 'passed' | 'failed' | 'error' | 'stopped'
  chars: number
  gate_ok: boolean
  gate_reasons?: string[]
  /** 本阶段的结构化门禁问题单（卡点时用来告诉用户「为什么卡」） */
  gate_issues?: DramaGateIssue[]
  at?: string
  duration_ms?: number
  skill?: string
  skill_digest?: string
  /** 这一步实际用的模型与输出上限（阶段级配置生效后与全局不同） */
  model?: string
  max_tokens?: number
  error?: string
}

/** 一集的流水线状态（sidecar 写在项目里的 .cdzl-pipeline.json） */
export interface PipelineEpisodeState {
  ep: string
  mode: 'step' | 'auto'
  status: 'running' | 'done' | 'awaiting' | 'stopped' | 'blocked' | 'error'
  reason?: string
  awaiting?: boolean
  current?: string
  started_at?: string
  finished_at?: string | null
  steps?: PipelineStep[]
}

export interface PipelineStageDef {
  id: string
  name: string
  doc: string
  optional?: boolean
  /** 这一阶段生效的模型与上限 */
  model?: string
  max_tokens?: number
}

/** 阶段级模型与上限：source 说明这个值来自哪一层 */
export interface StageLlmInfo {
  name?: string
  model: string
  max_tokens: number
  /** runtime 网关授权 / env-stage 环境变量 / stage 阶段默认 / global 全局默认 */
  source: string
}

export interface PipelineSnapshot {
  id: string
  ep: string
  running: boolean
  state: PipelineEpisodeState | null
  plan: string[]
  passed: string[]
  stages: PipelineStageDef[]
  llm: {
    model: string
    provider: string
    source: string
    max_tokens: number
    max_tokens_cap?: number
    base_url?: string
    /** 每个阶段生效的模型与上限 */
    stages?: Record<string, StageLlmInfo>
  }
  batch_queue?: {
    queue?: string[]
    current_ep?: string
    status?: string
    running?: boolean
    done?: number
    skipped?: number
    failed?: string[]
    items?: { ep: string; status: string; [k: string]: unknown }[]
    [k: string]: unknown
  } | null
}

/** 流水线快照：上次跑到哪 + 当前计划 + 模型来源 */
export const getDramaPipeline = (id: string, ep?: string) =>
  http
    .get<PipelineSnapshot>(`/drama/projects/${encodeURIComponent(id)}/pipeline`, {
      params: { ep },
      timeout: 15000,
    })
    .then((r) => unwrap<PipelineSnapshot>(r.data))

/** 这一步会注入什么：技能正文 / 参考资料 / 上游产物（不调模型，只读文件） */
export interface InjectStats {
  stage: string
  name: string
  doc: string
  skill?: string
  skill_digest?: string
  model?: string
  max_tokens?: number
  can_run?: boolean
  block_reason?: string | null
  deps?: { id: string; name: string; passed: boolean }[]
  /** SKILL.md 正文字数 */
  skill_chars: number
  /** 技能自带的参考文件：总份数 / 实际注入份数 / 注入字数 */
  refs_count: number
  refs_injected?: number
  refs_chars: number
  /** 上游产物：注入了几份、共多少字、上下文预算 */
  upstream_count: number
  upstream_chars: number
  upstream_budget?: number
  /** 原著分析专用：逐章提取。已拆几章 / 全书几章 / 本次注入几章几字 / 是否沿全书取样 */
  extract_done?: number
  extract_total?: number
  extract_count?: number
  extract_chars?: number
  extract_sampled?: boolean
  /** system + user 合计字数 */
  prompt_chars: number
}

/** 预检：这一步会注入什么（毫秒级，不调模型） */
export const getDramaInject = (id: string, stage: string, ep?: string) =>
  http
    .get<InjectStats>(
      `/drama/projects/${encodeURIComponent(id)}/inject/${encodeURIComponent(stage)}`,
      { params: { ep }, timeout: 15000 },
    )
    .then((r) => unwrap<InjectStats>(r.data))

/** 当前生效的模型配置（不含密钥明文） */
export interface DramaLlmConfig {
  /** 是否已接入模型（base_url 与 model 非空）；未接入时界面显示「未接入模型」 */
  llm_configured?: boolean
  llm_base_url: string
  llm_model: string
  llm_provider: string
  llm_key_set: boolean
  llm_source: 'env' | 'runtime'
  llm_max_tokens: number
  llm_max_tokens_cap?: number
  /** 环境变量里设置过的模型配置项；不在这两项名单里的值用的是代码默认值 */
  llm_env_keys?: string[]
  /** 仍在用代码默认值的配置项（授权生效时为空数组） */
  llm_defaults?: string[]
  llm_timeout?: number
  llm_temperature?: number
  /** 思考强度：none | low | high | xhigh；空串 = 不传，走上游默认 */
  llm_reasoning_effort?: string
  llm_stages?: Record<string, StageLlmInfo>
  /** 阶段级覆盖（未覆盖的阶段不回显键） */
  llm_stage_models?: Record<string, string>
  llm_stage_max_tokens?: Record<string, number>
  /** 四槽位（本地/云端 × 文本/图片）令牌绑定元信息（不含密钥） */
  model_bindings?: {
    text?: { token_id: number; token_name?: string; model: string } | null
    image?: { token_id: number; token_name?: string; model: string } | null
    local_text?: { token_id: number; token_name?: string; model: string } | null
    cloud_text?: { token_id: number; token_name?: string; model: string } | null
    local_image?: { token_id: number; token_name?: string; model: string } | null
    cloud_image?: { token_id: number; token_name?: string; model: string } | null
    image_source?: string
    main_is_cloud?: boolean
    updated_at?: string
  } | null
  /** 图片生成（阶段配图）：模型名 / 尺寸；未配置时不显示密钥 */
  image_model?: string
  image_size?: string
  image_base_url?: string
  /** 单独设置的图片接口地址覆盖；空串表示跟随文本模型网关 */
  image_base_url_override?: string
  image_configured?: boolean
  image_key_set?: boolean
  image_seed?: number | null
  image_style_suffix?: string
  cloud_allow?: boolean
  cloud_mode?: 'ask' | 'auto' | string
  cloud_model?: string
  cloud_model_effective?: string
  cloud_base_url?: string
  cloud_base_url_override?: string
  cloud_key_set?: boolean
  llm_backup_base_url?: string
  llm_backup_model?: string
  llm_backup_key_set?: boolean
  llm_failover?: boolean
  cloud_price_in?: number
  cloud_price_out?: number
  runtime_file?: string | null
}

export const getDramaLlmConfig = () =>
  http
    .get<DramaLlmConfig>('/drama/llm/config', { timeout: 10000 })
    .then((r) => unwrap<DramaLlmConfig>(r.data))

/** 探活：地址与密钥对不对得上（会真发一次最小请求） */
export const probeDramaLlm = (model?: string) =>
  http
    .get<{ ok: boolean; models?: string[]; error?: string; checked_model?: string; latency_ms?: number }>(
      '/drama/llm/probe',
      { params: model ? { model } : {}, timeout: 65000 },
    )
    .then((r) =>
      unwrap<{ ok: boolean; models?: string[]; error?: string; checked_model?: string; latency_ms?: number }>(r.data),
    )

export interface RunPipelineOptions {
  /** step = 逐步确认（默认），auto = 一键跑本集 */
  mode?: 'step' | 'auto'
  /** 点名只跑某一步 */
  stage?: string
  /** 强制依次重跑指定阶段（可覆盖已通过文档）：如改画幅后刷新受影响阶段 */
  stages?: string[]
  instruction?: string
  /** 连可选阶段（原著分析 / 对标拆解）一起跑 */
  include_optional?: boolean
  /** 允许覆盖已有草稿 */
  overwrite?: boolean
  /** 整季连跑：按集顺序对每一集跑 auto 全流程（卡住即停） */
  all_episodes?: boolean
  /** 勾选集数批量队列：按列表顺序跑，单集失败自动跳过继续，最后汇总 */
  batch_episodes?: string[]
  /** 用云端强模型重跑（只重跑当前步，需允许云端增强已开启） */
  use_cloud?: boolean
  upgrade_reason?: string
}

/**
 * 跑流水线（流式）。
 *
 * 事件：pipeline_start / step_skip / step_start / delta / step_done /
 *       step_error / pipeline_done（异常时还有 error）。
 * 一键跑只跑当前这一集 —— 编排层不做跨集连跑。
 */
export const runDramaPipeline = (
  id: string,
  ep: string,
  opts: RunPipelineOptions,
  onEvent: (e: DramaSseEvent) => void,
  signal?: AbortSignal,
): Promise<void> =>
  ssePost(
    `${apiBase()}/drama/projects/${encodeURIComponent(id)}/pipeline/run?ep=${encodeURIComponent(ep)}`,
    opts || {},
    onEvent,
    signal,
  )

/** 停止流水线。已经生成的内容不会落盘。 */
export const stopDramaPipeline = (id: string, ep: string) =>
  http
    .post<{ ok: boolean; ep: string; running: boolean }>(
      `/drama/projects/${encodeURIComponent(id)}/pipeline/stop`,
      {},
      { params: { ep }, timeout: 15000 },
    )
    .then((r) => unwrap<{ ok: boolean; ep: string; running: boolean }>(r.data))

// ---------- 阶段级模型 / 图片模型设置（界面「模型与图片设置」） ----------

export interface DramaLlmStagesPayload {
  stage_models?: Record<string, string>
  stage_max_tokens?: Record<string, number>
  image_model?: string
  image_size?: string
  image_base_url?: string
  image_seed?: number | null
  image_style_suffix?: string
  cloud_allow?: boolean
  cloud_mode?: string
  cloud_model?: string
  cloud_base_url?: string
  llm_backup_base_url?: string
  llm_backup_model?: string
  llm_failover?: boolean
  cloud_api_key?: string
  llm_backup_api_key?: string
  cloud_price_in?: number
  cloud_price_out?: number
}

export interface DramaImageProbeResult {
  configured: boolean
  model: string
  size: string
  base_url: string
  ok: boolean
  code: string
  found: boolean
  message: string
  suggestion: string
  image_candidates: string[]
}

export const probeDramaImage = () =>
  http
    .get<DramaImageProbeResult>('/drama/llm/image-probe', { timeout: 25000 })
    .then((r) => unwrap<DramaImageProbeResult>(r.data))

export const testDramaImage = (prompt = '') =>
  http
    .post<{ ok: boolean; model: string; size_bytes: number; data_url: string; message: string }>(
      '/drama/llm/image-test',
      { prompt },
      { timeout: 200000 },
    )
    .then((r) => unwrap<{ ok: boolean; model: string; size_bytes: number; data_url: string; message: string }>(r.data))

/** 保存阶段级模型/输出上限覆盖 + 图片模型与尺寸（运行时生效并落盘） */
export const saveDramaLlmStages = (body: DramaLlmStagesPayload) =>
  http
    .put<{ ok: boolean; config: DramaLlmConfig }>('/drama/llm/stages', body || {}, {
      timeout: 20000,
    })
    .then((r) => unwrap<{ ok: boolean; config: DramaLlmConfig }>(r.data))

// ---------- 文档版本历史（每次覆盖前自动快照） ----------

export interface DramaDocVersion {
  id: string
  chars: number
  size?: number
  mtime?: number
  at?: string
}

export const getDramaDocVersions = (id: string, stage: string, ep?: string) =>
  http
    .get<{ stage: string; ep: string; versions: DramaDocVersion[] }>(
      `/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}/versions`,
      { params: { ep }, timeout: 15000 },
    )
    .then((r) => unwrap<{ stage: string; ep: string; versions: DramaDocVersion[] }>(r.data))

export const getDramaDocVersion = (id: string, stage: string, vid: string, ep?: string) =>
  http
    .get<{ stage: string; ep: string; id: string; text: string }>(
      `/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}/versions/${encodeURIComponent(vid)}`,
      { params: { ep }, timeout: 15000 },
    )
    .then((r) => unwrap<{ stage: string; ep: string; id: string; text: string }>(r.data))

export const restoreDramaDocVersion = (id: string, stage: string, vid: string, ep?: string) =>
  http
    .post<{ ok: boolean; stage: string; ep: string; id: string; chars: number }>(
      `/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}/versions/${encodeURIComponent(vid)}/restore`,
      {},
      { params: { ep }, timeout: 30000 },
    )
    .then((r) =>
      unwrap<{ ok: boolean; stage: string; ep: string; id: string; chars: number }>(r.data),
    )

// ---------- 阶段配图：3 张候选对比 → 确认保存 / 重新生成 ----------

export interface DramaImageAutoRef {
  rel: string
  role: string
  reason?: string
}

export interface DramaImagePromptEntry {
  id: string
  key: string
  label: string
  name: string
  part: string
  prompt: string
  bound?: { rel: string; key: string; updated_at?: string; reuse_auto?: boolean; reused_from_ep?: string } | null
  reused?: boolean
  auto_refs?: DramaImageAutoRef[]
}

export const getDramaImagePrompts = (id: string, stage: string, ep?: string) =>
  http
    .get<{ stage: string; doc: string; ep: string; image_configured?: boolean; entries: DramaImagePromptEntry[] }>(
      `/drama/projects/${encodeURIComponent(id)}/images/prompts`,
      { params: { stage, ep }, timeout: 15000 },
    )
    .then(
      (r) =>
        unwrap<{ stage: string; doc: string; ep: string; image_configured?: boolean; entries: DramaImagePromptEntry[] }>(
          r.data,
        ),
    )

export interface DramaImageCandidate {
  index: number
  ok: boolean
  rel?: string | null
  error?: string | null
}

export interface DramaImageGenResult {
  ok: boolean
  gen_id: string
  stage: string
  ep: string
  entry_id: string
  prompt: string
  model?: string
  created_at?: string
  ref_rels?: string[]
  ref_fallback?: boolean
  ref_note?: string
  candidates: DramaImageCandidate[]
}

/** 生成 1–3 张候选（每张独立发 n=1 请求；耗时可能到几分钟），支持 1–4 张参考底图 ref_rels */
export const generateDramaImages = (
  id: string,
  ep: string,
  body: { stage: string; prompt: string; entry_id?: string; count?: number; seed?: number | null; style_suffix?: string; ref_rel?: string; ref_rels?: string[]; ref_roles?: string[] },
) =>
  http
    .post<DramaImageGenResult>(
      `/drama/projects/${encodeURIComponent(id)}/images/generate`,
      body,
      { params: { ep }, timeout: 600000 },
    )
    .then((r) => unwrap<DramaImageGenResult>(r.data))

export interface DramaImageGenTask {
  task_id?: string
  status: 'idle' | 'running' | 'done' | 'error' | 'interrupted'
  ep?: string
  stage?: string
  entry_id?: string
  count?: number
  prompt?: string
  created_at?: string
  elapsed_sec?: number
  result?: DramaImageGenResult | null
  error?: string
}

export interface DramaRecentCandidateBatch {
  gen_id: string
  stage?: string
  ep?: string
  entry_id?: string
  prompt?: string
  created_at?: string
  ref_note?: string
  candidates: DramaImageCandidate[]
  ok_count: number
  saved_indexes: number[]
}

/** 异步启动出图：后端立即返回 running 回执，结果靠轮询 getDramaImageGenTask 获取 */
export const startDramaImageGenTask = (
  id: string,
  ep: string,
  body: { stage: string; prompt: string; entry_id?: string; entry_key?: string; count?: number; seed?: number | null; style_suffix?: string; ref_rel?: string; ref_rels?: string[]; ref_roles?: string[]; auto_ref?: boolean },
) =>
  http
    .post<DramaImageGenTask>(
      `/drama/projects/${encodeURIComponent(id)}/images/generate-async`,
      body,
      { params: { ep }, timeout: 15000 },
    )
    .then((r) => unwrap<DramaImageGenTask>(r.data))

export const getDramaImageGenTask = (id: string, ep?: string) =>
  http
    .get<DramaImageGenTask>(`/drama/projects/${encodeURIComponent(id)}/images/gen-task`, {
      params: { ep }, timeout: 10000,
    })
    .then((r) => unwrap<DramaImageGenTask>(r.data))

export const getDramaRecentCandidates = (id: string, ep?: string, limit = 6) =>
  http
    .get<{ items: DramaRecentCandidateBatch[]; ep?: string }>(
      `/drama/projects/${encodeURIComponent(id)}/images/candidates`,
      { params: { ep, limit }, timeout: 10000 },
    )
    .then((r) => unwrap<{ items: DramaRecentCandidateBatch[]; ep?: string }>(r.data))

export interface DramaSavedImage {
  rel: string
  ep?: string
  stage?: string
  entry_id?: string
  prompt?: string
  gen_id?: string
  index?: number
  saved_at?: string
  size?: number
}

export interface DramaImageBinding {
  key: string
  entry_id: string
  base_id: string
  part: string
  ep: string
  stage?: string
  rel: string
  prompt?: string
  updated_at?: string
}

export const getDramaSavedImages = (id: string, ep?: string) =>
  http
    .get<{ images: DramaSavedImage[]; count: number; ep?: string; bindings?: DramaImageBinding[] }>(
      `/drama/projects/${encodeURIComponent(id)}/images`,
      { params: { ep }, timeout: 15000 },
    )
    .then((r) =>
      unwrap<{ images: DramaSavedImage[]; count: number; ep?: string; bindings?: DramaImageBinding[] }>(r.data),
    )

export const bindDramaImage = (id: string, ep: string, key: string, rel: string) =>
  http
    .post<{ ok: boolean; binding?: DramaImageBinding; removed?: boolean }>(
      `/drama/projects/${encodeURIComponent(id)}/images/bind`,
      { key, rel },
      { params: { ep }, timeout: 20000 },
    )
    .then((r) => unwrap<{ ok: boolean; binding?: DramaImageBinding; removed?: boolean }>(r.data))

export const confirmDramaImage = (
  id: string,
  ep: string,
  body: {
    gen_id: string
    index: number
    stage?: string
    entry_id?: string
    prompt?: string
  },
) =>
  http
    .post<{ ok: boolean; image: DramaSavedImage; local_copy?: string; local_copy_error?: string }>(
      `/drama/projects/${encodeURIComponent(id)}/images/confirm`,
      body,
      { params: { ep }, timeout: 60000 },
    )
    .then((r) => unwrap<{ ok: boolean; image: DramaSavedImage; local_copy?: string; local_copy_error?: string }>(r.data))

// ---------- 连载记忆（7 份记忆文件 + 22 项一致性检查） ----------

export interface DramaMemoryFile {
  key: string
  name: string
  label: string
  hint: string
  chars: number
  text: string
  updated: string
}

export interface DramaMemoryItem {
  id: string
  title: string
  ok: boolean
  detail: string
  level: 'error' | 'warn' | 'info' | string
}

export interface DramaMemoryCheck {
  ok: boolean
  passed: number
  total: number
  episode?: string
  items: DramaMemoryItem[]
}

export interface DramaMemoryState {
  files: DramaMemoryFile[]
  check: DramaMemoryCheck
  total_chars?: number
}

export interface DramaMemorySyncResult extends DramaMemoryState {
  added?: Record<string, number>
  total_added?: number
}

export const getDramaMemory = (id: string, ep?: string) =>
  http
    .get<DramaMemoryState>(`/drama/projects/${encodeURIComponent(id)}/memory`, {
      params: { ep },
      timeout: 20000,
    })
    .then((r) => unwrap<DramaMemoryState>(r.data))

export const saveDramaMemoryFile = (id: string, name: string, text: string) =>
  http
    .put<{ ok: boolean; name: string; key: string; chars: number }>(
      `/drama/projects/${encodeURIComponent(id)}/memory/${encodeURIComponent(name)}`,
      { text },
      { timeout: 20000 },
    )
    .then((r) => unwrap<{ ok: boolean; name: string; key: string; chars: number }>(r.data))

export const checkDramaMemory = (id: string, ep?: string) =>
  http
    .post<DramaMemoryCheck>(
      `/drama/projects/${encodeURIComponent(id)}/memory/check`,
      {},
      { params: { ep }, timeout: 30000 },
    )
    .then((r) => unwrap<DramaMemoryCheck>(r.data))

export const syncDramaMemory = (id: string, ep?: string) =>
  http
    .post<DramaMemorySyncResult>(
      `/drama/projects/${encodeURIComponent(id)}/memory/sync`,
      {},
      { params: { ep }, timeout: 60000 },
    )
    .then((r) => unwrap<DramaMemorySyncResult>(r.data))

// ---------- 批次 1：审查回修 / 分位数用量 / 图片批量与交付 ----------

export interface DramaReviewLoopItem {
  key: string
  id: string
  level: string
  title: string
  pos?: string
  evidence?: string
  impact?: string
  fix?: string
  rule?: string
  stage: string | null
  stage_name: string
  route_by?: string
  can_fix: boolean
  block_reason?: string
  extra_blocker: Record<string, any>
}

export interface DramaReviewLoopGroup {
  stage: string | null
  stage_name: string
  count: number
  blockers: number
  can_fix: boolean
  items: DramaReviewLoopItem[]
  extra_blockers: Record<string, any>[]
}

export interface DramaReviewLoop {
  ep: string
  exists: boolean
  conclusion: string
  range?: string
  mode?: string
  counts: { blocker: number; major: number; minor: number; note: number }
  total: number
  items: DramaReviewLoopItem[]
  by_stage: DramaReviewLoopGroup[]
  candidate_stages: { id: string; name: string }[]
}

export const getDramaReviewLoop = (id: string, ep?: string) =>
  http
    .get<DramaReviewLoop>(`/drama/projects/${encodeURIComponent(id)}/review-loop`, {
      params: { ep }, timeout: 20000,
    })
    .then((r) => unwrap<DramaReviewLoop>(r.data))

export interface DramaStageUsageStat {
  stage: string
  name: string
  runs: number
  passed: number
  failed: number
  pass_rate: number | null
  duration_samples: number
  p50_duration_ms: number
  p90_duration_ms: number
  token_samples: number
  p50_completion_tokens: number
  p90_completion_tokens: number
  p50_prompt_tokens: number
  p90_prompt_tokens: number
  truncations: number
  truncation_rate: number
}

export interface DramaUsageStats {
  overall: DramaStageUsageStat
  per_stage: DramaStageUsageStat[]
  has_token_usage: boolean
  note: string
}

export const getDramaUsageStats = (id: string) =>
  http
    .get<DramaUsageStats>(`/drama/projects/${encodeURIComponent(id)}/usage-stats`, { timeout: 20000 })
    .then((r) => unwrap<DramaUsageStats>(r.data))

export interface DramaImageBatchResult {
  key: string
  ok: boolean
  entry_id?: string
  label: string
  gen_id?: string
  stage?: string
  error?: string
  auto_ref_used?: boolean
  ref_rels?: string[]
  candidates?: { index: number; ok: boolean; rel: string | null; error?: string | null }[]
}

export interface DramaImageBatchStatus {
  status: 'idle' | 'running' | 'done' | 'partial' | 'stopped' | 'error' | string
  batch_id?: string
  total: number
  done: number
  count_per_entry?: number
  current_key?: string
  current_label?: string
  started_at?: string
  finished_at?: string
  results: DramaImageBatchResult[]
}

export interface DramaLocalStorageSettings {
  local_dir: string
  mirror_candidates: boolean
  mirror_confirmed: boolean
  exists: boolean
  writable: boolean
  suggested_dir: string
}

export interface DramaImageDelivery {
  ep: string
  image_configured: boolean
  img: { total: number; bound: number; unbound: number; unbound_keys: string[] }
  shot_first: { total: number; bound: number; unbound: number; unbound_keys: string[] }
  shot_tail: { total: number; bound: number; unbound: number; unbound_keys: string[] }
  unbound_keys: string[]
  items: { key: string; id: string; label: string; part: string; stage_id: string; bound?: { rel?: string; reuse_auto?: boolean; reused_from_ep?: string } | null; prompt?: string }[]
  saved_count: number
  bindings_count: number
  batch: DramaImageBatchStatus
  local_storage?: DramaLocalStorageSettings
}

export const saveDramaImageLocalDir = (id: string, body: {
  local_dir?: string
  mirror_candidates?: boolean
  mirror_confirmed?: boolean
}, ep?: string) =>
  http
    .post<{ ok: boolean; local_storage: DramaLocalStorageSettings }>(
      `/drama/projects/${encodeURIComponent(id)}/images/local-dir`,
      body,
      { params: { ep }, timeout: 30000 },
    )
    .then((r) => unwrap<{ ok: boolean; local_storage: DramaLocalStorageSettings }>(r.data))

export const getDramaImageDelivery = (id: string, ep?: string) =>
  http
    .get<DramaImageDelivery>(`/drama/projects/${encodeURIComponent(id)}/images/delivery`, {
      params: { ep }, timeout: 20000,
    })
    .then((r) => unwrap<DramaImageDelivery>(r.data))

export const startDramaImageBatch = (id: string, ep: string, keys?: string[], count = 1,
  extra?: { seed?: number | null; style_suffix?: string; ref_rel?: string; auto_ref?: boolean }) =>
  http
    .post<DramaImageBatchStatus>(`/drama/projects/${encodeURIComponent(id)}/images/batch`, {
      keys: keys || [], count, ...(extra || {}),
    }, { params: { ep }, timeout: 30000 })
    .then((r) => unwrap<DramaImageBatchStatus>(r.data))

// ---------- 只读问答抽屉（sidecar 纯读现有数据，不调模型） ----------

export interface DramaQaOverview {
  ep: string
  stage: string
  locked: {
    question: string; can_run: boolean; summary: string; block_reason?: string
    missing_deps: { id: string; name: string; doc?: string; status: string }[]
    other_locked: { id: string; name: string; reason: string }[]
    action?: { label: string; kind: string; stage?: string; tab?: string }
  }
  fed: {
    question: string; stage_name: string; summary: string; model: string; max_tokens: number
    skill: string; skill_digest: string; skill_chars: number; extra_skills: string[]
    refs: { name: string; chars: number }[]; refs_dropped: string[]; refs_budget: number; refs_chars: number
    upstream_docs: { id: string; name: string; doc: string; chars: number }[]; upstream_budget: number
    upstream_chars: number; prompt_chars: number; memory_chars: number
  }
  impact: {
    question: string; stage_name: string; summary: string
    downstream: { id: string; name: string; status: string; passed: boolean; stale: boolean }[]
    downstream_passed_ids: string[]; downstream_passed_names: string[]
    current_stale_ids: string[]; current_stale_names: string[]; note?: string
  }
  last_diff: {
    question: string; stage_name: string; summary: string; available: boolean; changed?: boolean
    version_id?: string; version_at?: string; added_lines?: number; deleted_lines?: number
    char_delta?: number; old_chars?: number; new_chars?: number
    samples?: { kind: 'add' | 'del'; text: string }[]
    need_rerun_downstream: string[]; need_rerun_names: string[]
  }
}

export const getDramaQa = (id: string, ep?: string, stage?: string) =>
  http
    .get<DramaQaOverview>(`/drama/projects/${encodeURIComponent(id)}/qa`, {
      params: { ep, stage }, timeout: 20000,
    })
    .then((r) => unwrap<DramaQaOverview>(r.data))

export const getDramaImageBatchStatus = (id: string, batchId?: string) =>
  http
    .get<DramaImageBatchStatus>(`/drama/projects/${encodeURIComponent(id)}/images/batch`, {
      params: { batch_id: batchId || '' }, timeout: 15000,
    })
    .then((r) => unwrap<DramaImageBatchStatus>(r.data))

export const stopDramaImageBatch = (id: string) =>
  http
    .post<{ ok: boolean }>(`/drama/projects/${encodeURIComponent(id)}/images/batch-stop`, {}, { timeout: 15000 })
    .then((r) => unwrap<{ ok: boolean }>(r.data))

export const packDramaImagesZip = (id: string, ep?: string, allEpisodes = false) =>
  http
    .post<{ ok: boolean; count: number; rel: string; size_bytes: number }>(
      `/drama/projects/${encodeURIComponent(id)}/images/pack-zip`,
      { all_episodes: allEpisodes },
      { params: { ep }, timeout: 120000 },
    )
    .then((r) => unwrap<{ ok: boolean; count: number; rel: string; size_bytes: number }>(r.data))

// ---------- 第三批：路由预设 / 契约检查 / 成本周报 / 交付汇总 / ComfyUI 模板 ----------

export interface RoutePresetRequest {
  preset?: 'local-first' | 'quality-first' | string
  small_model?: string
  mid_model?: string
  strong_model?: string
  core_mode?: 'local' | 'cloud' | string
  core_local_model?: string
  apply?: boolean
  check_models?: boolean
  set_cloud_model?: boolean
}

export interface RoutePresetPlan {
  preset: string
  meta?: Record<string, any>
  core_mode: string
  overrides: Record<string, string>
  models: Record<string, string>
  rows: { stage: string; name: string; group: string; group_label: string; model: string; max_tokens: number; follow_global?: boolean; in_gateway?: boolean | null }[]
  groups: { group: string; label: string; model: string; count: number; follow_global?: boolean; in_gateway?: boolean | null }[]
  cloud_model_suggestion?: string
  errors: string[]
  warnings: string[]
  note?: string
  applied: boolean
  gateway_checked?: boolean
  config?: DramaLlmConfig
}

export const previewDramaRoutePreset = (body: RoutePresetRequest) =>
  http
    .post<RoutePresetPlan>('/drama/llm/route-presets', body || {}, { timeout: 30000 })
    .then((r) => unwrap<RoutePresetPlan>(r.data))

export interface DramaContractIssue {
  code: string
  level: 'blocker' | 'warning' | string
  item_id: string
  message: string
  fix: string
}

export interface DramaContractReport {
  ok: boolean
  ep: string
  checked_at: string
  counts: { shots: number; motions: number; images: number; music: number; bound_first_frames: number }
  first_frame_coverage: number
  unbound_first_frames: string[]
  blockers: DramaContractIssue[]
  warnings: DramaContractIssue[]
  rules_note?: string
  manifest_dir?: string
  manifests?: Record<string, { path: string; items: number; doc_sha256: string }>
}

export const getDramaContractCheck = (id: string, ep?: string) =>
  http
    .get<DramaContractReport>(`/drama/projects/${encodeURIComponent(id)}/contract-check`, {
      params: { ep }, timeout: 30000,
    })
    .then((r) => unwrap<DramaContractReport>(r.data))

export interface DramaCostAgg {
  runs: number
  passed: number
  failed_runs: number
  pass_rate: number | null
  first_attempts: number
  first_pass_rate: number | null
  manual_edits: number
  truncations: number
  truncation_rate: number | null
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  cloud_tokens: number
  cloud_share: number | null
  est_cost: number | null
}

export interface DramaCostReport {
  generated_at: string
  prices: { in_per_m: number; out_per_m: number; currency: string; note?: string }
  summary: DramaCostAgg
  baseline: {
    ready: boolean
    provisional: boolean
    days_covered: number
    window_label: string
    current_label: string
    note: string
    compare: { key: string; label: string; baseline: number | null; current: number | null; delta: number | null; better: boolean | null }[]
  }
  weeks: (DramaCostAgg & { week: string; label: string })[]
  episodes: (DramaCostAgg & { ep: string })[]
  note?: string
}

export const getDramaCostReport = (id: string) =>
  http
    .get<DramaCostReport>(`/drama/projects/${encodeURIComponent(id)}/cost-report`, { timeout: 30000 })
    .then((r) => unwrap<DramaCostReport>(r.data))

export interface DramaDeliveryEp {
  ep: string
  passed_count: number
  required_passed: number
  required_total: number
  all_required_passed: boolean
  stage_states: Record<string, string>
  stale_ids: string[]
  stale_names?: string[]
  next_stage?: { id: string; name: string; can_run: boolean; block_reason?: string } | null
  image_saved_count: number
  unbound_count: number
  unbound_keys: string[]
  shot_first_total: number
  shot_first_bound: number
  first_frame_coverage: number
  music_count: number
  music_missing_kinds: string[]
  music_scope?: string
  contract_blockers: number
  contract_warnings: number
  exported: boolean
  exported_at?: string | null
}

export interface DramaDeliveryReport {
  generated_at: string
  project: { id: string; title: string; brief?: DramaBrief }
  stage_defs: { id: string; name: string }[]
  required_stage_ids: string[]
  totals: {
    episodes: number
    all_required_passed_episodes: number
    exported_episodes: number
    saved_images: number
    unbound_items: number
    first_frame_total: number
    first_frame_bound: number
    first_frame_coverage: number
    music_incomplete_episodes: number
    project_music_count?: number
    project_music_ready?: boolean
    contract_blockers: number
    contract_warnings: number
  }
  episodes: DramaDeliveryEp[]
}

export const getDramaDeliveryReport = (id: string) =>
  http
    .get<DramaDeliveryReport>(`/drama/projects/${encodeURIComponent(id)}/delivery-report`, { timeout: 60000 })
    .then((r) => unwrap<DramaDeliveryReport>(r.data))

export const saveDramaComfyTemplate = (id: string, workflow: Record<string, any>) =>
  http
    .post<{ ok: boolean; nodes: string[] }>(`/drama/projects/${encodeURIComponent(id)}/comfy/template`, { workflow }, { timeout: 30000 })
    .then((r) => unwrap<{ ok: boolean; nodes: string[] }>(r.data))

export const saveDramaComfyMapping = (id: string, mapping: Record<string, string>) =>
  http
    .post<{ ok: boolean; mapping: Record<string, string> }>(`/drama/projects/${encodeURIComponent(id)}/comfy/mapping`, { mapping }, { timeout: 30000 })
    .then((r) => unwrap<{ ok: boolean; mapping: Record<string, string> }>(r.data))
