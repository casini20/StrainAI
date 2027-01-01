'use strict';
const test=require('node:test'),assert=require('node:assert'),L=require('../library.js'),RS=require('../rulesets.js'),D=require('../strategy.js')().D,RANGE=require('../trader.js').RANGE;

/* coins with a small pool lose, coins with a big one win: the library should learn to skip the small ones */
const trades=n=>Array.from({length:n},(_,i)=>{const liq=i%2?60000:22000;return{id:'u1-x-'+i+'-coin'+i,at:i*36e5,cost:2e8,pnl:(i%2?0.2:-0.15)*2e8,feat:{liq,mc:100000,lp:95,top10:20,top1:5,devPct:1,insPct:2,ins:1,holders:500,warns:0,devAge:10,score:70},sym:'X',slot:'secret-slot'}});

test('the pool keeps no owner details, counts every stake the same and a coin once an hour',()=>{
 const t=trades(4),p=L.pool([...t,{...t[0],id:'u2-y-0-coin0'}]);
 assert.equal(p.length,4);assert.equal(p[0].cost,1e8);assert.equal(p[0].pnl,-1.5e7);assert.ok(!('slot' in p[0])&&!('sym' in p[0]))});

test('presets are learned from the losing trades and judged on newer ones',()=>{
 const r=L.build({recs:trades(200),D,RANGE}),learned=r.presets.filter(p=>p.group==='learned');
 assert.equal(r.coins,200);assert.ok(learned.length>0);
 const best=learned[0];assert.ok(best.proven);assert.ok(best.rules.minLiq>22000);assert.ok(best.mistakes.avoided>0);assert.ok(best.unseen.kept>=10);
 for(const p of r.presets)for(const k of RS.KEYS)assert.ok(p.rules[k]>=RANGE[k][0]&&p.rules[k]<=RANGE[k][1],p.name+' '+k)});

test('with few trades there are only the ready-made presets, each with its coin count',()=>{
 const r=L.build({recs:trades(10),D,RANGE});
 assert.equal(r.presets.length,RS.PRESETS.length);assert.ok(r.presets.every(p=>p.stats.coins===10))});

test('broken prices are left out, and a jump past the target is booked at the target',()=>{
 const rec=(id,path)=>({id,at:Number(id)*36e5,cost:1e8,pnl:Math.round(1e8*(path.at(-1)[1]-1)),feat:{},path});
 const LIB=require('../library.js'),good=rec('1',[[0,1],[30,1.2],[60,2.9]]);
 const data=LIB.pool([good,rec('2',[[0,1],[30,1],[60,30761]]),rec('3',[[0,1],[30,4],[60,12],[90,45]])]);
 assert.equal(data.length,1);
 const m=LIB.measure(data,{tp:100,sl:20,trail:40,hold:30});assert.equal(m.avg,100);
 /* a path confirmed with sell quotes keeps its real rise */
 const ok=rec('4',[[0,1],[30,1],[60,40]]);ok.feat={ck:1};const d=LIB.pool([ok]);assert.equal(d.length,1);assert.equal(LIB.measure(d,{tp:100,sl:20,trail:40,hold:30}).avg,3900)});
