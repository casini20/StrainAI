/* Learns the shared presets from the collected coins (table "coins") and saves them in "learned_presets", which the bot
   server reads. Heavy work, so it runs apart from the bots: nightly on GitHub Actions (.github/workflows/learn.yml),
   or by hand with: node learn-job.js. Needs SUPABASE_URL and SUPABASE_KEY. */
'use strict';
const LIB=require('./library.js'),strategy=require('./strategy.js'),T=require('./trader.js');
const STAKE=1e8,COST_PCT=3,KEEP_DAYS=90;
const points=p=>{if(typeof p!=='string')return p;try{return JSON.parse(p)}catch(e){return null}};
const toRec=c=>{const p=points(c.path);return{id:c.mint,at:Date.parse(c.at),cost:STAKE,pnl:Math.round(STAKE*(p[p.length-1][1]-1-COST_PCT/100)),feat:c.feat,path:p}};

async function run(env,{fetchFn=fetch,log=console.log,now=Date.now}={}){
 const url=(env.SUPABASE_URL||'').trim().replace(/\/+$/,''),key=(env.SUPABASE_KEY||'').trim();
 if(!url||!key)throw new Error('Set SUPABASE_URL and SUPABASE_KEY');
 const max=Number(env.LEARN_MAX)||200000,head={apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{}),'Content-Type':'application/json'};
 const call=async(path,opt={})=>{const r=await fetchFn(url+'/rest/v1/'+path,{...opt,headers:{...head,...opt.headers},signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw new Error('Supabase answered '+r.status+' for '+path.split('?')[0]);return r};
 /* old coins say little about today's market, and this keeps the table small */
 await call('coins?at=lt.'+new Date(now()-KEEP_DAYS*864e5).toISOString(),{method:'DELETE',headers:{Prefer:'return=minimal'}});
 /* newest first, page by page (Supabase gives at most 1000 rows at a time) */
 const recs=[];let before='';
 while(recs.length<max){const rows=await(await call('coins?select=mint,at,feat,path&order=at.desc&limit=1000'+(before?'&at=lt.'+encodeURIComponent(before):''))).json();
  if(!rows.length)break;for(const c of rows){const p=points(c.path);if(c.feat&&Array.isArray(p)&&p.length>=3)recs.push(toRec(c))}before=rows[rows.length-1].at}
 log(recs.length+' coins');
 /* the newest LEARN_MAX are kept, so the table fits in a small database */
 if(recs.length>=max)await call('coins?at=lt.'+encodeURIComponent(before),{method:'DELETE',headers:{Prefer:'return=minimal'}});
 if(recs.length<1000){log('not enough coins yet, the server keeps learning from trades');return null}
 const out=LIB.build({recs,D:strategy().D,RANGE:T.RANGE,max,
  /* nearly every collected coin is tiny, so a preset is not asked to take 8% of them: 30 is enough to judge it */
  keep:30});
 await call('learned_presets?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([{id:1,at:new Date(now()).toISOString(),data:out}])});
 log(out.presets.length+' presets saved');return out}
module.exports={run,toRec};
if(require.main===module)run(process.env).catch(e=>{console.error(e.message);process.exit(1)});
