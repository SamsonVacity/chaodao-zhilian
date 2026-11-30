/**
 * 极简 Markdown 渲染（只覆盖 drama-skills 文档实际用到的语法）。
 *
 * 为什么不引 marked：整站只有这一处需要渲染，引入一个 40KB 的依赖不值得。
 * 为什么先 escape 再替换：文档内容由模型生成，可能含 < > 等字符，
 * 直接 v-html 会有注入风险。这里所有文本先过 HTML 转义，再插入受控标签。
 */

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function renderMarkdown(src: string): string {
  const lines = src.split('\n')
  const out: string[] = []
  let fence = false
  let codeBuf: string[] = []
  let listType: 'ul' | 'ol' | null = null

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`)
      listType = null
    }
  }

  const inline = (t: string) =>
    escapeHtml(t)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')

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
      if (fence) {
        out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`)
        codeBuf = []
        fence = false
      } else {
        closeList()
        fence = true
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
      closeList()
      const level = heading[1].length
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      continue
    }

    const quote = /^>\s?(.*)$/.exec(line)
    if (quote) {
      closeList()
      out.push(`<blockquote>${inline(quote[1])}</blockquote>`)
      continue
    }

    const ul = /^\s*[-*+]\s+(.*)$/.exec(line)
    if (ul) {
      if (listType !== 'ul') {
        closeList()
        out.push('<ul>')
        listType = 'ul'
      }
      out.push(`<li>${inline(ul[1])}</li>`)
      continue
    }

    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (ol) {
      if (listType !== 'ol') {
        closeList()
        out.push('<ol>')
        listType = 'ol'
      }
      out.push(`<li>${inline(ol[1])}</li>`)
      continue
    }

    if (!line.trim()) {
      closeList()
      continue
    }

    closeList()
    out.push(`<p>${inline(line)}</p>`)
  }

  if (fence && codeBuf.length) {
    out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`)
  }
  closeList()
  return out.join('\n')
}
