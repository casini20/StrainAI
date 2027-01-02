#!/usr/bin/env node
/* StrainAI server: runs the bot (trader.js) all the time, with or without a browser open, and serves the
   dashboard that shows and controls it: practice or real money, pause, stop, reset, trading rules. Needs Node 18+. No packages (TUNNEL=ngrok uses one, see package.json).
   Settings (environment variables, or a file named .env next to this file, one NAME=value per line):
     OWNER_USER_ID    your own User UID in Supabase: the account that sees the owner's sandboxes
     JUPITER_API_KEY  the bot needs it to get prices (practice) and to trade (real). Other settings: REAL_TRADING.md
     PORT             default 8787 (SERVER_PORT, set by game-style panels such as Pterodactyl, also works)
     TUNNEL           optional https address for the dashboard: ngrok (fixed, needs NGROK_AUTHTOKEN and NGROK_DOMAIN)
                      or cloudflare (changes at every start). See tunnel.js
     JOURNAL_TZ       time zone of the journal's days, default UTC (example: Europe/Amsterdam)
     SUPABASE_URL     optional, with SUPABASE_KEY: also save every closed trade in Supabase (see store.js)
     STATE_FILE       default runner-state.json next to this file (pause/stop and rules)
     PUSH_CONTACT     optional mailto: or https: address for the phone notifications' push services (see push.js) */
'use strict';
const http=require('http'),fs=require('fs'),crypto=require('crypto'),path_=require('path'),zlib=require('zlib');
const here=f=>path_.join(__dirname,f);
const logs=require('./logs.js');logs.capture(); /* first, so the owner's console has every line */
const T=require('./trader.js'),feeds=require('./feeds.js'),strategy=require('./strategy.js'),RS=require('./rulesets.js'),LIB=require('./library.js');
/* For the RPC address the .env file wins over a variable left behind in the system or the host's panel, and its last line
   wins over earlier ones: a replaced key must take effect. */
const rpcFrom=(()=>{const outside=process.env.SOLANA_RPC_URL;let lines=[];
 try{lines=require('fs').readFileSync(here('.env'),'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.match(/^\s*SOLANA_RPC_URL\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m=>m[1].replace(/^(["'])(.*)\1$/,'$2')).filter(Boolean)}catch(e){}
 if(!lines.length)return outside?'a variable set outside .env (system or host panel), there is no line for it in '+here('.env'):'';
 const v=lines[lines.length-1];process.env.SOLANA_RPC_URL=v;
 return here('.env')+(lines.length>1?' (the last of '+lines.length+' lines, delete the others)':'')+(outside&&outside!==v?' (a different value set outside .env is ignored)':'')})();
T.loadEnv(__dirname);
const push=require('./push.js').create(__dirname);
const data=RS.store(__dirname);
/* money in and out, affiliate and plan news, per account */
const IN=require('./inbox.js'),inbox=IN.create(__dirname,{chain:()=>chain()});
const support=require('./support.js').create(__dirname);
/* Accounts (optional): with OWNER_USER_ID set, people who sign in get their own practice sandboxes. A sandbox's user is ''
   for the owner, otherwise the account id. The owner signs in with that account. */
const OWNER=(process.env.OWNER_USER_ID||'').trim(),whoIs=require('./auth.js').create(),accounts=require('./accounts.js').create(__dirname,process.env,fetch,id=>bills.active(id),id=>admin.planSet(id)),USER_MAXS=20;
/* the owner's dashboard: bans, plans, codes, members and notifications about them */
const admin=require('./admin.js').create(__dirname,{push,ownerId:OWNER,onAlert:(title,text)=>inbox.add('',{title,text,url:'/owner'}),known:()=>[...new Set([...sbs.map(x=>x.user),...bills.users()])]});
/* paying for a plan with crypto. SOL, USDC and USDT go to PLAN_WALLET (or the wallet that gets the preset fees),
   bitcoin to PLAN_WALLET_BTC and ether to PLAN_WALLET_ETH. A coin without an address is not offered. */
const bills=require('./billing.js').billing(__dirname,{wallets:{sol:process.env.PLAN_WALLET||process.env.MARKET_FEE_WALLET,btc:process.env.PLAN_WALLET_BTC,eth:process.env.PLAN_WALLET_ETH},chain:()=>chain(),onPaid:p=>{admin.paid(p);
  if(p.user)inbox.add(p.user,{title:p.renewal?'Subscription renewed':'Payment received',text:`${p.plan==='max'?'Max':'Plus'} ${p.bill}${p.usd!=null?', $'+p.usd.toFixed(2):''} by ${p.method}.`,url:'/upgrade',key:'paid-'+p.ref});try{affiliates.settle()}catch(e){console.error('affiliates:',e.message)}},
 paypal:{clientId:(process.env.PAYPAL_CLIENT_ID||'').trim(),secret:(process.env.PAYPAL_CLIENT_SECRET||'').trim(),sandbox:process.env.PAYPAL_ENV==='sandbox'},
 rate:usdRate});
