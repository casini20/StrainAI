'use strict';
const test=require('node:test'),assert=require('node:assert');
const T=require('../trader.js');
const ask=async env=>{let url;const c=T.settings({JUPITER_API_KEY:'k',JUPITER_MIN_MS:'0',...env});
 await T.services(c,async u=>{url=new URL(u);return{ok:true,status:200,json:async()=>({})}}).order({amount:'1'});return url.searchParams};

test('the fee is asked for on real orders only, and only when an account is set',async()=>{
 const q=await ask({TRADER_MODE:'real',FEE_REFERRAL_ACCOUNT:'ref'});
 assert.equal(q.get('referralAccount'),'ref');assert.equal(q.get('referralFee'),'50');
 assert.equal((await ask({TRADER_MODE:'practice',FEE_REFERRAL_ACCOUNT:'ref'})).get('referralFee'),null);
 assert.equal((await ask({TRADER_MODE:'real'})).get('referralFee'),null)});
