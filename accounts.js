/* Accounts of other users: their plan (set by hand) and their Privy wallet. Used by runner.js.
   plans.json     you edit it: {"<User UID>":"plus","<User UID>":"max"}. Anyone not in it is on free. Read again when it changes.
   accounts.json  written by the server: which Privy wallet belongs to which account. Back it up, never edit it. */
'use strict';
const fs=require('fs'),path=require('path');
const PLANS={free:{max:1,practice:false},plus:{max:2,practice:true},max:{max:5,practice:true}};
function create(dir){
 const PF=path.join(dir,'plans.json'),AF=path.join(dir,'accounts.json');
 let plans={},seen=-1;
 function planOf(id){
  try{const m=fs.statSync(PF).mtimeMs;if(m!==seen){seen=m;plans=JSON.parse(fs.readFileSync(PF,'utf8'))||{}}}
  catch(e){if(e.code==='ENOENT'){plans={};seen=-1}else console.error('plans.json is not valid, keeping the last good plans:',e.message)}
  const n=Object.prototype.hasOwnProperty.call(plans,id)?plans[id]:'free',name=Object.prototype.hasOwnProperty.call(PLANS,n)?n:'free';
  return{name,...PLANS[name]}}
 /* a damaged file stops new wallets: writing over it would lose who owns which wallet */
 let wallets={},broken=false;
 try{wallets=JSON.parse(fs.readFileSync(AF,'utf8'))}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('accounts.json is damaged; restore it. No wallets are made until then.')}}
 const making=new Map();
 const walletOf=id=>Object.prototype.hasOwnProperty.call(wallets,id)?wallets[id]:null;
 /* the account's wallet, made the first time. make() asks Privy for a new one. */
 function wallet(id,make){const have=walletOf(id);if(have)return Promise.resolve(have);
  if(broken)return Promise.reject(new Error('Wallets are unavailable, the server owner has to restore accounts.json'));
  if(!making.has(id))making.set(id,(async()=>{const w=await make();if(!w||!w.id||!w.address)throw new Error('Privy did not return a wallet');
    wallets[id]={walletId:w.id,address:w.address};fs.writeFileSync(AF+'.tmp',JSON.stringify(wallets,null,1));fs.renameSync(AF+'.tmp',AF);return wallets[id]})().finally(()=>making.delete(id)));
  return making.get(id)}
 return{planOf,walletOf,wallet}}
module.exports={create,PLANS};
