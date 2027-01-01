/* Rule sets: which rules would have done best on the trades the bots already made. Used by runner.js.
   Every closed trade is kept in trader-data.json with the details of the coin at the buy (and, for new trades, its price path).
   A rule set is "replayed" over those trades: a trade the set would have refused does not count, the others count with the result
   they had, and when the price path was saved, the exits (take profit, stop loss, trailing stop, time limit) are replayed too.
   Coins a bot skipped only because of a rule number are followed by shadow.js and kept as trades that were not made (shadow: true):
   they count at half weight, so looser rules can be measured too. Sandboxes with real money use real trades only.
   Honest limits: without those, only bought coins are in the data and this can only say "stricter would have been better"; sets
   looser than any trade or followed coin are marked as not measurable. It is a replay of the past, not a
   promise: the method is only called validated when, fitted on older trades, it beat the current rules on each of three newer stretches it had not seen (needs 60+ trades). */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),learn=require('./learn.js');
const TUNE=learn.TUNE,has=v=>typeof v==='number'&&isFinite(v);
const LABEL={maxMc:'Max market cap',...Object.fromEntries(Object.entries(TUNE).map(([k,t])=>[k,t.label])),tp:'Take profit',sl:'Stop loss',trail:'Trailing stop',hold:'Time limit',minVol:'Min volume flow',sizePct:'Trade size',maxPos:'Max open positions',maxBuys:'Max buys a day',dayLoss:'Daily loss limit',liqDrop:'Liquidity drop exit',learn:'Learning'};
const UNIT={maxMc:'$',tp:'%',sl:'%',trail:'%',hold:' min',minVol:'x',sizePct:'%',dayLoss:'%',liqDrop:'%',...Object.fromEntries(Object.entries(TUNE).map(([k,t])=>[k,t.unit]))};
/* a set changes these rules only: entry checks and exits. Position size, limits and learning stay each sandbox's own. */
const KEYS=[...Object.keys(TUNE),'maxMc','tp','sl','trail','hold'];
const EXITS={tp:[20,30,40,50,60,80,100],sl:[8,10,12,15,20,25],trail:[5,8,10,12,15,20]};
/* Ready-made sets. Each starts from the default rules and changes what is listed, so choosing one never leaves
   something behind from the one before. risk: 1 (lowest) to 3 (highest), a description of the rules, not a result. */
const PRESETS=[
 {id:'balanced',name:'Balanced',note:'The rules every new sandbox starts with.',risk:2,rules:{}},
 {id:'careful',name:'Careful',note:'Stricter checks, quick exits.',risk:1,rules:{minLiq:30000,minLp:95,maxTop10:25,maxTop1:8,maxDev:3,minHolders:150,maxWarns:1,minScore:65,tp:30,sl:10,trail:8}},
 {id:'shield',name:'Rug shield',note:'The tightest safety checks on creator, insiders and holders.',risk:1,rules:{minLp:99,maxTop10:20,maxTop1:6,maxDev:1,maxInsPct:3,maxInsiders:5,minDevAge:7,maxWarns:1,sl:12}},
 {id:'deep',name:'Deep liquidity',note:'Bigger pools and more holders, so selling is easier.',risk:1,rules:{minLiq:50000,minHolders:300,maxMc:2000000,tp:30,sl:12,trail:8,hold:45}},
 {id:'scalper',name:'Scalper',note:'Small targets, tight stop, out within minutes.',risk:2,rules:{minLiq:25000,tp:20,sl:8,trail:5,hold:8}},
 {id:'bold',name:'Bold',note:'Looser checks, bigger targets.',risk:3,rules:{minLiq:12000,minLp:80,maxTop10:35,maxTop1:12,maxDev:8,minHolders:60,maxWarns:3,minScore:50,tp:60,sl:20,trail:15}},
 {id:'micro',name:'Micro cap',note:'Only very small coins: larger swings both ways.',risk:3,rules:{maxMc:100000,minLiq:10000,minHolders:50,tp:80,sl:20,trail:15,hold:20}},
 {id:'runner',name:'Let it run',note:'Wide stops and a long time limit for the rare big mover.',risk:3,rules:{tp:150,sl:20,trail:20,hold:90}}];

