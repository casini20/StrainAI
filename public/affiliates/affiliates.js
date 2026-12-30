/* Shared by /affiliates and /affiliates/dashboard. The publishable key is meant to be public. */
const sb=window.supabase&&window.supabase.createClient('https://sltdnajzbzlrlxsmhbkc.supabase.co','sb_publishable_n6H79IlDiyYiRajtQsbafA_T7kRDYGM');
const $=i=>document.getElementById(i),esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=v=>'$'+(+v||0).toFixed(2),day=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const signedIn=async()=>sb?(await sb.auth.getSession()).data.session:null;
async function api(body){const s=await signedIn();if(!s)throw Object.assign(new Error('Sign in first.'),{status:401});
 const r=await fetch('/affiliate-api',{method:body?'POST':'GET',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+s.access_token,'ngrok-skip-browser-warning':'1',...(body?{'content-type':'application/json'}:{})},body:body&&JSON.stringify(body)});
 const j=await r.json().catch(()=>null);
 if(!r.ok||!j)throw Object.assign(new Error(r.status===404?'The affiliate program is not open yet. Try again later.':j&&j.error||'We cannot connect right now. Try again in a moment.'),{status:r.status});return j}
