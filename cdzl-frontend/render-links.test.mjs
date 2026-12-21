import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderVideoUrl } from './src/api/render-links.ts'

const record = { projectId: '短剧一', episode: 'EP001', taskId: '1234567812344abc8123456789abcdef', name: 'clip-01_00001_.mp4' }
const base = 'https://studio.invalid'

test('preview and download retain the identical four-field public receipt', () => {
  for (const download of [false, true]) {
    const url = new URL(renderVideoUrl({ ...record, subfolder: 'ignored', url: 'https://other.invalid' }, download), base)
    assert.equal(url.origin, base)
    assert.equal(url.pathname, '/api/v1/drama/renders/video')
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      projectId: record.projectId, ep: record.episode, taskId: record.taskId, name: record.name,
      ...(download ? { download: '1' } : {}),
    })
  }
})

test('missing receipt fields cannot silently downgrade to episode-only playback', () => {
  for (const field of Object.keys(record)) {
    for (const value of [undefined, null, '', ' ']) {
      assert.throws(() => renderVideoUrl({ ...record, [field]: value }), TypeError)
    }
  }
})
