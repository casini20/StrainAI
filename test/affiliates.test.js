/* The affiliate program: lifetime commission, approved payouts, and nothing paid twice. No real money anywhere. */
'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),crypto=require('crypto'),{spawn}=require('child_process');
const{create,signatureOf}=require('../affiliates.js'),{billing}=require('../billing.js'),{b58}=require('../wallet.js');
const DAY=864e5,WALLET=b58(Buffer.alloc(32,5)),PAYER=b58(Buffer.alloc(32,6));
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'aff-'));
const signed=n=>Buffer.concat([Buffer.from([1]),Buffer.alloc(64,n),Buffer.from('message')]).toString('base64');

function setup({dir=tmp()}={}){
 const w={t:100*DAY,money:[],first:new Map(),codes:{},sent:[],chain:'confirmed',height:0,lamports:5e9,n:0,broken:false};
 const bills={money:()=>w.money,firstPaid:()=>w.first,recheck:async()=>{if(w.broken)throw new Error('down');if(w.onRecheck)w.onRecheck()}};
 const codes={put(code,e,fresh){if(fresh&&w.codes[code])throw{code:409,msg:'exists'};w.codes[code]=e}};
 const payer={info:async()=>({address:PAYER,lamports:w.lamports}),latest:async()=>({blockhash:PAYER,lastValidBlockHeight:100}),
  sign:async()=>signed(++w.n),send:async tx=>{w.sent.push(tx)},status:async()=>w.chain,height:async()=>w.height};
 w.notes=[];w.make=()=>create(dir,{bills,codes,payer,rate:async()=>100,now:()=>w.t,pause:async()=>{},note:(...x)=>w.notes.push(x)});
 w.a=w.make();
 w.join=(id,code,pct=20)=>{w.a.apply(id,id+'@x.com',{name:id,channels:'youtube.com/x',audience:'Under 1,000',code,agree:true});w.a.approve(id,{code,discount:10,pct})};
 w.pay=(user,usd,code='',extra={})=>{const e={id:'p'+w.money.length,user,usd,at:w.t,code,plan:'plus',bill:'monthly',method:'PayPal',...extra};w.money.push(e);if(!w.first.has(user))w.first.set(user,{at:e.at,code});w.a.settle();return e};
 return w}
const stats=(w,id='anna')=>w.a.view(id).stats;

test('20% of every payment, for as long as the customer pays, after 14 days',()=>{const w=setup();w.join('anna','ANNA');
 w.pay('cust',8.99,'ANNA');assert.deepEqual([stats(w).pending,stats(w).available],[1.8,0]);
 for(let i=0;i<30;i++){w.t+=30*DAY;w.pay('cust',8.99)}
 w.t+=15*DAY;assert.equal(stats(w).available,55.8);assert.equal(stats(w).customers,1);assert.equal(stats(w).sales,31)});

test('only new customers count, never yourself, and the first code keeps them',()=>{const w=setup();w.pay('old',10);w.join('anna','ANNA');w.join('bob','BOB');
 w.t+=DAY;w.pay('old',10,'ANNA');w.pay('anna',10,'ANNA');w.pay('new',10,'ANNA');w.pay('new',10,'BOB');
 assert.equal(stats(w).sales,2);assert.equal(stats(w,'bob').sales,0)});

test('a new percentage is for new customers only',()=>{const w=setup();w.join('anna','ANNA');w.pay('a',10,'ANNA');
 w.a.edit('anna',{discount:10,pct:50});w.pay('a',10);w.pay('b',10,'ANNA');assert.equal(stats(w).earned,2+2+5)});

test('refunded and cancelled payments do not count',()=>{const w=setup();w.join('anna','ANNA');
 const a=w.pay('c1',100,'ANNA',{refunded:true});const b=w.pay('c2',200,'ANNA');w.pay('c3',300,'ANNA');w.a.cancelCommission(b.id,'refund');
 assert.equal(stats(w).earned,60);w.a.cancelCommission(b.id,'',true);assert.equal(stats(w).earned,100);assert.ok(a)});

const ready=()=>{const w=setup();w.join('anna','ANNA');w.pay('cust',500,'ANNA');w.t+=15*DAY;return w};

test('a sale is news for the affiliate, dated at the payment',async()=>{const w=setup();w.join('anna','ANNA');const e=w.pay('c',10,'ANNA');
 await w.a.sweep();const n=w.notes.find(x=>x[3]==='com-'+e.id);assert.deepEqual([n[0],n[2],n[4]],['anna',"You earned $2.00 from a customer's payment.",e.at]);
 w.notes.length=0;w.t+=2*DAY;await w.a.sweep();assert.equal(w.notes.length,0,'old sales are not told again')});

