'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const admins=require('../admin.js'),{billing}=require('../billing.js'),{create}=require('../accounts.js');
const dir=()=>fs.mkdtempSync(path.join(os.tmpdir(),'own-'));
const make=(d,o={})=>{const sent=[];return{sent,a:admins.create(d,{env:{},ownerId:'boss',push:{notify:m=>sent.push(m),count:()=>0,users:()=>[]},...o})}};

test('codes made on the owner page work at the checkout, until switched off or ended',()=>{
 const d=dir(),{a}=make(d);let t=1e12;const b=billing(d,{now:()=>t});
 a.saveCode({create:true,code:'launch',percent:25,expires:t+1000});
 assert.equal(b.quote('u','plus','monthly','LAUNCH').percent,25);
 assert.throws(()=>a.saveCode({create:true,code:'LAUNCH',percent:5}),e=>e.code===409);
 assert.throws(()=>a.saveCode({code:'X Y',percent:5}),e=>e.code===400);
 assert.throws(()=>a.saveCode({code:'BIG',percent:95}),e=>e.code===400);
 t+=2000;assert.throws(()=>b.quote('u','plus','monthly','LAUNCH'),e=>e.code===404);
 a.saveCode({code:'OFF1',percent:10,off:true});assert.throws(()=>b.quote('u','plus','monthly','OFF1'),e=>e.code===404);
 a.deleteCode({code:'off1'});assert.throws(()=>a.deleteCode({code:'off1'}),e=>e.code===404)});

test('a damaged codes.json is never written over',()=>{const d=dir(),{a}=make(d);fs.writeFileSync(path.join(d,'codes.json'),'{oops');
 assert.throws(()=>a.saveCode({code:'NEW1',percent:5}),e=>e.code===500);assert.equal(fs.readFileSync(path.join(d,'codes.json'),'utf8'),'{oops')});

test('bans and plans are kept, a plan with days runs out, the owner cannot be changed',()=>{
 const d=dir();let t=1e12;const{a}=make(d,{now:()=>t});
 const acc=create(d,{},fetch,()=>({plan:'max'}),id=>a.planSet(id));
 assert.equal(acc.planOf('u1').name,'max');
 a.change({action:'plan',id:'u1',plan:'free'});assert.equal(acc.planOf('u1').name,'free');
 a.change({action:'plan',id:'u1',plan:'plus',days:1});assert.equal(acc.planOf('u1').name,'plus');
 t+=2*864e5;assert.equal(acc.planOf('u1').name,'max');
 a.change({action:'ban',id:'u1',reason:'spam'});assert.ok(make(d).a.banned('u1'));assert.ok(!a.banned(''));
 a.change({action:'unban',id:'u1'});assert.ok(!a.banned('u1'));
 assert.throws(()=>a.change({action:'ban',id:'boss'}),e=>e.code===400);
 assert.throws(()=>a.change({action:'plan',id:'u1',plan:'gold'}),e=>e.code===400)});

test('a damaged owner-data.json keeps accounts out rather than lifting bans',()=>{const d=dir();fs.writeFileSync(path.join(d,'owner-data.json'),'{');
 const{a}=make(d);assert.ok(a.banned('u1'));assert.ok(!a.banned(''));assert.throws(()=>a.change({action:'unban',id:'u1'}),e=>e.code===500)});

test('only sign-ups after the first look are reported, once each',async()=>{
 const users=[{id:'old',email:'old@x.nl',created_at:'2026-01-01',email_confirmed_at:'x'}];
 const{a,sent}=make(dir(),{env:{AUTH_SUPABASE_SECRET_KEY:'sb_secret_x'},fetchFn:async()=>({ok:true,json:async()=>({users})})});
 await a.watch();assert.equal(sent.length,0);
 users.push({id:'new',email:'new@x.nl',created_at:'2026-12-28',email_confirmed_at:'x'});
 await a.watch();await a.watch();a.joinedHere('new');assert.equal(sent.length,1);assert.match(sent[0].body,/new@x\.nl/)});

test('a payment is reported and counted for the affiliate',async()=>{
 const d=dir(),{a,sent}=make(d),TO='So11111111111111111111111111111111111111112',txs={},sigs=[];let t=1e12;
 a.saveCode({code:'ANNA',percent:10,affiliate:'Anna',commission:20});
 const b=billing(d,{wallets:{sol:TO},rate:async()=>100,now:()=>t,onPaid:p=>a.paid(p),chain:()=>({signatures:async()=>sigs,transaction:async s=>txs[s]})});
 const o=await b.order('u1','plus','monthly','sol','anna'),l=Math.round(Number(o.amount)*1e9);
 sigs.push({signature:'s1',blockTime:t/1000,err:null});txs.s1={meta:{err:null,preBalances:[0],postBalances:[l]},transaction:{message:{accountKeys:[TO]}}};
 assert.equal((await b.check('u1',o.order)).paid,true);assert.equal(sent[0].title,'New subscriber');
 a.payout({affiliate:'Anna',usd:1});
 const v=await a.view({planOf:()=>'plus',paidFor:id=>b.active(id),book:b.history(),sandboxes:()=>({count:1,live:0})});
 assert.equal(v.affiliates[0].owed,0.8);assert.equal(v.codes[0].uses,1);assert.equal(v.stats.revenue,8.99)});
