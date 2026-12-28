/* Accounts of other users: their plan (set by hand) and their Privy wallet. Used by runner.js.
   Plans live in Supabase (supabase/setup.sql). Without AUTH_SUPABASE_SECRET_KEY:
   plans.json     you edit it: {"<User UID>":"plus","<User UID>":"max"}. Anyone not in it is on free. Read again when it changes.
   accounts.json  written by the server: which Privy wallet belongs to which account. Back it up, never edit it. */
'use strict';
const fs=require('fs'),path=require('path');
const PLANS={free:{max:1,live:1,practice:false,real:true},plus:{max:2,live:1,practice:true,real:true},max:{max:5,live:5,practice:true,real:true}};
/* Plans from Supabase (supabase/setup.sql), with AUTH_SUPABASE_SECRET_KEY in .env. Read every 30 seconds; when a read
   fails the last good answer stays. */
function fromSupabase(env,fetchFn){
 /* the project people sign in with. SUPABASE_URL and SUPABASE_KEY are not used here: they may be another project (trades, store.js) */
 const url=(env.AUTH_SUPABASE_URL||'https://sltdnajzbzlrlxsmhbkc.supabase.co').trim().replace(/\/+$/,''),key=(env.AUTH_SUPABASE_SECRET_KEY||'').trim();if(!key)return null;
 const head={apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})};
 /* Supabase answers at most 1000 rows at a time */
 async function all(query){const out=[];for(;;){const r=await fetchFn(`${url}/rest/v1/${query}&limit=1000&offset=${out.length}`,{headers:head,signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw new Error(r.status===404?'tables not found, run supabase/setup.sql':'answered '+r.status);const rows=await r.json();out.push(...rows);if(rows.length<1000)return out}}
 return async()=>{const[plans,users]=await Promise.all([all('plans?select=*&order=name'),all('user_plans?select=user_id,plan&plan=neq.free&order=user_id')]);
  const P={};/* max_live is optional in the table: without it, only max may run all its sandboxes live */
  for(const p of plans){const max=Math.min(20,Math.max(1,p.max_sandboxes|0));P[p.name]={max,live:Math.min(max,p.max_live>0?p.max_live|0:p.name==='max'?max:1),practice:p.practice===true,real:p.real===true}}
  if(!P.free)throw new Error('the plans table has no "free" row');return{plans:P,users:new Map(users.map(u=>[u.user_id,u.plan]))}}}
/* paid(id): {plan} for an account with a running paid period, else null (billing.js) */
function create(dir,env=process.env,fetchFn=fetch,paid=()=>null,override=()=>null){
 const PF=path.join(dir,'plans.json'),AF=path.join(dir,'accounts.json');
 const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),read=fromSupabase(env,fetchFn);
 let plans={},seen=-1,remote=null,warned='';
 const refresh=async()=>{if(!read)return;try{remote=await read();warned=''}catch(e){if(e.message!==warned){warned=e.message;console.error('plans from Supabase:',e.message)}}};
 let first=refresh();if(read)setInterval(refresh,30000).unref();
 /* true once the plans are known; while they are not, it tries again */
 async function ready(){if(!read)return true;await first;if(!remote)await(first=refresh());return!!remote}
 /* a plan set on the owner page wins. Otherwise the plan set by hand, or the one paid for when that is bigger */
 function planOf(id){const fixed=override(id);if(fixed){const all=read&&remote?remote.plans:PLANS,name=has(all,fixed)?fixed:'free';return{name,...all[name]}}
  const own=setPlan(id),p=paid(id);if(!p)return own;
  const all=read&&remote?remote.plans:PLANS,bought=has(all,p.plan)?all[p.plan]:PLANS[p.plan];
  return bought&&bought.max>own.max?{name:p.plan,...bought}:own}
 function setPlan(id){
  if(read){const all=remote?remote.plans:PLANS,n=remote&&remote.users.get(id),name=n&&has(all,n)?n:'free';return{name,...all[name]}}
  try{const m=fs.statSync(PF).mtimeMs;if(m!==seen){seen=m;plans=JSON.parse(fs.readFileSync(PF,'utf8'))||{}}}
  catch(e){if(e.code==='ENOENT'){plans={};seen=-1}else console.error('plans.json is not valid, keeping the last good plans:',e.message)}
  const n=has(plans,id)?plans[id]:'free',name=has(PLANS,n)?n:'free';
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
 return{ready,refresh,planOf,walletOf,wallet}}
module.exports={create,PLANS};
