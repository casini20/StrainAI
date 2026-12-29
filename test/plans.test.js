/* Plans and other accounts' real money, with stand-ins for Privy, Solana and Supabase sign-in. No real money anywhere. */
'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),{spawn}=require('child_process');
const PORT=18900+Math.floor(Math.random()*90),BASE='http://127.0.0.1:'+PORT,root=path.join(__dirname,'..');
/* a throwaway private key standing for the owner's wallet, so a mix-up would show */
const seed=Buffer.alloc(32,7),pub=require('crypto').createPublicKey(require('crypto').createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'})).export({format:'der',type:'spki'}).subarray(-32);
const b58=buf=>{const A='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=BigInt('0x'+buf.toString('hex')),out='';while(n){out=A[Number(n%58n)]+out;n/=58n}return out};
const OWNER_KEY=b58(Buffer.concat([seed,pub]));
const ADDRS=['So11111111111111111111111111111111111111112','EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v','Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',...Array.from({length:12},(_,i)=>b58(Buffer.alloc(32,i+20)))];
let fake,child,dir;
const call=async(who,p,body)=>{const r=await fetch(BASE+p,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+(`aaa.${who}.zzz`)},body:body&&JSON.stringify(body)});return{status:r.status,body:await r.json().catch(()=>null)}};
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
/* a withdrawal with its emailed code */
const take=async(who,b)=>{await wait(5);const a=await call(who,'/withdraw',b);if(a.status!==200)return a;assert.equal(a.body.code,true);return call(who,'/withdraw',{code:'123456'})};

test.before(async()=>{
 fake=http.createServer((q,r)=>{if(q.url==='/auth/v1/user'){const n=(q.headers.authorization||'').split('.')[1];return r.end(JSON.stringify({id:'id-'+n,email:n+'@example.com',email_confirmed_at:'x'}))}
  if(q.url==='/auth/v1/verify'){let s='';q.on('data',c=>s+=c);return q.on('end',()=>{const b=JSON.parse(s);if(b.token!=='123456'){r.statusCode=403;return r.end('{}')}r.end(JSON.stringify({user:{id:'id-'+b.email.split('@')[0]}}))})}
  r.end('[]')});
 await new Promise(ok=>fake.listen(0,'127.0.0.1',ok));const url='http://127.0.0.1:'+fake.address().port;
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'plans-'));
 for(const f of fs.readdirSync(root))if(f.endsWith('.js'))fs.copyFileSync(path.join(root,f),path.join(dir,f));
 fs.writeFileSync(path.join(dir,'plans.json'),JSON.stringify({'id-pia':'plus','id-max':'max'}));
 fs.writeFileSync(path.join(dir,'stub.js'),`const real=fetch,fs=require('fs'),A=${JSON.stringify(ADDRS)};let n=0;const W={};
 const json=j=>new Response(JSON.stringify(j),{status:200});
 global.fetch=async(u,o={})=>{u=String(u);
  if(u.startsWith('https://api.privy.io/v1/wallets')){const id=u.split('/wallets')[1].split('/')[1];
   if(!id){const k='w'+n;W[k]=A[n++];return json({id:k,address:W[k]})}
   if(u.endsWith('/rpc')){fs.appendFileSync('signed.log',id+'\\n');return json({data:{hash:'sig-'+id}})}return json({address:W[id]})}
  if(u.startsWith('https://rpc.invalid')){const m=JSON.parse(o.body).method;return json({result:m==='getBalance'?{value:2e9}:m==='getLatestBlockhash'?{value:{blockhash:A[0]}}:{value:[]}})}
  if(u.startsWith('https://api.jup.ag'))return json({});
  return real(u,o)}`);
 child=spawn(process.execPath,['-r','./stub.js','runner.js'],{cwd:dir,stdio:'ignore',env:{PATH:process.env.PATH,OWNER_USER_ID:'id-owner',PORT:String(PORT),JUPITER_API_KEY:'fake',PHANTOM_PRIVATE_KEY:OWNER_KEY,SOLANA_RPC_URL:'https://rpc.invalid',USER_REAL_TRADING:'1',WITHDRAW_CODE_WAIT_MS:'1',PRIVY_APP_ID:'a',PRIVY_APP_SECRET:'b',MARKET_FEE_WALLET:'So11111111111111111111111111111111111111112',AUTH_SUPABASE_URL:url,GECKO_URL:url,DEX_URL:url,RUGCHECK_URL:url}});
 for(let i=0;i<100;i++){try{await fetch(BASE+'/server');return}catch(e){await wait(100)}}
 throw new Error('server did not start')});
