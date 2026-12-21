import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRenderCatalog } from './src/api/render-catalog.ts'
import { renderVideoUrl } from './src/api/render-links.ts'
const row = { projectId: '项目一', episode: 'EP001', taskId: '1234567812344abc8123456789abcdef', name: 'clip-01_00001_.mp4' }
const parse = raw => parseRenderCatalog(raw, row.projectId, row.episode)

test('plain and wrapped results preserve separate render jobs and remove repeated entries', () => {
  const second = { ...row, taskId: '1234567812344abc8123456789abcdee' }
  const catalog = { items: [{ ...row, subfolder: 'private' }, row, second], unavailable: 1 }
  for (const response of [catalog, {data: catalog}]) {
    const result = parse(response)
    assert.deepEqual(result, {items: [row, second], unavailable: 1})
    assert.notEqual(renderVideoUrl(result.items[0]), renderVideoUrl(result.items[1]))
  }
})
test('wrong scope and malformed entries are not treated as an empty list', () => {
  for (const change of [{projectId:'另一个项目'}, {episode:'EP002'}, {taskId:null}, {name:'unregistered.mp4'}]) {
    assert.throws(() => parse({items:[row, {...row,...change}], unavailable:0}))
  }
  for (const response of [null, {}, {items:[],unavailable:-1}, {items:[],unavailable:0.5}]) assert.throws(() => parse(response))
  assert.deepEqual(parse({items:[],unavailable:0}), {items:[],unavailable:0})
})

test('template compatibility without job inventory cannot enable a new submission', () => {
  const partial = {items:[row], unavailable:0, templateStatus:'compatible'}
  assert.equal(parse(partial).templateStatus, 'unavailable')
  assert.deepEqual(parse(partial).items, [row])
  assert.equal(parse({...partial, jobs:[], unreadableJobs:0}).templateStatus, 'compatible')
})
