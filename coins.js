/* The coin collector. Every coin any sandbox screens is offered here, once. Those that pass the hard safety checks are
   followed for 90 minutes without buying them, and the price path is saved in Supabase (table "coins"). The nightly job
   learn-job.js learns the shared presets from them. Only what the coin looked like and how its price went is kept:
   no account, sandbox or wallet. Needs AUTH_SUPABASE_SECRET_KEY; COINS=0 turns it off.
   Limits: the price is a market price, not a quote; a coin still being followed is lost when the server restarts. */
'use strict';
const has=v=>typeof v==='number'&&isFinite(v);
const DS=process.env.DEX_URL||'https://api.dexscreener.com';
/* about 40 points, always with the first, last, highest and lowest */
const thin=p=>{const n=p.length,keep=new Set([0,n-1]);let hi=0,lo=0;
 for(let i=0;i<n;i++){if(p[i][1]>p[hi][1])hi=i;if(p[i][1]<p[lo][1])lo=i}keep.add(hi);keep.add(lo);
 /* closer together at the start, where most exits happen */
 const at=[...Array(40).keys()].map(i=>Math.round((i/39)**2*(n-1)));for(const i of at)keep.add(i);
 return[...keep].sort((a,b)=>a-b).map(i=>p[i])};
/* hard checks no rule set can switch off, and a liquidity lock no ready-made set goes below. A small random share of the
   others is followed too, so it stays visible when those checks are too strict. */
const passes=(t,feat)=>!!(t.mint&&!t.honey&&!(t.dng&&t.dng.length)&&!(t.buys>15&&t.sells===0)&&!t.badDev&&!(has(feat.lp)&&feat.lp<80));

