const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {MemeService} = require('./src/meme/meme.service');
const methods=Object.getOwnPropertyNames(MemeService.prototype);
console.log(methods);
const deps=Reflect.getMetadata('design:paramtypes',MemeService);
console.log(deps.map(d=>d.name));
const reads=methods.filter(name=>/^(listAssets|listGenerations|listHistory|getHistory|myAssets|myGenerations|listMyAssets|listMyGenerations)$/.test(name));
assert.ok(reads.length,'locate personal asset and history reads');
for(const method of reads) {
  test(`MemeService.${method} scopes repository queries to each owner`,async()=>{
    for(const owner of ['fixture-a','fixture-b']) {
      const conditions=[];
      const repo={
        async find({where}) {conditions.push(where);return []},
        async findAndCount({where}) {conditions.push(where);return [[],0]},
        async count({where}) {conditions.push(where);return 0},
        createQueryBuilder(){
          const clauses=[];
          return {
            where(sql,params){clauses.length=0;return this.andWhere(sql,params)},
            andWhere(sql,params){clauses.push({sql,params});return this},
            orderBy(){return this},take(){return this},skip(){return this},limit(){return this},offset(){return this},
            async getMany(){conditions.push(...clauses);return []},
            async getManyAndCount(){conditions.push(...clauses);return [[],0]},
          };
        },
      };
      const service=Object.create(MemeService.prototype);
      const injections=Reflect.getMetadata('self:paramtypes',MemeService)||[];
      const args=deps.map((d,i)=>d.name==='Repository'||String(injections.find(x=>x.index===i)?.param).endsWith('Repository')?repo:{});
      const instance=new MemeService(...args);
      await instance[method](owner);
      assert.ok(conditions.length,'expected a repository query');
      for(const c of conditions) {
        if(typeof c?.sql==='string') {
          const binding=/user_?id["`]?\s*=\s*:(\w+)/i.exec(c.sql);
          assert.ok(binding,'expected an owner predicate');
          assert.equal(c.params[binding[1]],owner);
        } else assert.equal(c?.userId,owner);
      }
    }
  });
}