test.after(()=>{child.kill('SIGKILL');fake.close();fs.rmSync(dir,{recursive:true,force:true})});

test('free: one real-money sandbox, paused until the user resumes, no practice',async()=>{
 const s=(await call('fay','/state')).body;assert.equal(s.sbs.length,1);assert.equal(s.sb.real,true);assert.equal(s.mode,'paused');assert.equal(s.max,1);
 assert.equal((await call('fay','/sandboxes',{action:'add',name:'x',start:1})).status,400);
 assert.equal((await call('fay','/wallets',{to:'prop'})).status,403)});

test('plus has 2 and max has 5, starting in practice',async()=>{
 for(const[who,max]of[['pia',2],['max',5]]){const s=(await call(who,'/state')).body;assert.equal(s.sb.real,false);assert.equal(s.max,max);
  for(let i=1;i<max;i++)assert.equal((await call(who,'/sandboxes',{action:'add',name:'n'+i,start:1})).status,200);
  assert.equal((await call(who,'/sandboxes',{action:'add',name:'over',start:1})).status,400)}});

test('each account gets its own wallet, never the owner\'s',async()=>{
 assert.equal((await call('pia','/wallets',{to:'real'})).status,200);
 assert.equal((await call('pia','/state')).body.mode,'paused');
 const a=(await call('fay','/wallets')).body.real.address,b=(await call('pia','/wallets')).body.real.address,o=(await call('owner','/wallets')).body.real.address;
 assert.ok(a&&b&&o);assert.equal(new Set([a,b,o]).size,3)});

test('only one real sandbox per account',async()=>{
 const ids=(await call('pia','/state')).body.sbs.map(s=>s.id);assert.equal((await call('pia','/wallets',{sb:ids[1],to:'real'})).status,409)});

test('withdrawals come from the caller\'s own wallet, and only while stopped',async()=>{
 assert.equal((await call('fay','/withdraw',{to:'nonsense',amount:'all'})).status,400);
 assert.equal((await call('fay','/withdraw',{to:ADDRS[1],amount:99})).status,400);
 assert.equal((await call('fay','/mode',{mode:'running'})).status,200);
 assert.equal((await call('fay','/withdraw',{to:ADDRS[1],amount:'all'})).status,409);
 await call('fay','/mode',{mode:'stopped'});
 /* asking sends no money, and neither does a wrong code */
 assert.equal((await call('fay','/withdraw',{code:'123456'})).status,409);
 {const a=await call('fay','/withdraw',{to:ADDRS[12],amount:'all'});assert.equal(a.body.code,true,JSON.stringify(a.body))}
 assert.equal((await call('fay','/withdraw',{code:'000000'})).status,400);
 assert.equal(fs.existsSync(path.join(dir,'signed.log')),false);
 assert.equal((await call('fay','/withdraw',{code:'123456'})).status,200);
 assert.equal((await call('fay','/withdraw',{code:'123456'})).status,409);
 assert.equal((await take('fay',{to:ADDRS[13],amount:'all'})).status,200);
 const accounts=JSON.parse(fs.readFileSync(path.join(dir,'accounts.json')));
 assert.deepEqual(fs.readFileSync(path.join(dir,'signed.log'),'utf8').trim().split('\n'),[accounts['id-fay'].walletId,accounts['id-fay'].walletId]);
 assert.equal((await call('owner','/withdraw',{to:'nonsense',amount:'all'})).status,400)});