function collector({url,key,fetchFn=fetch,now=Date.now,max=2500,sample=0.03,sale=null,follow=90*60000,perMin=150,wait=5000,random=Math.random,log=()=>{}}){
 const live=new Map(),seen=new Map(),done=[];let checking=0, said=-60000,timer=null,flushing=false,busy=0,flushed=now(),saved=0,full=0;
 const head={apikey:key,...(String(key).startsWith('eyJ')?{Authorization:'Bearer '+key}:{}),'Content-Type':'application/json'};
 function watch(t,feat){if(!t||typeof t.addr!=='string'||!feat||seen.has(t.addr)||!(t.age<=30))return false;
  seen.set(t.addr,now());const ok=passes(t,feat);if(!ok&&random()>=sample)return false;
  if(live.size>=max){full++;return false}
  live.set(t.addr,{mint:t.addr,sym:String(t.sym||'').slice(0,11),sample:!ok,feat:Object.fromEntries(Object.entries(feat).filter(([,v])=>has(v))),at:now(),t0:0,px0:0,path:[],next:now(),last:0,pool:'',ok:1,cut:1,open:false,busy:false,hold:0});
  start();return true}
 /* s.open: a high price nobody could confirm yet. Such a coin says nothing reliable, so it is not saved. */
 function finish(s){live.delete(s.mint);if(s.path.length<3||s.open)return;s.path.sort((a,b)=>a[0]-b[0]);
  /* ck marks a path whose big rises were confirmed with a sell quote (library.js trusts those) */
  done.push({mint:s.mint,at:new Date(s.t0).toISOString(),sym:s.sym,sample:s.sample,feat:sale?{...s.feat,ck:1}:s.feat,path:JSON.stringify(thin(s.path))}); /* as text: far smaller in the database */
  if(done.length>5000)done.splice(0,done.length-5000)}
 /* Meme coins really do multiply, so a rise is not judged by its size but by whether it could be sold: each time the price
    is more than twice the last confirmed one, sale() says what share of it a small sell would get right now. One network
    request, at most three at a time; nothing is computed here. */
 async function confirm(s,sec,x,px){s.busy=true;checking++;
  try{const share=await sale(s.mint,px);
   if(share>=0.5){s.ok=x;s.cut=Math.min(1,share);s.path.push([sec,+(x*s.cut).toFixed(4)])}else s.hold=now()+60000;s.open=false}
  catch(e){s.hold=now()+30000}
  finally{s.busy=false;checking--}}
 function point(s,at,px){if(!s.px0){s.px0=px;s.t0=at}
  let x=px/s.px0;
  /* a first reading that the second one is nowhere near was wrong (or too early to buy at): start from the second */
  if(s.path.length===1&&(x>2||x<0.5)){s.px0=px;s.t0=at;s.path=[];x=1}
  const sec=Math.round((at-s.t0)/1000);
  if(!sale||x<=s.ok*2){if(!s.busy)s.open=false;s.path.push([sec,+(x>2?x*s.cut:x).toFixed(4)]);return}
  if(at<s.hold)return;s.open=true;if(!s.busy&&checking<3)confirm(s,sec,x,px)}
 /* one request: the 30 coins that have waited longest */
 async function tick(){const t=now();
  const due=[...live.values()].filter(s=>s.next<=t&&!s.asking).sort((a,b)=>a.next-b.next).slice(0,30);
  /* a few coins wait a moment for company: one request carries up to 30 */
  if(due.length&&(due.length===30||t-due[0].next>=wait)&&busy<2){busy++;due.forEach(s=>s.asking=true);
   try{const r=await fetchFn(`${DS}/tokens/v1/solana/${due.map(s=>s.mint).join(',')}`,{signal:AbortSignal.timeout(10000),headers:{accept:'application/json'}});
    if(!r.ok)throw new Error('DexScreener answered '+r.status);
    const pools={};for(const p of await r.json()||[]){const a=(p.baseToken||{}).address,liq=Number((p.liquidity||{}).usd)||0,px=Number(p.priceUsd);if(px>0)(pools[a]=pools[a]||[]).push({id:p.pairAddress||'',px,liq})}
    const at=now();for(const s of due){const list=pools[s.mint];
     if(list){const best=list.reduce((a,b)=>b.liq>a.liq?b:a);let q=list.find(p=>p.id===s.pool);
      /* stay with one pool, until it is gone or the coin has clearly moved to another one */
      if(!q||best.liq>q.liq*10)q=best;s.pool=q.id;s.last=at;point(s,at,q.px)}
     /* every 15 seconds for the first 10 minutes, then every minute */
     s.next=at+(at-s.at<600000?15000:60000);
     if(s.busy&&at-s.t0>=follow)continue;
     if(s.px0&&at-s.t0>=follow)finish(s);
     else if(s.px0&&at-s.last>=300000){s.path.push([Math.round((s.last-s.t0)/1000)+60,0]);finish(s)} /* gone for 5 minutes: a total loss */
     else if(!s.px0&&at-s.at>=600000)live.delete(s.mint)}}
   catch(e){const at=now();due.forEach(s=>s.next=at+30000);if(at-said>=60000){said=at;log('coin collector: '+e.message+' (shown at most once a minute)')}}
   finally{busy--;due.forEach(s=>s.asking=false)}}
  if(seen.size>200000){const old=now()-3600000;for(const[k,v]of seen)if(v<old)seen.delete(k)}
  if(done.length&&(done.length>=500||now()-flushed>=60000))await flush()}
 async function flush(){if(flushing||!done.length)return;flushing=true;flushed=now();const batch=done.splice(0,500);
  try{const r=await fetchFn(url+'/rest/v1/coins?on_conflict=mint',{method:'POST',signal:AbortSignal.timeout(20000),headers:{...head,Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(batch)});
   if(!r.ok)throw new Error('Supabase answered '+r.status);saved+=batch.length}
  catch(e){done.unshift(...batch);log('coin collector could not save: '+e.message)}finally{flushing=false}}
 function start(){if(timer)return;timer=setInterval(()=>{tick().catch(()=>{})},Math.ceil(60000/perMin));timer.unref()}
 return{watch,tick,flush,stats:()=>({following:live.size,waiting:done.length,saved,full}),close(){clearInterval(timer);timer=null}}}

/* null when it is switched off or there is no database */
/* the project accounts are in (as accounts.js), not SUPABASE_URL: that one is for trades and may be another project */
function database(env){const url=(env.AUTH_SUPABASE_URL||'https://sltdnajzbzlrlxsmhbkc.supabase.co').trim().replace(/\/+$/,''),key=(env.AUTH_SUPABASE_SECRET_KEY||'').trim();return key?{url,key}:null}
function fromEnv(env,opts={}){const db=database(env);return env.COINS==='0'||!db?null:collector({...db,...opts})}
module.exports={collector,fromEnv,database,thin,passes};
