/**
 * 短剧工坊 Markdown / 纯文本渲染（带 VSCode 风格语法配色）。
 *
 * 为什么不用 marked：整站只有短剧这几处需要渲染，不值得再上一个 40KB 的依赖；
 * 语法高亮复用已经装好的 highlight.js（只注册文档里常见的几种语言，包很小）。
 * 为什么先 escape 再替换：文档内容由模型生成，可能含 < > 等字符，
 * 直接 v-html 会有注入风险。这里所有文本先过 HTML 转义，再插入受控标签。
 */
import hljs from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import bash from 'highlight.js/lib/languages/bash'
import xml from 'highlight.js/lib/languages/xml'

hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('python', python)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('xml', xml)

const LANG_ALIAS: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  html: 'xml',
  vue: 'xml',
  svg: 'xml',
}
const AUTO_LANGS = ['json', 'python', 'javascript', 'typescript', 'bash', 'xml']

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

// 文档里要着色的内容（一次扫描，避免互相嵌套）：
//   1 编号：SHOT-EP001-001 / IMG-xxx / MOTION-xxx / LOCK-xxx / REV-xxx / EP001-SC001 / EP001
//   2 章节号：ch-1
//   3 占位标记：TODO / 待补充 / 待确认 …
//   4 文件名/路径：剧本.md / 项目开发/source-analysis/ch-1-extract.md
//   5 对白：「……」「……」
//   6 数量：3s / 100秒 / 36集 / 16:9（冒号比分不在这里，避免过度染色）
const TOKEN_RE = new RegExp(
  [
    '((?:EP\\d+[A-Za-z]?(?:-[A-Za-z0-9]+)*|(?:SHOT|IMG|MOTION|MUSIC|GROUP|LOCK|REV)-[A-Za-z0-9][A-Za-z0-9-]*))\\b',
    '\\b(ch-\\d+)\\b',
    '(TODO|待补充|待确认|待定|占位|待填|待补全)',
    '(?<![A-Za-z0-9_.\\u4e00-\\u9fa5-])([A-Za-z0-9_\\u4e00-\\u9fa5./-]+\\.(?:md|json|txt|ya?ml|png|jpe?g|mp4|mov|wav|mp3))',
    '(「[^」]{1,300}」|“[^”]{1,300}”)',
    '(\\d+(?:\\.\\d+)?\\s?(?:s|秒|分钟|分钟|字|集|镜|%|mm|fps|次|条|张|场))',
  ].join('|'),
  'g',
)

const idClass = (id: string): string => {
  if (id.startsWith('SHOT')) return 'tok-id tok-shot'
  if (id.startsWith('IMG')) return 'tok-id tok-img'
  if (id.startsWith('MOTION') || id.startsWith('MUSIC') || id.startsWith('GROUP'))
    return 'tok-id tok-motion'
  if (id.startsWith('LOCK')) return 'tok-id tok-lock'
  if (id.startsWith('REV')) return 'tok-id tok-rev'
  if (/^EP\d/.test(id)) return 'tok-id tok-ep'
  return 'tok-id'
}

const colorText = (raw: string): string =>
  escapeHtml(raw).replace(TOKEN_RE, (m, id, ch, warn, file, str, num) => {
    if (id) return `<span class="${idClass(id)}">${id}</span>`
    if (ch) return `<span class="tok-id tok-ch">${ch}</span>`
    if (warn) return `<span class="tok-warn">${warn}</span>`
    if (file) return `<span class="tok-file">${file}</span>`
    if (str) return `<span class="tok-str">${str}</span>`
    if (num) return `<span class="tok-num">${num}</span>`
    return m
  })

const inline = (raw: string): string => {
  // 先切出 `行内代码` / **加粗**，其余文字交给 colorText 着色
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g
  const parts: string[] = []
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) {
    if (m.index > last) parts.push(colorText(raw.slice(last, m.index)))
    if (m[1] !== undefined) parts.push(`<code class="tok-inline">${escapeHtml(m[1])}</code>`)
    else parts.push(`<strong>${colorText(m[2] || '')}</strong>`)
    last = re.lastIndex
  }
  if (last < raw.length) parts.push(colorText(raw.slice(last)))
  return parts.join('')
}