test('the owner has a Privy bot wallet, not the Phantom key, and withdraws from it',async()=>{
 const w=(await call('owner','/wallets')).body,id=JSON.parse(fs.readFileSync(path.join(dir,'accounts.json'))).owner;
 assert.equal(w.real.privy,true);assert.equal(w.real.address,id.address);
 assert.equal((await call('owner','/withdraw',{to:id.address,amount:1})).status,400);
 assert.equal((await take('owner',{to:ADDRS[0],amount:1})).status,200);
 assert.equal(fs.readFileSync(path.join(dir,'signed.log'),'utf8').trim().split('\n').pop(),id.walletId)});

test('a new sandbox can start with a chosen rule set, or live and paused',async()=>{
 const a=await call('owner','/sandboxes',{action:'add',name:'Picked',start:5,set:'scalper'});assert.equal(a.status,200);
 const l=await call('owner','/sandboxes',{action:'add',name:'Live one',start:1,real:true});assert.equal(l.status,200,JSON.stringify(l.body));
 const state=(await call('owner','/state?sb='+l.body.id)).body;assert.equal(state.bot.mode,'real');assert.equal(state.mode,'paused');
 /* a second live sandbox of the owner gets a wallet of its own; the first keeps the bot wallet */
 const two=await call('owner','/sandboxes',{action:'add',name:'Second live',start:1,real:true});assert.equal(two.status,200,JSON.stringify(two.body));
 const w1=(await call('owner','/wallets?sb='+l.body.id)).body.real.address,w2=(await call('owner','/wallets?sb='+two.body.id)).body.real.address,saved=JSON.parse(fs.readFileSync(path.join(dir,'accounts.json')));
 assert.equal(w1,saved.owner.address);assert.equal(w2,saved['owner/'+two.body.id].address);assert.notEqual(w1,w2);
 /* a live sandbox can be archived and restored: it stays live, with the same wallet */
 assert.equal((await call('owner','/sandboxes',{action:'archive',sb:two.body.id})).status,200);
 assert.equal((await call('owner','/sandboxes',{action:'remove',sb:two.body.id})).status,409);
 assert.equal((await call('owner','/sandboxes',{action:'restore',sb:two.body.id})).status,200);
 assert.equal((await call('owner','/wallets?sb='+two.body.id)).body.real.address,w2);
 /* money leaves the second wallet signed by that Privy wallet, not by the first */
 const wd=await take('owner',{sb:two.body.id,to:ADDRS[14],amount:0.1});assert.equal(wd.status,200,JSON.stringify(wd.body));
 assert.equal(fs.readFileSync(path.join(dir,'signed.log'),'utf8').trim().split('\n').pop(),saved['owner/'+two.body.id].walletId);
 for(const id of[a.body.id,l.body.id,two.body.id]){await call('owner','/mode',{sb:id,mode:'stopped'});if(id!==a.body.id)assert.equal((await call('owner','/wallets',{sb:id,to:'prop'})).status,200);assert.equal((await call('owner','/sandboxes',{action:'remove',sb:id})).status,200)}});

test('a deposit is an unsigned transfer to the caller\'s own wallet',async()=>{
 const from='So11111111111111111111111111111111111111112',r=await call('fay','/deposit',{from,amount:0.5});assert.equal(r.status,200);
 assert.equal(r.body.to,(await call('fay','/wallets')).body.real.address);
 const tx=Buffer.from(r.body.transaction,'base64');assert.ok(tx.subarray(1,65).every(b=>b===0));assert.equal(tx.readBigUInt64LE(tx.length-8),500000000n);
 assert.equal((await call('fay','/deposit',{from:'nonsense',amount:1})).status,400);
 assert.equal((await call('fay','/deposit',{from,amount:0})).status,400);
 assert.equal((await call('owner','/deposit',{from,amount:0})).status,400)});

