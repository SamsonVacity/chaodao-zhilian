const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeController}=require('./src/meme/meme.controller');
const {MemeService}=require('./src/meme/meme.service');
test('storage summary isolates owners, counts unknown sizes and excludes failed results',async()=>{
  const repo=output=>({createQueryBuilder(){
    let owner,status;
    return {
      select(){return this},addSelect(){return this},
      where(sql,args){assert.equal(sql,'m.userId = :userId');owner=args.userId;return this},
      andWhere(sql,args){if(args){assert.equal(sql,'m.status = :status');status=args.status}else assert.equal(sql,'m.fileName IS NOT NULL');return this},
      async getRawOne(){
        assert.equal(status,output?'succeeded':undefined);
        if(owner==='bob')return {files:'0',bytes:'0',unknown:'0'};
        if(owner==='invalid')return {files:'1',bytes:'9007199254740992',unknown:'0'};
        assert.equal(owner,'alice');
        return output?{files:'1',bytes:'1024',unknown:'0'}:{files:'2',bytes:'512',unknown:'1'};
      },
    };
  }});
  const controller=new MemeController(new MemeService({},repo(false),repo(true),{}));
  await assert.rejects(controller.storageUsage({}),{status:403});
  const summary=await controller.storageUsage({user:{id:'alice'},query:{userId:'bob'}});
  assert.deepEqual(summary,{assets:{files:2,bytes:512,unknown:1},outputs:{files:1,bytes:1024,unknown:0},knownBytes:1536});
  assert.equal((await controller.storageUsage({user:{id:'bob'}})).knownBytes,0);
  await assert.rejects(controller.storageUsage({user:{id:'invalid'}}),{status:503});
});