/* does a trade's saved coin details pass these rules? A detail that was not saved passes, as in the bot. */
const refuses=(k,rules,feat)=>{const v=feat&&feat[TUNE[k].f];return has(v)&&has(rules[k])&&(TUNE[k].min?v<rules[k]:v>rules[k])};
const tooBig=(rules,feat)=>!!feat&&has(feat.mc)&&has(rules.maxMc)&&feat.mc>rules.maxMc;
const passes=(feat,rules)=>{if(tooBig(rules,feat))return false;for(const k in TUNE)if(refuses(k,rules,feat))return false;return true};
/* where the price path (ratio to the buy, by seconds) first meets an exit rule; null if it never does */
function exitAt(p,r,checked){let peak=1;for(const[sec,x]of p){if(x>peak)peak=x;const pct=(x-1)*100;
 /* a price that jumps past the target is booked at the target, unless a sell quote has confirmed it */
 if(pct>=r.tp)return checked?x:Math.min(x,1+r.tp/100);
 if(pct<=-r.sl||(peak>1.1&&x<=peak*(1-r.trail/100))||sec>=r.hold*60)return x}return null}
const hasPath=t=>Array.isArray(t.path)&&t.path.length>=3;

/* A search asks for the same sums thousands of times, so what does not change is worked out once per list of trades:
   the coin details as plain number columns (NaN, a detail that was not saved, never refuses), and for every combination of
   exit rules the result of each trade. This is what keeps the ranking light enough for a small server. */
const CHECKS=Object.entries(TUNE),prepared=new WeakMap(),SHADOW_WEIGHT=0.5; /* a followed coin counts half: its result is a guess from prices, not a trade */
function prepare(recs){let c=prepared.get(recs);if(c&&c.n===recs.length)return c;const n=recs.length;
 c={n,cols:CHECKS.map(([,t])=>Float64Array.from(recs,r=>{const v=r.feat&&r.feat[t.f];return has(v)?v:NaN})),exits:new Map(),grids:new Map()};prepared.set(recs,c);return c}
/* each trade's result under these exit rules, and whether its price path decided it */
function results(c,recs,r){const key=r.tp+' '+r.sl+' '+r.trail+' '+r.hold;let e=c.exits.get(key);if(e)return e;
 const P=new Float64Array(c.n),H=new Uint8Array(c.n);
 for(let i=0;i<c.n;i++){const t=recs[i];let p=t.pnl;if(hasPath(t)){const last=t.path[t.path.length-1][1],x=exitAt(t.path,r,t.feat&&t.feat.ck);if(x!=null){p=t.pnl+t.cost*(x-last);H[i]=1}}P[i]=t.shadow?p*SHADOW_WEIGHT:p}
 if(c.exits.size>=300)c.exits.clear();c.exits.set(key,e={P,H});return e}

/* the result of a set on trades sorted oldest first */
function evaluate(recs,rules,cut=0){const c=prepare(recs),n=c.n,{P,H}=results(c,recs,rules),ok=new Uint8Array(n).fill(1);
 for(let j=0;j<CHECKS.length;j++){const[k,t]=CHECKS[j],limit=rules[k];if(!has(limit))continue;const v=c.cols[j];
  if(t.min){for(let i=0;i<n;i++)if(v[i]<limit)ok[i]=0}else for(let i=0;i<n;i++)if(v[i]>limit)ok[i]=0}
 if(has(rules.maxMc))for(let i=0;i<n;i++)if(tooBig(rules,recs[i].feat))ok[i]=0;
 let kept=0,pnl=0,wins=0,paths=0;const half=[0,0],mid=cut||n/2;
 for(let i=0;i<n;i++){if(!ok[i])continue;kept++;const p=P[i];pnl+=p;if(p>0)wins++;paths+=H[i];half[i<mid?0:1]+=p}
 return{n,kept,pnl,wins,win:kept?wins/kept:0,avg:kept?pnl/kept:0,half,paths}}

/* what the cards on the dashboard show about one set, from the same replay: money won and lost, the deepest fall of
   the running total, the best and worst trade, and the running total itself thinned to at most 48 points */