test('a lower plan stops the extra sandboxes from buying',async()=>{
 const ids=(await call('max','/state')).body.sbs.map(s=>s.id);
 await wait(20);fs.writeFileSync(path.join(dir,'plans.json'),JSON.stringify({'id-pia':'plus'}));
 assert.equal((await call('max','/mode',{sb:ids[3],mode:'running'})).status,403)});

test('a preset sold by a user pays into their sandbox wallet, whatever address the browser sends',async()=>{
 const r=await call('fay','/rulesets',{action:'publish',name:'paid',by:'Fay',price:0.5,rules:{tp:65},payout:'So11111111111111111111111111111111111111112'});assert.equal(r.status,200,JSON.stringify(r.body));
 const saved=JSON.parse(fs.readFileSync(path.join(dir,'trader-market.json'),'utf8')).list.find(s=>s.name==='paid');
 assert.equal(saved.payout,(await call('fay','/wallets')).body.real.address)});

test('a preset is published under the account name, and only the owner deletes presets',async()=>{
 const r=await call('fay','/rulesets',{action:'publish',name:'named',by:'Somebody Else',rules:{tp:71}});assert.equal(r.status,200,JSON.stringify(r.body));
 assert.match(r.body.by,/^Trader [0-9a-f]{4}$|^Fay$/);
 assert.equal((await call('fay','/rulesets',{action:'remove',id:r.body.id})).status,403);
 assert.equal((await call('owner','/rulesets',{action:'remove',id:r.body.id})).status,200);
 assert.equal((await call('owner','/rulesets',{action:'remove',id:r.body.id})).status,404)});

test('plus may run one live sandbox, max five, each with a wallet of its own',async()=>{
 fs.writeFileSync(path.join(dir,'plans.json'),JSON.stringify({'id-pia':'plus','id-moe':'max'}));
 assert.equal((await call('pia','/state')).body.liveMax,1);
 const add=(who,name)=>call(who,'/sandboxes',{action:'add',name,start:1,real:true});
 assert.equal((await call('moe','/state')).body.liveMax,5);
 for(let i=1;i<=4;i++){const r=await add('moe','live '+i);assert.equal(r.status,200,JSON.stringify(r.body))}
 const first=(await call('moe','/state')).body.sbs[0].id;
 assert.equal((await call('moe','/wallets',{sb:first,to:'real'})).status,200);
 const acc=JSON.parse(fs.readFileSync(path.join(dir,'accounts.json'))),mineKeys=Object.keys(acc).filter(k=>k==='id-moe'||k.startsWith('id-moe/'));
 assert.equal(mineKeys.length,5,mineKeys.join());
 assert.equal((await add('moe','sixth')).status,400)});

test('a second live sandbox withdraws from its own wallet, and is not removed while it holds SOL',async()=>{
 const acc=()=>JSON.parse(fs.readFileSync(path.join(dir,'accounts.json')));
 const own=Object.keys(acc()).find(k=>k.startsWith('id-moe/')),id=own.split('/')[1];
 await wait(300);const w=(await call('moe','/wallets?sb='+id)).body;assert.equal(w.real.address,acc()[own].address);
 await call('moe','/mode',{sb:id,mode:'stopped'});const s=await take('moe',{sb:id,to:ADDRS[1],amount:0.5});assert.equal(s.status,200,JSON.stringify(s.body));assert.equal(s.body.signature,'sig-'+acc()[own].walletId);
 assert.equal((await call('moe','/wallets',{sb:id,to:'prop'})).status,200);
 const d=await call('moe','/sandboxes',{action:'remove',sb:id});assert.equal(d.status,409);assert.match(d.body.error,/still holds/)});

