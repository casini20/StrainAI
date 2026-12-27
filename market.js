/* Presets people list in the library: free, or for SOL. A buyer pays from their own wallet app with one transaction
   that sends the seller their share and the platform its fee at the same moment, so the server never holds money or keys.
   The server builds that transaction with a one-time reference address in it, and unlocks the preset only after the
   chain shows a successful transaction with that reference and both amounts. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{b58,unb58}=require('./wallet.js');
const FEE_PCT=10,MIN=1e7,MAX=1e11; /* 0.01 to 100 SOL, so the fee is always more than a new account needs to exist */
const address=s=>{const t=String(s||'').trim();if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t))return'';const k=unb58(t);return k&&k.length===32?t:''};
const fail=(code,msg)=>{throw{code,msg}};
/* split: what the seller and the platform get, in lamports */
const split=price=>{const fee=Math.round(price*FEE_PCT/100);return{seller:price-fee,fee}};
/* unsigned: two transfers from the buyer, with the reference attached to the first */
function payTx(from,seller,feeWallet,amounts,reference,blockhash){
 const keys=[from,seller];if(feeWallet!==seller)keys.push(feeWallet);const fi=keys.indexOf(feeWallet),sys=keys.length,ref=sys+1;
 const data=l=>{const d=Buffer.alloc(12);d.writeUInt32LE(2,0);d.writeBigUInt64LE(BigInt(l),4);return d};
 return Buffer.concat([Buffer.from([1]),Buffer.alloc(64),Buffer.from([1,0,2,sys+2]),...keys.map(unb58),Buffer.alloc(32),unb58(reference),unb58(blockhash),
  Buffer.from([2,sys,3,0,1,ref,12]),data(amounts.seller),Buffer.from([sys,2,0,fi,12]),data(amounts.fee)]).toString('base64')}
/* did this transaction (getTransaction, json) pay this order? */
function paid(tx,o){if(!tx||!tx.meta||tx.meta.err)return false;const keys=tx.transaction.message.accountKeys;
 if(!keys.includes(o.reference)||keys[0]!==o.from)return false;
 const want=new Map();for(const[a,l]of[[o.seller,o.amounts.seller],[o.feeWallet,o.amounts.fee]])want.set(a,(want.get(a)||0)+l);
 return[...want].every(([a,l])=>{const i=keys.indexOf(a);return i>=0&&tx.meta.postBalances[i]-tx.meta.preBalances[i]>=l})}

