'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');
const T=require('../trader.js');
const res=(status,body)=>({ok:status<300,status,json:async()=>body});

test('a 429 from the Solana RPC is waited out and tried again',async()=>{
 const at=[];const api=T.services({rpc:'https://one.invalid',wallet:'w'},async()=>{at.push(Date.now());return at.length<2?res(429,{}):res(200,{result:{value:5}})});
 assert.equal(await api.balance(),5);assert.equal(at.length,2);assert.ok(at[1]-at[0]>=900)});

test('an empty real wallet is not asked for its balance on every round',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'empty-'));let asked=0,t=Date.parse('2026-01-01T12:00:00Z');
 const c=T.settings({TRADER_MODE:'real',JUPITER_API_KEY:'k',WALLET_ADDRESS:'w',PRIVY_WALLET_ID:'i',PRIVY_APP_ID:'a',PRIVY_APP_SECRET:'b'});
 const trader=T.createTrader({c,api:{balance:async()=>{asked++;return 0}},feeds:async()=>({status:500,body:{}}),dir,now:()=>t,log:()=>{}});
 for(let i=0;i<20;i++){await trader.scan();t+=500}
 assert.equal(asked,1);
 t+=30000;await trader.scan();assert.equal(asked,2);
 fs.rmSync(dir,{recursive:true,force:true})});
