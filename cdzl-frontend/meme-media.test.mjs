import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMemeMedia, memeImageBlob } from './src/api/meme-media.ts'

test('private media keeps the original image bytes including animated GIFs', () => {
  for (const type of ['image/gif', 'image/webp', 'image/png', 'image/jpeg']) {
    const image = new Blob(['fixture'], { type })
    assert.equal(memeImageBlob(image), image)
    assert.equal(memeImageBlob({ data: image }), image)
  }
  for (const value of [null, {}, new Blob([], {type:'image/png'}), new Blob(['login'], {type:'text/html'}), new Blob(['{}'], {type:'application/json'})]) {
    assert.throws(() => memeImageBlob(value), TypeError)
  }
})

test('only local asset URLs pass validation and cancelled loads stop before HTTP', async () => {
  const signal = AbortSignal.abort()
  for (const url of ['https://other.invalid/api/v1/memes/assets/file.gif','/api/v1/memes/templates/demo/preview','/api/v1/memes/assets/a.gif?userId=fixture']) {
    await assert.rejects(loadMemeMedia(url, signal), TypeError)
  }
  for (const name of ['asset-123.png','sample.gif','legacy-photo_12.jpg']) {
    await assert.rejects(loadMemeMedia('/api/v1/memes/assets/'+name, signal), {name:'AbortError'})
  }
})