test('a max plan that ends leaves one sandbox open and locks the other four; renewing unlocks them',async()=>{
 const plans=p=>fs.writeFileSync(path.join(dir,'plans.json'),JSON.stringify(p));
 await wait(20);plans({'id-pia':'plus'});
 let s=(await call('moe','/state')).body;assert.equal(s.sbs.length,5);
 const open=s.sbs.filter(x=>!x.locked),shut=s.sbs.filter(x=>x.locked);assert.equal(open.length,1);assert.equal(shut.length,4);assert.equal(open[0].real,true);
 const id=shut.find(x=>x.real).id;
 assert.equal((await call('moe','/state?sb='+id)).body.locked,true);
 for(const[p,b]of[['/mode',{mode:'running'}],['/settings',{cfg:{}}],['/wallets',{to:'real'}],['/deposit',{from:ADDRS[1],amount:1}]])assert.equal((await call('moe',p,{sb:id,...b})).status,403,p);
 /* the money in a locked sandbox can still be taken out, without pressing Stop first */
 assert.equal((await take('moe',{sb:id,to:ADDRS[1],amount:0.5})).status,200);
 await wait(20);plans({'id-pia':'plus','id-moe':'max'});await wait(1100); /* the state is kept for a second */
 const after=(await call('moe','/state')).body;assert.equal(after.sbs.filter(x=>x.locked).length,0,JSON.stringify([after.max,after.sbs.map(x=>[x.name,x.locked]),fs.readFileSync(path.join(dir,'plans.json'),'utf8')]))});

test("the owner's first sandbox can be the second live one: its own wallet slot is accepted",()=>{
 const T=require('../trader.js');
 assert.equal(T.settings({TRADER_MODE:'practice',TRADER_SLOT:'practice',TRADER_REAL_SLOT:'rpractice'}).slot,'practice');
 assert.equal(T.settings({TRADER_MODE:'real',TRADER_REAL_SLOT:'rpractice',JUPITER_API_KEY:'k',PRIVY_APP_ID:'a',PRIVY_APP_SECRET:'s',PRIVY_WALLET_ID:'w',WALLET_ADDRESS:'So11111111111111111111111111111111111111112',SOLANA_RPC_URL:'http://x'}).slot,'rpractice');
});

test('a sandbox can be archived, restored and deleted; an archived one is out of reach until restored',async()=>{
 const add=await call('owner','/sandboxes',{action:'add',name:'Shelf',start:1}),id=add.body.id;assert.equal(add.status,200);
 assert.equal((await call('owner','/sandboxes',{action:'archive',sb:id})).status,200);
 await wait(1100);const s=(await call('owner','/state')).body;
 assert.ok(!s.sbs.some(x=>x.id===id));assert.ok(s.arch.some(x=>x.id===id&&x.name==='Shelf'));
 assert.equal((await call('owner','/mode',{sb:id,mode:'running'})).status,404);
 assert.equal((await call('owner','/sandboxes',{action:'restore',sb:id})).status,200);
 await wait(1100);assert.equal((await call('owner','/state')).body.sbs.find(x=>x.id===id).mode,'paused');
 assert.equal((await call('owner','/sandboxes',{action:'archive',sb:id})).status,200);
 assert.equal((await call('owner','/sandboxes',{action:'remove',sb:id})).status,200);
 await wait(1100);assert.ok(!(await call('owner','/state')).body.arch.some(x=>x.id===id));
});

test('following the recommended preset is off by default, can be switched, and ends the other auto-pick',async()=>{
 assert.equal((await call('owner','/rulesets')).body.rec.on,false);
 assert.equal((await call('owner','/rulesets',{action:'follow',on:true})).status,200);
 await wait(1100);const v=(await call('owner','/rulesets')).body;assert.equal(v.rec.on,true);assert.equal(v.auto.on,false);
 assert.equal((await call('owner','/rulesets',{action:'follow',on:false})).status,200);
 await wait(1100);assert.equal((await call('owner','/rulesets')).body.rec.on,false);
});
