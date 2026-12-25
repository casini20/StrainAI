'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),M=require('../market.js'),{b58}=require('../wallet.js');
const addr=()=>b58(crypto.randomBytes(32)),SIG=b58(crypto.randomBytes(64)),dir=()=>fs.mkdtempSync(path.join(os.tmpdir(),'shop-'));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const chainTx=(o,buyer,seller,fee,a)=>({meta:{err:null,preBalances:[1e10,0,0,1,0],postBalances:[1e10-a.seller-a.fee,a.seller,a.fee,1,0]},transaction:{message:{accountKeys:[buyer,seller,fee,'11111111111111111111111111111111',o]}}});
/* the accounts named in the unsigned transaction: 1 signature slot, a 4 byte start, then the addresses */
const keysOf=b64=>{const t=Buffer.from(b64,'base64'),n=t[68],out=[];for(let i=0;i<n;i++)out.push(b58(t.subarray(69+i*32,101+i*32)));return out};

test('a paid preset is locked until the chain shows both payments, and the platform gets 10%',async()=>{
 const fee=addr(),seller=addr(),buyer=addr(),shop=M.market(dir(),{feeWallet:fee});
 const id=shop.add('ann',{name:'n',note:'',rules:{tp:50},price:2,payout:seller},same);
 assert.equal(shop.view('bob')[0].locked,true);assert.equal(shop.view('ann')[0].locked,false);
 const o=await shop.order('bob',id,buyer,async()=>addr()),keys=keysOf(o.transaction);
 assert.deepEqual(keys.slice(0,3),[buyer,seller,fee]);const ref=keys[4],amounts={seller:1.8e9,fee:2e8};
 assert.deepEqual(M.split(2e9),amounts);
 assert.deepEqual(await shop.confirm('bob',o.order,SIG,async()=>null),{ok:false,pending:true});
 for(const bad of[chainTx(addr(),buyer,seller,fee,amounts),chainTx(ref,buyer,seller,fee,{seller:1.8e9,fee:0}),chainTx(ref,addr(),seller,fee,amounts)])
  await assert.rejects(shop.confirm('bob',o.order,SIG,async()=>bad),e=>e.code===402);
 await assert.rejects(shop.confirm('eve',o.order,SIG,async()=>chainTx(ref,buyer,seller,fee,amounts)),e=>e.code===404);
 assert.deepEqual(await shop.confirm('bob',o.order,SIG,async()=>chainTx(ref,buyer,seller,fee,amounts)),{ok:true});
 assert.equal(shop.view('bob')[0].locked,false);assert.equal(shop.view('ann')[0].earned,1.8e9);
 await assert.rejects(shop.order('bob',id,buyer,async()=>addr()),e=>e.code===409);
 shop.remove('ann',id);assert.equal(shop.view('bob').length,1);assert.equal(shop.view('eve').length,0)});

test('nothing can be sold without a fee wallet, a payout address or a sensible price',()=>{
 const off=M.market(dir(),{});assert.throws(()=>off.add('a',{name:'n',rules:{},price:1,payout:addr()},same),e=>e.code===403);
 assert.ok(off.add('a',{name:'n',rules:{x:1}},same));
 const on=M.market(dir(),{feeWallet:addr()});
 for(const[price,payout]of[[0.001,addr()],[500,addr()],[1,'nope']])assert.throws(()=>on.add('a',{name:'n',rules:{},price,payout},same),e=>e.code===400)});

test('a creator name belongs to one person and cannot pose as the platform',()=>{
 const shop=M.market(dir(),{});shop.add('a',{name:'one',by:'Night Owl',rules:{x:1}},same);
 assert.throws(()=>shop.add('b',{name:'two',by:'night_owl',rules:{x:2}},same),e=>e.code===409);
 assert.throws(()=>shop.add('b',{name:'two',by:'Strain AI',rules:{x:2}},same),e=>e.code===400);
 shop.add('a',{name:'two',by:'Owl 2',rules:{x:3}},same);assert.deepEqual(shop.view('b').map(s=>s.by),['Owl 2','Owl 2'])});
