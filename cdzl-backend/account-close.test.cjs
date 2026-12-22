const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {AuthService}=require('./src/auth/auth.service');
const {AuthController}=require('./src/auth/auth.controller');
const {hashPassword}=require('./src/auth/password-utils');

const PASSWORD='correct-horse-battery';

function build({password=hashPassword(PASSWORD),user,removeImpl}={}) {
  const removed=[];
  const users={
    async findByIdWithPassword(){return user===undefined?{id:'u1',password,isActive:true,role:'user'}:user;},
    async remove(id){removed.push(id);if(removeImpl)await removeImpl(id);return {deleted:true};},
  };
  const service=new AuthService(users,{},{},{},{},{},{},{});
  return {service,removed};
}

test('closing an account requires the password and reuses the admin soft-delete path',async()=>{
  assert.equal(Reflect.getMetadata('path',AuthController.prototype.closeAccount),'account/close',
    '注销接口必须挂在 /auth/account/close');

  const missing=build();
  await assert.rejects(missing.service.closeAccount('u1',''),/请输入登录密码/);
  await assert.rejects(missing.service.closeAccount('u1',undefined),/请输入登录密码/);
  assert.deepEqual(missing.removed,[],'缺密码不能注销');

  const wrong=build();
  await assert.rejects(wrong.service.closeAccount('u1','nope'),/密码错误/);
  assert.deepEqual(wrong.removed,[],'密码错误不能注销');

  const absent=build({user:null});
  await assert.rejects(absent.service.closeAccount('u1',PASSWORD),/用户不存在/);
  assert.deepEqual(absent.removed,[],'不存在的账号不会走删除路径');

  const ok=build();
  const receipt=await ok.service.closeAccount('u1',PASSWORD);
  assert.deepEqual(ok.removed,['u1']);
  assert.equal(receipt.message,'账号已注销');

  // 最后一个管理员、会话吊销失败等底层拒绝必须原样抛出，不能吞掉
  const blocked=build({removeImpl:async()=>{throw new Error('不能注销最后一个管理员');}});
  await assert.rejects(blocked.service.closeAccount('u1',PASSWORD),/最后一个管理员/);
});