test('nothing leaves before the owner approves; then exactly once',async()=>{const w=ready();
 const x=w.a.request('anna',WALLET);assert.equal(x.cents,10000);assert.equal(w.sent.length,0);assert.equal(stats(w).available,0);assert.equal(stats(w).requested,100);
 assert.throws(()=>w.a.request('anna',WALLET),{code:409});
 const r=await w.a.send(x.id);assert.equal(r.status,'sent');assert.equal(r.signature,signatureOf(signed(1)));assert.equal(w.sent.length,1);
 await assert.rejects(w.a.send(x.id),{code:409});assert.equal(w.sent.length,1);assert.equal(stats(w).paid,100);assert.equal(w.a.view('anna').payouts[0].sol,1)});

test('two approvals at the same moment send once',async()=>{const w=ready(),x=w.a.request('anna',WALLET);
 const r=await Promise.allSettled([w.a.send(x.id),w.a.send(x.id)]);assert.equal(r.filter(y=>y.status==='fulfilled').length,1);assert.equal(w.sent.length,1)});

test('an unclear transfer is not tried again until it can no longer arrive, also after a restart',async()=>{const w=ready(),x=w.a.request('anna',WALLET);
 w.chain='missing';assert.equal((await w.a.send(x.id)).status,'sending');await assert.rejects(w.a.send(x.id),{code:409});
 w.a=w.make();await w.a.sweep();assert.equal(w.a.view('anna').payouts[0].status,'sending');
 w.height=300;await w.a.sweep();assert.equal(w.a.view('anna').payouts[0].status,'requested');assert.equal(stats(w).available,0);
 w.chain='confirmed';assert.equal((await w.a.send(x.id)).status,'sent');assert.equal(w.sent.length,2);assert.equal(stats(w).paid,100)});

test('a late confirmation is picked up by the sweep',async()=>{const w=ready(),x=w.a.request('anna',WALLET);w.chain='pending';await w.a.send(x.id);
 w.height=999;await w.a.sweep();assert.equal(w.a.view('anna').payouts[0].status,'sending');w.chain='confirmed';await w.a.sweep();assert.equal(w.a.view('anna').payouts[0].status,'sent')});

test('no payout when refunded meanwhile, PayPal is down, the wallet is short or the affiliate is paused',async()=>{const w=ready(),x=w.a.request('anna',WALLET);
 w.broken=true;await assert.rejects(w.a.send(x.id),{code:502});w.broken=false;
 w.onRecheck=()=>{w.money[0].refunded=true};await assert.rejects(w.a.send(x.id),{code:409});w.onRecheck=null;delete w.money[0].refunded;
 w.lamports=1e9;await assert.rejects(w.a.send(x.id),e=>/Top up/.test(e.msg));w.lamports=5e9;
 w.a.suspend('anna',true);assert.equal(w.codes.ANNA.off,true);await assert.rejects(w.a.send(x.id),{code:409});
 assert.equal(w.sent.length,0);w.a.decline(x.id,'no');assert.equal(stats(w).available,100)});

test('the minimum, the address and the application are checked',()=>{const w=setup();w.join('anna','ANNA');w.pay('c',50,'ANNA');w.t+=15*DAY;
 assert.throws(()=>w.a.request('anna',WALLET),{code:400});w.pay('c',500);w.t+=15*DAY;assert.throws(()=>w.a.request('anna','nope'),{code:400});
 assert.throws(()=>w.a.request('nobody',WALLET),{code:403});assert.throws(()=>w.a.apply('z','z@x.com',{name:'z'}),{code:400})});