function detail(recs,rules){const{P}=results(prepare(recs),recs,rules);let gw=0,gl=0,sum=0,peak=0,dd=0,best=0,worst=0;const line=[0];
 for(let i=0;i<recs.length;i++){if(!passes(recs[i].feat,rules))continue;const p=P[i];if(p>0)gw+=p;else gl-=p;sum+=p;peak=Math.max(peak,sum);dd=Math.min(dd,sum-peak);best=Math.max(best,p);worst=Math.min(worst,p);line.push(sum)}
 const step=Math.max(1,Math.ceil((line.length-1)/47)),curve=line.filter((v,i)=>i%step===0);if((line.length-1)%step)curve.push(sum);
 return{gw,gl,dd,best,worst,curve}}

/* thresholds worth trying for one rule: the values the coins really had, rounded to the rule's step */
function grid(k,recs,RANGE,now){const t=TUNE[k],c=prepare(recs);let vals=c.grids.get(k);
 if(!vals)c.grids.set(k,vals=recs.map(r=>r.feat&&r.feat[t.f]).filter(has).sort((a,b)=>a-b));
 const [lo,hi]=RANGE[k],out=new Set([now]);if(vals.length>=8){for(let q=0;q<=10;q++){let v=vals[Math.min(vals.length-1,Math.floor(q/10*(vals.length-1)))];
  v=Math.round(v/t.step)*t.step;if(v>=lo&&v<=hi)out.add(v)}}
 return[...out].sort((a,b)=>a-b)}

/* coordinate search from the current rules: change one rule at a time to the value with the best result, a few rounds.
   A change must win by more than a small margin (eps), so a set does not chase noise. score(rules) → number or -Infinity. */
function*climb(recs,base,RANGE,score,eps,useExits){let cur={...base},cs=score(cur);
 const keys=[...Object.keys(TUNE),...(useExits?['tp','sl','trail']:[])];
 for(let round=0;round<3;round++){let moved=false;
  for(const k of keys){yield;const cand=TUNE[k]?grid(k,recs,RANGE,cur[k]):EXITS[k].concat(cur[k]);
   let bv=cur[k],bs=cs;for(const v of cand){if(v===cur[k])continue;const s=score({...cur,[k]:v});if(s>bs+(bv===cur[k]?eps:0)&&s>bs){bs=s;bv=v}}
   if(bv!==cur[k]){cur={...cur,[k]:bv};cs=bs;moved=true}}
  if(!moved)break}
 return cur}

const pick=(r,keys=KEYS)=>Object.fromEntries(keys.filter(k=>has(r[k])).map(k=>[k,r[k]]));
const same=(a,b)=>KEYS.every(k=>a[k]===b[k]);
const hash=r=>crypto.createHash('sha1').update(JSON.stringify(KEYS.map(k=>r[k]))).digest('hex').slice(0,8);
function diff(from,to){const out=[];for(const k of Object.keys(LABEL))if(has(from[k])&&has(to[k])&&from[k]!==to[k])out.push({k,name:LABEL[k],unit:UNIT[k]||'',from:from[k],to:to[k]});return out}
/* rules a set could not be judged on: looser than the current rules and than any coin the bots ever bought */
function unmeasured(recs,rules,base){const out=[];for(const[k,t]of Object.entries(TUNE)){const v=recs.map(r=>r.feat&&r.feat[t.f]).filter(has);if(v.length<8||!has(rules[k]))continue;
 if(t.min?rules[k]<base[k]&&rules[k]<Math.min(...v)-t.step:rules[k]>base[k]&&rules[k]>Math.max(...v)+t.step)out.push(k)}return out}