async function usdRate(coin){const r=await fetch(`https://api.coinbase.com/v2/exchange-rates?currency=${coin}`,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('no rate');return Number((await r.json()).data.rates.USD)}
/* the affiliate program. Payouts leave from a Privy wallet of their own ('payout'), which you top up; no bot trades with it */
async function payoutApi(){const w=accounts.walletOf('payout');if(!w)return null;
 const c=T.settings({...process.env,TRADER_MODE:'practice',PHANTOM_PRIVATE_KEY:'',PRIVY_WALLET_ID:w.walletId,WALLET_ADDRESS:w.address});return{c,api:T.services(c,fetch)}}
const payout=async()=>(await payoutApi()||(()=>{throw new Error('there is no payout wallet yet')})()).api;
const payer={
 async info(){const p=await payoutApi();if(!p)return null;let lamports=null;try{lamports=await p.api.balance()}catch(e){console.error('payout wallet balance:',e.message)}return{address:p.c.wallet,lamports}},
 latest:async()=>(await payout()).latest(),
 async sign(to,lamports,blockhash){const p=await payoutApi();await T.checkAccess(p.c,p.api);return p.api.sign(T.transferTx(p.c.wallet,to,lamports,blockhash))},
 send:async tx=>(await payout()).broadcast(tx),status:async sig=>(await payout()).status(sig),height:async()=>(await payout()).height()};
async function makePayoutWallet(){if(!(process.env.PRIVY_APP_ID&&process.env.PRIVY_APP_SECRET))throw{code:409,msg:'The payout wallet needs PRIVY_APP_ID and PRIVY_APP_SECRET in .env on your server.'};
 try{await accounts.wallet('payout',()=>T.services(T.settings({...process.env,TRADER_MODE:'practice'}),fetch).createWallet())}
 catch(e){console.error('payout wallet:',e.message);throw{code:502,msg:'The payout wallet could not be made. Try again in a minute.'}}}
const setting=(name,d,max)=>{const v=Number(process.env[name]);return process.env[name]!==undefined&&process.env[name]!==''&&v>=0&&v<=max?v:d};
const affiliates=require('./affiliates.js').create(__dirname,{banned:id=>admin.banned(id),bills,codes:{put:admin.putCode},payer,rate:()=>usdRate('SOL'),holdDays:setting('AFFILIATE_HOLD_DAYS',14,365),minUsd:setting('AFFILIATE_MIN_USD',20,100000),
 alert:(title,body,tag)=>admin.alert(title,body,tag),note:(user,title,text,key,at)=>inbox.add(user,{title,text,key,at,url:'/affiliates/dashboard'}),
 tell:(user,title,body)=>{inbox.add(user,{title,text:body,url:'/affiliates/dashboard'});push.notify({title,body,tag:'affiliate',real:true,url:'/affiliates/dashboard'},user)}});
setInterval(()=>affiliates.sweep().catch(e=>console.error('affiliates:',e.message)),30000).unref();
/* a paid plan that just ran out: tell the owner's devices, unless a plan set by hand is still on */
function planEnds(){for(const e of bills.newlyEnded()){if(accounts.planOf(e.user).name!=='free')continue;const n=e.plan==='max'?'Max':'Plus';
  inbox.add(e.user,{title:`Your ${n} plan has ended`,text:'Your account is on Free now.',url:'/upgrade'});
  push.notify({title:`Your ${n} plan has ended`,body:'Your account is on Free now. Renew to get your sandboxes back.',tag:'plan-ended',real:true},e.user)}}
/* what the owner page does. The caller has been checked: only the owner gets here. */
async function adminView(){await accounts.ready();return admin.view({planOf:id=>accounts.planOf(id).name,paidFor:id=>bills.active(id),book:bills.history(),
 sandboxes:id=>{const all=mine(id);return{count:all.length,live:all.filter(x=>x.real).length}}}).then(async v=>({...v,program:await affiliates.ownerView()}))}
async function adminAction(b){const a=String(b.action||''),id=String(b.id||'');
 if(a==='code-save')admin.saveCode(b);
 else if(a==='code-delete')admin.deleteCode(b);
 else if(a==='payout')admin.payout(b);
 else if(a.startsWith('aff-'))return affiliateAction(a.slice(4),b,id);
 else if(['ban','unban','plan','note'].includes(a)){admin.change(b);
  if(a==='ban')inbox.add(id,{title:'Account suspended',text:'You can still stop your bot and withdraw your money.'});
  if(a==='unban')inbox.add(id,{title:'Account restored',text:'Your account is no longer suspended.'});
  if(a==='plan')inbox.add(id,{title:'Your plan was changed',text:`Your account is now on ${{free:'Free',plus:'Plus',max:'Max'}[accounts.planOf(id).name]||accounts.planOf(id).name}.`,url:'/upgrade'});
  /* a ban stops new buys at once; open positions keep their exit rules unless you ask to sell them */
  if(a==='ban'&&b.sell===true)for(const x of mine(id))setMode(x,'stopped');
  if((a==='ban'||a==='plan')&&b.cancelPaypal===true){try{const n=await bills.cancel(id);if(n)admin.log(`Cancelled ${n} PayPal subscription${n>1?'s':''}`)}
   catch(e){console.error('cancel PayPal:',e.message);throw{code:502,msg:'The change is saved, but PayPal could not cancel the subscription. Cancel it in PayPal.'}}}}
 else if(a==='announce'){const title=plain(b.title,60),text=plain(b.body,180);if(!title||!text)throw{code:400,msg:'Write a title and a message.'};
  const to=push.users().filter(u=>!admin.banned(u)&&(b.to==='all'||(b.to==='paying')===!!bills.active(u)));
  for(const u of to)push.notify({title,body:text,tag:'news',real:true},u);
  /* the inbox reaches members without a device for notifications too */
  for(const u of new Set([...to,...sbs.map(x=>x.user),...bills.users()]))if(u&&!admin.banned(u)&&(b.to==='all'||(b.to==='paying')===!!bills.active(u)))inbox.add(u,{title,text});admin.log(`Announcement to ${to.length} member${to.length===1?'':'s'}: ${title}`);return{ok:true,sent:to.length}}
 else throw{code:400,msg:'Unknown action.'};
 return{ok:true}}
/* the owner's side of the affiliate program. id: an account, or a payout */
async function affiliateAction(a,b,id){
 if(a==='approve'){affiliates.approve(id,b);admin.log('Approved an affiliate with code '+String(b.code).toUpperCase())}
 else if(a==='reject'){affiliates.reject(id,b.reason);admin.log('Declined an affiliate application')}
 else if(a==='suspend'||a==='resume'){affiliates.suspend(id,a==='suspend');admin.log(a==='suspend'?'Paused an affiliate':'Resumed an affiliate')}
 else if(a==='edit'){affiliates.edit(id,b);admin.log('Changed an affiliate\'s percentages')}
 else if(a==='pay'){const r=await affiliates.send(id);admin.log(`Approved a payout (${r.status})`);return r}
 else if(a==='decline'){affiliates.decline(id,b.reason);admin.log('Declined a payout')}
 else if(a==='void'||a==='unvoid'){affiliates.cancelCommission(id,b.why,a==='unvoid');admin.log(a==='void'?'Cancelled a commission':'Restored a commission')}
 else if(a==='wallet'){await makePayoutWallet();admin.log('Made the payout wallet')}
 else throw{code:400,msg:'Unknown action.'};
 return{ok:true}}
/* what an affiliate (or someone who wants to be one) sees and does */
function affiliateView(user){const v=affiliates.view(user),list=[];
 const add=(label,w)=>{if(w&&!list.some(x=>x.address===w.address))list.push({label,address:w.address})};
 if(v.state==='active'){add('My StrainAI bot wallet',accounts.walletOf(user));for(const x of mine(user))if(x.wk&&x.wk!==user)add(`Bot wallet of ${x.name}`,accounts.walletOf(x.wk))}
 return{...v,email:whoIs.emailOf(user),wallets:list}}
async function affiliatePost(user,b){
 if(b.action==='apply'){affiliates.apply(user,whoIs.emailOf(user),b);return affiliateView(user)}
 if(b.action!=='payout')throw{code:400,msg:'Unknown action.'};
 /* like a withdrawal: the address is kept here and only the emailed code sends that request on to the owner */
 if(b.code===undefined)return payoutGate.ask(user,async()=>({to:affiliates.canRequest(user,b.to).to}));
 const p=await payoutGate.check(user,b.code);affiliates.request(user,p.to);return affiliateView(user)}
const watchMembers=()=>admin.watch().catch(e=>console.error('member watch:',e.message));
setTimeout(watchMembers,5000).unref();setInterval(watchMembers,120000).unref();
setInterval(()=>bills.sweep().then(planEnds).catch(e=>console.error('plan payments:',e.message)),60000).unref();
async function billingAction(b,user){if(!user)throw{code:400,msg:'Sign in with your own account to buy a plan.'};
 try{if(b.action==='order')return await bills.order(user,String(b.plan),String(b.bill),String(b.coin||'sol'),b.code,b.count||1);
  if(b.action==='quote')return bills.quote(user,String(b.plan),String(b.bill),b.code,b.count||1);
  if(b.action==='paypal-start')return await bills.start(user,String(b.plan),String(b.bill),b.code,b.back);
  if(b.action==='paypal')return await bills.subscribe(user,b.id);
  return await bills.check(user,String(b.order))}
 catch(e){if(e.code&&e.msg)throw e;console.error('plan payment:',e.message);throw{code:502,msg:String(b.action).startsWith('paypal')?'PayPal could not be reached. If you paid, leave this page open: it keeps checking.':'The blockchain could not be reached. If you paid, nothing is lost: we keep checking.'}}}
/* other accounts trade real money only when you switch it on, each with its own Privy wallet, never yours */
const userReal=()=>process.env.USER_REAL_TRADING==='1'&&!!(process.env.PRIVY_APP_ID&&process.env.PRIVY_APP_SECRET);
const NOT_OPEN='Real money is not open yet for accounts.';
/* skipped coins, followed to see what a buy would have made (shadow.js); SHADOW=0 turns it off */
const shadow=process.env.SHADOW==='0'?null:require('./shadow.js')({feeds,store:data,dir:__dirname,max:Number(process.env.SHADOW_MAX)||25,costPct:process.env.SHADOW_COST_PCT!==undefined&&isFinite(Number(process.env.SHADOW_COST_PCT))?Math.min(20,Math.max(0,Number(process.env.SHADOW_COST_PCT))):3}); /* every closed trade with the details of its coin: what the rule sets are judged on */
const PORT=+(process.env.SERVER_PORT||process.env.PORT)||8787,FILE=process.env.STATE_FILE||here('runner-state.json'),PAGE=here('public/index.html');
/* everyone, the owner too, signs in with their account */
if(!OWNER){console.error('Set OWNER_USER_ID in .env to your own User UID (Supabase: Authentication, Users), or nobody can sign in as the owner.');process.exit(1)}

const{D,AGENTS}=strategy();
/* Sandboxes: each is its own bot with its own wallet (prop money or the real Phantom wallet), trading rules, lessons and results.
   They all trade at the same time. The first one keeps the old file names, so earlier results stay.
   How many may use real money: the owner one, other accounts as many as their plan says, each with a wallet of its own. */
const SID=/^(practice|p[0-9a-f]{6})$/,MAXS=6;
const num=x=>typeof x==='number'&&isFinite(x);
const switchable=k=>k!=='K'&&AGENTS.some(a=>a.k===k);
const cleanName=x=>String(x==null?'':x).replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,20);
const propStart=()=>{const v=Number(process.env.PRACTICE_SOL);return v>=0.01&&v<=1000?v:1};
const MODES=['running','paused','stopped'];
let sbs=[{id:'practice',user:'',name:'Sandbox 1',real:process.env.TRADER_MODE==='real',start:propStart(),cfg:{...D},off:[],mode:'running',auto:process.env.TRADER_MODE!=='real',autoAt:0,autoN:0,set:''}];
const rt=new Map(); /* running parts of each sandbox: trader, error, retry, starting, switching, log */
const R=id=>{let r=rt.get(id);if(!r){r={trader:null,error:'',retry:null,starting:null,switching:false,log:[]};rt.set(id,r)}return r};
const sbOf=id=>sbs.find(x=>x.id===id);
const mine=user=>sbs.filter(x=>x.user===user),maxFor=user=>user?accounts.planOf(user).max:MAXS,liveFor=user=>user?accounts.planOf(user).live:MAXS;
/* which wallet a sandbox trades with. An account's first wallet is kept under its id and follows the live sandbox;
   a second live sandbox gets one of its own and keeps it, so the money in it stays with it. null: none yet. */
const walletKey=x=>x.wk||(mine(x.user).some(y=>y!==x&&y.id!==x.id&&y.real&&y.wk===x.user)?null:x.user);
const newKey=x=>walletKey(x)||x.user+'/'+x.id;
/* going live: note which wallet it is, and take the first wallet away from a sandbox that no longer uses it */
function holdWallet(x){if(!x.user){x.wk=ownKey(x);return}x.wk=newKey(x);if(x.wk===x.user)for(const y of mine(x.user))if(y!==x&&y.wk===x.user)y.wk=''}
/* a sandbox over the plan's number is locked until the plan is renewed. On a plan without practice money the
   first real-money sandbox is the one that stays open. */
function locked(x){if(!x.user)return false;const p=accounts.planOf(x.user),all=mine(x.user),kept=[...all.filter(y=>!y.archived),...all.filter(y=>y.archived)],order=p.practice?kept:[...kept.filter(y=>y.real),...kept.filter(y=>!y.real)];return order.indexOf(x)>=p.max}
const LOCKED='This sandbox is locked. Renew your plan to use it again.',unlocked=x=>{if(locked(x))throw{code:403,msg:LOCKED};return x};
/* may this sandbox buy? The owner's always. Others: not locked, and the plan's kind of money. */
function allowed(x){if(!x.user)return true;if(admin.banned(x.user))return false;const p=accounts.planOf(x.user);return!locked(x)&&(x.real?userReal()&&p.real&&mine(x.user).filter(y=>y.real&&!locked(y)).indexOf(x)<p.live:p.practice)}
/* an archived sandbox is kept but hidden: only the sandbox actions (any) can reach it */
const active=user=>mine(user).filter(y=>!y.archived);
const getSb=(id,user,any)=>{const x=id===undefined||id===null||id===''?active(user)[0]:(any?mine(user):active(user)).find(y=>y.id===String(id));if(!x)throw{code:404,msg:'That sandbox does not exist.'};return x};
/* the owner may run several live sandboxes too. The first trades with the owner's bot wallet (x.wk ''); every further one
   gets a Privy wallet of its own, 'owner/<id>', and keeps it. */
const ownKey=x=>x.wk||(mine('').some(y=>y!==x&&y.id!==x.id&&y.real&&!y.wk)?'owner/'+x.id:'');
const realSlot=x=>x.user||x.wk?'r'+x.id:'real',slotOf=x=>x.real?realSlot(x):x.id;
/* the owner's bot wallet: with a Privy app set up it is a Privy wallet (made the first time, kept in accounts.json), not the
   Phantom key. The one exception: real positions the Phantom wallet still holds are sold from it first. */
function ownerPrivy(){const e=process.env;if(!(e.PRIVY_APP_ID&&e.PRIVY_APP_SECRET))return false;
 if(!e.PHANTOM_PRIVATE_KEY||accounts.walletOf('owner'))return true;
 try{const j=JSON.parse(fs.readFileSync(here('trader-state-real.json'),'utf8'));return!(j.pos.length||j.pending)}catch(x){return x.code==='ENOENT'}}
/* the settings one sandbox's trader runs with */
async function envFor(x,real){const env={...process.env,TRADER_MODE:real?'real':'practice',TRADER_SLOT:x.id,TRADER_REAL_SLOT:realSlot(x)};
 if(!x.user){env.FEE_REFERRAL_ACCOUNT='';const own=x.primary?'':ownKey(x);
  if(own){env.TRADER_REAL_SLOT='r'+x.id;env.PHANTOM_PRIVATE_KEY='';env.PRIVY_WALLET_ID='';env.WALLET_ADDRESS='';
   if(real){if(!(env.PRIVY_APP_ID&&env.PRIVY_APP_SECRET))throw new Error('a second live sandbox needs its own wallet, which needs PRIVY_APP_ID and PRIVY_APP_SECRET');
    const w=await accounts.wallet(own,()=>T.services(T.settings({...env,TRADER_MODE:'practice'}),fetch).createWallet());env.PRIVY_WALLET_ID=w.walletId;env.WALLET_ADDRESS=w.address}
   return env}
  if(real&&ownerPrivy()){env.PHANTOM_PRIVATE_KEY='';const set=env.PRIVY_WALLET_ID&&env.WALLET_ADDRESS;
   const w=await accounts.wallet('owner',async()=>set?{id:env.PRIVY_WALLET_ID,address:env.WALLET_ADDRESS}:T.services(T.settings({...env,TRADER_MODE:'practice'}),fetch).createWallet());
   if(!set){env.PRIVY_WALLET_ID=w.walletId;env.WALLET_ADDRESS=w.address}}
  return env}
 env.PHANTOM_PRIVATE_KEY='';env.PRIVY_WALLET_ID='';env.WALLET_ADDRESS='';
 if(real){const w=await accounts.wallet(newKey(x),()=>T.services(T.settings({...env,TRADER_MODE:'practice'}),fetch).createWallet());env.PRIVY_WALLET_ID=w.walletId;env.WALLET_ADDRESS=w.address}
 return env}