/** 列表项：`- 关键字段：值` —— 标签染成 key 色，更像编辑器里的属性名 */
const inlineListItem = (raw: string): string => {
  const m = /^([^：:]{1,24})[：:]\s*(.*)$/.exec(raw)
  if (!m) return inline(raw)
  let key = m[1]
  let bold = false
  const b = /^\*\*([^*]+)\*\*$/.exec(key)
  if (b) {
    key = b[1]
    bold = true
  }
  const cls = /^(TODO|待补充|待确认|待定|占位|待填|待补全)$/i.test(key) ? 'tok-warn' : 'tok-key'
  const k = `<span class="${cls}">${escapeHtml(key)}</span>`
  return `${bold ? `<strong>${k}</strong>` : k}：${inline(m[2])}`
}

const highlightCode = (code: string, lang: string): { html: string; lang: string } => {
  const normalized = LANG_ALIAS[lang] || lang
  if (normalized && hljs.getLanguage(normalized)) {
    try {
      return { html: hljs.highlight(code, { language: normalized, ignoreIllegals: true }).value, lang: normalized }
    } catch {
      /* 高亮失败退回纯文本 */
    }
  }
  if (!lang) {
    // 没写语言：只在明显像代码时才自动判，避免把中文正文误判成代码
    try {
      const auto = hljs.highlightAuto(code, AUTO_LANGS)
      if (auto.relevance >= 3) return { html: auto.value, lang: auto.language || 'plaintext' }
    } catch {
      /* ignore */
    }
  }
  return { html: escapeHtml(code), lang: 'plaintext' }
}

export interface MarkdownOptions {
  /** 给可复制提示词/首帧/尾帧提示词套上操作条（复制、中文翻译）——只用于展示文档，流式输出不加 */
  promptTools?: boolean
}