/* the sets to show for one sandbox, best first. base: its rules now. saved: sets the user saved. D: the default rules. */
function*steps({data,base,D,RANGE,saved=[]}){
 const recs=data.filter(t=>t.feat&&has(t.pnl)&&has(t.cost)).sort((a,b)=>a.at-b.at),N=recs.length;
 const A=recs.reduce((s,t)=>s+Math.abs(t.pnl),0)||1,eps=A*0.015,cut=Math.floor(N*0.7);
 const cur=evaluate(recs,base),usePaths=recs.filter(hasPath).length>=15;
 const real=recs.filter(t=>!t.shadow).length,need=N>=60&&real>=20; /* followed coins alone never make suggestions */
 const fit=function*(rs,keep,mode){const minKeep=Math.max(8,Math.ceil(rs.length*keep));
  const score=r=>{const e=evaluate(rs,r);return e.kept<minKeep?-Infinity:mode==='steady'?Math.min(e.half[0],e.half[1]):e.pnl};
  /* one greedy climb can get stuck, so also start from each of the best single changes and keep the best end point */
  const keys=[...Object.keys(TUNE),...(usePaths?['tp','sl','trail']:[])],first=[];
  for(const k of keys){yield;for(const v of(TUNE[k]?grid(k,rs,RANGE,base[k]):EXITS[k])){if(v===base[k])continue;const sc=score({...base,[k]:v});if(sc>-Infinity)first.push({k,v,sc})}}
  first.sort((a,b)=>b.sc-a.sc);const starts=[base],used=new Set();for(const f of first){if(used.has(f.k))continue;used.add(f.k);starts.push({...base,[f.k]:f.v});if(starts.length>=5)break}
  let best=null;for(const st of starts){const r=yield*climb(rs,st,RANGE,score,eps,usePaths),sc=score(r);if(!best||sc>best.sc)best={r,sc}}
  return best.r};
 const found=[];
 if(need){
  found.push({name:'Best on your trades',note:'The rules with the best result on everything collected so far.',rules:yield*fit(recs,0.4)});
  found.push({name:'Steadiest',note:'Best result in the weaker half of the trades, so it does not rely on one lucky stretch.',rules:yield*fit(recs,0.4,'steady')});
  found.push({name:'Most trades',note:'Best result while still taking at least 70% of the trades.',rules:yield*fit(recs,0.7)});
  /* the two single changes that helped most */
  const singles=[];for(const k of[...Object.keys(TUNE),...(usePaths?['tp','sl','trail']:[])]){yield;for(const v of(TUNE[k]?grid(k,recs,RANGE,base[k]):EXITS[k])){if(v===base[k])continue;
   const e=evaluate(recs,{...base,[k]:v});if(e.kept>=Math.max(8,Math.ceil(N*0.4)))singles.push({k,v,gain:e.pnl-cur.pnl})}}
  singles.sort((a,b)=>b.gain-a.gain);const two=[];for(const s of singles){if(s.gain<=eps)break;if(!two.some(x=>x.k===s.k))two.push(s);if(two.length===2)break}
  if(two.length)found.push({name:'Smallest change',note:'Only the '+two.length+' rule change'+(two.length>1?'s':'')+' that helped most.',rules:{...base,...Object.fromEntries(two.map(s=>[s.k,s.v]))}})
  /* "Best on your trades" must never be beaten by another suggestion that is allowed to take as few trades */
  const b0=found[0],mk=Math.max(8,Math.ceil(N*0.4));let bp=evaluate(recs,b0.rules).pnl;
  for(const f of found){if(f===b0||f.name==='Steadiest')continue;const e=evaluate(recs,f.rules);if(e.kept>=mk&&e.pnl>bp){bp=e.pnl;b0.rules=f.rules}}}
 /* does the method work? Three times: fit on the older trades, then look at the next stretch the fit never saw. All three must win. */
 let valid=null;
 if(N>=60){const folds=[];for(const f of[0.55,0.7,0.85]){const c=Math.floor(N*f),e=Math.min(N,c+Math.ceil(N*0.15)),tr=recs.slice(0,c),te=recs.slice(c,e),bt=yield*fit(tr,0.4),a=evaluate(te,bt),b=evaluate(te,base);
   folds.push({test:te.length,gain:a.pnl-b.pnl,kept:a.kept})}
  const total=folds.reduce((x,f)=>x+f.gain,0);
  valid={folds,gain:total,test:folds.reduce((x,f)=>x+f.test,0),ok:folds.every(f=>f.gain>A*0.01&&f.kept>=Math.max(4,f.test*0.3))&&total>A*0.07}}
 const all=[{id:'now',name:'Your rules now',note:'What this sandbox uses at the moment.',rules:base,kind:'now'},
  ...found.map(f=>({...f,kind:'found'})),
  ...PRESETS.map(p=>({id:p.id,name:p.name,note:p.note,risk:p.risk,rules:{...base,...pick(D),...p.rules},kind:'preset'})),
  ...saved.map(s=>({id:s.id,name:s.name,note:'Saved by you.',rules:{...base,...s.rules},kind:'saved'}))];
 const seen=new Map(),prio={now:0,saved:1,preset:2,found:3};
 const presets=[];
 for(const s of all){s.rules=pick({...base,...s.rules});const h=hash(s.rules),o=seen.get(h);
  if(s.kind==='preset'){presets.push(s);continue} /* the ready-made sets are a fixed menu: each one is always listed */
  if(!o){seen.set(h,s);continue}
  const[win,lose]=prio[s.kind]<prio[o.kind]?[s,o]:[o,s];if(lose.kind==='saved'){win.alias=lose.name;win.aliasId=lose.kind==='saved'?lose.id:''}seen.set(h,win)}
 const list=[...seen.values(),...presets].map(s=>{const h=hash(s.rules),e=evaluate(recs,{...base,...s.rules});
  return{id:s.id||'f'+h,name:s.name,note:s.note,risk:s.risk||0,...detail(recs,{...base,...s.rules}),kind:s.kind,rules:s.rules,changes:diff(base,{...base,...s.rules}),n:e.n,kept:e.kept,pnl:e.pnl,avg:e.avg,win:e.win,gain:e.pnl-cur.pnl,paths:e.paths,
   unmeasured:unmeasured(recs,s.rules,base),isNow:same(s.rules,base),alias:s.alias||'',aliasId:s.aliasId||''}});
 const mk2=Math.max(8,Math.ceil(N*0.4));for(const x of list)x.trust=x.unmeasured.length?'unmeasured':x.kept<mk2?'few':'ok';
 const nowIdx=list.findIndex(s=>s.isNow);if(nowIdx>=0){list[nowIdx].kind='now';list[nowIdx].name='Your rules now'}
 const tr=x=>x.trust==='ok'?0:1;list.sort((a,b)=>(a.kind==='now'?-1:0)-(b.kind==='now'?-1:0)||tr(a)-tr(b)||b.pnl-a.pnl);
 return{sets:list,trades:N,real,followed:N-real,enough:need,validated:valid,exitsReplayed:usePaths,spread:A,now:cur}}