const rulesName=id=>id==='practice'?'trader-settings.json':`trader-settings-${id}.json`,learnedName=id=>id==='practice'?'trader-learned.json':`trader-learned-${id}.json`;
const cleanCfg=(c,base)=>{const o={...base};for(const k in T.RANGE){const v=(c||{})[k];if(num(v)&&v>=T.RANGE[k][0]&&v<=T.RANGE[k][1])o[k]=v}return o};
function persist(){try{fs.writeFileSync(FILE+'.tmp',JSON.stringify({v:4,sandboxes:sbs}));fs.renameSync(FILE+'.tmp',FILE)}catch(e){console.error('could not save settings:',e.message)}}
function restore(){if(!fs.existsSync(FILE))return;
 try{const d=JSON.parse(fs.readFileSync(FILE,'utf8'));
  if(Array.isArray(d.sandboxes)){
   const count={};const ok=d.sandboxes.filter(x=>{if(!x||!SID.test(x.id)||!cleanName(x.name))return false;const u=typeof x.user==='string'?x.user:'';return(count[u]=(count[u]||0)+1)<=(u?USER_MAXS:MAXS)}).map(x=>({id:x.id,user:typeof x.user==='string'?x.user:'',fresh:x.fresh===true||undefined,archived:x.archived===true||undefined,rec:x.rec===true||undefined,recAt:Number(x.recAt)||undefined,name:cleanName(x.name),real:x.real===true,start:num(x.start)&&x.start>=0.01&&x.start<=1000?x.start:propStart(),cfg:cleanCfg(x.cfg,D),off:(Array.isArray(x.off)?x.off:[]).filter(switchable),mode:MODES.includes(x.mode)?x.mode:'running',auto:typeof x.auto==='boolean'?x.auto:x.real!==true,autoAt:num(x.autoAt)?x.autoAt:0,autoN:num(x.autoN)?x.autoN:0,set:cleanName(x.set),wk:typeof x.wk==='string'?x.wk:''}));
   if(ok.length&&new Set(ok.map(x=>x.id)).size===ok.length){const seen=new Set();for(const x of ok){if(!x.user){if(x.wk!=='owner/'+x.id)x.wk='';if(x.real&&!x.wk){if(seen.has(''))x.wk='owner/'+x.id;else seen.add('')}}else{if(x.wk!==x.user&&x.wk!==x.user+'/'+x.id)x.wk='';
     if(x.real&&!x.wk){x.wk=seen.has(x.user)?x.user+'/'+x.id:x.user}if(x.wk===x.user){if(seen.has(x.user))x.wk=x.real?x.user+'/'+x.id:'';else seen.add(x.user)}}}sbs=ok}}
  else{ /* settings from before there were several sandboxes: the old wallets become sandboxes, only the one that was in use keeps running */
   let cfg={...D};for(const k in T.RANGE){const v=(d.cfg||{})[k];if(num(v)&&v>=T.RANGE[k][0]&&v<=T.RANGE[k][1])cfg[k]=v}
   const off=(d.off||[]).filter(switchable);
   if(d.v!==2&&d.v!==3){for(const k of['minLiq','minLp'])cfg[k]=Math.max(cfg[k],D[k]);for(const k of['maxTop10','maxDev','maxInsPct','sizePct'])cfg[k]=Math.min(cfg[k],D[k]);console.log('saved rules tightened to the new safety defaults')}
   const mode=MODES.includes(d.mode)?d.mode:d.run&&d.run.active===false?'paused':'running';
   const ws=Array.isArray(d.wallets)?d.wallets.filter(w=>w&&SID.test(w.id)&&num(w.start)&&w.start>=0.01&&w.start<=1000&&cleanName(w.name)).slice(0,MAXS):[];
   if(!ws.length)ws.push({id:'practice',name:'Sandbox 1',start:propStart()});
   const act=d.active==='real'?'real':ws.some(w=>w.id===d.active)?d.active:(ws[0].id);
   sbs=ws.map((w,i)=>({id:w.id,user:'',name:ws.length===1?'Sandbox 1':cleanName(w.name),real:act==='real'&&i===0,start:w.start,cfg:{...cfg},off:[...off],mode:act==='real'||w.id===act?mode:'paused',auto:!(act==='real'&&i===0),autoAt:0,autoN:0,set:''}));}
  console.log('restored',sbs.length,'sandbox'+(sbs.length>1?'es':''))}
 catch(e){console.error('State file is damaged, not starting over it:',e.message);process.exit(1)}}
/* the trading rules go to each bot automatically */
function shareRules(x,src){const out={...Object.fromEntries(Object.keys(T.RANGE).map(k=>[k,x.cfg[k]])),off:x.off,_src:src||'you'},f=here(rulesName(x.id));
 try{fs.writeFileSync(f+'.tmp',JSON.stringify(out,null,2));fs.renameSync(f+'.tmp',f)}catch(e){console.error('could not save trading rules:',e.message)}}
const stateOf=x=>{const t=R(x.id).trader;return t?t.state():null};
const propFile=(id,kind)=>here(`trader-${kind}-${id}.json`);
function bal(x){try{const t=R(x.id).trader,s=!x.real&&t?t.state():JSON.parse(fs.readFileSync(propFile(x.id,'state'),'utf8'));return Math.round((s.start+s.total)/1e5)/1e4}catch(e){return x.start}}
function tabs(user){return active(user).map(x=>({id:x.id,name:x.name,real:x.real,locked:locked(x),mode:x.mode,bal:x.real?null:bal(x),err:!!R(x.id).error}))}
function snapshot(x){const r=R(x.id),t=r.trader,d=t&&t.dashboard(),st=t&&t.state();
 return{mode:x.mode,now:Date.now(),cfg:x.cfg,auto:x.auto,set:x.set,off:x.real?[]:x.off,sb:{id:x.id,name:x.name,real:x.real,start:x.start},sbs:tabs(x.user),arch:mine(x.user).filter(y=>y.archived).map(y=>({id:y.id,name:y.name})),locked:locked(x),ended:x.user&&accounts.planOf(x.user).name==='free'?bills.ended(x.user):null,max:maxFor(x.user),liveMax:liveFor(x.user),
  wal:{type:x.real?'real':'prop',name:x.real?'Real money':'Prop money'},
  bot:{mode:x.real?'real':'practice',error:r.error,wallet:x.real&&st?st.wallet:'',log:r.log.slice(-12),waiting:t?t.blocked():'',pending:st&&st.pending?st.pending.type+' '+st.pending.sym:''},
  s:d?d.s:null,tok:d?d.tok:{}}}
function setRules(x,b){if(!b.cfg||typeof b.cfg!=='object')throw{code:400,msg:'No settings received.'};
 const next={...x.cfg};
 for(const[k,[min,max]]of Object.entries(T.RANGE)){const v=b.cfg[k];if(v===undefined)continue;if(!num(v)||v<min||v>max)throw{code:400,msg:`${k} must be from ${min} to ${max}.`};next[k]=v}
 x.cfg=next;if(Array.isArray(b.off))x.off=b.off.filter(switchable);x.set='';
 x.rec=false;shareRules(x,'you');persist()}
function setMode(x,m){if(!MODES.includes(m))throw{code:400,msg:'Unknown mode.'};
 if(m==='running'&&!allowed(x))throw{code:403,msg:locked(x)?LOCKED:x.real&&!userReal()?NOT_OPEN:'Your plan does not include this sandbox.'};x.mode=m;persist();console.log(x.name,'is now',m)}
async function resetBot(x,start){const r=R(x.id);if(x.real)throw{code:403,msg:'Real trading cannot be reset.'};
 if(!num(start)||start<0.01||start>1000)throw{code:400,msg:'Enter a starting balance from 0.01 to 1000 SOL.'};
 if(!r.trader||r.switching)throw{code:409,msg:'This sandbox is not running yet.'};await r.trader.reset(Math.round(start*1e9));x.start=start;persist();console.log(x.name,'reset to',start,'SOL')}
function forgetLessons(x){const t=R(x.id).trader;if(!t)throw{code:409,msg:'This sandbox is not running yet.'};t.forget()}
const heldReal=x=>{const t=R(x.id).trader,s=t&&t.state();if(t)return!!(s&&(s.pos.length||s.pending));try{const j=JSON.parse(fs.readFileSync(here(`trader-state-${realSlot(x)}.json`),'utf8'));return!!(j.pos.length||j.pending)}catch(e){return e.code!=='ENOENT'}};
const busyMsg={code:409,msg:'Real positions are still open. Press Stop, wait until they are sold, then switch.'};
/* the switch between prop and real money for one sandbox. check only reports whether real money is ready. */
async function setWallet(x,to,check){if(!['prop','real'].includes(to))throw{code:400,msg:'Unknown choice.'};const r=R(x.id);
 if(r.switching)throw{code:409,msg:'Already switching.'};r.switching=true;try{
  let info={};
  if(x.user){const p=accounts.planOf(x.user);if(to==='prop'&&!p.practice)throw{code:403,msg:'Practice accounts are part of Plus and Max.'};if(to==='real'&&!userReal())throw{code:403,msg:NOT_OPEN};if(to==='real'&&!p.real)throw{code:403,msg:'Your plan does not include real money.'};if(mine(x.user).includes(x))unlocked(x)}
  if(to==='real'){const others=mine(x.user).filter(y=>y.real&&y.id!==x.id),n=liveFor(x.user);if(others.length>=n)throw{code:409,msg:n===1?`"${others[0].name}"${others[0].archived?' (archived, restore it first)':''} already uses real money. ${x.user?'Your plan allows one live sandbox':'Only one sandbox can trade real money'}. Switch that one to practice first.`:`Your plan allows ${n} live sandboxes.`};
   try{const c=T.settings(await envFor(x,true)),api=T.services(c,fetch);T.need(c,['jupKey']);await T.checkAccess(c,api);info={wallet:c.wallet,balance:(await api.balance())/1e9}}
   catch(e){throw{code:409,msg:'Real money is not ready: '+e.message}}}
  if(check||(to==='real')===x.real)return info;
  if(x.real&&heldReal(x))throw busyMsg;
  clearTimeout(r.retry);if(r.starting)await r.starting;clearTimeout(r.retry);
  if(r.trader){await r.trader.close();r.trader=null;if(x.real&&heldReal(x)){await startTrader(x);throw busyMsg}}
  if(to==='real'){holdWallet(x);
   /* going live starts clean: the practice balance, positions and history of this sandbox are reset */
   for(const k of['state','view']){const f=propFile(x.id,k);for(const g of[f,f+'.tmp'])try{fs.unlinkSync(g)}catch(e){}}}
  x.real=to==='real';x.mode=x.real?'paused':'running';if(x.user&&x.real){x.auto=false;R(x.id).asked=true}r.log.length=0;persist();console.log(x.name,'switched to',x.real?'REAL MONEY':'prop money');
  await startTrader(x);return info}finally{r.switching=false}}
