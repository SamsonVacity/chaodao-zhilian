import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { resolveObjectURL } from 'node:buffer'
import { useMemePreview } from './src/api/meme-preview.ts'

test('account changes, late responses and unmount never retain old images', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const owner = ref('alice'), path = ref('one.gif'), pending = []
  const preview = scope.run(() => useMemePreview(() => owner.value, () => path.value,
    (url, signal) => new Promise((resolve, reject) => pending.push({url, signal, resolve, reject}))))
  const gif = new Blob(['synthetic'], {type:'image/gif'})
  pending[0].resolve(gif)
  await Promise.resolve()
  const first = preview.src.value
  assert.equal(resolveObjectURL(first).type, 'image/gif')
  owner.value = 'bob'
  assert.equal(preview.src.value, '')
  assert.equal(resolveObjectURL(first), undefined)
  path.value = 'two.gif'
  assert.equal(pending[1].signal.aborted, true)
  pending[1].resolve(gif)
  await Promise.resolve()
  assert.equal(preview.src.value, '')
  assert.equal(preview.loading.value, true)
  pending[2].reject(new Error('unavailable'))
  await Promise.resolve()
  assert.equal(preview.failed.value, true)
  owner.value = null
  assert.equal(pending.length, 3)
  owner.value = 'alice'
  pending[3].resolve(gif)
  await Promise.resolve()
  const last = preview.src.value
  assert.ok(resolveObjectURL(last))
  scope.stop()
  assert.equal(resolveObjectURL(last), undefined)
})
