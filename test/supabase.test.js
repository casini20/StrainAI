'use strict';
const test=require('node:test'),assert=require('node:assert'),os=require('os'),A=require('../accounts.js');
test('plans come from Supabase; a failed read keeps the last answer',async()=>{
 let down=true,plan='plus';
 const fetchFn=async(u,o)=>{assert.ok(u.startsWith('https://x.supabase.co/'));assert.equal(o.headers.apikey,'sb_secret_x');
  if(down)return{ok:false,status:500};
  return{ok:true,json:async()=>u.includes('/user_plans?')?[{user_id:'u1',plan}]:[{name:'free',max_sandboxes:1,practice:false,real:true},{name:'plus',max_sandboxes:3,practice:true,real:false}]}};
 const a=A.create(os.tmpdir(),{AUTH_SUPABASE_URL:'https://x.supabase.co',AUTH_SUPABASE_SECRET_KEY:'sb_secret_x',SUPABASE_URL:'https://other.supabase.co',SUPABASE_KEY:'sb_secret_other'},fetchFn);
 assert.equal(await a.ready(),false);assert.equal(a.planOf('u1').name,'free');
 down=false;assert.equal(await a.ready(),true);
 assert.deepEqual(a.planOf('u1'),{name:'plus',max:3,live:1,practice:true,real:false});assert.equal(a.planOf('other').name,'free');
 down=true;await a.refresh();assert.equal(a.planOf('u1').name,'plus');
 down=false;plan='nonsense';await a.refresh();assert.equal(a.planOf('u1').name,'free')});
