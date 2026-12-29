'use strict';
const test=require('node:test'),assert=require('node:assert');
const C=require('../coins.js'),J=require('../learn-job.js');
const coin=(a,extra={})=>({addr:a,sym:'$X',age:5,mint:true,honey:false,dng:[],buys:5,sells:3,...extra});

test('the collector follows a coin once, leaves out unsafe ones, and saves the price path',async()=>{
 let t=1e12;const saved=[];
 const c=C.collector({url:'https://x.test',key:'sb_secret_k',now:()=>t,random:()=>0.9,follow:60000,fetchFn:async(u,o)=>{
  if(u.includes('/rest/v1/')){saved.push(...JSON.parse(o.body));return{ok:true}}
  return{ok:true,json:async()=>[{baseToken:{address:'AAA'},priceUsd:String(1+(t-1e12)/1e5),liquidity:{usd:1000}}]}}});
 assert.equal(c.watch(coin('AAA'),{lp:99,mc:5000}),true);
 assert.equal(c.watch(coin('AAA'),{lp:99}),false);
 assert.equal(c.watch(coin('BBB',{honey:true}),{lp:99}),false);
 assert.equal(c.watch(coin('CCC'),{lp:10}),false);
 assert.equal(c.watch(coin('DDD',{age:90}),{lp:99}),false);
 for(let i=0;i<6;i++){await c.tick();t+=15000}
 t+=60000;await c.tick();await c.flush();c.close();
 assert.equal(saved.length,1);assert.equal(saved[0].mint,'AAA');const p=JSON.parse(saved[0].path);assert.ok(p.length>=3);assert.equal(p[0][1],1);assert.ok(p.at(-1)[1]>1);
});

test('the nightly job learns from the saved coins and stores the presets',async()=>{
 const rows=[...Array(1500).keys()].map(i=>({mint:'m'+i,at:new Date(1e12+i*1000).toISOString(),feat:{liq:1000*(i%80),mc:20000,lp:90+i%10},path:[[0,1],[30,1+(i%7-3)/20],[600,1+(i%5-2)/10]]}));
 let stored=null,page=0;
 const out=await J.run({SUPABASE_URL:'https://x.test',SUPABASE_KEY:'k'},{log:()=>{},fetchFn:async(u,o)=>{
  if(o.method==='POST'){stored=JSON.parse(o.body)[0];return{ok:true}}
  return{ok:true,json:async()=>page++===0?rows:[]}}});
 assert.equal(out.coins,1500);assert.ok(stored.data.presets.length>=8);
});
