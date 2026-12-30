/* Paying for Plus and Max with crypto. The buyer sends an exact amount to one of the platform's addresses from any
   wallet or exchange; the amount is different for every order, which is how a payment is recognised. The server only
   reads public chain data: it never holds a key for a receiving address. A plan is on until the paid period ends.
   trader-billing.json  open orders and payments. Back it up: it says who has paid for what, and which code they used.
   codes.json           discount and affiliate codes, written by the owner:
                        {"WELCOME10":{"percent":10},"ANNA":{"percent":10,"affiliate":"Anna","commission":20,"maxUses":100}}
                        percent: off the price (0 to 90). commission: percent of what was paid that the affiliate earns. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{unb58}=require('./wallet.js');
const PRICES={plus:{monthly:9.99,yearly:101.88},max:{monthly:14.99,yearly:152.88}},DAYS={monthly:30,yearly:365};
/* how many months or years can be bought at once with crypto */
const COUNTS={monthly:[1,2,3,6],yearly:[1,2,3]};
/* percent off the monthly price for buying 1, 2 or 3 years */
const YEAR_OFF={1:15,2:20,3:25};
/* what a length costs before any code. Years: the lower monthly price, in whole cents, times the months */
const priceFor=(plan,bill,n)=>(bill==='yearly'?Math.round(Math.round(PRICES[plan].monthly*100)*(100-YEAR_OFF[n])/100)*12*n:Math.round(PRICES[plan].monthly*100)*n)/100;
const QUOTE_MS=30*60e3,KEEP_MS=3*864e5,DAY=864e5;
/* wallet: which configured address takes it. dec: decimals of one unit we count in. late: how long after the price
   expired a payment made in time may still show up (a bitcoin block can take hours). */
const COINS={
 sol:{name:'SOL',network:'Solana',wallet:'sol',dec:9,late:15*60e3},
 usdc:{name:'USDC',network:'Solana',wallet:'sol',dec:6,mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',late:15*60e3,stable:true},
 usdt:{name:'USDT',network:'Solana',wallet:'sol',dec:6,mint:'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',late:15*60e3,stable:true},
 btc:{name:'BTC',network:'Bitcoin',wallet:'btc',dec:8,late:6*3600e3},
 eth:{name:'ETH',network:'Ethereum',wallet:'eth',dec:8,late:3600e3}};
/* PayPal subscription plans, made in the PayPal dashboard. They renew by themselves until the buyer cancels. */
const PAYPAL_PLANS={'P-8E381628KY490205GNMYY6OI':['plus','monthly'],'P-7UT35787T9266025TNMYY7VQ':['plus','yearly'],
 'P-3FM828723K1009934NMYZALI':['max','monthly'],'P-09857726TU596101WNMYZBRI':['max','yearly']};
const fail=(code,msg)=>{throw{code,msg}};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const VALID={
 sol:t=>{if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t))return'';const k=unb58(t);return k&&k.length===32?t:''},
 btc:t=>/^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(t)?t:'',
 eth:t=>/^0x[0-9a-fA-F]{40}$/.test(t)?t:''};
