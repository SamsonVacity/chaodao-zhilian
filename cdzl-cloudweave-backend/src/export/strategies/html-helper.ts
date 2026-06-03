function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateHtmlContent(project: { title: string; description?: string }, chapters: { chapterNumber: number; title?: string; content?: string }[]): string {
  const chapterHtml = chapters.map(ch => `
      <div class="chapter">
        <h2>第${ch.chapterNumber}章 ${escapeHtml(ch.title || '')}</h2>
        <div class="content">${escapeHtml(ch.content || '').replace(/\n/g, '<br/>')}</div>
      </div>
    `).join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(project.title)}</title>
  <style>
    body { font-family: "Noto Serif SC", serif; max-width: 800px; margin: 0 auto; padding: 40px; line-height: 1.8; }
    .cover { text-align: center; padding: 100px 0; }
    .cover h1 { font-size: 2.5em; margin-bottom: 20px; }
    .cover .desc { color: #666; font-size: 1.1em; }
    .toc { margin: 40px 0; }
    .toc h2 { border-bottom: 2px solid #333; padding-bottom: 10px; }
    .toc ul { list-style: none; padding: 0; }
    .toc li { padding: 5px 0; }
    .chapter { margin: 60px 0; page-break-before: always; }
    .chapter h2 { text-align: center; margin-bottom: 30px; }
    .content { text-indent: 2em; }
  </style>
</head>
<body>
  <div class="cover">
    <h1>${escapeHtml(project.title)}</h1>
    ${project.description ? `<p class="desc">${escapeHtml(project.description)}</p>` : ''}
  </div>
  <div class="toc">
    <h2>目录</h2>
    <ul>
      ${chapters.map(ch => `<li>第${ch.chapterNumber}章 ${escapeHtml(ch.title || '无标题')}</li>`).join('')}
    </ul>
  </div>
  ${chapterHtml}
</body>
</html>`;
}