/* all at once (tests, scripts) */
function rank(a){const g=steps(a);for(;;){const x=g.next();if(x.done)return x.value}}
/* For the running server. The two heavy searches (ranking here, and library.js) share one budget: after every short slice of
   work, everything heavy waits long enough that together they use about BG_SHARE of one core. So the CPU stays level instead
   of jumping, prices and stop losses are checked in between, and the answers are the same, only a few seconds later. */
const BG_SHARE=0.15,SLICE=8;let free=0;
async function paced(g,share=BG_SHARE){for(;;){let wait;while((wait=free-performance.now())>0)await new Promise(ok=>setTimeout(ok,wait));
 const from=performance.now();let x;do x=g.next();while(!x.done&&performance.now()-from<SLICE);
 const to=performance.now();free=to+(to-from)*(1/share-1);if(x.done)return x.value}}
const rankAsync=(a,share)=>paced(steps(a),share);

/* the one set that auto-pick would switch to, or null: validated method, measurable, and a clear gain over the current rules */
function autoPick(r){if(!r.enough||!r.validated||!r.validated.ok)return null;
 const margin=Math.max(r.spread*0.02,Math.abs(r.now.pnl)*0.1);
 const best=r.sets.filter(s=>s.kind==='found'&&!s.isNow&&!s.unmeasured.length&&s.kept>=Math.max(8,Math.ceil(r.trades*0.4))&&s.gain>margin).sort((a,b)=>b.gain-a.gain)[0];
 return best||null}

/* the collected trades: kept in one file, added to as trades close, filled from the state files the first time.
   Followed coins (shadow.js) are kept apart in trader-skipped.json, the newest 1500, so they can never push real trades out. */
