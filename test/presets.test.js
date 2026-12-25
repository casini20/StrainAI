'use strict';
const test=require('node:test'),assert=require('node:assert'),RS=require('../rulesets.js'),strategy=require('../strategy.js');
const D=strategy().D,RANGE=require('../trader.js').RANGE;

test('every preset is complete, within range and always listed',()=>{
 const r=RS.rank({data:[],base:RS.pick(D),D,RANGE});
 for(const p of RS.PRESETS){const s=r.sets.find(x=>x.id===p.id);assert.ok(s,p.id+' is listed');
  for(const k of RS.KEYS){const[lo,hi]=RANGE[k];assert.ok(s.rules[k]>=lo&&s.rules[k]<=hi,p.id+' '+k)}}});

test('the replay applies the market cap and reports money won and lost',()=>{
 const trade=(id,mc,pnl)=>({id,at:id,cost:1000,pnl,feat:{mc}});
 const recs=[trade(1,50000,300),trade(2,800000,-500),trade(3,90000,-100)],rules={...RS.pick(D),maxMc:100000};
 assert.equal(RS.evaluate(recs,rules).kept,2);
 const d=RS.detail(recs,rules);assert.equal(d.gw,300);assert.equal(d.gl,100);assert.equal(d.dd,-100);assert.deepEqual(d.curve,[0,300,200])});