let realInfo={at:0,v:null};
async function realWallet(){if(Date.now()-realInfo.at<15000&&realInfo.v)return realInfo.v;
 const r={type:'real',address:'',bal:null,ready:false,note:''};
 try{const c=T.settings(await envFor({id:'practice',user:'',primary:true},true));r.address=c.wallet||'';r.ready=!!c.wallet;r.privy=!c.signer;if(!r.ready)r.note='No bot wallet yet. Add PRIVY_APP_ID and PRIVY_APP_SECRET to .env on your server (see REAL_TRADING.md).';
  if(r.ready){try{r.bal=(await Promise.race([T.services(c,fetch).balance(),new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),4000))]))/1e9}catch(e){r.note='Balance unavailable right now.'}}}
 catch(e){r.note='Real money is not set up: '+e.message}
 realInfo={at:Date.now(),v:r};return r}
const balanceOf=async c=>(await Promise.race([T.services(c,fetch).balance(),new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),4000).unref())]))/1e9;
const lastBal=new Map(); /* per wallet: shown when the RPC cannot be asked right now */
async function userWallet(x){const p=accounts.planOf(x.user),wk=walletKey(x),w=wk?accounts.walletOf(wk):null,real={type:'real',address:w?w.address:'',bal:null,ready:userReal()&&p.real,note:!userReal()?NOT_OPEN:wk?'':'This sandbox gets its own wallet when you switch it to real money.'};
 /* opening the wallet makes it, so there is an address to send SOL to straight away */
 if(w||wk&&userReal()&&p.real)try{const c=T.settings(await envFor(x,true));real.address=c.wallet;real.bal=await balanceOf(c);lastBal.set(c.wallet,real.bal)}catch(e){console.error('wallet of account',x.user,e.message);const old=lastBal.get(real.address);if(old!==undefined)real.bal=old;
   real.note=!real.address?'Wallet unavailable right now.':old!==undefined?'Solana is busy, this is the last balance read.':'Solana is busy, the balance cannot be read right now.'}
 const others=mine(x.user).filter(y=>y.real&&y.id!==x.id),o=others.length>=p.live?others[0]:null;
 return{live:p.live,sb:x.id,type:x.real?'real':'prop',plan:p.name,practice:p.practice,account:true,fee:process.env.FEE_REFERRAL_ACCOUNT?T.settings(process.env).feeBps/100:0,prop:{start:x.start,bal:x.real?x.start:bal(x)},real,realTaken:o?o.name:''}}
/* a deposit: the unsigned transfer from the user's own wallet to their bot wallet. The user's wallet app signs and sends
   it, so the server never gets a key of theirs. */
async function deposit(user,b){
 if(user&&(!userReal()||!accounts.planOf(user).real))throw{code:403,msg:NOT_OPEN};
 const from=String(b.from||''),l=Math.round(Number(b.amount)*1e9);
 if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(from))throw{code:400,msg:'That is not a Solana address.'};
 if(!(l>=3e7&&l<=1e12))throw{code:400,msg:'Deposit from 0.03 to 1000 SOL. 0.02 SOL of it is kept for network fees.'};
 const x=user?unlocked(getSb(b.sb,user)):getSb(b.sb,user);if(user?!walletKey(x):ownKey(x)&&!accounts.walletOf(ownKey(x)))throw{code:409,msg:'Switch this sandbox to real money first. It then gets its own wallet.'};
 try{const c=T.settings(await envFor(x,true)),api=T.services(c,fetch);await T.checkAccess(c,api);
  if(from===c.wallet)throw{code:400,msg:'That is the bot wallet itself. Choose your own wallet.'};
  return{to:c.wallet,transaction:T.transferTx(from,c.wallet,l,await api.blockhash())}}
 catch(e){if(e.code&&e.msg)throw e;console.error('deposit failed for account',user,e.message);throw{code:502,msg:'Could not prepare the deposit. Try again in a minute.'}}}
/* the owner or a user takes SOL out of their own bot wallet, only while their real sandbox is not buying and holds nothing */
const withdrawing=new Set();
async function withdraw(user,b,dry){
 const to=String(b.to||''),all=b.amount==='all';let l=all?0:Math.round(Number(b.amount)*1e9);
 if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to))throw{code:400,msg:'That is not a Solana address.'};
 if(!all&&!(l>0))throw{code:400,msg:'Enter an amount in SOL, or all.'};
 const x=getSb(b.sb,user),wk=user?walletKey(x):ownKey(x);
 if((user||wk)&&!(wk&&accounts.walletOf(wk)))throw{code:409,msg:'This sandbox has no wallet yet.'};
 const using=()=>mine(user).filter(y=>y===x||(y.wk||'')===(wk||''));
 if(withdrawing.has(user))throw{code:409,msg:'A withdrawal is already being sent.'};withdrawing.add(user);
 try{const live=using().find(y=>y.real);
  if(live&&(live.mode==='running'&&allowed(live)||R(live.id).switching))throw{code:409,msg:'Press Stop first, then withdraw.'};
  if(using().some(heldReal))throw{code:409,msg:'Real positions are still open. Press Stop and wait until they are sold.'};
  const c=T.settings(await envFor(x,true)),api=T.services(c,fetch);await T.checkAccess(c,api);
  const have=await api.balance();if(all)l=have-5000;if(!(l>0)||l+5000>have)throw{code:400,msg:'Your balance is too low for that.'};
  if(to===c.wallet)throw{code:400,msg:'That is the bot wallet itself. Paste your own wallet address.'};
  if(dry)return{sb:x.id};
  const sig=await api.signAndSend(T.transferTx(c.wallet,to,l,await api.blockhash()));realInfo.at=0;
  inbox.add(user,{title:'Withdrawal sent',text:`${IN.sol(l)} is on its way to ${to.slice(0,4)}…${to.slice(-4)}.`});console.log('withdrawal by account',user,l/1e9,'SOL to',to,sig);return{ok:true,signature:sig}}
 catch(e){if(e.code&&e.msg)throw e;console.error('withdrawal failed for account',user,e.message);throw{code:502,msg:'The withdrawal did not go through. Check your balance before trying again.'}}
 finally{withdrawing.delete(user)}}
/* Money leaves only after the account's owner types the code from their email. The first request is checked and kept here,
   and the code sends exactly that request: the browser cannot change the address or amount afterwards. */
const CODE_MS=10*60000,CODE_WAIT=+process.env.WITHDRAW_CODE_WAIT_MS||60000;
function emailGate(){const codes=new Map();
 return{
  /* make(): checks the request and gives what to keep until the code arrives */
  async ask(user,make){const email=whoIs.emailOf(user||OWNER);if(!email)throw{code:409,msg:'This account has no email address to send a code to.'};
   let p=codes.get(user);const left=p?CODE_WAIT-(Date.now()-p.at):0;if(left>0)throw{code:429,msg:`A code was just sent. Wait ${Math.ceil(left/1000)} seconds for a new one.`};
   p={...await make(),at:Date.now(),tries:0};codes.set(user,p);
   try{await whoIs.sendCode(email)}catch(e){codes.delete(user);throw e}
   const[n,d]=email.split('@');return{ok:true,code:true,email:n.slice(0,2)+'***@'+d}},
  /* the kept request, once, when the code is right */
  async check(user,code){const id=user||OWNER,p=codes.get(user);
   if(!p||Date.now()-p.at>CODE_MS)throw{code:409,msg:'That code has expired. Ask for a new one.'};
   if(!/^\d{6}$/.test(String(code)))throw{code:400,msg:'Enter the 6-digit code from the email.'};
   if(++p.tries>5)throw{code:429,msg:'Too many wrong codes. Ask for a new one.'};
   if(await whoIs.checkCode(whoIs.emailOf(id),String(code))!==id)throw{code:400,msg:'That code is not right.'};
   if(codes.get(user)!==p)throw{code:409,msg:'That code has expired. Ask for a new one.'};codes.delete(user);return p}}}
const withdrawGate=emailGate(),payoutGate=emailGate();
async function confirmedWithdraw(user,b){
 if(b.code===undefined)return withdrawGate.ask(user,async()=>{const{sb}=await withdraw(user,b,true);return{to:String(b.to),amount:b.amount,sb}});
 const p=await withdrawGate.check(user,b.code);
 return withdraw(user,{to:p.to,amount:p.amount,sb:p.sb})}
async function walletInfo(x){if(x.user)return userWallet(x);
 const own=ownKey(x);if(own){const w=accounts.walletOf(own),real={type:'real',address:w?w.address:'',bal:null,ready:!!(process.env.PRIVY_APP_ID&&process.env.PRIVY_APP_SECRET),note:w?'':'This sandbox gets its own wallet when you switch it to real money.'};
  if(w)try{real.bal=await balanceOf(T.settings(await envFor(x,true)));lastBal.set(w.address,real.bal)}catch(e){real.bal=lastBal.has(w.address)?lastBal.get(w.address):null;real.note='Solana is busy, the balance cannot be read right now.'}
  return{live:MAXS,sb:x.id,type:x.real?'real':'prop',cash:true,prop:{start:x.start,bal:x.real?x.start:bal(x)},real,realTaken:''}}
 return{live:MAXS,sb:x.id,type:x.real?'real':'prop',cash:true,prop:{start:x.start,bal:x.real?x.start:bal(x)},real:await realWallet(),realTaken:''}}