test('billing: your own code is refused, and every PayPal payment is kept',async()=>{const dir=tmp();let t=100*DAY,n=1;
 fs.writeFileSync(path.join(dir,'codes.json'),JSON.stringify({ANNA:{percent:10,affiliate:'Anna',affiliateId:'anna',commission:20}}));
 const txs=()=>Array.from({length:n},(_,i)=>({id:'TX'+i,status:'COMPLETED',time:new Date(t-(n-1-i)*30*DAY).toISOString(),amount_with_breakdown:{gross_amount:{value:'8.99'}}}));
 const b=billing(dir,{paypal:{clientId:'c',secret:'s'},now:()=>t,fetchFn:async(url,o)=>({ok:true,status:200,json:async()=>{
  if(url.endsWith('/token'))return{access_token:'x',expires_in:3600};if(url.includes('/transactions'))return{transactions:txs()};if(o.method==='POST')return{id:'I-AFF000001',links:[{rel:'approve',href:'https://p.example/a'}]};
  return{status:'ACTIVE',plan_id:'P-8E381628KY490205GNMYY6OI',custom_id:'cust',billing_info:{last_payment:{time:txs()[n-1].time},next_billing_time:new Date(t+30*DAY).toISOString()}}}})});
 assert.throws(()=>b.quote('anna','plus','monthly','anna'),{code:400});assert.equal(b.quote('cust','plus','monthly','anna').usd,8.99);
 await b.start('cust','plus','monthly','ANNA','https://s.example/checkout/plus-monthly');await b.subscribe('cust','I-AFF000001');
 assert.equal(b.money().length,1);assert.equal(b.firstPaid().get('cust').code,'ANNA');assert.equal(b.history()[0].affiliate,'');
 n=2;t+=30*DAY;await b.sweep();assert.deepEqual(b.money().map(e=>[e.id,e.usd,e.code]),[['pp-TX0',8.99,'ANNA'],['pp-TX1',8.99,'ANNA']])});

