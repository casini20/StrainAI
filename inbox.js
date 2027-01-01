/* The inbox: the important things that happened to an account (money in and out, affiliate news, plan changes).
   Buys, sells and skips of a sandbox are not in here.
   trader-inbox.json  the messages per account ('' is the owner) and how far each bot wallet has been looked through.
   Deposits are read from Solana: SOL that reached a bot wallet in a transaction the wallet did not sign. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const KEEP=100,DUST=1e6,GIVE_UP=600000;
const cut=(t,max)=>String(t==null?'':t).replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,max);
const sol=lamports=>Number((lamports/1e9).toFixed(4))+' SOL';

function create(dir,{chain,now=Date.now}={}){
 const FILE=path.join(dir,'trader-inbox.json');
 let d={since:now(),users:{},wallets:{}},broken=false;
 try{d={...d,...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('trader-inbox.json is damaged; nothing is written to it until it is repaired or removed.')}}
 const save=()=>{if(broken)return;try{fs.writeFileSync(FILE+'.tmp',JSON.stringify(d));fs.renameSync(FILE+'.tmp',FILE)}catch(e){console.error('inbox: could not save:',e.message)}};
 save();
 const of=user=>Object.prototype.hasOwnProperty.call(d.users,user)?d.users[user]:[];
 /* m: {title, text, url, key}. A message with a key the account already has is not added again. Never throws: telling
    somebody must not get in the way of the thing that happened. */
 function add(user,m){try{
   const list=of(user),at=m.at||now();if(m.key&&list.some(x=>x.key===m.key))return;
   if(list.length>=KEEP&&at<list[list.length-1].at)return; /* too old to be kept */
   list.unshift({id:crypto.randomBytes(6).toString('hex'),at,title:cut(m.title,80),text:cut(m.text,240),url:/^\/[a-z][a-z/#-]*$/.test(m.url||'')?m.url:'',read:false,...(m.key?{key:String(m.key)}:{})});
   list.sort((a,b)=>b.at-a.at);list.length=Math.min(list.length,KEEP);d.users[user]=list;save()}
  catch(e){console.error('inbox:',e.message)}}
 const view=user=>{const list=of(user);return{unread:list.filter(x=>!x.read).length,items:list.map(({key,...x})=>x)}};
 /* everything up to the newest message the reader has been shown */
 function read(user,upTo){let changed=false;for(const x of of(user))if(!x.read&&x.at<=Number(upTo)){x.read=true;changed=true}if(changed)save();return view(user)}

 /* ---- deposits ---- */
 const busy=new Set(),looked=new Map();let complained=0;
 /* every: at most once in this many ms per wallet */
 async function scan(user,address,every=0){
  if(broken||!address||busy.has(address)||now()-(looked.get(address)||0)<every)return;busy.add(address);looked.set(address,now());
  let moved=false;
  try{const api=chain(),list=await api.signatures(address),last=d.wallets[address],fresh=[];
   for(const s of list){if(s.signature===last)break;fresh.push(s)}
   for(const s of fresh.reverse()){
    const at=s.blockTime?s.blockTime*1000:now();
    if(!s.err&&at>=d.since){const tx=await api.transaction(s.signature);
     if(tx&&tx.meta){
      const i=tx.transaction.message.accountKeys.indexOf(address),signed=i>=0&&i<tx.transaction.message.header.numRequiredSignatures;
      const got=i<0||tx.meta.err?0:tx.meta.postBalances[i]-tx.meta.preBalances[i];
      if(!signed&&got>=DUST)add(user,{title:'Deposit received',text:`${sol(got)} arrived in your bot wallet.`,key:'dep-'+s.signature,at})}
     else if(now()-at<GIVE_UP)break; /* not readable yet: next time */}
    d.wallets[address]=s.signature;moved=true}}
  catch(e){if(now()-complained>60000){complained=now();console.error('inbox: deposits:',e.message)}}
  finally{if(moved)save();busy.delete(address)}}

 return{add,view,read,scan}}
module.exports={create,sol};