const amountText=(units,dec)=>(units/10**dec).toFixed(dec).replace(/\.?0+$/,'');
/* wallets: {sol,btc,eth} addresses. rate(symbol): US dollars for 1 of it. chain(): {signatures, transaction, accountsOf} on Solana */
/* paypal: {clientId,secret,sandbox} */
function billing(dir,{wallets={},rate,chain,paypal={},fetchFn=fetch,now=Date.now,onPaid=()=>{}}={}){
 const FILE=path.join(dir,'trader-billing.json'),CODES=path.join(dir,'codes.json');
 const to={};for(const k of Object.keys(VALID)){const t=String(wallets[k]||'').trim(),v=VALID[k](t);if(v)to[k]=v;else if(t)console.error(`crypto payments: the ${k.toUpperCase()} address is not valid, so it is off`)}
 let book={orders:{},payments:[],subs:{}},broken=false;
 try{book={...book,...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('trader-billing.json is damaged; restore it. Nobody can pay until then.')}}
 const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(book,null,1));fs.renameSync(FILE+'.tmp',FILE)};
 const coins=()=>broken?[]:Object.entries(COINS).filter(([,c])=>to[c.wallet]).map(([id,c])=>({id,name:c.name,network:c.network}));

 /* ---- codes ---- */
 let codes={},codesAt=-1;
 function allCodes(){try{const m=fs.statSync(CODES).mtimeMs;if(m!==codesAt){codesAt=m;codes={};for(const[k,v]of Object.entries(JSON.parse(fs.readFileSync(CODES,'utf8'))))codes[k.trim().toUpperCase()]=v||{}}}
  catch(e){if(e.code==='ENOENT'){codes={};codesAt=-1}else console.error('codes.json is not valid, keeping the last good codes:',e.message)}return codes}
 const tries=new Map();
 /* the price of an order with this code, or why the code does not work */
 function quote(user,plan,bill,text='',count=1){if(!own(PRICES,plan)||!own(DAYS,bill))fail(400,'Choose a plan.');
  const n=Number(count);if(!COUNTS[bill].includes(n))fail(400,'Choose how long.');
  const base=priceFor(plan,bill,n),code=String(text||'').trim().toUpperCase().slice(0,30);if(!code)return{usd:base,base,percent:0,code:''};
  const bad=(tries.get(user)||[]).filter(t=>t>now()-3600e3);if(bad.length>=10)fail(429,'Too many wrong codes. Try again in an hour.');
  const all=allCodes(),found=own(all,code)?all[code]:null,c=found&&!found.off&&!(found.expires>0&&found.expires<=now())?found:null;
  const used=c&&book.payments.filter(p=>p.code===code).length+Object.values(book.subs).filter(s=>s.code===code&&(s.until>0||s.user!==user&&s.at>now()-QUOTE_MS)).length+Object.values(book.orders).filter(o=>o.code===code&&o.user!==user&&o.expires>now()).length;
  if(c&&c.affiliateId&&c.affiliateId===user)fail(400,'That is your own affiliate code. It works for other people.');
  if(!c||c.maxUses>0&&used>=c.maxUses){tries.set(user,[...bad,now()]);fail(404,'That code does not work.')}
  const percent=Math.min(90,Math.max(0,Number(c.percent)||0));
  return{usd:Math.round(base*(100-percent))/100,base,percent,code}}

 /* ---- orders ---- */
 const shape=(id,o)=>{const c=COINS[o.coin];return{order:id,plan:o.plan,bill:o.bill,usd:o.usd,coin:o.coin,count:o.count||1,name:c.name,network:c.network,amount:amountText(o.units,c.dec),to:to[c.wallet],mint:c.mint||'',expires:o.expires}};
 async function order(user,plan,bill,coin='sol',text='',count=1){
  if(!coins().length)fail(403,'Paying with crypto is not switched on yet.');
  if(!coins().some(c=>c.id===coin))fail(400,'That coin cannot be used.');
  const q=quote(user,plan,bill,text,count),c=COINS[coin],n=Number(count);
  for(const[id,o]of Object.entries(book.orders))if(o.at<now()-KEEP_MS)delete book.orders[id];
  const mine=Object.entries(book.orders).filter(([,o])=>o.user===user);
  const open=mine.find(([,o])=>o.plan===plan&&o.bill===bill&&(o.count||1)===n&&o.coin===coin&&o.code===q.code&&o.usd===q.usd&&o.expires-now()>5*60e3);if(open)return shape(...open);
  if(mine.length>=15)fail(429,'Too many unfinished payments. Try again later.');
  let price=1;if(!c.stable){try{price=await rate(c.name)}catch(e){}if(!(price>0))fail(502,`The ${c.name} price cannot be read right now. Try again in a minute.`)}
  /* a small random tail makes the amount belong to this order alone (never worth more than a few cents) */
  const scale=10**c.dec,used=new Set(Object.values(book.orders).filter(o=>o.coin===coin).map(o=>o.units));
  const tail={sol:[1e4,1e4],usdc:[1e4,1e4],usdt:[1e4,1e4],btc:[1e3,1e3],eth:[1e3,1e3]}[coin];
  const base=Math.round(q.usd/price*scale/tail[0])*tail[0];
  let units;do{units=base+crypto.randomInt(1,tail[1])}while(used.has(units));
  const id=crypto.randomBytes(8).toString('hex');book.orders[id]={user,plan,bill,count:n,coin,usd:q.usd,code:q.code,units,at:now(),expires:now()+QUOTE_MS};save();return shape(id,book.orders[id])}

 /* ---- what arrived ---- each source gives [{ref, at (ms, 0 while not in a block), units, final}] */
 const memo=new Map();
 const once=(key,fn)=>{const m=memo.get(key);if(m&&now()-m.at<5000)return m.p;const p=fn();memo.set(key,{at:now(),p});p.catch(()=>memo.delete(key));return p};
 const seenTx=new Map();
 async function solana(coin){const api=chain(),c=COINS[coin],me=to.sol;
  /* a token arrives at a token account of ours, so that is what has to be listed */
  const places=c.mint?await api.accountsOf(me,c.mint):[me];const out=[];
  for(const place of places)for(const s of await api.signatures(place)){if(s.err||!s.blockTime)continue;
   const key=coin+s.signature;let units=seenTx.get(key);
   if(units===undefined){if(s.blockTime*1000<now()-KEEP_MS)continue;const tx=await api.transaction(s.signature);if(!tx||!tx.meta)continue;units=0;
    if(!tx.meta.err){if(c.mint){const sum=l=>(l||[]).filter(b=>b.mint===c.mint&&b.owner===me).reduce((a,b)=>a+Number(b.uiTokenAmount.amount),0);units=sum(tx.meta.postTokenBalances)-sum(tx.meta.preTokenBalances)}
     else{const i=tx.transaction.message.accountKeys.indexOf(me);if(i>=0)units=tx.meta.postBalances[i]-tx.meta.preBalances[i]}}
    seenTx.set(key,units);if(seenTx.size>3000)seenTx.delete(seenTx.keys().next().value)}
   out.push({ref:s.signature,at:s.blockTime*1000,units,final:true})}
  return out}
 const json=async url=>{const r=await fetchFn(url,{signal:AbortSignal.timeout(15000),headers:{accept:'application/json'}});if(!r.ok)throw new Error(new URL(url).host+' answered '+r.status);return r.json()};
 async function bitcoin(){const list=await json(`https://mempool.space/api/address/${to.btc}/txs`);
  return list.map(t=>({ref:t.txid,at:t.status&&t.status.confirmed?t.status.block_time*1000:0,final:!!(t.status&&t.status.confirmed),
   units:(t.vout||[]).filter(v=>v.scriptpubkey_address===to.btc).reduce((a,v)=>a+v.value,0)}))}
 async function ethereum(){const j=await json(`https://eth.blockscout.com/api/v2/addresses/${to.eth}/transactions?filter=to`);
  return(j.items||[]).filter(t=>t.status!=='error'&&t.to&&String(t.to.hash).toLowerCase()===to.eth.toLowerCase()).map(t=>{const wei=BigInt(t.value||'0'),step=10n**10n;
   return{ref:t.hash,at:t.timestamp?Date.parse(t.timestamp):0,final:t.status==='ok'&&Number(t.confirmations)>=3,units:wei%step===0n?Number(wei/step):0}})}
 const incoming=coin=>once(coin,()=>coin==='btc'?bitcoin():coin==='eth'?ethereum():solana(coin));

 const done=p=>({paid:true,plan:p.plan,bill:p.bill,until:p.until});
 async function check(user,id){
  const paid=book.payments.find(p=>p.order===id&&p.user===user);if(paid)return done(paid);
  const o=own(book.orders,id)?book.orders[id]:null;if(!o||o.user!==user)fail(404,'That payment is not known.');
  const c=COINS[o.coin];let waiting=false;
  if(to[c.wallet])for(const t of await incoming(o.coin)){
   if(t.units!==o.units||book.payments.some(p=>p.ref===t.ref))continue;
   /* block times are not exact, so a little before the order is allowed */
   if(t.at&&(t.at<o.at-(o.coin==='btc'?2*3600e3:60e3)||t.at>o.expires+c.late))continue;
   if(!t.final){waiting=true;continue}
   const again=book.payments.find(p=>p.order===id);if(again)return done(again);
   /* paying again before the end adds to the time left */
   const from=Math.max(now(),...book.payments.filter(p=>p.user===user&&p.plan===o.plan).map(p=>p.until));
   const code=o.code&&own(allCodes(),o.code)?allCodes()[o.code]:null;
   const p={order:id,user,plan:o.plan,bill:o.bill,count:o.count||1,coin:o.coin,amount:amountText(o.units,c.dec),usd:o.usd,ref:t.ref,at:now(),until:from+DAYS[o.bill]*(o.count||1)*DAY,
    ...(o.code?{code:o.code}:{}),...(code&&code.affiliate&&!code.affiliateId?{affiliate:code.affiliate,commissionUsd:Math.round(o.usd*(Number(code.commission)||0))/100}:{})};
   book.payments.push(p);delete book.orders[id];save();tell({...p,method:p.coin.toUpperCase()});return done(p)}
  return{paid:false,seen:waiting,expired:!waiting&&now()>o.expires+c.late}}
 /* a problem while telling the owner never gets in the way of a payment */
 const tell=p=>{try{onPaid(p)}catch(e){console.error('owner notification:',e.message)}};
 /* payments are also found while nobody has the page open */
 let sweeping=false;
 async function sweep(){if(sweeping)return;sweeping=true;
  try{for(const[id,o]of Object.entries(book.orders)){if(now()>o.expires+COINS[o.coin].late+3600e3)continue;try{await check(o.user,id)}catch(e){console.error('plan payment:',e.message||e.msg)}}
   /* renewals and cancellations: every few hours, and often while a first payment is still on its way */
   if(PP)for(const[id,s]of Object.entries(book.subs)){if(!s.txDue&&(s.status==='CANCELLED'||s.status==='EXPIRED')||s.status==='NOT_FOUND'||!(s.until>0)&&s.at<now()-3*DAY)continue;const every=s.txDue?3600e3:s.until>now()+GRACE?6*3600e3:s.at>now()-DAY?60e3:3600e3;
    if(now()-s.checked<every)continue;try{await refresh(id)}catch(e){s.checked=now();
     /* PayPal does not know it (made with other keys or in the sandbox, or never approved): after an hour an unpaid one is left alone */
     if(e.status===404&&!(s.until>0)&&s.at<now()-3600e3){s.status='NOT_FOUND';save();console.log('PayPal does not know the unfinished subscription',id+', not asking again')}
     else console.error('PayPal subscription',id+':',e.message)}}}finally{sweeping=false}}
 /* ---- PayPal ---- PayPal is asked about every subscription; the browser is never believed about what was paid */
 const PP=paypal.clientId&&paypal.secret?(paypal.sandbox?'https://api-m.sandbox.paypal.com':'https://api-m.paypal.com'):'';
 let token='',tokenUntil=0;
 async function pp(url,body){
  if(now()>tokenUntil){const r=await fetchFn(PP+'/v1/oauth2/token',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:'Basic '+Buffer.from(paypal.clientId+':'+paypal.secret).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
   if(!r.ok)throw new Error('PayPal sign-in answered '+r.status+', check PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET');const j=await r.json();token=j.access_token;tokenUntil=now()+(Number(j.expires_in||300)-60)*1000}
  const r=await fetchFn(PP+url,{method:body?'POST':'GET',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,'content-type':'application/json'},body:body&&JSON.stringify(body)});
  if(!r.ok)throw Object.assign(new Error('PayPal answered '+r.status),{status:r.status});return r.status===204?null:r.json()}
 const paypalOn=()=>!!PP&&!broken;
 const GRACE=3*DAY;
 /* reads one subscription and writes down how long it is paid for. A cancelled or failed one keeps the time it had. */
 async function refresh(id){const s=book.subs[id],j=await pp('/v1/billing/subscriptions/'+id),info=j.billing_info||{};
  const paid=!!info.last_payment||(info.cycle_executions||[]).some(c=>c.tenure_type==='TRIAL'&&c.cycles_completed>0);
  const first=!(s.until>0),before=s.until;s.status=String(j.status);s.checked=now();
  if(j.status==='ACTIVE'&&paid&&!info.failed_payments_count){const next=Date.parse(info.next_billing_time)||now()+DAYS[s.bill]*DAY;s.until=Math.max(s.until,next+GRACE)}
  if(first&&s.until>0)s.firstAt=now();
  save();
  /* every payment PayPal took for it, renewals and refunds included: affiliates earn on each one */
  const last=info.last_payment&&info.last_payment.time;
  if(last&&(!s.tx||s.lastPay!==last)){try{await transactions(id);if(s.tx.some(t=>t.status!=='PENDING'&&Math.abs(t.at-Date.parse(last))<2*DAY))s.lastPay=last}catch(e){console.error('PayPal payments of',id+':',e.message)}
   /* not final or not listed yet: asked again, also after a cancellation */
   s.txDue=s.lastPay!==last;save()}
  if(s.until>before+DAY)tell({...s,usd:s.usd!=null?s.usd:PRICES[s.plan][s.bill],method:'PayPal',ref:id+'-'+s.until,renewal:!first});
  /* a new plan replaces the old one, or PayPal would keep charging for both */
  if(first&&s.until>0)for(const[k,x]of Object.entries(book.subs))if(k!==id&&x.user===s.user&&x.status==='ACTIVE'){try{await pp(`/v1/billing/subscriptions/${k}/cancel`,{reason:'Replaced by a new plan'});x.status='CANCELLED';save()}catch(e){console.error('could not cancel the old PayPal subscription',k,e.message)}}}
 async function transactions(id){const s=book.subs[id];
  const j=await pp(`/v1/billing/subscriptions/${id}/transactions?start_time=${new Date(s.at-DAY).toISOString()}&end_time=${new Date(now()).toISOString()}`);
  if(!j)throw new Error('PayPal gave no list of payments');
  const all=new Map((s.tx||[]).map(t=>[t.id,t]));
  for(const t of j.transactions||[]){const gross=((t.amount_with_breakdown||{}).gross_amount)||{};if(!t.id)continue;
   all.set(t.id,{id:t.id,at:Date.parse(t.time)||s.at,usd:Number(gross.value)||(all.get(t.id)||{}).usd||0,status:String(t.status)})}
  s.tx=[...all.values()];save()}
 /* all money that came in, one line per payment, for the affiliate program. refunded: given back, wholly or partly */
 function money(){const out=book.payments.map(p=>({id:p.ref,user:p.user,usd:p.usd,at:p.at,code:p.code||'',plan:p.plan,bill:p.bill,method:p.coin.toUpperCase()}));
  for(const s of Object.values(book.subs))for(const t of s.tx||[])if(['COMPLETED','REFUNDED','PARTIALLY_REFUNDED'].includes(t.status))
   out.push({id:'pp-'+t.id,user:s.user,usd:t.usd,at:t.at,code:s.code||'',plan:s.plan,bill:s.bill,method:'PayPal',refunded:t.status!=='COMPLETED'});
  return out}
 /* each account's first payment ever: when, and with which code */
 function firstPaid(){const out=new Map();
  for(const p of[...book.payments,...Object.values(book.subs).filter(s=>s.until>0)]){/* a subscription counts from when it was first paid, not from when it was started */
   const at=p.firstAt||p.at,have=out.get(p.user);if(!have||at<have.at)out.set(p.user,{at,code:p.code||''})}
  return out}
 /* asks PayPal again about these accounts' payments, to learn of refunds */
 async function recheck(users){const who=new Set(users);
  for(const[id,s]of Object.entries(book.subs))if(who.has(s.user)&&s.until>0){if(!PP)throw new Error('PayPal is not set up on this server');try{await transactions(id)}catch(e){/* unknown to PayPal and nothing on record: nothing to refund */if(!(e.status===404&&!(s.tx||[]).length))throw e}}}
 /* q: what quote() said. An affiliate earns on the lowered price. */
 const record=(user,plan,bill,q)=>{const c=q&&q.code?allCodes()[q.code]:null;
  return{user,plan,bill,until:0,at:now(),status:'',checked:0,...(q&&q.code?{code:q.code,usd:q.usd}:{}),...(c&&c.affiliate&&!c.affiliateId?{affiliate:c.affiliate,commissionUsd:Math.round(q.usd*(Number(c.commission)||0))/100}:{})}};
 /* starts a subscription and gives the PayPal page where the buyer approves it. back: our checkout page, to return to */
 async function start(user,plan,bill,text,back){
  if(!paypalOn())fail(403,'Paying with PayPal is not switched on yet.');
  const planId=Object.keys(PAYPAL_PLANS).find(k=>PAYPAL_PLANS[k][0]===plan&&PAYPAL_PLANS[k][1]===bill);if(!planId)fail(400,'Choose a plan.');
  back=String(back||'');if(!/^(https:\/\/[^\s/?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)\/checkout\/(plus|max)-(monthly|yearly)$/.test(back))fail(400,'Open the checkout over https.');
  if(Object.values(book.subs).filter(x=>x.user===user&&!(x.until>0)&&x.at>now()-DAY).length>=10)fail(429,'Too many unfinished payments. Try again tomorrow.');
  const q=quote(user,plan,bill,text);
  /* a code lowers the price of this one subscription, on every payment; the plan in PayPal stays as it is */
  const lower=q.percent?{plan:{billing_cycles:[{sequence:1,total_cycles:0,pricing_scheme:{fixed_price:{value:q.usd.toFixed(2),currency_code:'USD'}}}]}}:{};
  const j=await pp('/v1/billing/subscriptions',{plan_id:planId,custom_id:user,...lower,application_context:{brand_name:'StrainAI',user_action:'SUBSCRIBE_NOW',shipping_preference:'NO_SHIPPING',return_url:back+'?paypal=done',cancel_url:back}});
  const url=((j.links||[]).find(l=>l.rel==='approve')||{}).href;if(!url||!j.id)throw new Error('PayPal gave no approval page');
  book.subs[j.id]=record(user,plan,bill,q);save();return{url}}
 async function subscribe(user,id){
  if(!PP||broken)fail(403,'Paying with PayPal is not switched on yet.');
  id=String(id||'');if(!/^I-[A-Z0-9]{6,30}$/.test(id))fail(400,'That is not a PayPal subscription.');
  if(!own(book.subs,id)){const j=await pp('/v1/billing/subscriptions/'+id),plan=own(PAYPAL_PLANS,j.plan_id)?PAYPAL_PLANS[j.plan_id]:null;
   if(!plan||j.custom_id!==user)fail(403,'That subscription does not belong to this account.');
   book.subs[id]=record(user,plan[0],plan[1])}
  if(book.subs[id].user!==user)fail(403,'That subscription does not belong to this account.');
  await refresh(id);const s=book.subs[id];
  if(!(s.until>now()))return{paid:false,pending:true};
  return done(s)}
 /* the best plan this account has paid for and that has not run out */
 function active(user){const on=[...book.payments,...Object.values(book.subs)].filter(p=>p.user===user&&p.until>now());
  const best=on.find(p=>p.plan==='max')||on[0];return best?{plan:best.plan,until:Math.max(...on.filter(p=>p.plan===best.plan).map(p=>p.until))}:null}
 /* the plan that ran out in the last 30 days, when nothing paid is running now */
 function ended(user){if(active(user))return null;
  const last=[...book.payments,...Object.values(book.subs)].filter(p=>p.user===user&&p.until>0&&p.until<=now()&&p.until>now()-30*DAY).sort((a,b)=>b.until-a.until)[0];
  return last?{plan:last.plan,at:last.until}:null}
 /* each ending once, for the notification; written down so a restart does not send it again */
 function newlyEnded(){const out=[];for(const user of new Set([...book.payments,...Object.values(book.subs)].map(p=>p.user))){const e=ended(user);
   if(e&&(book.told||{})[user]!==e.at){(book.told=book.told||{})[user]=e.at;out.push({user,...e})}}
  if(out.length)save();return out}
 /* for the owner page: every payment, and every PayPal subscription that was ever paid */
 const history=()=>[...book.payments.map(p=>({user:p.user,plan:p.plan,bill:p.bill,usd:p.usd,at:p.at,until:p.until,method:p.coin.toUpperCase(),ref:p.ref,code:p.code||'',affiliate:p.affiliate||'',commissionUsd:p.commissionUsd||0,status:''})),
  ...Object.entries(book.subs).filter(([,s])=>s.until>0).map(([id,s])=>({user:s.user,plan:s.plan,bill:s.bill,usd:s.usd!=null?s.usd:PRICES[s.plan][s.bill],at:s.at,until:s.until,method:'PayPal',ref:id,code:s.code||'',affiliate:s.affiliate||'',commissionUsd:s.commissionUsd||0,status:s.status}))];
 const users=()=>[...new Set([...book.payments,...Object.values(book.subs)].map(p=>p.user))];
 /* stops PayPal from charging this account again; the time already paid for stays. Gives how many were stopped. */
 async function cancel(user){const mine=Object.entries(book.subs).filter(([,s])=>s.user===user&&s.status==='ACTIVE');
  if(mine.length&&!PP)throw new Error('PayPal is not set up on this server');
  for(const[id,s]of mine){await pp(`/v1/billing/subscriptions/${id}/cancel`,{reason:'Cancelled by StrainAI'});s.status='CANCELLED';save()}
  return mine.length}
 return{money,firstPaid,recheck,history,users,cancel,ended,newlyEnded,coins,quote,order,check,paypalOn,start,subscribe,sweep,active}}
module.exports={billing,PRICES,COINS};
