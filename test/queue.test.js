'use strict';
const test=require('node:test'),assert=require('node:assert'),T=require('../trader.js');
test('all sandboxes share one Jupiter line, spaced out, real money first',async()=>{
 const seen=[],fetchFn=async url=>{seen.push({id:new URL(url).searchParams.get('id'),at:Date.now()});return{ok:true,json:async()=>({})}};
 const make=real=>T.services({jupKey:'k',jupGap:60,real},fetchFn),a=make(false),b=make(false),r=make(true);
 await Promise.all([a.order({id:'a1'}),b.order({id:'b1'}),a.order({id:'a2'}),r.order({id:'real'})]);
 assert.deepEqual(seen.map(s=>s.id),['a1','real','b1','a2']);
 for(let i=1;i<seen.length;i++)assert.ok(seen[i].at-seen[i-1].at>=55)});