async function sandboxAction(b,user){
 if(b.action==='add'){const name=cleanName(b.name),start=Number(b.start);
  if(!name)throw{code:400,msg:'Give the sandbox a name.'};if(!(start>=0.01&&start<=1000))throw{code:400,msg:'Enter a starting balance from 0.01 to 1000 SOL.'};
  const full=()=>{if(mine(user).length>=maxFor(user))throw{code:400,msg:`You can have up to ${maxFor(user)} sandboxes. Remove one first.`}};full();
  let id;do{id='p'+crypto.randomBytes(3).toString('hex')}while(sbOf(id));
  const own=id=>mine(user).find(y=>y.id===String(id)),from=b.copy?own(b.copy):null;
  const x={id,user,name,real:false,start:Math.round(start*1e4)/1e4,cfg:from?{...from.cfg}:{...D},off:from?[...from.off]:[],mode:'running',auto:true,autoAt:0,autoN:0,set:from?from.set:''};
  let src='you';if(b.set){const ref=(b.ref&&own(b.ref))||from||mine(user)[0],id=String(b.set),set=/^(g|m[0-9a-f]{10}$)/.test(id)?(await libraryView(user)).presets.find(p=>p.id===id&&p.rules):(await rankFor(ref)).sets.find(s=>s.id===id);if(!set)throw{code:404,msg:'That rule set is not there any more.'};applyKeys(x,set);x.set=set.name;src='rule set: '+set.name;x.auto=false} /* a chosen set stays until the user changes it */
  /* a live sandbox passes the same checks as switching to real money, and starts paused */
  const liveFull=()=>{const n=liveFor(user);if(mine(user).filter(y=>y.real).length>=n)throw{code:409,msg:n===1?'Another sandbox already uses real money. Your plan allows one live sandbox.':`Your plan allows ${n} live sandboxes.`}};
  if(b.real===true){liveFull();await setWallet(x,'real',true);x.mode='paused';x.auto=false;R(x.id).asked=true}
  full();
  if(b.real===true){liveFull();holdWallet(x);x.real=true}
  sbs.push(x);shareRules(x,src);persist();console.log('sandbox added:',name,start,'SOL');startTrader(x);return{ok:true,id}}
 const x=getSb(b.sb,user,true);
 if(b.action==='rename'){const name=cleanName(b.name);if(!name)throw{code:400,msg:'Give the sandbox a name.'};x.name=name;persist();return{ok:true}}
 if(b.action==='archive'){if(x.archived)return{ok:true};if(active(user).length<2)throw{code:409,msg:'Keep at least one sandbox.'};
  if(R(x.id).switching)throw{code:409,msg:'Busy, try again in a moment.'};
  /* stopped: it sells what it holds and buys nothing. A real one keeps its wallet, its SOL and its live place. */
  x.archived=true;x.mode='stopped';persist();console.log('sandbox archived:',x.name);return{ok:true}}
 if(b.action==='restore'){if(x.archived){delete x.archived;x.mode='paused';persist();console.log('sandbox restored:',x.name)}return{ok:true}}
 if(b.action==='remove'){if(!x.archived&&active(user).length<2)throw{code:409,msg:'Keep at least one sandbox.'};if(x.real)throw{code:409,msg:x.archived?'This sandbox uses real money. Restore it, withdraw what is in its wallet and switch it to prop money before deleting it.':'This sandbox uses real money. Switch it to prop money first.'};
  const r=R(x.id);if(r.switching)throw{code:409,msg:'Busy, try again in a moment.'};
  /* a sandbox with a wallet of its own is only removed once that wallet is empty, or nobody could reach the money */
  if(x.user&&x.wk&&x.wk!==x.user&&accounts.walletOf(x.wk)){let have;try{have=await balanceOf(T.settings(await envFor(x,true)))}catch(e){throw{code:409,msg:'The balance of its wallet cannot be checked right now. Try again in a minute.'}}
   if(have>0.00001)throw{code:409,msg:`Its wallet still holds ${have} SOL. Withdraw that first.`}}
  clearTimeout(r.retry);if(r.starting)await r.starting;clearTimeout(r.retry);if(r.trader){await r.trader.close();r.trader=null}
  sbs=sbs.filter(y=>y!==x);rt.delete(x.id);persist();if(x.user||x.wk){data.drop(x.id);data.drop(realSlot(x))}
  for(const f of[propFile(x.id,'state'),propFile(x.id,'view'),here(`trader-${x.id}.lock`),here(rulesName(x.id)),here(learnedName(x.id)),propFile(x.id,'versions'),...(x.user||x.wk?['state','view','versions'].map(k=>propFile(realSlot(x),k)):[])])for(const g of[f,f+'.tmp'])try{fs.unlinkSync(g)}catch(e){}
  console.log('sandbox removed:',x.name);return{ok:true}}
 throw{code:400,msg:'Unknown action.'}}
let startGap=Promise.resolve();
function startTrader(x){const r=R(x.id);return r.starting=r.starting||launchTrader(x).finally(()=>{r.starting=null})}
async function launchTrader(x){const r=R(x.id);
 /* the bots start a few seconds apart so they do not all ask the price service at once */
 const turn=startGap;startGap=turn.then(()=>new Promise(ok=>setTimeout(ok,x.user?300:2500)));await turn;if(!sbOf(x.id))return;
 const log=m=>{const line=new Date().toISOString().slice(11,19)+' '+m;r.log.push(line);if(r.log.length>40)r.log.shift();console.log(x.name+':',m)};
 /* another account's real sandbox runs only while that is switched on, or to sell what it still holds */
 if(x.user&&x.real&&!userReal()&&!heldReal(x)){r.error=NOT_OPEN;return}
 try{const c=T.settings({...await envFor(x,x.real),PRACTICE_SOL:String(x.start),TRADER_RULES:rulesName(x.id),TRADER_LEARNED:learnedName(x.id)});
  r.trader=await T.launch(c,T.services(c,fetch),{log,store:x.user?null:undefined,control:n=>n==='STOP'?x.mode!=='running'||!allowed(x):n==='SELLALL'&&x.mode==='stopped',shadow:x.user?null:shadow,coins,onTrade:e=>{push.notify(tradeMsg(x,e),x.user);if(e.type==='sell'&&e.rec)data.addTrade(slotOf(x),x.real,e.rec)}});r.error=''}
 catch(e){r.error=e.message;console.error(x.name+' did not start:',e.message);r.retry=setTimeout(()=>{if(sbOf(x.id))startTrader(x)},60000)}}
/* ---- rule sets: judged by replaying the collected trades (rulesets.js), picked by hand or automatically ---- */
const SAVED=here('trader-rulesets.json');
const allSets=()=>{try{const j=JSON.parse(fs.readFileSync(SAVED,'utf8'));return(Array.isArray(j.sets)?j.sets:[]).filter(s=>s&&typeof s.id==='string'&&cleanName(s.name)&&s.rules&&typeof s.rules==='object')}catch(e){return[]}};
const savedSets=user=>allSets().filter(s=>(s.user||'')===user).slice(0,20);
/* the trades one sandbox's rule sets may be judged on: never another account's */
function recsFor(x){if(x.user){const own=new Set(mine(x.user).flatMap(y=>[y.id,realSlot(y)]));return data.all().filter(t=>own.has(t.slot))}
 const others=new Set(sbs.filter(y=>y.user).flatMap(y=>[y.id,realSlot(y)])),all=data.forRank(x.real);return others.size?all.filter(t=>!others.has(t.slot)):all}
const writeSaved=sets=>{try{fs.writeFileSync(SAVED+'.tmp',JSON.stringify({sets}));fs.renameSync(SAVED+'.tmp',SAVED)}catch(e){throw{code:500,msg:'Could not save: '+e.message}}};
/* the rules a sandbox really enforces now: its own, made stricter by what learning changed */
function baseOf(x){const t=R(x.id).trader,eff=t?t.effective():x.cfg,b={...x.cfg};for(const k of RS.KEYS)if(num(eff[k]))b[k]=eff[k];return b}
const rankCache=new Map();let rankLine=Promise.resolve();
/* one ranking at a time. It is kept for 5 minutes while only new trades came in; changed rules or saved sets redo it at once */
function rankFor(x){const run=rankLine.then(()=>rankNow(x));rankLine=run.catch(()=>{});return run}
async function rankNow(x){const base=baseOf(x),saved=savedSets(x.user),recs=recsFor(x),key=x.id+'|'+x.real+'|'+JSON.stringify(base)+'|'+saved.map(s=>s.id+JSON.stringify(s.rules)).join(),c=rankCache.get(x.id);
 if(c&&c.key===key&&Date.now()-c.at<300000)return c.r;
 const r=await RS.rankAsync({data:recs,base,D,RANGE:T.RANGE,saved});rankCache.set(x.id,{key,at:Date.now(),r});return r}
function applyKeys(x,set){for(const k of RS.KEYS){const v=set.rules[k];if(num(v)&&T.RANGE[k]&&v>=T.RANGE[k][0]&&v<=T.RANGE[k][1])x.cfg[k]=v}}
/* put a set into a sandbox. Position size, limits and learning stay as they are; what learning had tightened is dropped. */
function applySet(x,set,src){applyKeys(x,set);x.set=set.name;shareRules(x,src);const t=R(x.id).trader;if(t)t.applyNow(src,true);persist();rankCache.clear();console.log(x.name,'now uses the rule set',set.name,'·',src)}
const sol4=l=>Math.round(l/1e5)/1e4;
/* what really happened in this sandbox while it used exactly these rules */
function liveResult(x,rules){const t=R(x.id).trader,out={n:0,w:0,pnl:0};for(const v of t?t.versions():[])if(RS.KEYS.every(k=>v.rules[k]===rules[k])){out.n+=v.n;out.w+=v.w;out.pnl+=v.pnl}
 out.pnl=sol4(out.pnl);return out}
/* ---- the shared library (library.js): presets learned from all sandboxes' trades, and the ones people listed ---- */
let library=null,libJob=null;
/* coins every sandbox screens, followed and saved for the nightly learning job (coins.js, learn-job.js) */
/* what a sale of about $5 at the claimed price would really pay, as a share of it. Asked only for coins that rose a lot;
   practice settings, so a bot's own trades go first in Jupiter's queue */
let solUsd={at:0,v:0};
async function saleShare(mint,price){const c=T.settings({...process.env,TRADER_MODE:'practice'}),api=T.services(c,fetch);
 if(Date.now()-solUsd.at>300000)solUsd={at:Date.now(),v:await usdRate('SOL')};
 const amount=String(BigInt(Math.round(5/price*1000))*10n**BigInt(await api.decimals(mint))/1000n);
 try{const o=await api.order({inputMint:mint,outputMint:'So11111111111111111111111111111111111111112',amount,slippageBps:'500'});
  return Number(o.outAmount)>0?Number(o.outAmount)/1e9*solUsd.v/5:0}
 catch(e){if(e.status===400||e.status===404)return 0;throw e} /* no route: it cannot be sold */}
