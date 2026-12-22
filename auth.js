/* Accounts: checks a Supabase sign-in (access token) by asking Supabase who it belongs to. Used by runner.js.
   The key below is the publishable one, the same as on /login; it is meant to be public. */
'use strict';
const crypto=require('crypto');
function create(env=process.env,fetchFn=fetch){
 const url=(env.AUTH_SUPABASE_URL||'https://sltdnajzbzlrlxsmhbkc.supabase.co').replace(/\/+$/,''),key=env.AUTH_SUPABASE_KEY||'sb_publishable_n6H79IlDiyYiRajtQsbafA_T7kRDYGM';
 const cache=new Map();
 async function ask(token){
  let r;try{r=await fetchFn(url+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)})}
  catch(e){throw{code:503,msg:'Sign-in cannot be checked right now.'}}
  if(r.status===401||r.status===403)return null;
  if(!r.ok)throw{code:503,msg:'Sign-in cannot be checked right now.'};
  const u=await r.json().catch(()=>null);
  return u&&typeof u.id==='string'&&!u.is_anonymous&&(u.email_confirmed_at||u.confirmed_at)?u.id:null}
 /* the account id of this token, or null. An answer is reused for a minute. */
 return async function user(token){
  if(!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)||token.length>4096)return null;
  const h=crypto.createHash('sha256').update(token).digest('base64'),hit=cache.get(h);
  if(hit&&Date.now()<hit.until)return hit.id;
  const id=await ask(token);
  cache.set(h,{id,until:Date.now()+(id?60000:10000)});
  if(cache.size>2000)for(const k of cache.keys()){cache.delete(k);if(cache.size<=1500)break}
  return id}}
module.exports={create};
