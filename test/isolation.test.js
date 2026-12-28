/* One account must not read or change another's data. Run: node --test test/
   Starts the real server on a copy of the code, with stand-ins for Supabase sign-in and the market data. */
'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),crypto=require('crypto'),{spawn}=require('child_process');
const PORT=18700+Math.floor(Math.random()*200),BASE='http://127.0.0.1:'+PORT;
const tok=n=>`aaa.${n}.zzz`,USERS={[tok('owner')]:'id-owner',[tok('ann')]:'id-ann',[tok('bob')]:'id-bob',[tok('cat')]:'id-cat'};
let fake,child,dir;
const call=async(who,p,body)=>{const r=await fetch(BASE+p,{method:body?'POST':'GET',headers:who?{Authorization:'Bearer '+(tok(who))}:{},body:body&&JSON.stringify(body)});return{status:r.status,body:await r.json().catch(()=>null)}};
const sandboxes=async who=>(await call(who,'/state')).body.sbs.map(s=>s.id);
const sub=n=>{const e=crypto.createECDH('prime256v1');e.generateKeys();return{endpoint:'https://push.invalid/'+n,keys:{p256dh:e.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}}};

test.before(async()=>{
 fake=http.createServer((q,r)=>{if(q.url==='/auth/v1/user'){const t=(q.headers.authorization||'').slice(7),id=USERS[t];
   if(t===tok('unconfirmed'))return r.end(JSON.stringify({id:'id-x'}));
   r.writeHead(id?200:401);return r.end(JSON.stringify(id?{user_metadata:t.includes('ann')?{display_name:'Annie'}:{},id,email_confirmed_at:'2026-01-01'}:{}))}
  r.writeHead(200,{'Content-Type':'application/json'});r.end('[]')});
 await new Promise(ok=>fake.listen(0,'127.0.0.1',ok));
 const url='http://127.0.0.1:'+fake.address().port,root=path.join(__dirname,'..');
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'iso-'));
 for(const f of fs.readdirSync(root))if(f.endsWith('.js'))fs.copyFileSync(path.join(root,f),path.join(dir,f));
 fs.cpSync(path.join(root,'public'),path.join(dir,'public'),{recursive:true});
 fs.writeFileSync(path.join(dir,'plans.json'),JSON.stringify({'id-ann':'plus','id-bob':'plus'}));
 child=spawn(process.execPath,['runner.js'],{cwd:dir,stdio:'ignore',env:{PATH:process.env.PATH,OWNER_USER_ID:'id-owner',PORT:String(PORT),JUPITER_API_KEY:'fake',AUTH_SUPABASE_URL:url,GECKO_URL:url,DEX_URL:url,RUGCHECK_URL:url}});
 for(let i=0;i<100;i++){try{await fetch(BASE+'/server');return}catch(e){await new Promise(ok=>setTimeout(ok,100))}}
 throw new Error('server did not start')});
test.after(()=>{child.kill('SIGKILL');fake.close();fs.rmSync(dir,{recursive:true,force:true})});

test('nobody gets in without a valid, confirmed sign-in',async()=>{
 for(const who of[null,'stranger','unconfirmed'])assert.equal((await call(who,'/state')).status,401,String(who));
 assert.equal((await fetch(BASE+'/state',{headers:{Authorization:'Bearer owner-key-0123456789'}})).status,401)});

test('only a sign-in opens the server; the owner account has the owner sandboxes; new accounts get their own',async()=>{
 assert.deepEqual(await sandboxes('owner'),['practice']);
 const a=await sandboxes('ann'),b=await sandboxes('bob');
 assert.equal(a.length,1);assert.equal(b.length,1);assert.notEqual(a[0],b[0]);assert.ok(!a.includes('practice'))});

test('another account\'s sandbox cannot be read or changed',async()=>{
 const[annId]=await sandboxes('ann');
 for(const target of[annId,'practice']){
  for(const p of['/state','/wallets','/journal','/journal/day','/rulesets'])assert.equal((await call('bob',p+'?sb='+target)).status,404,p);
  for(const[p,b]of[['/settings',{cfg:{tp:99}}],['/mode',{mode:'stopped'}],['/reset',{start:5}],['/forget',{}],['/unlearn',{k:'minLp'}],['/rulesets',{action:'auto',on:false}],['/sandboxes',{action:'rename',name:'x'}],['/sandboxes',{action:'remove'}]])
   assert.equal((await call('bob',p,{sb:target,...b})).status,404,p+' '+(b.action||''))}
 const s=(await call('ann','/state')).body;assert.equal(s.sb.name,'Sandbox 1');assert.equal(s.mode,'running');assert.notEqual(s.cfg.tp,99)});

