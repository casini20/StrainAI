/* The shared preset library. Rule presets are learned from the closed trades of every sandbox on this server, and
   people can list their own rules in it for free.
   Only what a coin looked like and how the trade ended goes in: no account, sandbox or wallet. Every trade counts as
   the same stake, so a large account weighs no more than a small one, and a coin several bots bought in the same hour
   counts once.
   "Learned from mistakes": starting from each ready-made preset, the search changes one rule at a time where that would
   have kept the bot out of losing trades (or ended them better). It is fitted on the older 70% of the trades and then
   judged on the newer 30% it has not seen: only that part says something about whether it generalises. */
'use strict';
const RS=require('./rulesets.js');
const STAKE=1e8,NEED=60,MAX=6000,has=v=>typeof v==='number'&&isFinite(v);

/* Price feeds sometimes report nonsense, like 30,000 times the price from one check to the next. Paths the collector has
   confirmed with sell quotes (feat.ck) are taken as they are. Of the others, one that grows more than five times between
   two checks, or passes 30 times the buy price, is left out. */
const broken=t=>!(t.feat&&t.feat.ck)&&Array.isArray(t.path)&&t.path.some((q,i)=>q[1]>30||i>0&&t.path[i-1][1]>0&&q[1]/t.path[i-1][1]>5);

/* the trades everyone's presets are learned from, oldest first */
function pool(recs,max=MAX){const seen=new Set(),out=[];
 for(const t of [...recs].sort((a,b)=>a.at-b.at)){if(!t||!t.feat||!has(t.pnl)||!(t.cost>0)||broken(t))continue;
  const coin=String(t.id).split('-').pop()+':'+Math.floor(t.at/36e5);if(seen.has(coin))continue;seen.add(coin);
  const r={id:out.length,at:t.at,cost:STAKE,pnl:t.pnl/t.cost*STAKE,feat:t.feat,path:t.path||null};if(t.shadow)r.shadow=true;out.push(r)}
 return out.slice(-max)}

/* one set of rules on the pool: coins it takes, how often it won, the average return of a trade (%), and the total (%) */
const measure=(recs,rules)=>{const e=RS.evaluate(recs,rules),d=RS.detail(recs,rules),pc=v=>Math.round(v/STAKE*1e4)/100;
 return{coins:e.n,kept:e.kept,win:e.win,avg:pc(e.avg),total:pc(e.pnl),dd:pc(d.dd),curve:d.curve.map(pc)}};

const GOALS=[
 {k:'profit',name:'top result',note:'highest total return',score:e=>e.pnl},
 {k:'steady',name:'steady',note:'holds up in both halves of the data',score:e=>Math.min(e.half[0],e.half[1])},
 {k:'picky',name:'picky',note:'best average per trade',score:e=>e.avg*10},
 {k:'wins',name:'high win rate',note:'wins most often while still making money',score:e=>e.pnl>0?e.win*STAKE*10+e.pnl*0.01:e.pnl-STAKE*10}];

/* what a learned set changed compared with where it started, in coins it now skips and coins it now also takes */
function mistakes(recs,from,to){const out={avoided:0,missed:0,addedWins:0,addedLosses:0};for(const t of recs){const a=RS.passes(t.feat,from),b=RS.passes(t.feat,to);
 if(a&&!b)t.pnl<0?out.avoided++:t.pnl>0&&out.missed++;else if(b&&!a)t.pnl<0?out.addedLosses++:t.pnl>0&&out.addedWins++}return out}

function*steps({recs,D,RANGE,max,keep=Infinity}){
 const data=pool(recs,max),N=data.length,full=p=>({...RS.pick(D),...p.rules});
 const ready=[];for(const p of RS.PRESETS){yield;const rules=full(p);ready.push({id:'g-'+p.id,group:'ready',name:p.name,note:p.note,risk:p.risk,rules,stats:measure(data,rules)})}
 const learned=[];
 if(N>=NEED){
  const cut=Math.floor(N*0.7),train=data.slice(0,cut),test=data.slice(cut),eps=STAKE*0.05,minKeep=Math.max(15,Math.min(keep,Math.ceil(train.length*0.08))),exits=train.filter(t=>t.path&&t.path.length>=3).length>=15;
  const seen=new Set(RS.PRESETS.map(p=>RS.hash(full(p))));
  for(const p of RS.PRESETS)for(const goal of GOALS){
   const start=full(p),score=r=>{const e=RS.evaluate(train,r);return e.kept<minKeep?-Infinity:goal.score(e)};
   const rules=yield*RS.climb(train,start,RANGE,score,eps,exits),h=RS.hash(rules);
   if(seen.has(h)||score(rules)===-Infinity)continue;seen.add(h);
   const now=measure(test,rules),before=measure(test,start);
   learned.push({id:'g'+h,group:'learned',name:p.name+' · '+goal.name,note:'Learned from '+p.name+': '+goal.note+'.',style:p.name,risk:p.risk,rules,stats:measure(data,rules),
    unseen:{coins:now.coins,kept:now.kept,win:now.win,avg:now.avg},proven:now.kept>=10&&now.avg>0&&now.avg>before.avg,
    mistakes:mistakes(data,start,rules),changes:RS.diff(start,rules).map(c=>({name:c.name,unit:c.unit,from:c.from,to:c.to}))})}
  /* proven ones first, then by how they did on the trades they had not seen */
  learned.sort((a,b)=>b.proven-a.proven||(b.unseen.kept>=10)-(a.unseen.kept>=10)||b.unseen.avg-a.unseen.avg)}
 return{coins:N,need:NEED,presets:[...learned,...ready]}}

function build(a){const g=steps(a);for(;;){const x=g.next();if(x.done)return x.value}}
/* for the running server: short bursts, so the bots are not held up */
async function buildAsync(a,work=15,rest=30){const g=steps(a);let from=Date.now();
 for(;;){const x=g.next();if(x.done)return x.value;if(Date.now()-from>=work){await new Promise(ok=>setTimeout(ok,rest));from=Date.now()}}}
module.exports={NEED,pool,measure,build,buildAsync}