const coins=require('./coins.js').fromEnv(process.env,{log:m=>console.log(m),sale:process.env.JUPITER_API_KEY?saleShare:null});
/* what the job learned, read at most every 30 minutes; used while it is under 3 days old */
let learnedShared=null,learnedAt=0,learnedRead=null;
/* one read at a time: whoever asks while it is on its way waits for its answer */
function fromJob(){return learnedRead=learnedRead||readJob().finally(()=>{learnedRead=null})}
async function readJob(){const db=require('./coins.js').database(process.env);
 if(!db)return null;
 const{url,key}=db;
 if(Date.now()-learnedAt>18e5){learnedAt=Date.now();
  try{const r=await fetch(url+'/rest/v1/learned_presets?id=eq.1&select=at,data',{headers:{apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw new Error('Supabase answered '+r.status);
   const row=(await r.json())[0];learnedShared=row&&Date.now()-Date.parse(row.at)<3*864e5?row.data:null}
  /* a read that failed is tried again in a minute, not in half an hour, and what was read before stays in use */
  catch(e){learnedAt=Date.now()-18e5+60000;console.error('learned presets:',e.message,e.cause&&e.cause.code||'')}}
 return learnedShared}
/* rebuilt in the background when enough new trades came in, at most every 10 minutes. While the nightly job's presets are
   there they are what everyone sees, so nothing is searched here: only the trades that listed presets are measured on. */
async function shared(){const job=await fromJob(),n=data.count();
 if(job&&Array.isArray(job.presets)){if(!library||!library.light||(n!==library.n&&Date.now()-library.at>6e5))library={light:true,presets:[],coins:job.coins,need:job.need,n,at:Date.now(),measured:new Map(),trades:LIB.pool(data.forRank(false))};return}
 const stale=!library||library.light||(Date.now()-library.at>6e5&&Math.abs(n-library.n)>=10)||(library.coins<LIB.NEED&&n!==library.n&&Date.now()-library.at>6e4);
 if(stale&&!libJob)libJob=LIB.buildAsync({recs:data.forRank(false),D,RANGE:T.RANGE}).then(r=>{library={...r,n,at:Date.now(),measured:new Map(),trades:LIB.pool(data.forRank(false))}}).catch(e=>console.error('preset library:',e.message)).finally(()=>{libJob=null});
 if(!library||library.light)await libJob}
/* shared presets the owner deleted from the library: the built-in and learned ones are rebuilt from trades, so they are remembered here */
const HIDDEN=here('trader-hidden.json');
const hidden=()=>{try{const j=JSON.parse(fs.readFileSync(HIDDEN,'utf8'));return Array.isArray(j.ids)?j.ids.filter(i=>typeof i==='string'):[]}catch(e){return[]}};
const writeHidden=ids=>{fs.writeFileSync(HIDDEN+'.tmp',JSON.stringify({ids}));fs.renameSync(HIDDEN+'.tmp',HIDDEN)};
/* the name shown with a person's presets comes from their account, never from what the browser sends. When that name
   is taken, reserved or too short, a number made from the account id is added or used instead. */
function creatorName(user){const flat=t=>String(t||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const listed=shop.view(user),mineBy=listed.find(s=>s.mine&&s.by),others=new Set(listed.filter(s=>!s.mine).map(s=>flat(s.by)));
 const tag=crypto.createHash('sha256').update('creator:'+(user||OWNER)).digest('hex').slice(0,4),name=cleanName(whoIs.nameOf(user||OWNER));
 const ok=n=>flat(n).length>=2&&!/strain|admin|official|support/.test(flat(n))&&!others.has(flat(n));
 if(!name&&mineBy)return mineBy.by;
 return ok(name)?name:ok(name.slice(0,15)+' '+tag)&&name?name.slice(0,15)+' '+tag:'Trader '+tag}
const shop=require('./market.js').market(__dirname,{feeWallet:process.env.MARKET_FEE_WALLET});
const plain=(t,max)=>String(t==null?'':t).replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,max);
/* a listing's numbers are measured by the server on the shared trades, never taken from the person who listed it.
   The rules of a paid preset leave the server only for its seller and its buyers. */
async function libraryView(user){await shared();if(!library)return{coins:0,need:LIB.NEED,at:0,presets:[],owner:!user,creator:creatorName(user),hidden:0};
 const gone=new Set(hidden()),job=await fromJob(),shown=job&&Array.isArray(job.presets)?job:library;
 const listed=shop.view(user).map(s=>{const rules={...RS.pick(D),...s.rules},stats=library.measured.get(s.id)||LIB.measure(library.trades,rules);library.measured.set(s.id,stats);
  const p={...s,group:'community',rules,stats,price:s.price/1e9};
  if(s.earned!==undefined)p.earned=s.earned/1e9;if(s.locked)delete p.rules;return p});
 return{coins:shown.coins,need:shown.need,at:shown.at||learnedAt,selling:shop.enabled,fee:require('./market.js').FEE_PCT,presets:[...shown.presets,...listed].filter(p=>!gone.has(p.id)),owner:!user,creator:creatorName(user),hidden:user?0:gone.size}}
/* rules sent by the preset maker: only known rules, each within its range, on top of the sandbox's own */
function given(x,rules){const out=RS.pick(baseOf(x));if(rules&&typeof rules==='object')for(const k of RS.KEYS){const v=rules[k];if(v===undefined)continue;
  if(!num(v)||v<T.RANGE[k][0]||v>T.RANGE[k][1])throw{code:400,msg:`${RS.LABEL[k]||k} must be from ${T.RANGE[k][0]} to ${T.RANGE[k][1]}.`};out[k]=v}return out}
/* money from a sale goes into the seller's own sandbox wallet, which they withdraw from like any other SOL in it.
   The server picks the address: it is never one typed in the browser. */
async function payoutFor(user){
 if(!user){const w=(await realWallet()).address;if(!w)throw{code:409,msg:'Selling needs a bot wallet first. Add it to the server (see REAL_TRADING.md).'};return w}
 const have=accounts.walletOf(user);if(have)return have.address;
 if(!userReal()||!accounts.planOf(user).real)throw{code:403,msg:'Selling needs a sandbox wallet, and real money is not open for your account yet. You can publish for free.'};
 try{return T.settings(await envFor({id:mine(user)[0].id,user,wk:user},true)).wallet}catch(e){console.error('wallet for a seller',user,e.message);throw{code:502,msg:'Your sandbox wallet could not be made. Try again in a minute.'}}}
const chain=()=>T.services(T.settings(process.env),fetch);
async function buyPreset(b,user){try{
  if(b.action==='buy'){const api=chain();return await shop.order(user,String(b.id),b.from,()=>api.blockhash())}
  const api=chain();for(let i=0;;i++){const r=await shop.confirm(user,String(b.order),b.signature,s=>api.transaction(s));if(r.ok||i>=7)return r;await new Promise(ok=>setTimeout(ok,1500))}}
 catch(e){if(e.code&&e.msg)throw e;console.error('preset purchase:',e.message);throw{code:502,msg:'Solana could not be reached. If you already paid, press "Finish purchase" in a minute.'}}}
async function setsView(x){const r=await rankFor(x),pick=RS.autoPick(r);
 return{trades:r.trades,bought:r.real,followed:r.followed,follow:shadow&&!x.user?{...shadow.stats(),used:!x.real}:null,enough:r.enough,need:60,validated:r.validated?{ok:r.validated.ok,gain:sol4(r.validated.gain),test:r.validated.test,folds:r.validated.folds.map(f=>sol4(f.gain))}:null,exitsReplayed:r.exitsReplayed,
  auto:{on:x.auto,at:x.autoAt,next:pick?pick.name:''},rec:{on:x.rec===true,at:x.recAt||0},set:x.set,
  labels:RS.LABEL,units:RS.UNIT,current:RS.pick(baseOf(x)),
  library:await libraryView(x.user),
  sets:r.sets.map(s=>({id:s.id,name:s.name,alias:s.alias,aliasId:s.aliasId,note:s.note,kind:s.kind,now:s.isNow,risk:s.risk,rules:s.rules,gw:sol4(s.gw),gl:sol4(s.gl),dd:sol4(s.dd),best:sol4(s.best),worst:sol4(s.worst),curve:s.curve.map(sol4),live:liveResult(x,s.rules),kept:s.kept,n:s.n,pnl:sol4(s.pnl),gain:sol4(s.gain),avg:sol4(s.avg),win:s.win,paths:s.paths,trust:s.trust,unmeasured:s.unmeasured.map(k=>RS.LABEL[k]),
   changes:s.changes.map(c=>({k:c.k,name:c.name,unit:c.unit,from:c.from,to:c.to}))}))}}
async function setsAction(b,user){const x=getSb(b.sb,user);
 if(b.action==='apply'){const set=/^(g|m[0-9a-f]{10}$)/.test(String(b.id))?(await libraryView(user)).presets.filter(p=>p.rules).map(p=>({...p,isNow:RS.same(p.rules,baseOf(x))})).find(s=>s.id===String(b.id)):(await rankFor(x)).sets.find(s=>s.id===String(b.id));if(!set)throw{code:404,msg:'That rule set is not there any more. Open the list again.'};
  if(set.isNow)throw{code:409,msg:'This sandbox already uses these rules.'};x.rec=false;applySet(x,set,'rule set: '+set.name);return{ok:true}} /* a choice by hand ends following the recommendation */
 if(b.action==='save'){const name=cleanName(b.name);if(!name)throw{code:400,msg:'Give the rule set a name.'};const all=allSets();if(savedSets(user).length>=20)throw{code:400,msg:'You can save up to 20 rule sets. Delete one first.'};
  all.push({id:'s'+crypto.randomBytes(3).toString('hex'),user,name,rules:given(x,b.rules)});writeSaved(all);rankCache.clear();return{ok:true}}
 if(b.action==='delete'){const all=allSets(),hit=s=>s.id===String(b.id)&&(s.user||'')===user;if(!all.some(hit))throw{code:404,msg:'Not found.'};writeSaved(all.filter(s=>!hit(s)));rankCache.clear();return{ok:true}}
 if(b.action==='publish'){const name=cleanName(b.name);if(!name)throw{code:400,msg:'Give the preset a name.'};const rules=given(x,b.rules);
  const by=creatorName(user);
  return{ok:true,by,id:shop.add(user,{name,by,note:plain(b.note,120),rules,price:b.price,payout:b.price?await payoutFor(user):''})}}
 if(b.action==='unpublish'){shop.remove(user,String(b.id));return{ok:true}}
 if(b.action==='remove'||b.action==='restore'){if(user)throw{code:403,msg:'Only the owner can do that.'};const id=String(b.id);
  if(b.action==='restore'){writeHidden([]);return{ok:true}}
  if(/^m[0-9a-f]{10}$/.test(id))shop.takeDown(id);
  else{await shared();const job=await fromJob();if(![...(job&&job.presets||[]),...(library&&library.presets||[])].some(p=>p.id===id))throw{code:404,msg:'Not found.'};writeHidden([...new Set([...hidden(),id])])}
  return{ok:true}}
 if(b.action==='buy'||b.action==='confirm')return buyPreset(b,user);
 if(b.action==='measure'){await shared();return{ok:true,stats:library?LIB.measure(library.trades,given(x,b.rules)):null}}
 if(b.action==='auto'){x.auto=b.on===true;if(x.auto)x.rec=false;persist();return{ok:true,auto:x.auto}}
 /* follow the recommended preset: switch now, then look again once a day */
 if(b.action==='follow'){x.rec=b.on===true;if(x.rec){x.auto=false;x.recAt=0}persist();if(x.rec)await followRec(x);return{ok:true,on:x.rec}}
 throw{code:400,msg:'Unknown action.'}}
/* every few minutes: a sandbox with auto-pick on moves to the best set, when the method is validated and the gain is clear.
   At most once a day per sandbox, and only after at least 25 more trades since the last look. */
/* what a sandbox that follows the recommendation should use: the set validated on its own trades, else the shared preset
   that did best on newer coins it had not seen. Never one without that proof. Same choice as the box on the sandbox page. */
async function recommended(x){const r=await rankFor(x),own=RS.autoPick(r);if(own)return own;
 return(await libraryView(x.user)).presets.filter(p=>p.rules&&!p.locked&&p.proven&&p.unseen&&p.stats&&p.stats.kept>=20).sort((a,b)=>b.unseen.avg-a.unseen.avg)[0]||null}
const recTried=new Map();
async function followRec(x){recTried.set(x.id,Date.now());const before=JSON.stringify(x.cfg),set=await recommended(x);
 if(!set||!x.rec||!sbs.includes(x)||JSON.stringify(x.cfg)!==before||RS.same(set.rules,baseOf(x)))return false;
 applySet(x,set,'auto-pick: recommended preset '+set.name);x.recAt=Date.now();persist();
 push.notify({title:`${x.name}: rules changed`,body:`Auto-pick switched to the recommended preset "${set.name}"`,tag:'autopick-'+x.id,real:x.real},x.user);return true}
let picking=false;
async function autoPickAll(){if(picking)return;picking=true;try{for(const x of[...sbs]){try{if(x.rec&&!x.archived&&!locked(x)&&R(x.id).trader&&!R(x.id).switching){
   if(Date.now()-(x.recAt||0)>=864e5&&Date.now()-(recTried.get(x.id)||0)>=36e5)await followRec(x);continue}
  if(!x.auto||x.rec||!R(x.id).trader||R(x.id).switching)continue;const n=recsFor(x).length;
  if(n-x.autoN<25&&x.autoN)continue;x.autoN=n;persist();if(Date.now()-x.autoAt<864e5)continue;
  const before=JSON.stringify(x.cfg),r=await rankFor(x),best=RS.autoPick(r);
  if(!best||!x.auto||!sbs.includes(x)||JSON.stringify(x.cfg)!==before)continue; /* changed while we were ranking */
  const src=`auto-pick: ${best.name} · replay of ${r.trades} trades: ${best.gain>=0?'+':''}${sol4(best.gain)} SOL vs your rules`;
  applySet(x,best,src);x.autoAt=Date.now();persist();
  push.notify({title:`${x.name}: rules changed`,body:`Auto-pick switched to "${best.name}": ${best.changes.slice(0,3).map(c=>`${c.name} ${c.from}→${c.to}${c.unit}`).join(', ')}`,tag:'autopick-'+x.id,real:x.real},x.user)}
 catch(e){console.error('auto-pick:',e.message||e)}}}finally{picking=false}}
/* the phone notification for one buy, sell or migration */
const fmt=(l,sign)=>{const v=l/1e9;return(sign&&v>=0?'+':'')+v.toFixed(Math.abs(v)<0.01?5:4)+' SOL'};
function tradeMsg(x,e){const who=x.name+(e.real?' · REAL':' · practice'),tag=x.id+'-'+e.mint+'-'+e.type;
 if(e.type==='buy')return{title:`Bought ${e.sym}`,body:`${fmt(e.cost)} · ${who}`,tag,real:e.real};
 if(e.type==='migrate')return{title:`${e.sym} is migrating`,body:`Moving to its own pool, so the price is paused. Holding, no sell until it has a price again · ${who}`,tag,real:e.real};
 const pct=e.cost?(e.got/e.cost-1)*100:0;
 return{title:`Sold ${e.sym}  ${pct>=0?'+':''}${pct.toFixed(1)}%`,body:`${fmt(e.pnl,true)} (${e.why}) · today ${fmt(e.day,true)} · ${who}`,tag,real:e.real}}
/* the files that make the dashboard an installable app with notifications; public, like the page */
const FILES={'/rulelib.js':'text/javascript; charset=utf-8','/sw.js':'text/javascript; charset=utf-8','/manifest.webmanifest':'application/manifest+json','/icon-192.png':'image/png','/icon-512.png':'image/png','/apple-touch-icon.png':'image/png','/favicon.svg':'image/svg+xml','/logo.svg':'image/svg+xml','/login/dashboard.webp':'image/webp','/login/stats.webp':'image/webp','/login/calendar.webp':'image/webp','/login/panel.webp':'image/webp','/login/sandbox.webp':'image/webp','/login/brain.webp':'image/webp','/login/features.webp':'image/webp','/login/presets.webp':'image/webp','/login/bento.webp':'image/webp','/login/cards.webp':'image/webp'};
async function pushAction(b,user){const sub=b.sub&&typeof b.sub==='object'?b.sub:null,ep=sub?String(sub.endpoint||''):'';
 if(b.action==='status')return{key:push.publicKey,on:!!ep&&push.has(ep,user),realOnly:push.realOnly(ep,user),devices:push.count(user)};
 if(b.action==='on'){push.add(sub,b.realOnly===true,user);const r=await push.send({title:'Notifications are on',body:'You will get a message when '+(b.realOnly===true?'the real-money bot':'a bot')+' buys or sells.',tag:'welcome'},ep);
  if(!r.sent)throw{code:502,msg:'Saved, but the test message did not arrive: '+(r.error||'unknown problem')};return{ok:true}}
 if(b.action==='off'){push.remove(ep,user);return{ok:true}}
 if(b.action==='test'){if(!push.has(ep,user))throw{code:409,msg:'Notifications are not on for this device.'};const r=await push.send({title:'Test from StrainAI',body:'Notifications work on this device.',tag:'test'},ep);
  if(!r.sent)throw{code:502,msg:'The test message did not arrive: '+(r.error||'unknown problem')};return{ok:true}}
 throw{code:400,msg:'Unknown action.'}}
/* what the dashboard asks for every second: built at most once a second per sandbox however many tabs are open, and when it
   has not changed since the page's last copy (its ETag) the answer is a few bytes. Only what the page really shows counts:
   the clock is left out, and the last-data time is reduced to "market data quiet for a minute or more". */
const stateCache=new Map();
function stateFor(x){const c=stateCache.get(x.id);if(c&&Date.now()-c.at<1000)return c;
 const o=snapshot(x),now=o.now;delete o.now;if(o.s){o.q=!!(o.s.lastOk&&now-o.s.lastOk>60000);o.s.lastOk=0}
 /* the balance line gets a new point every few seconds even when nothing moves, and the page draws its end from its own clock,
    so the line itself does not count as a change (a real move of the balance changes positions or results too) */
 const line=o.s&&o.s.hist;if(line)o.s.hist=0;const seen=JSON.stringify(o);if(line)o.s.hist=line;
 const body=line?JSON.stringify(o):seen,n={at:Date.now(),etag:'"'+crypto.createHash('sha1').update(seen).digest('base64url').slice(0,16)+'"',raw:Buffer.from('{"now":'+now+','+body.slice(1)),gz:null};
 stateCache.set(x.id,n);return n}
function sendState(req,res,x){const c=stateFor(x),head={'Cache-Control':'no-store',ETag:c.etag};
 if(req.headers['if-none-match']===c.etag){res.writeHead(304,head);return res.end()}
 head['Content-Type']='application/json';let out=c.raw;
 if(/\bgzip\b/.test(req.headers['accept-encoding']||'')){out=c.gz=c.gz||zlib.gzipSync(c.raw,{level:1});head['Content-Encoding']='gzip'}
 res.writeHead(200,head);res.end(out)}
const send=(res,code,obj,req)=>{let b=obj?JSON.stringify(obj):'';const head={'Content-Type':'application/json','Cache-Control':'no-store'};
 if(req&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){b=zlib.gzipSync(b,{level:1});head['Content-Encoding']='gzip'}res.writeHead(code,head);res.end(b)};
const body=req=>new Promise((ok,no)=>{let s='',n=0;req.on('data',c=>{n+=c.length;if(n>1e5){no({code:413,msg:'Too much data.'});req.destroy()}else s+=c});req.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch(e){no({code:400,msg:'Invalid request.'})}});req.on('error',no)});
/* look on Solana for money that came into bot wallets: now and then for everybody, sooner while the inbox is open */
function ownerAddress(){const w=accounts.walletOf('owner');if(ownerPrivy())return w?w.address:process.env.PRIVY_WALLET_ID&&process.env.WALLET_ADDRESS||'';
 try{return T.settings({...process.env,TRADER_MODE:'practice'}).wallet}catch(e){return''}}
async function watchDeposits(user,every){
 const all=sbs.filter(x=>x.user===user).map(x=>{const key=x.user?walletKey(x):ownKey(x),w=key&&accounts.walletOf(key);return w?w.address:''});
 /* the owner's main wallet takes deposits also while no sandbox trades with it */
 if(!user)all.push(ownerAddress());
 for(const address of new Set(all.filter(Boolean)))await inbox.scan(user,address,every)}
let watching=false;
setInterval(async()=>{if(watching)return;watching=true;
 try{for(const user of new Set(sbs.map(x=>x.user)))await watchDeposits(user,240000)}catch(e){console.error('inbox:',e.message)}finally{watching=false}},300000).unref();
/* who is asking: '' for the owner, an account id for anyone else signed in, null for nobody */
async function userOf(req){const h=req.headers.authorization||'';if(!OWNER||!h.startsWith('Bearer '))return null;const id=await whoIs(h.slice(7));return id===null?null:id===OWNER?'':id}
/* first-run setup: the rule sets a new account chooses from, applied to its first sandbox */
const RISK={low:{...RS.PRESETS.find(p=>p.id==='careful').rules,sizePct:5,maxPos:2,maxBuys:5,dayLoss:10},
 medium:{sizePct:5,maxPos:4,maxBuys:15,dayLoss:20},
 high:{...RS.PRESETS.find(p=>p.id==='bold').rules,sizePct:8,maxPos:6,maxBuys:60,dayLoss:35}};
function onboardView(user){const x=user?mine(user)[0]:null,p=user?accounts.planOf(user):null;
 return{needed:!!(x&&x.fresh),plan:p?p.name:'owner',practice:p?p.practice:true,realOpen:userReal()&&!!(p&&p.real),name:x?x.name:''}}
function onboard(user,b){const x=user&&mine(user)[0];if(!x||!x.fresh)throw{code:409,msg:'Your sandbox is already set up.'};
 if(!Object.prototype.hasOwnProperty.call(RISK,b.risk))throw{code:400,msg:'Choose a risk level.'};
 const name=cleanName(b.name);if(name)x.name=name;x.cfg={...D};setRules(x,{cfg:{...x.cfg,...RISK[b.risk]}});x.auto=false;delete x.fresh;persist();return{ok:true,...onboardView(user)}}
/* a new account starts with one practice sandbox */
function welcome(user){if(!user||mine(user).length)return;admin.joinedHere(user);let id;do{id='p'+crypto.randomBytes(3).toString('hex')}while(sbOf(id));
 const real=!accounts.planOf(user).practice;
 const x={id,user,fresh:true,name:'Sandbox 1',real,start:propStart(),cfg:{...D},off:[],mode:real?'paused':'running',auto:!real,autoAt:0,autoN:0,set:''};sbs.push(x);shareRules(x,'you');persist();console.log('new account: sandbox',id);startTrader(x)}
let page=null;
const server=http.createServer(async(req,res)=>{try{
 const path=req.url.split('?')[0].replace(/(.)\/+$/,'$1');
 if((path==='/'||path==='/dashboard')&&req.method==='GET'){if(!fs.existsSync(PAGE))return send(res,200,{runner:'ok'});const m=fs.statSync(PAGE).mtimeMs;if(!page||page.m!==m)page={m,raw:fs.readFileSync(PAGE),gz:null};const head={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'};let out=page.raw;
  if(/\bgzip\b/.test(req.headers['accept-encoding']||'')){out=page.gz=page.gz||zlib.gzipSync(page.raw);head['Content-Encoding']='gzip'}res.writeHead(200,head);return res.end(out)}
 /* the public landing page */
 if((/^\/(welcome|start|login|profile|upgrade|checkout|owner)\/?$/.test(path)||/^\/checkout\/(plus|max)-(monthly|yearly)$/.test(path))&&req.method==='GET'){const f=here('public/'+path.split('/')[1]+'/index.html');if(!fs.existsSync(f))return send(res,404,{error:'Not found.'});
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});return res.end(fs.readFileSync(f))}
 if(path==='/server'&&req.method==='GET')return send(res,200,{server:true,push:true,accounts:!!OWNER});
 if(FILES[path]&&req.method==='GET'){const f=here('public'+path);if(!fs.existsSync(f))return send(res,404,{error:'Not found.'});
  res.writeHead(200,{'Content-Type':FILES[path],'Cache-Control':path==='/sw.js'?'no-cache':'public, max-age=86400'});return res.end(fs.readFileSync(f))}
 /* the dashboard's data requests (public, read only) */
 if(path.startsWith('/api/')&&req.method==='GET'){const r=await feeds(req.url);return send(res,r.status,r.body)}
 /* the library as a visitor sees it before signing up: free presets only, replay numbers and the four exit and size rules shown on a card */
 if(path==='/presets'&&req.method==='GET'){const l=await libraryView('');return send(res,200,{coins:l.coins,presets:l.presets.filter(p=>!p.price).map(p=>({id:p.id,name:p.name,note:p.note||'',risk:p.risk||0,group:p.group,by:p.group==='community'?p.by:'',proven:!!p.proven,kept:p.stats.kept,win:p.stats.win,avg:p.stats.avg,total:p.stats.total,dd:p.stats.dd,curve:p.stats.curve,rules:p.rules?{tp:p.rules.tp,sl:p.rules.sl,hold:p.rules.hold,maxMc:p.rules.maxMc}:null}))},req)}
 const user=await userOf(req);if(user===null)return send(res,401,{error:'Sign in again.'});
 /* to anyone but the owner this address does not exist */
 if(path==='/admin-api'){if(user!=='')return send(res,404,{error:'Not found.'});
  if(req.method==='GET')return send(res,200,await adminView(),req);
  if(req.method==='POST')return send(res,200,await adminAction(await body(req)))}
 /* the owner's console: live log and load, and a restart. Restart only under systemd, which starts the bot again. */
 if(path==='/console-api'){if(user!=='')return send(res,404,{error:'Not found.'});
  const service=!!process.env.INVOCATION_ID;
  if(req.method==='GET'){const q=new URLSearchParams(req.url.split('?')[1]||''),after=q.get('boot')===logs.boot?Number(q.get('after'))||0:0;
   return send(res,200,{boot:logs.boot,restart:service,stats:logs.stats(),lines:logs.since(after)},req)}
  if(req.method==='POST'){const b=await body(req);if(b.action!=='restart')throw{code:400,msg:'Unknown action.'};
   if(!service)throw{code:409,msg:'This server would not start again by itself, so restart it from its panel.'};
   console.log('restart asked from the owner page');send(res,200,{ok:true});setTimeout(()=>process.kill(process.pid,'SIGTERM'),500);return}}
 /* the affiliate program. The owner runs it from the owner page instead. */
 if(path==='/affiliate-api'){
  if(user==='')return send(res,200,{state:'owner'});
  if(req.method==='GET')return send(res,200,affiliateView(user),req);
  if(req.method==='POST'){if(admin.banned(user))throw{code:403,msg:'This account is suspended.'};return send(res,200,await affiliatePost(user,await body(req)))}}
 if(path==='/inbox-api'){
  if(req.method==='GET'){watchDeposits(user,60000).catch(e=>console.error('inbox:',e.message));return send(res,200,inbox.view(user),req)}
  if(req.method==='POST'){const b=await body(req);return send(res,200,inbox.read(user,b.upTo))}}
 /* support questions. Open to suspended accounts too, they may want to ask why. */
 if(path==='/support-api'){
  if(req.method==='GET')return send(res,200,{items:user===''?support.all():support.mine(user)},req);
  if(req.method==='POST'){const b=await body(req);
   if(user===''){const q=support.reply(String(b.id),b.text);inbox.add(q.user,{title:'Support answered',text:'Open the question mark button to read the reply.'});return send(res,200,{ok:true})}
   if(b.action==='seen'){support.seen(user,b.upTo);return send(res,200,{ok:true})}
   const q=support.ask(user,whoIs.emailOf(user),b.text,b.subject,b.category);inbox.add('',{title:'New support question',text:q.subject,url:'/owner'});return send(res,200,{ok:true})}}
 /* a banned account can look, stop its bots and take its money out, nothing else */
 const banned=admin.banned(user),BANNED='This account is suspended. You can still stop your bot and withdraw your money.';
 if(banned&&req.method==='POST'&&!['/withdraw','/mode','/push'].includes(path))throw{code:403,msg:BANNED};
 if(user&&!await accounts.ready())return send(res,503,{error:'Plans cannot be read right now. Try again in a minute.'});
 if(!banned)welcome(user);
 const q=new URLSearchParams(req.url.split('?')[1]||'');
if(path==='/billing'&&req.method==='GET'){if(q.get('order'))return send(res,200,await billingAction({order:q.get('order')},user));const p=user&&bills.active(user);return send(res,200,{coins:bills.coins(),paypal:bills.paypalOn(),account:!!user,plan:user?accounts.planOf(user).name:'',until:p?p.until:0})}
 if(path==='/onboard'&&req.method==='GET')return send(res,200,onboardView(user));
 if(path==='/state'&&req.method==='GET')return sendState(req,res,getSb(q.get('sb'),user));
 if(path==='/wallets'&&req.method==='GET')return send(res,200,await walletInfo(getSb(q.get('sb'),user)));
 /* the journal of one sandbox: day totals, and the trades of one day */
 if(path.startsWith('/journal')&&req.method==='GET'){const t=R(getSb(q.get('sb'),user).id).trader;if(!t)throw{code:409,msg:'This sandbox is not running yet.'};
  if(path==='/journal')return send(res,200,t.journal(),req);
  if(path==='/journal/day'){try{return send(res,200,await t.dayTrades(q.get('date')),req)}catch(e){throw{code:400,msg:e.message}}}}
 if(path==='/rulesets'&&req.method==='GET')return send(res,200,await setsView(getSb(q.get('sb'),user)),req);
 if(req.method==='POST'){const b=await body(req);
  if(path==='/rulesets'){unlocked(getSb(b.sb,user));return send(res,200,await setsAction(b,user))}
  if(path==='/unlearn'){const t=R(unlocked(getSb(b.sb,user)).id).trader;if(!t)throw{code:409,msg:'This sandbox is not running yet.'};try{t.unlearn(String(b.k))}catch(e){throw{code:400,msg:e.message}}return send(res,200,{ok:true})}
  if(path==='/billing')return send(res,200,await billingAction(b,user));
  if(path==='/onboard')return send(res,200,onboard(user,b));
  if(path==='/settings'){setRules(unlocked(getSb(b.sb,user)),b);return send(res,200,{ok:true})}
  if(path==='/mode'){if(banned&&b.mode==='running')throw{code:403,msg:BANNED};const x=getSb(b.sb,user);setMode(x,b.mode);return send(res,200,{ok:true,mode:x.mode})}
  if(path==='/deposit')return send(res,200,await deposit(user,b));
  if(path==='/withdraw')return send(res,200,await confirmedWithdraw(user,b));
  if(path==='/wallets'){const x=getSb(b.sb,user),was=x.real,info=await setWallet(x,b.to,b.check===true);
   if(x.real&&!was)inbox.add(user,{title:'Sandbox switched to real money',text:`"${x.name}" now trades with real SOL once you press Start.`,url:'/dashboard'});
   return send(res,200,{ok:true,...info})}
  if(path==='/sandboxes'){return send(res,200,await sandboxAction(b,user))}
  if(path==='/push'){return send(res,200,await pushAction(b,user))}
  if(path==='/forget'){forgetLessons(unlocked(getSb(b.sb,user)));return send(res,200,{ok:true})}
  if(path==='/reset'){await resetBot(unlocked(getSb(b.sb,user)),b.start);return send(res,200,{ok:true})}}
 send(res,404,{error:'Not found.'})}
 catch(e){if(!e.code)console.error(e);send(res,e.code||500,{error:e.msg||'Server error.'})}});