test('rules cannot be copied from another account, and saved rule sets are private',async()=>{
 const[annId]=await sandboxes('ann');
 assert.equal((await call('ann','/settings',{cfg:{tp:77}})).status,200);
 const made=await call('bob','/sandboxes',{action:'add',name:'B2',start:1,copy:annId,ref:annId});assert.equal(made.status,200);
 assert.notEqual((await call('bob','/state?sb='+made.body.id)).body.cfg.tp,77);
 assert.equal((await call('ann','/rulesets',{action:'save',name:'ann secret'})).status,200);
 const named=s=>s.name==='ann secret'||s.alias==='ann secret';
 const set=(await call('ann','/rulesets')).body.sets.find(named);
 assert.ok(set);assert.ok(!(await call('bob','/rulesets')).body.sets.some(named));
 assert.equal((await call('bob','/rulesets',{action:'delete',id:set.aliasId||set.id})).status,404);
 assert.ok((await call('ann','/rulesets')).body.sets.some(named))});

test('a listed preset is visible to everyone, without saying whose it is, and only its owner can remove it',async()=>{
 await call('ann','/settings',{cfg:{tp:73}});
 assert.equal((await call('ann','/rulesets',{action:'publish',name:'free one',by:'Annie',note:'hello'})).status,200);
 const seen=(await call('bob','/rulesets')).body.library.presets.find(p=>p.name==='free one');
 assert.ok(seen);assert.equal(seen.mine,false);assert.equal(seen.by,'Annie');assert.ok(!('user' in seen));
 assert.equal((await call('bob','/rulesets',{action:'unpublish',id:seen.id})).status,404);
 assert.equal((await call('bob','/rulesets',{action:'apply',id:seen.id})).status,200);
 assert.equal((await call('ann','/rulesets',{action:'unpublish',id:seen.id})).status,200)});

test('without a sandbox wallet nothing can be put up for sale',async()=>{
 await call('ann','/settings',{cfg:{tp:71}});
 const r=await call('ann','/rulesets',{action:'publish',name:'for sale',by:'Annie',price:1,payout:'So11111111111111111111111111111111111111112'});
 assert.equal(r.status,403);assert.match(r.body.error,/sandbox wallet/)});

test('with real money switched off, plus accounts stay in practice',async()=>{
 assert.equal((await call('bob','/sandboxes',{action:'add',name:'B3',start:1})).status,400);
 for(const b of[{to:'real'},{to:'real',check:true}])assert.equal((await call('ann','/wallets',b)).status,403);
 const w=(await call('ann','/wallets')).body;assert.equal(w.type,'prop');assert.equal(w.real.ready,false);assert.equal(w.real.address,'');
 assert.equal((await call('owner','/wallets')).body.real.type,'real')});

test('notification devices belong to one account',async()=>{
 /* the test message cannot be delivered (push.invalid), so 502; the device is saved */
 const s=sub('ann');assert.equal((await call('ann','/push',{action:'on',sub:s})).status,502);
 const on=async who=>(await call(who,'/push',{action:'status',sub:s})).body.on;
 assert.equal(await on('ann'),true);assert.equal(await on('bob'),false);assert.equal(await on('owner'),false);
 await call('bob','/push',{action:'off',sub:s});assert.equal(await on('ann'),true);
 assert.equal((await call('bob','/push',{action:'test',sub:s})).status,409)});

test('first-run setup applies the chosen rules once, to the account\'s own sandbox',async()=>{
 assert.equal((await call('cat','/onboard')).body.needed,true);
 assert.equal((await call('cat','/onboard',{name:'x',risk:'extreme'})).status,400);
 assert.equal((await call('cat','/onboard',{name:'Cat box',risk:'low'})).status,200);
 const s=(await call('cat','/state')).body;assert.equal(s.sb.name,'Cat box');assert.equal(s.cfg.maxBuys,5);assert.equal(s.cfg.maxPos,2);
 assert.equal((await call('cat','/onboard',{risk:'high'})).status,409);assert.equal((await call('owner','/onboard',{risk:'high'})).status,409)});

test('a trailing slash added by a proxy still reaches the journal',async()=>{
 const a=await call('cat','/journal'),b=await call('cat','/journal/');assert.equal(b.status,a.status);assert.notEqual(b.status,404)});