test('through the server: apply, approve, a sale, an emailed code, approval, money sent',async()=>{
 const PORT=19100+Math.floor(Math.random()*90),BASE='http://127.0.0.1:'+PORT,root=path.join(__dirname,'..'),dir=tmp();
 const fake=http.createServer((q,r)=>{let s='';q.on('data',c=>s+=c);q.on('end',()=>{const who=(q.headers.authorization||'').split('.')[1];
  if(q.url==='/auth/v1/user')return r.end(JSON.stringify({id:'id-'+who,email:who+'@example.com',email_confirmed_at:'x'}));
  if(q.url==='/auth/v1/verify'){const b=JSON.parse(s);return r.end(JSON.stringify({user:{id:'id-'+b.email.split('@')[0]}}))}r.end('{}')})});
 await new Promise(ok=>fake.listen(0,'127.0.0.1',ok));
 for(const f of fs.readdirSync(root))if(f.endsWith('.js'))fs.copyFileSync(path.join(root,f),path.join(dir,f));
 fs.writeFileSync(path.join(dir,'stub.js'),`const real=fetch,fs=require('fs'),json=j=>new Response(JSON.stringify(j),{status:200});
 global.fetch=async(u,o={})=>{u=String(u);
  if(u.startsWith('https://api.privy.io/v1/wallets')){if(u.endsWith('/rpc')){fs.appendFileSync('signed.log',o.body+'\\n');return json({data:{signed_transaction:'${signed(9)}'}})}return json({id:'pw',address:'${PAYER}'})}
  if(u.startsWith('https://rpc.invalid')){const m=JSON.parse(o.body).method;return json({result:m==='getBalance'?{value:5e9}:m==='getLatestBlockhash'?{value:{blockhash:'${PAYER}',lastValidBlockHeight:100}}:m==='getSignatureStatuses'?{value:[{confirmationStatus:'confirmed',err:null}]}:m==='sendTransaction'?'sig':{value:[]}})}
  if(u.startsWith('https://api.coinbase.com'))return json({data:{rates:{USD:'100'}}});
  if(u.startsWith('https://api-m.paypal.com')){const now=new Date().toISOString();if(u.endsWith('/token'))return json({access_token:'x',expires_in:3600});
   if(u.includes('/transactions'))return json({transactions:[{id:'T1',status:'COMPLETED',time:now,amount_with_breakdown:{gross_amount:{value:'137.59'}}}]});
   if(o.method==='POST')return json({id:'I-E2E000001',links:[{rel:'approve',href:'https://p.example/a'}]});
   return json({status:'ACTIVE',plan_id:'P-09857726TU596101WNMYZBRI',custom_id:'id-cust',billing_info:{last_payment:{time:now},next_billing_time:new Date(Date.now()+365*864e5).toISOString()}})}
  if(u.startsWith('https://api.jup.ag'))return json({});
  return real(u,o)}`);
 const child=spawn(process.execPath,['-r','./stub.js','runner.js'],{cwd:dir,stdio:process.env.SHOW?'inherit':'ignore',env:{PATH:process.env.PATH,OWNER_USER_ID:'id-owner',PORT:String(PORT),JUPITER_API_KEY:'fake',PRIVY_APP_ID:'a',PRIVY_APP_SECRET:'s',SOLANA_RPC_URL:'https://rpc.invalid',
  AUTH_SUPABASE_URL:'http://127.0.0.1:'+fake.address().port,PAYPAL_CLIENT_ID:'c',PAYPAL_CLIENT_SECRET:'s',AFFILIATE_HOLD_DAYS:'0',SHADOW:'0',COINS:'0'}});
 const call=async(who,p,body)=>{const r=await fetch(BASE+p,{method:body?'POST':'GET',headers:{Authorization:'Bearer aaa.'+who+'.zzz'},body:body&&JSON.stringify(body)});return{status:r.status,...await r.json()}};
 try{
  for(let i=0;i<100;i++){try{await fetch(BASE+'/server');break}catch(e){await new Promise(ok=>setTimeout(ok,100))}}
  assert.equal((await call('owner','/affiliate-api')).state,'owner');assert.equal((await call('anna','/affiliate-api')).state,'none');
  assert.equal((await call('anna','/affiliate-api',{action:'apply',name:'Anna',channels:'youtube.com/anna',audience:'Under 1,000',code:'anna',agree:true})).state,'pending');
  assert.equal((await call('anna','/admin-api')).status,404);
  assert.equal((await call('anna','/admin-api',{action:'aff-approve',id:'id-anna',code:'ANNA',discount:10,pct:20})).status,404);
  assert.equal((await call('owner','/admin-api')).program.applications.length,1);
  assert.equal((await call('owner','/admin-api',{action:'aff-approve',id:'id-anna',code:'ANNA',discount:10,pct:20})).status,200);
  assert.equal((await call('anna','/billing',{action:'quote',plan:'max',bill:'yearly',code:'ANNA'})).status,400);
  assert.equal((await call('cust','/billing',{action:'paypal-start',plan:'max',bill:'yearly',code:'ANNA',back:'https://s.example/checkout/max-yearly'})).status,200);
  assert.equal((await call('cust','/billing',{action:'paypal',id:'I-E2E000001'})).paid,true);
  const v=await call('anna','/affiliate-api');assert.equal(v.stats.available,27.52);assert.ok(!JSON.stringify(v).includes('cust@'));
  const asked=await call('anna','/affiliate-api',{action:'payout',to:WALLET});assert.equal(asked.code,true);
  assert.equal((await call('anna','/affiliate-api')).payouts.length,0);
  const done=await call('anna','/affiliate-api',{action:'payout',code:'123456'});assert.equal(done.payouts[0].status,'requested');
  assert.ok(!fs.existsSync(path.join(dir,'signed.log')));
  const id=done.payouts[0].id;
  assert.equal((await call('owner','/admin-api',{action:'aff-pay',id})).status,409); /* no payout wallet yet */
  assert.equal((await call('owner','/admin-api',{action:'aff-wallet'})).status,200);
  assert.equal((await call('owner','/admin-api')).program.wallet.address,PAYER);
  assert.equal((await call('owner','/admin-api',{action:'aff-pay',id})).status,'sent');
  assert.equal((await call('anna','/affiliate-api')).stats.paid,27.52);
  /* the inbox: each of them hears about their own things only */
  const box=await call('anna','/inbox-api'),titles=box.items.map(x=>x.title);
  for(const t of['Affiliate application sent','You are an affiliate','Payout requested','Payout sent'])assert.ok(titles.includes(t),t+' in '+titles);
  assert.equal(box.unread,box.items.length);
  assert.equal((await call('anna','/inbox-api',{action:'read',upTo:box.items[0].at})).unread,0);
  const boss=(await call('owner','/inbox-api')).items.map(x=>x.title);assert.ok(boss.includes('New affiliate application')&&boss.includes('Payout requested')&&!boss.includes('Payout sent'),String(boss));
  assert.ok((await call('cust','/inbox-api')).items.every(x=>!/affiliate|Payout/i.test(x.title)))}
 finally{child.kill('SIGKILL');fake.close();fs.rmSync(dir,{recursive:true,force:true})}});

test('a banned account is not paid',async()=>{const w=ready();let banned=false;
 const bills={money:()=>w.money,firstPaid:()=>w.first,recheck:async()=>{}};
 const a=create(tmp(),{bills,codes:{put(){}},payer:{info:async()=>null},rate:async()=>100,now:()=>w.t,banned:()=>banned});
 a.apply('anna','a@x.com',{name:'anna',channels:'youtube.com/x',audience:'Under 1,000',code:'ANNA',agree:true});w.t-=20*DAY;a.approve('anna',{code:'ANNA',discount:10,pct:20});a.settle();w.t+=20*DAY;
 const x=a.request('anna',WALLET);banned=true;await assert.rejects(a.send(x.id),e=>/banned/.test(e.msg))});
