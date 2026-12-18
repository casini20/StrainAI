/* Coins the bots skipped, followed afterwards. Used by runner.js and trader.js.
   The rule sets (rulesets.js) can only learn from coins that were bought, so they could say "stricter would have been better"
   but never "looser would have been better". Here, a coin that was stopped only by a rule number (see misses in strategy.js)
   is followed without buying it: its price is read every few seconds for the time limit, one request for all followed coins.
   The result is kept as a trade that was not made: the price path, the coin's details, and what a buy would have made after
   an assumed trading cost (SHADOW_COST_PCT, default 3%, plus the practice fee). The rule sets read these trades too.
   Honest limits: the price comes from the market data, not from a quote, so price impact is only guessed by that cost; a coin
   that loses its price for 3 minutes counts as a total loss; open positions and daily limits are not modelled (a looser set
   would also have been busier). One coin is followed once, however many sandboxes skipped it, and never when any sandbox bought it. */
'use strict';
const fs=require('fs'),path=require('path');
const has=v=>typeof v==='number'&&isFinite(v);
/* about 50 points of the path, always with the first, last, highest and lowest (the same thinning the bot uses for its trades) */
const thin=p=>{const n=p.length;if(n<3)return null;const keep=new Set([0,n-1]);let hi=0,lo=0;
 for(let i=0;i<n;i++){if(p[i][1]>p[hi][1])hi=i;if(p[i][1]<p[lo][1])lo=i}keep.add(hi);keep.add(lo);const st=Math.max(1,Math.ceil(n/50));for(let i=0;i<n;i+=st)keep.add(i);
 return[...keep].sort((a,b)=>a-b).map(i=>p[i])};

module.exports=function shadowBook({feeds,store,dir,now=Date.now,max=25,every=10000,costPct=3,log=()=>{}}){
 const FILE=path.join(dir,'trader-shadow.json'),live=new Map(),seen=new Map();
 let timer=null,busy=false,dirty=false,saveAt=0,stats={done:0,won:0},closed=false;
 max=Math.max(1,Math.min(30,max)); /* one market-data request can look up 30 coins */
 try{const j=JSON.parse(fs.readFileSync(FILE,'utf8'));for(const s of j.live||[])if(s&&s.mint&&Array.isArray(s.path)){live.set(s.mint,s);seen.set(s.mint,s.at||now())}
  if(j.stats&&has(j.stats.done))stats={done:j.stats.done,won:j.stats.won||0}}
 catch(e){if(e.code!=='ENOENT')console.error('trader-shadow.json is damaged, starting it again')}
 function save(force){if(!dirty||(!force&&now()-saveAt<30000))return;saveAt=now();
  try{fs.writeFileSync(FILE+'.tmp',JSON.stringify({v:1,stats,live:[...live.values()]}));fs.renameSync(FILE+'.tmp',FILE);dirty=false}catch(e){console.error('could not save trader-shadow.json:',e.message)}}
 function forget(){const old=now()-6*3600000;for(const[k,t]of seen)if(t<old&&!live.has(k))seen.delete(k)}
 /* a sandbox skipped this coin. o: {mint,sym,feat,fails,cost,fee,liqDrop,hold} */
 function watch(o){if(closed||!o||typeof o.mint!=='string'||seen.has(o.mint)||live.size>=max||!(o.cost>0)||!o.feat)return false;
  const feat=Object.fromEntries(Object.entries(o.feat).filter(([k,v])=>has(v)));
  live.set(o.mint,{mint:o.mint,sym:String(o.sym||'').slice(0,11),feat,fails:(o.fails||[]).slice(0,12),cost:Math.round(o.cost),fee:Math.round(o.fee)||0,liqDrop:has(o.liqDrop)?o.liqDrop:0,
   hold:Math.min(120,Math.max(1,o.hold||30)),at:now(),px0:0,liq0:0,t0:0,path:[],miss:0});
  seen.set(o.mint,now());dirty=true;start();return true}
 /* a sandbox bought this coin: its trade is in the data already, so it is not followed (or counted) a second time */
 function bought(mint){seen.set(mint,now());if(live.delete(mint))dirty=true}
 function finish(s,why){live.delete(s.mint);dirty=true;if(!s.px0)return;
  const t=now(),sec=Math.round((t-s.t0)/1000);if(why==='no price')s.path.push([sec,0]);
  const last=s.path[s.path.length-1][1],pnl=Math.round(s.cost*(last-1)-s.cost*costPct/100-s.fee);
  stats.done++;if(pnl>0)stats.won++;
  store.addSkipped({id:'sk-'+s.mint.slice(0,8)+'-'+s.t0.toString(36),shadow:true,slot:'skipped',real:false,at:t,sym:s.sym,cost:s.cost,pnl,dur:t-s.t0,why:'followed: '+why,feat:s.feat,path:thin(s.path),skipped:s.fails})}
 async function tick(){if(busy||closed||!live.size)return;busy=true;try{
  const list=[...live.keys()].slice(0,30);let r;try{r=await feeds('/api/live?a='+list.join(','))}catch(e){return}
  if(!r||r.status>=400||!r.body||r.body.error)return;const j=r.body,t=now();
  for(const m of list){const s=live.get(m);if(!s)continue;const q=j[m];
   if(q&&q.px>0){s.miss=0;
    if(!s.px0){s.px0=q.px;s.liq0=has(q.liq)?q.liq:0;s.t0=t;s.path=[[0,1]];dirty=true;continue}
    const sec=Math.round((t-s.t0)/1000);
    if(sec>s.hold*90){finish(s,'time limit');continue} /* the bot was off for a long time: this price is too late to count */
    s.path.push([sec,+(q.px/s.px0).toFixed(5)]);dirty=true;
    /* the bot would sell when the pool loses this much of its liquidity (its "liquidity drop exit"), so the path ends there */
    const gone=s.liqDrop>0&&s.liq0>0&&has(q.liq)&&q.liq<=s.liq0*(1-s.liqDrop/100);
    if(gone)finish(s,'liquidity drop');else if(sec>=s.hold*60)finish(s,'time limit')}
   else{s.miss++;if(s.px0&&s.miss>=Math.ceil(180000/every))finish(s,'no price');else if(!s.px0&&t-s.at>600000){live.delete(m);dirty=true}}}
  forget();save()}finally{busy=false}}
 function start(){if(timer||closed)return;timer=setInterval(()=>{tick().catch(()=>{})},every);timer.unref()}
 if(live.size)start();
 return{watch,bought,tick,save:()=>save(true),close(){closed=true;clearInterval(timer);timer=null;save(true)},
  stats:()=>({tracking:live.size,done:stats.done,won:stats.won,max})}};
module.exports.thin=thin;
