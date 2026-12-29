'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {billing}=require('../billing.js'),{create}=require('../accounts.js');
const TO='So11111111111111111111111111111111111111112',BTC='bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh';
function setup(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bill-'));let t=1e12;const sigs=[],txs={};
 const chain=()=>({signatures:async()=>sigs,transaction:async s=>txs[s]});
 const b=billing(dir,{wallets:{sol:TO,btc:BTC},rate:async c=>c==='BTC'?100000:100,chain,now:()=>t,
  fetchFn:async()=>({ok:true,json:async()=>btcTxs})});const btcTxs=[];
 const send=(sig,lamports)=>{sigs.unshift({signature:sig,blockTime:t/1000,err:null});txs[sig]={meta:{err:null,preBalances:[5e9,0],postBalances:[0,lamports]},transaction:{message:{accountKeys:['x',TO]}}}};
 return{dir,b,send,btcTxs,pass:ms=>t+=ms,now:()=>t}}
test('a plan switches on only for the exact amount, once, and ends',async()=>{
 const{dir,b,send,pass,now}=setup(),o=await b.order('u1','plus','monthly'),lam=Math.round(Number(o.amount)*1e9);
 assert.ok(lam>99900000&&lam<=99910000,o.amount);
 send('less',lam-1);assert.equal((await b.check('u1',o.order)).paid,false);
 await assert.rejects(b.check('u2',o.order),e=>e.code===404);
 pass(6000);send('exact',lam);const r=await b.check('u1',o.order);assert.equal(r.paid,true);assert.equal(r.until,now()+30*864e5);
 assert.equal(b.active('u1').plan,'plus');assert.equal(b.active('u2'),null);
 const a=create(dir,{},fetch,id=>b.active(id));assert.equal(a.planOf('u1').max,2);assert.equal(a.planOf('u2').name,'free');
 pass(31*864e5);assert.equal(b.active('u1'),null);assert.equal(a.planOf('u1').name,'free')});
test('no wallet or unknown plan: nothing to pay',async()=>{
 await assert.rejects(billing(os.tmpdir(),{}).order('u','plus','monthly','sol'),e=>e.code===403);
 await assert.rejects(setup().b.order('u','free','monthly'),e=>e.code===400)});

test('codes lower the price and are written down for the affiliate; bitcoin waits for a confirmation',async()=>{
 const{dir,b,btcTxs,now}=setup();fs.writeFileSync(path.join(dir,'codes.json'),JSON.stringify({Anna:{percent:10,affiliate:'Anna',commission:20,maxUses:1}}));
 assert.deepEqual(b.quote('u1','plus','yearly','anna'),{usd:91.69,base:101.88,percent:10,code:'ANNA'});
 assert.throws(()=>b.quote('u1','plus','yearly','nope'),e=>e.code===404);
 const o=await b.order('u1','plus','yearly','btc','anna'),sats=Math.round(Number(o.amount)*1e8);assert.equal(o.to,BTC);
 btcTxs.push({txid:'t1',status:{confirmed:false},vout:[{scriptpubkey_address:BTC,value:sats}]});
 let r=await b.check('u1',o.order);assert.equal(r.paid,false);assert.equal(r.seen,true);
 btcTxs[0]={...btcTxs[0],status:{confirmed:true,block_time:now()/1000}};
 const b2=billing(dir,{wallets:{btc:BTC},rate:async()=>1,now,fetchFn:async()=>({ok:true,json:async()=>btcTxs})});
 r=await b2.check('u1',o.order);assert.equal(r.paid,true);
 const p=JSON.parse(fs.readFileSync(path.join(dir,'trader-billing.json'))).payments[0];assert.equal(p.affiliate,'Anna');assert.equal(p.commissionUsd,18.34);
 assert.throws(()=>b2.quote('u2','plus','yearly','anna'),e=>e.code===404)});

test('PayPal: only an own, paid subscription switches the plan on, and it replaces the old one',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pp-')),calls=[];let t=1e12;
 const sub=(plan_id,custom_id,extra={})=>({status:'ACTIVE',plan_id,custom_id,billing_info:{last_payment:{},next_billing_time:new Date(t+30*864e5).toISOString(),...extra}});
 const subs={'I-PLUS00001':sub('P-8E381628KY490205GNMYY6OI','u1'),'I-MAX000001':sub('P-3FM828723K1009934NMYZALI','u1'),'I-UNPAID001':sub('P-8E381628KY490205GNMYY6OI','u3',{last_payment:undefined})};
 const b=billing(dir,{paypal:{clientId:'c',secret:'s'},now:()=>t,fetchFn:async url=>{calls.push(url);const id=url.split('/subscriptions/')[1];
  return{ok:true,status:url.endsWith('/cancel')?204:200,json:async()=>url.endsWith('/token')?{access_token:'x',expires_in:3600}:subs[id]}}});
 await assert.rejects(b.subscribe('u2','I-PLUS00001'),e=>e.code===403);assert.equal(b.active('u1'),null);
 assert.equal((await b.subscribe('u1','I-PLUS00001')).plan,'plus');
 assert.equal((await b.subscribe('u1','I-MAX000001')).plan,'max');assert.ok(calls.some(u=>u.endsWith('I-PLUS00001/cancel')));
 assert.equal((await b.subscribe('u3','I-UNPAID001')).paid,false);assert.equal(b.active('u3'),null);
 subs['I-MAX000001'].status='CANCELLED';t+=7*3600e3;await b.sweep();assert.equal(b.active('u1').plan,'max');t+=40*864e5;assert.equal(b.active('u1'),null)});