function market(dir,{feeWallet='',now=Date.now}={}){
 const LIST=path.join(dir,'trader-market.json'),SALES=path.join(dir,'trader-sales.json'),fee=address(feeWallet);
 const read=(f,empty)=>{try{return{...empty,...JSON.parse(fs.readFileSync(f,'utf8'))}}catch(e){if(e.code==='ENOENT')return empty;throw new Error(path.basename(f)+' is damaged. Repair it before anyone buys or lists a preset.')}};
 const write=(f,v)=>{try{fs.writeFileSync(f+'.tmp',JSON.stringify(v));fs.renameSync(f+'.tmp',f)}catch(e){fail(500,'Could not save: '+e.message)}};
 const all=()=>read(LIST,{list:[]}).list,book=()=>read(SALES,{orders:{},sales:[]});
 const bought=(user,id,b=book())=>b.sales.some(s=>s.listing===id&&s.user===user);
 /* what one person may see: a paid preset's rules only after buying it; a removed one only if they bought it */
 function view(user){const b=book();return all().map(s=>{const mine=s.user===user,owns=bought(user,s.id,b),price=s.price||0;
   if(s.removed&&!owns)return null;const n=b.sales.filter(x=>x.listing===s.id);
   return{id:s.id,name:s.name,by:s.by||'',note:s.note||'',at:s.at,rules:s.rules,price,mine,bought:owns,removed:!!s.removed,locked:price>0&&!mine&&!owns,sold:n.length,
    ...(mine&&price?{earned:n.reduce((a,x)=>a+x.price-x.fee,0)}:{})}}).filter(Boolean).reverse()}
 /* the name shown with a person's presets: theirs alone, and never one that looks like it comes from the platform */
 function add(user,{name,by='',note,rules,price=0,payout=''},same){const list=all(),own=list.filter(s=>s.user===user&&!s.removed);
  const flat=t=>String(t||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  if(by){if(flat(by).length<2)fail(400,'The creator name needs at least 2 letters.');if(/strain|admin|official|support/.test(flat(by)))fail(400,'That creator name is reserved.');
   if(list.some(s=>s.user!==user&&flat(s.by)===flat(by)))fail(409,'Someone else already uses that creator name.')}
  if(own.length>=5)fail(400,'You can list up to 5 presets. Remove one first.');
  if(list.some(s=>!s.removed&&same(s.rules,rules)))fail(409,'These exact rules are already in the library.');
  let l=0;if(price){if(!fee)fail(403,'Selling is not switched on yet. You can publish it for free.');l=Math.round(Number(price)*1e9);
   if(!(l>=MIN&&l<=MAX))fail(400,'The price must be from 0.01 to 100 SOL.');payout=address(payout);if(!payout)fail(400,'There is no wallet to receive the money.')}
  if(by)for(const x of list)if(x.user===user)x.by=by; /* one name for all of a person's presets */
  const s={id:'m'+crypto.randomBytes(5).toString('hex'),user,name,by,note,rules,price:l,payout:l?payout:'',at:now()};list.push(s);write(LIST,{list});return s.id}
 function remove(user,id){const list=all(),s=list.find(x=>x.id===id&&x.user===user&&!x.removed);if(!s)fail(404,'Not found.');s.removed=true;write(LIST,{list})}
 /* the owner of the platform takes down anyone's listing; people who bought it keep it */
 function takeDown(id){const list=all(),s=list.find(x=>x.id===id&&!x.removed);if(!s)fail(404,'Not found.');s.removed=true;write(LIST,{list})}
 /* step 1 of buying: the transaction to sign */
 async function order(user,id,from,blockhash){const s=all().find(x=>x.id===id&&!x.removed);
  if(!s||!s.price)fail(404,'That preset is not for sale.');if(!fee)fail(403,'Buying is not switched on.');
  if(s.user===user)fail(400,'This is your own preset.');if(bought(user,id))fail(409,'You already own this preset.');
  from=address(from);if(!from)fail(400,'That is not a Solana address.');if(from===s.payout||from===fee)fail(400,'Pay from a different wallet.');
  const o={listing:id,user,from,seller:s.payout,feeWallet:fee,price:s.price,amounts:split(s.price),reference:b58(crypto.randomBytes(32)),at:now()},key=crypto.randomBytes(8).toString('hex');
  const hash=await blockhash(),b=book(),old=now()-7*864e5;
  for(const[k,x]of Object.entries(b.orders))if(x.at<old)delete b.orders[k];
  if(Object.values(b.orders).filter(x=>x.user===user).length>=20)fail(429,'Too many unfinished purchases. Try again later.');
  b.orders[key]=o;write(SALES,b);
  return{order:key,price:o.price/1e9,transaction:payTx(from,o.seller,fee,o.amounts,o.reference,hash)}}
 /* step 2: unlock after the chain shows the payment. getTx returns null while it is not visible yet. */
 async function confirm(user,key,signature,getTx){let b=book();const o=b.orders[key];
  if(!o){if(b.sales.some(s=>s.order===key&&s.user===user))return{ok:true};fail(404,'That purchase is not known.')}
  if(o.user!==user)fail(404,'That purchase is not known.');
  if(!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(String(signature||'')))fail(400,'That is not a transaction signature.');
  const tx=await getTx(signature);if(!tx)return{ok:false,pending:true};
  if(!paid(tx,o))fail(402,'That transaction did not pay for this preset.');
  b=book();if(!b.orders[key])return{ok:true};
  b.sales.push({order:key,listing:o.listing,user,signature,price:o.price,fee:o.amounts.fee,at:now()});delete b.orders[key];write(SALES,b);return{ok:true}}
 return{enabled:!!fee,view,add,remove,takeDown,order,confirm}}
module.exports={market,payTx,paid,split,FEE_PCT}
