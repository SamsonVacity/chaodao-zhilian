const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { DramaController } = require('./src/drama/drama.controller');
const { PATH_METADATA } = require('@nestjs/common/constants');
const { BadRequestException } = require('@nestjs/common');
const query = { projectId: '演示', ep: 'EP001', taskId: '1234567812344abc8123456789abcdef', name: 'clip-01_00001_.mp4' };

test('render controller forwards only catalog scope and task selectors to fixed sidecar routes', async () => {
  const controller = new DramaController({ json: (path, options) => ({path, ...options}) }, {});
  assert.equal(Reflect.getMetadata(PATH_METADATA, controller.renders), 'renders');
  assert.equal(Reflect.getMetadata(PATH_METADATA, controller.renderVideo), 'renders/video');
  const input = {...query, owner: 'ignored', subfolder: 'ignored', download:'1'};
  assert.deepEqual(await controller.renders(input), {path:'/api/renders',query:{projectId:query.projectId,ep:query.ep}});
  const request = {headers:{range:'bytes=1-3'}};
  const response = {};
  let calls = 0;
  controller.pipe = (req, res, path) => {
    calls++;
    assert.equal(req,request);
    assert.equal(res,response);
    const url = new URL(path, 'http://localhost');
    assert.equal(url.pathname, '/api/renders/video');
    assert.deepEqual(Object.fromEntries(url.searchParams), {...query,download:'1'});
  };
  controller.renderVideo(request,response,input);
  assert.equal(calls,1);
});

test('missing, repeated and malformed selectors stop before forwarding', () => {
  const controller = new DramaController({}, {});
  controller.pipe = assert.fail;
  for (const fields of [{ep:['EP001','EP002']},{projectId:' '},{name:null},{taskId:undefined},{download:'yes'}]) {
    assert.throws(()=>controller.renderVideo({}, {}, {...query,...fields}), BadRequestException);
  }
});
