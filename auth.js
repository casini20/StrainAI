/* Accounts: checks a Supabase sign-in (access token) by asking Supabase who it belongs to. Used by runner.js.
   The key below is the publishable one, the same as on /login; it is meant to be public. */
'use strict';
const crypto=require('crypto');
function create(env=process.env,fetchFn=fetch){
 const url=(env.AUTH_SUPABASE_URL||'https://sltdnajzbzlrlxsmhbkc.supabase.co').replace(/\/+$/,''),key=env.AUTH_SUPABASE_KEY||'sb_publishable_n6H79IlDiyYiRajtQsbafA_T7kRDYGM';
 const cache=new Map(),names=new Map(),emails=new Map();
 async function ask(token){
  let r;try{r=await fetchFn(url+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)})}
  catch(e){throw{code:503,msg:'Sign-in cannot be checked right now.'}}
  if(r.status===401||r.status===403)return null;
  if(!r.ok)throw{code:503,msg:'Sign-in cannot be checked right now.'};
  const u=await r.json().catch(()=>null);
  const id=u&&typeof u.id==='string'&&!u.is_anonymous&&(u.email_confirmed_at||u.confirmed_at)?u.id:null;
  if(id){emails.set(id,typeof u.email==='string'?u.email:'');const m=u.user_metadata||{},n=m.display_name||m.full_name||m.name;names.set(id,typeof n==='string'?n:'')}
  return id}
 /* the account id of this token, or null. An answer is reused for a minute. */
 async function user(token){
  if(!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)||token.length>4096)return null;
  const h=crypto.createHash('sha256').update(token).digest('base64'),hit=cache.get(h);
  if(hit&&Date.now()<hit.until)return hit.id;
  const id=await ask(token);
  cache.set(h,{id,until:Date.now()+(id?60000:10000)});
  if(cache.size>2000)for(const k of cache.keys()){cache.delete(k);if(cache.size<=1500)break}
  return id}
 /* the display name of an account that signed in, '' when it has none. Never the email address. */
 user.nameOf=id=>names.get(id)||'';
 /* the emailed 6-digit code that confirms a withdrawal. Supabase makes, mails and checks it (the "Magic Link" email
    template must show {{ .Token }}). The address is only used to send to and is never sent to the browser in full. */
 user.emailOf=id=>emails.get(id)||'';
 const post=async(p,body)=>{try{return await fetchFn(url+p,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})}
  catch(e){throw{code:503,msg:'The email code service cannot be reached right now.'}}};
 user.sendCode=async email=>{const r=await post('/auth/v1/otp',{email,create_user:false});
  if(r.status===429)throw{code:429,msg:'Too many emails were sent. Wait a few minutes and try again.'};
  if(!r.ok){console.error('withdrawal code email:',r.status,await r.text().catch(()=>''));throw{code:502,msg:'The code could not be emailed. Try again in a minute.'}}};
 user.checkCode=async(email,token)=>{const r=await post('/auth/v1/verify',{type:'email',email,token});
  if(!r.ok){if(r.status>=500||r.status===429)throw{code:503,msg:'The code cannot be checked right now. Try again in a minute.'};return null}
  const j=await r.json().catch(()=>null);return j&&j.user&&j.user.id||null};
 return user}
module.exports={create};
