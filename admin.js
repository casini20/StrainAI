/* The owner's dashboard (/owner): members, bans, plans, discount codes, payments, affiliates and announcements.
   Only the account in OWNER_USER_ID may call it (runner.js checks that before anything here runs).
   owner-data.json  bans, plans you set here, notes, payouts and the activity log. Back it up.
   With AUTH_SUPABASE_SECRET_KEY in .env the member list comes from Supabase (with email addresses); without it,
   only accounts this server has seen are listed, by their id. */
'use strict';
const fs=require('fs'),path=require('path');
const fail=(code,msg)=>{throw{code,msg}};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const ID=/^[\w-]{1,64}$/,CODE=/^[A-Z0-9_-]{3,30}$/,DAY=864e5;
const PLAN_NAMES=['free','plus','max'];
const text=(t,max)=>String(t==null?'':t).replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max);
const cents=v=>Math.round(v*100)/100;

/* push: push.js. env/fetchFn: for Supabase. ownerId: never listed or banned. known(): account ids this server has. */
function create(dir,{push,env=process.env,fetchFn=fetch,ownerId='',known=()=>[],onAlert=()=>{},now=Date.now}={}){
 const FILE=path.join(dir,'owner-data.json'),CODES=path.join(dir,'codes.json');
 let d={members:{},seen:{},seeded:false,payouts:[],log:[],events:[]},broken=false;
 try{d={...d,...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('owner-data.json is damaged; restore it. Owner changes are off until then, and nobody is let in who might be banned.')}}
 const writeJson=(file,v)=>{fs.writeFileSync(file+'.tmp',JSON.stringify(v,null,1));fs.renameSync(file+'.tmp',file)};
 const save=()=>{if(!broken)writeJson(FILE,d)};
 const log=t=>{d.log.unshift({at:now(),text:t});d.log.length=Math.min(d.log.length,300)};
 /* a notification to the owner's devices, also kept in the list on the owner page */
 function alert(title,body,tag){onAlert(title,body);d.events.unshift({at:now(),title,body});d.events.length=Math.min(d.events.length,100);save();
  if(push)push.notify({title,body,tag,real:true,url:'/owner'},'')}

 /* ---- what runner.js and accounts.js ask ---- */
 const record=id=>own(d.members,id)?d.members[id]:null;
 /* a damaged file must not quietly lift every ban */
 const banned=id=>!!id&&(broken||!!(record(id)||{}).banned);
 function planSet(id){const m=record(id);return m&&m.plan&&!(m.until&&m.until<=now())?m.plan:null}

 /* ---- Supabase ---- */
 const url=(env.AUTH_SUPABASE_URL||'https://sltdnajzbzlrlxsmhbkc.supabase.co').trim().replace(/\/+$/,''),key=(env.AUTH_SUPABASE_SECRET_KEY||'').trim();
 let cache={at:0,list:null},listError='';
 async function users(fresh){if(!key)return null;
  if(!fresh&&cache.list&&now()-cache.at<60000)return cache.list;
  try{const out=[];for(let page=1;page<=100;page++){
     const r=await fetchFn(`${url}/auth/v1/admin/users?page=${page}&per_page=200`,{headers:{apikey:key,Authorization:'Bearer '+key},signal:AbortSignal.timeout(10000)});
     if(!r.ok)throw new Error('Supabase answered '+r.status);const rows=(await r.json()).users||[];
     for(const u of rows)if(!u.is_anonymous)out.push({id:u.id,email:u.email||'',name:text((u.user_metadata||{}).display_name||(u.user_metadata||{}).full_name,40),joined:Date.parse(u.created_at)||0,lastSeen:Date.parse(u.last_sign_in_at)||0,confirmed:!!(u.email_confirmed_at||u.confirmed_at)});
     if(rows.length<200)break}
    cache={at:now(),list:out};listError=''}
  catch(e){if(e.message!==listError)console.error('member list:',e.message);listError=e.message}
  return cache.list}

 /* ---- new members ---- */
 function joined(id,email){if(!id||id===ownerId||own(d.seen,id))return;d.seen[id]=now();alert('New member',email||'Account '+id.slice(0,8),'member-'+id)}
 /* a first sandbox was made. With the Supabase key, watch() reports the sign-up instead, with its email address. */
 const joinedHere=id=>{if(!key)joined(id)};
 /* finds sign-ups who have not opened the dashboard yet. The first look only notes who is already there. */
 async function watch(){const list=await users(true);if(!list||broken)return;
  if(!d.seeded){for(const u of list)if(u.confirmed)d.seen[u.id]=d.seen[u.id]||u.joined||now();d.seeded=true;save();return}
  for(const u of list)if(u.confirmed)joined(u.id,u.email)}

 /* ---- payments (from billing.js) ---- */
 function paid(p){alert(p.renewal?'Subscription renewed':'New subscriber',`${p.plan==='max'?'Max':'Plus'} ${p.bill} · $${p.usd!=null?p.usd.toFixed(2):'?'} · ${p.method}${p.code?' · code '+p.code:''}`,'paid-'+p.ref)}

 /* ---- discount codes ---- */
 function readCodes(){try{return JSON.parse(fs.readFileSync(CODES,'utf8'))||{}}catch(e){if(e.code==='ENOENT')return{};fail(500,'codes.json is not valid. Repair it on the server first, so no codes get lost.')}}
 function saveCode(b){const code=text(b.code,30).toUpperCase();if(!CODE.test(code))fail(400,'A code is 3 to 30 letters, numbers, - or _.');
  const all=readCodes(),old=Object.keys(all).find(k=>k.trim().toUpperCase()===code);
  if(b.create&&old)fail(409,'That code already exists.');
  const percent=Number(b.percent),commission=Number(b.commission||0),maxUses=Math.floor(Number(b.maxUses||0)),affiliate=text(b.affiliate,40),expires=Number(b.expires||0);
  if(!(percent>=0&&percent<=90))fail(400,'The discount is 0 to 90 percent.');
  if(!(commission>=0&&commission<=100))fail(400,'The commission is 0 to 100 percent.');
  if(!(maxUses>=0))fail(400,'Maximum uses cannot be negative.');
  if(!(expires>=0))fail(400,'That end date is not valid.');
  /* a code of the affiliate program stays tied to its account */
  const owner=old&&all[old].affiliateId;
  if(old)delete all[old];
  all[code]={percent,...(affiliate?{affiliate,commission}:{}),...(owner?{affiliateId:owner}:{}),...(maxUses?{maxUses}:{}),...(expires?{expires}:{}),...(b.off?{off:true}:{})};
  writeJson(CODES,all);log(`${old?'Changed':'Added'} code ${code} (${percent}% off${b.off?', switched off':''})`);save()}
 function deleteCode(b){const all=readCodes(),code=text(b.code,30).toUpperCase(),old=Object.keys(all).find(k=>k.trim().toUpperCase()===code);if(!old)fail(404,'That code does not exist.');
  delete all[old];writeJson(CODES,all);log('Deleted code '+code);save()}

 /* the affiliate program's codes (affiliates.js). create: the code must be new. Limits you set on it stay. */
 function putCode(code,entry,create){const all=readCodes(),old=Object.keys(all).find(k=>k.trim().toUpperCase()===code);
  if(create&&old)fail(409,`The code ${code} already exists. Give them another one.`);
  if(!create&&old&&all[old].affiliateId!==entry.affiliateId)fail(409,`The code ${code} now belongs to something else.`);
  const keep=old?all[old]:{};if(old)delete all[old];
  all[code]={...(keep.maxUses?{maxUses:keep.maxUses}:{}),...(keep.expires?{expires:keep.expires}:{}),...(keep.off?{off:true}:{}),...entry};
  if(!all[code].off)delete all[code].off;writeJson(CODES,all)}

 /* ---- members ---- */
 function change(b){if(broken)fail(500,'owner-data.json is damaged. Restore it first.');
  const id=String(b.id||'');if(!ID.test(id)||id===ownerId)fail(400,'That member cannot be changed.');
  const m={...(record(id)||{})},who=text(b.label,80)||id.slice(0,8);
  if(b.action==='ban'){m.banned=true;m.reason=text(b.reason,200);log(`Banned ${who}${m.reason?': '+m.reason:''}`)}
  else if(b.action==='unban'){delete m.banned;delete m.reason;log('Unbanned '+who)}
  else if(b.action==='note'){m.note=text(b.note,500);if(!m.note)delete m.note;log('Edited the note on '+who)}
  else if(b.action==='plan'){
   if(b.plan==='auto'){delete m.plan;delete m.until;log(`${who}: plan follows their payments again`)}
   else{if(!PLAN_NAMES.includes(b.plan))fail(400,'Choose a plan.');const days=Math.floor(Number(b.days||0));if(!(days>=0&&days<=3650))fail(400,'Days: 0 to 3650.');
    m.plan=b.plan;if(days)m.until=now()+days*DAY;else delete m.until;log(`${who}: plan set to ${b.plan}${days?' for '+days+' days':''}`)}}
  else fail(400,'Unknown action.');
  if(Object.keys(m).length)d.members[id]=m;else delete d.members[id];save()}

 /* one commission payout that you made yourself (nothing is sent from here) */
 function payout(b){const affiliate=text(b.affiliate,40),usd=cents(Number(b.usd));if(!affiliate||!(usd>0&&usd<1e7))fail(400,'Enter an amount.');
  d.payouts.push({affiliate,usd,at:now()});log(`Noted a $${usd.toFixed(2)} payout to ${affiliate}`);save()}

 /* ---- everything the page shows ---- planOf(id) → plan name; paidFor(id) → billing.active; book → billing.history() */
 async function view({planOf,paidFor,book,sandboxes}){
  const list=await users(false),byId=new Map((list||[]).map(u=>[u.id,u]));
  for(const id of [...known(),...Object.keys(d.members)])if(id&&!byId.has(id))byId.set(id,{id,email:'',name:'',joined:d.seen[id]||0,lastSeen:0,confirmed:true});
  byId.delete(ownerId);
  const members=[...byId.values()].map(u=>{const m=record(u.id)||{},p=paidFor(u.id),s=sandboxes(u.id);
   return{...u,plan:planOf(u.id),setPlan:planSet(u.id)||'',setUntil:planSet(u.id)&&m.until||0,paidUntil:p?p.until:0,paidPlan:p?p.plan:'',banned:!!m.banned,reason:m.reason||'',note:m.note||'',sandboxes:s.count,live:s.live}}).sort((a,b)=>b.joined-a.joined);
  const email=id=>(byId.get(id)||{}).email||'Account '+String(id).slice(0,8);
  const payments=book.map(p=>({...p,email:email(p.user)})).sort((a,b)=>b.at-a.at);
  let codes={},codesError='';try{codes=readCodes()}catch(e){codesError=e.msg}
  const codeRows=Object.entries(codes).map(([k,v])=>{const code=k.trim().toUpperCase(),used=payments.filter(p=>p.code===code);
   return{code,percent:Number(v.percent)||0,affiliate:v.affiliate||'',commission:Number(v.commission)||0,maxUses:Number(v.maxUses)||0,expires:Number(v.expires)||0,off:!!v.off,uses:used.length,revenue:cents(used.reduce((a,p)=>a+(p.usd||0),0))}});
  const aff={};const of=n=>aff[n]=aff[n]||{affiliate:n,sales:0,revenue:0,earned:0,paid:0};
  for(const p of payments)if(p.affiliate){const a=of(p.affiliate);a.sales++;a.revenue+=p.usd||0;a.earned+=p.commissionUsd||0}
  for(const p of d.payouts)of(p.affiliate).paid+=p.usd;
  const affiliates=Object.values(aff).map(a=>({...a,revenue:cents(a.revenue),earned:cents(a.earned),paid:cents(a.paid),owed:cents(a.earned-a.paid)}));
  const since=days=>now()-days*DAY,sum=l=>cents(l.reduce((a,p)=>a+(p.usd||0),0));
  const stats={members:members.length,new7:members.filter(m=>m.joined>since(7)).length,paying:members.filter(m=>m.paidUntil>now()).length,banned:members.filter(m=>m.banned).length,
   revenue30:sum(payments.filter(p=>p.at>since(30))),revenue:sum(payments),endingSoon:members.filter(m=>m.paidUntil>now()&&m.paidUntil<now()+7*DAY).length};
  return{stats,members,payments:payments.slice(0,500),codes:codeRows,codesError,affiliates,log:d.log,events:d.events,
   source:!key?'none':listError?'error':'supabase',sourceError:listError,devices:push?push.count(''):0,reach:push?push.users().length:0,broken}}

 return{banned,planSet,alert,putCode,joined,joinedHere,watch,paid,saveCode,deleteCode,change,payout,view,log:t=>{log(t);save()}}}
module.exports={create};