restore();
/* on the very first start keep an existing rules file for the first sandbox */
if(fs.existsSync(here(rulesName('practice')))&&!fs.existsSync(FILE)){try{const{off:o,...rules}=T.readRules(__dirname,D);Object.assign(sbs[0].cfg,rules);sbs[0].off=o}catch(e){console.error(e.message)}}
for(const x of sbs)shareRules(x);
persist();
{const n=data.backfill();if(n)console.log('rule sets: collected',n,'earlier trades from the state files, now',data.count(),'in trader-data.json')}
setTimeout(shared,15000).unref(); /* built before the first visitor asks */
setInterval(autoPickAll,300000).unref();setTimeout(autoPickAll,120000).unref();
for(const sig of['SIGINT','SIGTERM'])process.on(sig,()=>{persist();for(const r of rt.values())if(r.trader){r.trader.save();r.trader.saveView(true)}if(shadow)shadow.close();data.save();process.exit(0)});
/* one request at startup: says which key is in use (its first 8 characters only) and what the RPC answers to it */
async function rpcTest(){try{const u=new URL((process.env.SOLANA_RPC_URL||'').trim()),k=u.searchParams.get('api-key');
  const r=await fetch(u,{method:'POST',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:['11111111111111111111111111111111']})});
  console.log('Solana RPC test:',k?'key starts with '+k.slice(0,8)+',':'no api-key in the address,','answer',r.status,r.ok?'(works)':(await r.text()).split(u.href).join('').split(k||u.href).join('***').slice(0,200))}
 catch(e){if((process.env.SOLANA_RPC_URL||'').trim())console.log('Solana RPC test failed:',e.name)}}
server.listen(PORT,'0.0.0.0',()=>{console.log('server listening on port',PORT);
 /* only the host name: the address may hold a key */
 try{const u=(process.env.SOLANA_RPC_URL||'').trim();console.log('Solana RPC:',u?new URL(u).host:'the free public one (SOLANA_RPC_URL is not set), expect "answered 429"')}catch(e){console.log('Solana RPC: SOLANA_RPC_URL is not a valid address')}
 if(rpcFrom)console.log('Solana RPC address read from:',rpcFrom);
 rpcTest();for(const x of[...sbs].sort((a,b)=>b.real-a.real))startTrader(x);
 const tunnel=(process.env.TUNNEL||'').trim().toLowerCase();
 if(tunnel==='cloudflare')require('./tunnel.js').start(PORT);else if(tunnel==='ngrok')require('./tunnel.js').startNgrok(PORT)});