function store(dir,waitMs=60000){const file=path.join(dir,'trader-data.json'),sfile=path.join(dir,'trader-skipped.json');let recs=[],ids=new Set(),dirty=false,timer=null,skipped=[],sids=new Set(),sdirty=false;
 const add=t=>{if(!t||!t.id||ids.has(t.id)||!has(t.pnl)||!has(t.cost))return false;ids.add(t.id);recs.push(t);dirty=true;return true};
 try{const j=JSON.parse(fs.readFileSync(file,'utf8'));for(const t of j.trades||[]){ids.add(t.id);recs.push(t)}}catch(e){if(e.code!=='ENOENT')console.error('trader-data.json is damaged, starting it again from the state files')}
 try{const j=JSON.parse(fs.readFileSync(sfile,'utf8'));for(const t of j.trades||[])if(t&&t.id&&!sids.has(t.id)){sids.add(t.id);skipped.push(t)}}catch(e){if(e.code!=='ENOENT')console.error('trader-skipped.json is damaged, starting it again')}
 const feat=f=>f?Object.fromEntries(Object.entries(f).filter(([k,v])=>has(v))):null;
 const compact=(slot,real,x)=>({id:x.id||`${slot}-${x.at}-${String(x.mint).slice(0,8)}`,slot,real:!!real,at:x.at,sym:x.sym,cost:x.cost,pnl:x.pnl,dur:x.dur||0,why:x.why,
  feat:feat(x.feat),path:x.path||null,rv:x.rv||null});
 function backfill(){let n=0;try{for(const f of fs.readdirSync(dir)){const m=/^trader-state-(.+)\.json$/.exec(f);if(!m)continue;
   try{const s=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));for(const x of s.closed||[])if(x.feat&&add(compact(m[1],m[1]==='real',x)))n++}catch(e){}}}catch(e){}
  recs.sort((a,b)=>a.at-b.at);save();return n}
 function save(){clearTimeout(timer);timer=null;
  if(dirty){if(recs.length>3000){recs.sort((a,b)=>a.at-b.at);const n={};recs=recs.reverse().filter(t=>(n[t.slot]=(n[t.slot]||0)+1)<=3000).reverse();ids=new Set(recs.map(t=>t.id))}
   try{fs.writeFileSync(file+'.tmp',JSON.stringify({v:1,trades:recs}));fs.renameSync(file+'.tmp',file);dirty=false}catch(e){console.error('could not save trader-data.json:',e.message)}}
  if(sdirty){if(skipped.length>1500){skipped.sort((a,b)=>a.at-b.at);skipped=skipped.slice(-1500);sids=new Set(skipped.map(t=>t.id))}
   try{fs.writeFileSync(sfile+'.tmp',JSON.stringify({v:1,trades:skipped}));fs.renameSync(sfile+'.tmp',sfile);sdirty=false}catch(e){console.error('could not save trader-skipped.json:',e.message)}}}
 const later=()=>{if(!timer){timer=setTimeout(save,waitMs);timer.unref()}};
 return{backfill,save,drop(slot){const n=recs.length;recs=recs.filter(t=>t.slot!==slot);if(recs.length!==n){ids=new Set(recs.map(t=>t.id));dirty=true;later()}},all:()=>recs,count:()=>recs.length,skipped:()=>skipped,skippedCount:()=>skipped.length,
  /* the trades a sandbox's rule sets are judged on: with real money only real trades, otherwise followed coins too */
  forRank:real=>real||!skipped.length?recs:recs.concat(skipped),
  addTrade(slot,real,x){if(add(compact(slot,real,x)))later()},
  addSkipped(x){if(!x||!x.id||sids.has(x.id)||!has(x.pnl)||!has(x.cost)||!x.feat)return false;sids.add(x.id);skipped.push({...x,shadow:true,feat:feat(x.feat)});sdirty=true;later();return true}}}

module.exports={climb,KEYS,LABEL,UNIT,PRESETS,detail,passes,evaluate,exitAt,rank,rankAsync,paced,autoPick,diff,hash,store,pick,same};