test('PayPal start: our server makes the subscription and sends the buyer to the approval page',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pps-'));let sent;
 const b=billing(dir,{paypal:{clientId:'c',secret:'s'},fetchFn:async(url,o)=>({ok:true,status:201,json:async()=>{if(url.endsWith('/token'))return{access_token:'x',expires_in:3600};sent=JSON.parse(o.body);return{id:'I-NEW000001',links:[{rel:'approve',href:'https://paypal.example/approve'}]}}})});
 await assert.rejects(b.start('u1','plus','monthly','', 'http://evil.example/x'),e=>e.code===400);
 assert.deepEqual(await b.start('u1','max','yearly','','https://site.example/checkout/max-yearly'),{url:'https://paypal.example/approve'});
 assert.equal(sent.plan_id,'P-09857726TU596101WNMYZBRI');assert.equal(sent.custom_id,'u1');assert.equal(b.active('u1'),null)});

test('PayPal with a code: the lower price is sent along, and maxUses counts subscriptions',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ppc-'));let sent;
 fs.writeFileSync(path.join(dir,'codes.json'),JSON.stringify({ANNA:{percent:10,affiliate:'Anna',commission:20,maxUses:1}}));
 const b=billing(dir,{paypal:{clientId:'c',secret:'s'},fetchFn:async(url,o)=>({ok:true,status:201,json:async()=>{if(url.endsWith('/token'))return{access_token:'x',expires_in:3600};sent=JSON.parse(o.body);return{id:'I-CODE00001',links:[{rel:'approve',href:'https://paypal.example/a'}]}}})});
 const back='https://site.example/checkout/plus-monthly';
 await assert.rejects(b.start('u1','plus','monthly','nope',back),e=>e.code===404);
 await b.start('u1','plus','monthly','anna',back);
 assert.deepEqual(sent.plan.billing_cycles,[{sequence:1,total_cycles:0,pricing_scheme:{fixed_price:{value:'8.99',currency_code:'USD'}}}]);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'trader-billing.json'))).subs['I-CODE00001'].commissionUsd,1.8);
 await assert.rejects(b.start('u2','plus','monthly','anna',back),e=>e.code===404)});

test('crypto for longer: price and end date follow the length, and then the plan ends',async()=>{
 const{b,send,pass,now}=setup();
 assert.equal(b.quote('u1','plus','monthly','',3).usd,29.97);assert.equal(b.quote('u1','max','yearly','',2).usd,287.76);
 assert.deepEqual([1,2,3].map(n=>b.quote('u1','plus','yearly','',n).usd),[101.88,191.76,269.64]);
 assert.throws(()=>b.quote('u1','plus','monthly','',5),e=>e.code===400);
 const o=await b.order('u1','plus','monthly','sol','',3);send('s',Math.round(Number(o.amount)*1e9));
 const r=await b.check('u1',o.order);assert.equal(r.until,now()+90*864e5);
 pass(90*864e5-1000);assert.equal(b.active('u1').plan,'plus');pass(2000);assert.equal(b.active('u1'),null)});

test('a plan that ran out is reported once, and not after renewing',async()=>{
 const{b,send,pass}=setup(),o=await b.order('u1','plus','monthly');send('a',Math.round(Number(o.amount)*1e9));await b.check('u1',o.order);
 assert.equal(b.ended('u1'),null);assert.deepEqual(b.newlyEnded(),[]);pass(30*864e5+1000);
 assert.equal(b.ended('u1').plan,'plus');assert.equal(b.newlyEnded().length,1);assert.deepEqual(b.newlyEnded(),[]);
 pass(6000);const o2=await b.order('u1','plus','monthly');send('b',Math.round(Number(o2.amount)*1e9));await b.check('u1',o2.order);assert.equal(b.ended('u1'),null)});

test('PayPal: an unfinished subscription PayPal does not know is asked about once after an hour, then left alone',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pp404-'));let t=1e12,asked=0;
 const b=billing(dir,{paypal:{clientId:'c',secret:'s'},now:()=>t,fetchFn:async(url,o)=>{
  if(url.endsWith('/token'))return{ok:true,status:200,json:async()=>({access_token:'x',expires_in:3600})};
  if(o.method==='POST')return{ok:true,status:201,json:async()=>({id:'I-GONE00001',links:[{rel:'approve',href:'https://paypal.example/a'}]})};
  asked++;return{ok:false,status:404}}});
 await b.start('u1','plus','monthly','','https://x.test/checkout/plus-monthly');
 t+=2*3600e3;await b.sweep();t+=2*3600e3;await b.sweep();assert.equal(asked,1)});
