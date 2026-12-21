const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');
const {UserRole}=require('./src/users/entities/user.entity');
function service(user,count){return new UsersService(withTransaction({findOne:async()=>user,count:async()=>count,save:async x=>x,softRemove:async()=>{}}),{});}
test('last active admin cannot be disabled, demoted or removed',async()=>{
  const admin={id:'a',role:UserRole.ADMIN,isActive:true};
  for(const action of [s=>s.updateStatus('a',false),s=>s.updateRole('a',UserRole.USER),s=>s.remove('a')]) await assert.rejects(action(service(admin,1)),{status:409});
  assert.equal((await service(admin,2).updateStatus('a',false)).isActive,false);
  assert.equal((await service(admin,2).updateRole('a',UserRole.USER)).role,UserRole.USER);
});
test('non-admin lifecycle remains unchanged',async()=>{
 const user={id:'u',role:UserRole.USER,isActive:true};const s=service(user,0);assert.equal((await s.updateStatus('u',false)).isActive,false);const other={id:'v',role:UserRole.USER,isActive:true};assert.equal((await service(other,0).updateRole('v',UserRole.ADMIN)).role,UserRole.ADMIN);await service({id:'w',role:UserRole.USER,isActive:true},0).remove('w');
});

function withTransaction(repo) {
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  repo.createQueryBuilder=()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]});
  return repo;
}
