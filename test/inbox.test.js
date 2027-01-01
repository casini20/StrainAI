/* The inbox: who sees what, what counts as new, and which money on a bot wallet is a deposit. No network. */
'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');
const{create}=require('../inbox.js');
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'inbox-'));

test('messages belong to one account, a key is added once, and reading clears the count',()=>{
 let t=1000;const dir=tmp(),a=create(dir,{now:()=>t});
 a.add('anna',{title:'One',text:'first',key:'k'});a.add('anna',{title:'One',text:'again',key:'k'});t=2000;a.add('anna',{title:'Two',text:'<b>x</b>',url:'javascript:alert(1)'});
 assert.equal(a.view('anna').unread,2);assert.equal(a.view('bob').unread,0);assert.equal(a.view('__proto__').unread,0);
 assert.equal(a.view('anna').items[0].url,'');assert.ok(!a.view('anna').items[0].text.includes('<'));
 assert.equal(a.read('anna',1000).unread,1,'a message that came after what was shown stays new');
 assert.equal(a.read('anna',2000).unread,0);
 assert.equal(create(dir).view('anna').items.length,2,'kept over a restart')});

test('a deposit is SOL that arrived in a transaction the wallet did not sign',async()=>{
 const txs={};let list=[],missing='';
 const tx=(sig,keys,signers,delta,at=20,err=null)=>{const s={signature:sig,blockTime:at,err};list.unshift(s);
  txs[sig]={transaction:{message:{accountKeys:keys,header:{numRequiredSignatures:signers}}},meta:{err,preBalances:keys.map(()=>5e9),postBalances:keys.map(k=>k==='BOT'?5e9+delta:5e9)}}};
 const a=create(tmp(),{now:()=>10000,chain:()=>({signatures:async()=>list,transaction:async s=>s===missing?null:txs[s]})});
 tx('old',['ME','BOT'],1,1e9,5); /* before the inbox existed */
 tx('dep',['ME','BOT'],1,5e8);tx('sell',['BOT','POOL'],1,2e8);tx('dust',['X','BOT'],1,5000);tx('failed',['ME','BOT'],1,1e9,20,{e:1});
 await a.scan('u','BOT');await a.scan('u','BOT');
 assert.deepEqual(a.view('u').items.map(x=>x.text),['0.5 SOL arrived in your bot wallet.']);
 tx('later',['ME','BOT'],1,1e9,30);missing='later';await a.scan('u','BOT');assert.equal(a.view('u').items.length,1);
 missing='';await a.scan('u','BOT');assert.equal(a.view('u').items.length,2,'picked up once it can be read')});

test('a full inbox is not churned by an older message, and an unreadable old payment does not block later ones',async()=>{
 let t=1e7;const a=create(tmp(),{now:()=>t,chain:()=>({signatures:async()=>[
   {signature:'new',blockTime:(t-1000)/1000},{signature:'gone',blockTime:(t-700000)/1000}],
  transaction:async s=>s==='gone'?null:{transaction:{message:{accountKeys:['ME','BOT'],header:{numRequiredSignatures:1}}},meta:{preBalances:[0,0],postBalances:[0,2e9]}}})});
 t+=800000;await a.scan('u','BOT');assert.equal(a.view('u').items[0].text,'2 SOL arrived in your bot wallet.');
 for(let i=0;i<110;i++){t+=1;a.add('v',{title:'n'+i,text:'x'})}
 a.add('v',{title:'late',text:'x',at:1});const v=a.view('v');assert.equal(v.items.length,100);assert.equal(v.items[0].title,'n109');assert.ok(!v.items.some(x=>x.title==='late'))});