export function renderMarkdown(src: string, opts: MarkdownOptions = {}): string {
  const lines = src.split('\n')
  const out: string[] = []
  let fence = false
  let fenceLang = ''
  let codeBuf: string[] = []
  let listType: 'ul' | 'ol' | null = null

  // 可复制提示词小节：`### 可复制提示词 / 首帧提示词 / 尾帧提示词` 下的引用块
  // 收进一个带操作条的容器（复制 / 中文翻译）；普通引用块仍按原样渲染。
  const promptTools = !!opts.promptTools
  let copySection = false
  let promptOpen = false
  let promptLines: string[] = []
  const flushPrompt = () => {
    if (!promptOpen) return
    promptOpen = false
    const rows = promptLines.map((l) => `<blockquote>${inline(l)}</blockquote>`).join('')
    promptLines = []
    if (!rows) return
    out.push(
      '<div class="wb-prompt" data-wb-prompt>' +
        '<div class="wb-prompt-bar">' +
          '<button type="button" class="wb-prompt-btn" data-wb-copy>复制</button>' +
          '<button type="button" class="wb-prompt-btn" data-wb-translate>中文翻译</button>' +
        '</div>' +
        `<div class="wb-prompt-body">${rows}</div>` +
        '<div class="wb-prompt-tr" data-wb-tr hidden></div>' +
      '</div>',
    )
  }

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`)
      listType = null
    }
  }

  const flushCode = () => {
    const raw = codeBuf.join('\n')
    const { html, lang } = highlightCode(raw, fenceLang)
    out.push(
      `<pre class="drama-code" data-lang="${escapeHtml(lang)}"><code class="hljs language-${escapeHtml(lang)}">${html}</code></pre>`,
    )
    codeBuf = []
    fence = false
    fenceLang = ''
  }

  // 表格分隔行：|---|:--:| --- 两端竖杠可有可无，每格只允许冒号和短横，且至少一个短横
  const isTableSep = (s: string | undefined): boolean => {
    if (!s) return false
    const t = s.trim()
    if (!t.includes('-') || !t.includes('|')) return false
    return cutEdgePipes(t)
      .split('|')
      .every((c) => /^ *:?-+:? *$/.test(c))
  }
  const cutEdgePipes = (s: string): string => s.replace(/^\s*\|/, '').replace(/\|\s*$/, '')
  const tableAlign = (sep: string): ('left' | 'center' | 'right')[] =>
    cutEdgePipes(sep.trim())
      .split('|')
      .map((c) => {
        const t = c.trim()
        if (t.startsWith(':') && t.endsWith(':')) return 'center'
        return t.endsWith(':') ? 'right' : 'left'
      })

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.trim().startsWith('```')) {
      flushPrompt()
      if (fence) {
        flushCode()
      } else {
        closeList()
        fence = true
        fenceLang = line.trim().slice(3).trim().split(/\s+/)[0]?.toLowerCase() || ''
      }
      continue
    }
    if (fence) {
      codeBuf.push(line)
      continue
    }

    // 表格：当前行以 | 开头且下一行是分隔行。原著提取文件每章都带「载体记录」表，
    // 不认表格就只剩一串竖杠纯文本。
    if (line.trim().startsWith('|') && isTableSep(lines[i + 1])) {
      flushPrompt()
      closeList()
      const align = tableAlign(lines[i + 1])
      const row = (r: string, tag: 'th' | 'td') => {
        const cells = cutEdgePipes(r.trim()).split('|')
        return `<tr>${cells
          .map(
            (c, k) =>
              `<${tag} style="text-align:${align[k] || 'left'}">${inline(c.trim())}</${tag}>`,
          )
          .join('')}</tr>`
      }
      const head = row(line, 'th')
      const body: string[] = []
      let j = i + 2
      for (; j < lines.length && lines[j].trim().startsWith('|'); j++) {
        body.push(row(lines[j], 'td'))
      }
      out.push(
        `<div class="dp-table-wrap"><table><thead>${head}</thead><tbody>${body.join('')}</tbody></table></div>`,
      )
      i = j - 1
      continue
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      flushPrompt()
      closeList()
      const level = heading[1].length
      // 只认 h3 的这三个小节名；其它标题重置，避免后续普通引用块被误收进操作条容器
      const headingText = heading[2].replace(/<[^>]+>/g, '').trim()
      copySection = promptTools && level === 3 && /^(?:可复制提示词|首帧提示词|尾帧提示词)$/.test(headingText)
      out.push(`<h${level} class="md-h md-h${level}">${inline(heading[2])}</h${level}>`)
      continue
    }

    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushPrompt()
      closeList()
      out.push('<hr />')
      continue
    }

    const quote = /^>\s?(.*)$/.exec(line)
    if (quote) {
      if (promptTools && copySection) {
        closeList()
        promptOpen = true
        promptLines.push(quote[1])
        continue
      }
      flushPrompt()
      closeList()
      out.push(`<blockquote>${inline(quote[1])}</blockquote>`)
      continue
    }

    const ul = /^\s*[-*+]\s+(.*)$/.exec(line)
    if (ul) {
      flushPrompt()
      if (listType !== 'ul') {
        closeList()
        out.push('<ul>')
        listType = 'ul'
      }
      out.push(`<li>${inlineListItem(ul[1])}</li>`)
      continue
    }

    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (ol) {
      flushPrompt()
      if (listType !== 'ol') {
        closeList()
        out.push('<ol>')
        listType = 'ol'
      }
      out.push(`<li>${inlineListItem(ol[1])}</li>`)
      continue
    }

    if (!line.trim()) {
      flushPrompt()
      closeList()
      continue
    }

    flushPrompt()
    closeList()
    out.push(`<p>${inline(line)}</p>`)
  }

  flushPrompt()
  if (fence && codeBuf.length) {
    flushCode()
  }
  closeList()
  return out.join('\n')
}

/**
 * 原著正文（纯文本，不走 Markdown）的轻着色：
 * 只给对白加颜色（编辑器里字符串那种暖色），保留换行交给外层 white-space: pre-wrap。
 */
export function renderNovel(src: string): string {
  return escapeHtml(src)
    .split('\n')
    .map((line) => {
      const withStr = line.replace(
        /(「[^」]*」|“[^”]*”)/g,
        '<span class="tok-str">$1</span>',
      )
      // 章节行（第X章 / 第X节 / 第X卷）单独上色，长文里一眼能看出分章
      return withStr.replace(
        /^(\s*)(第[0-9一二三四五六七八九十百千万零两]+[章节回卷部].{0,60})$/,
        '$1<span class="tok-ep tok-chapter">$2</span>',
      )
    })
    .join('\n')
}
