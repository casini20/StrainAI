/* The affiliate program: who applied, who referred whom, what they earned and what was paid out.
   trader-affiliates.json  back it up, it says who is owed money. Money is counted in whole US cents.
   An affiliate earns a share of every payment a customer makes, for as long as they pay. The customer is theirs when
   their first ever payment used the affiliate's code. Nothing is paid out by itself: the affiliate asks, the owner
   approves, and only then is SOL sent from the payout wallet. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{unb58,b58}=require('./wallet.js');
const DAY=864e5,CODE=/^[A-Z0-9_-]{3,20}$/,AUDIENCE=['Under 1,000','1,000 to 10,000','10,000 to 100,000','Over 100,000'];
/* SOL that stays in the payout wallet, so the account stays open after a transfer */
const KEEP=1e6,FEE=5000;
const fail=(code,msg)=>{throw{code,msg}};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const text=(t,max)=>String(t==null?'':t).replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,max);
const address=t=>{t=String(t||'').trim();if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t))return'';const k=unb58(t);return k&&k.length===32?t:''};
/* the first signature of a signed transaction is its id on chain: known before it is sent */
function signatureOf(base64){const tx=Buffer.from(base64,'base64');if(!(tx[0]>=1&&tx[0]<128)||tx.length<65)throw new Error('unreadable signed transaction');
 const s=tx.subarray(1,65);if(!s.some(x=>x))throw new Error('the transaction was not signed');return b58(s)}

/* bills: {money(), firstPaid(), recheck(users)} from billing.js. codes: {put(code, entry, create), has(code)} from admin.js.
   payer: the payout wallet {info(make) → {address, lamports} or null, latest() → {blockhash, lastValidBlockHeight},
   sign(to, lamports, blockhash) → signed transaction, send(tx), status(signature), height()}. rate(): dollars for 1 SOL. */
function create(dir,{bills,codes,payer,rate,holdDays=14,minUsd=20,defaults={discount:10,pct:20},now=Date.now,tell=()=>{},note=()=>{},alert=()=>{},banned=()=>false,pause=ms=>new Promise(ok=>setTimeout(ok,ms))}){
 const FILE=path.join(dir,'trader-affiliates.json');
 let d={people:{},referred:{},voids:{},payouts:[]},broken=false;
 try{d={...d,...JSON.parse(fs.readFileSync(FILE,'utf8'))}}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('trader-affiliates.json is damaged; restore it. The affiliate program is off until then.')}}
 const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(d,null,1));fs.renameSync(FILE+'.tmp',FILE)};
 const writable=()=>{if(broken)fail(500,'The affiliate program is off for the moment. Try again later.')};
 const person=id=>own(d.people,id)?d.people[id]:null;
 const known=id=>person(id)||fail(404,'That affiliate is not known.');
 const approved=p=>!!p&&(p.status==='active'||p.status==='suspended');

 /* ---- applying ---- */
 function apply(user,email,b){writable();
  const old=person(user);
  if(old&&old.status!=='rejected')fail(409,old.status==='pending'?'Your application is already waiting for review.':'You are already an affiliate.');
  if(old&&old.at>now()-DAY)fail(429,'You can apply again tomorrow.');
  const name=text(b.name,60),channels=text(b.channels,500),about=text(b.about,800),audience=String(b.audience||''),wanted=String(b.code||'').trim().toUpperCase();
  if(name.length<2)fail(400,'Enter your name or brand.');
  if(channels.length<5)fail(400,'Tell us where you will share your code.');
  if(!AUDIENCE.includes(audience))fail(400,'Choose the size of your audience.');
  if(!CODE.test(wanted))fail(400,'A code is 3 to 20 letters, numbers, - or _.');
  if(b.agree!==true)fail(400,'Accept the affiliate rules first.');
  d.people[user]={status:'pending',email:text(email,120),name,channels,about,audience,wanted,at:now()};save();
  note(user,'Affiliate application sent','We are reviewing it. You will see the answer here.');
  alert('New affiliate application',`${name} · ${audience}`,'aff-'+user)}

 /* ---- the owner ---- */
 const share=(v,max,what)=>{const n=Number(v);if(v===''||v==null||!(n>=0&&n<=max))fail(400,`${what}: 0 to ${max} percent.`);return n};
 const entry=(user,p,off)=>({percent:p.discount,affiliate:p.name,affiliateId:user,commission:p.pct,...(off===undefined?{}:{off})});
 function approve(user,b){writable();const p=known(user);if(p.status!=='pending'&&p.status!=='rejected')fail(409,'That application was already handled.');
  const code=String(b.code||'').trim().toUpperCase();if(!CODE.test(code))fail(400,'A code is 3 to 20 letters, numbers, - or _.');
  const next={...p,status:'active',code,discount:share(b.discount,90,'Discount'),pct:share(b.pct,90,'Commission'),since:now()};delete next.reason;
  codes.put(code,entry(user,next),true);d.people[user]=next;save();
  tell(user,'You are an affiliate',`Your code ${code} is ready.`)}
 function reject(user,reason){writable();const p=known(user);if(p.status!=='pending')fail(409,'That application was already handled.');
  p.status='rejected';p.reason=text(reason,200);p.at=now();save();tell(user,'About your affiliate application','It was not accepted this time.')}
 function suspend(user,on){writable();const p=known(user);if(!approved(p))fail(409,'Not an affiliate yet.');
  codes.put(p.code,entry(user,p,on));p.status=on?'suspended':'active';save();
  note(user,on?'Affiliate account paused':'Affiliate account resumed',on?'Your code does not work for now. Contact us about it.':`Your code ${p.code} works again.`)}
 /* a new percentage counts for customers who join from now on; earlier ones keep theirs */
 function edit(user,b){writable();const p=known(user);if(!approved(p))fail(409,'Not an affiliate yet.');settle();
  const next={...p,discount:share(b.discount,90,'Discount'),pct:share(b.pct,90,'Commission')};
  codes.put(p.code,entry(user,next,p.status==='suspended'||undefined));d.people[user]=next;save()}
 function cancelCommission(id,why,undo){writable();id=String(id||'');
  if(undo)delete d.voids[id];else{if(!bills.money().some(e=>e.id===id))fail(404,'That payment is not known.');d.voids[id]={at:now(),why:text(why,200)}}save()}

 /* ---- who referred whom ---- decided by a customer's first ever payment, then written down */
 function settle(){if(broken)return;
  const byCode=new Map(Object.entries(d.people).filter(([,p])=>approved(p)).map(([id,p])=>[p.code,[id,p]]));let changed=false;
  for(const[customer,first]of bills.firstPaid()){
   if(own(d.referred,customer)||!first.code||!byCode.has(first.code))continue;
   const[aff,p]=byCode.get(first.code);if(aff===customer||first.at<p.since)continue;
   d.referred[customer]={aff,pct:p.pct,at:first.at,code:p.code};changed=true}
  if(changed)save()}

 /* ---- money ---- */
 const holdMs=holdDays*DAY,alias=id=>crypto.createHash('sha256').update(id).digest('hex').slice(0,4).toUpperCase();
 function commissions(user){const out=[];
  for(const e of bills.money()){const r=own(d.referred,e.user)?d.referred[e.user]:null;if(!r||r.aff!==user)continue;
   const paid=Math.round(e.usd*100),status=e.refunded?'refunded':own(d.voids,e.id)?'cancelled':e.at>now()-holdMs?'pending':'earned';
   out.push({id:e.id,user:e.user,customer:alias(e.user),at:e.at,availableAt:e.at+holdMs,paid,amount:Math.round(paid*r.pct/100),plan:e.plan,bill:e.bill,method:e.method,status})}
  return out.sort((a,b)=>b.at-a.at)}
 const sum=(list,key)=>list.reduce((a,x)=>a+x[key],0);
 const OPEN=['requested','sending'],TAKEN=[...OPEN,'sent'];
 function balance(user,list=commissions(user)){
  const counted=list.filter(c=>c.status==='earned'||c.status==='pending'),earned=sum(counted,'amount'),pending=sum(counted.filter(c=>c.status==='pending'),'amount');
  const mine=d.payouts.filter(p=>p.aff===user),taken=sum(mine.filter(p=>TAKEN.includes(p.status)),'cents');
  return{earned,pending,available:Math.max(0,earned-pending-taken),requested:sum(mine.filter(p=>OPEN.includes(p.status)),'cents'),paid:sum(mine.filter(p=>p.status==='sent'),'cents'),
   customers:new Set(counted.map(c=>c.user)).size,sales:counted.length}}
 const usd=b=>({earned:b.earned/100,pending:b.pending/100,available:b.available/100,requested:b.requested/100,paid:b.paid/100,customers:b.customers,sales:b.sales});

 /* ---- payouts ---- */
 const openOf=user=>d.payouts.find(p=>p.aff===user&&OPEN.includes(p.status));
 /* checked before the email code is sent, and again when the request is made */
 function canRequest(user,to){writable();const p=person(user);
  if(!p||p.status!=='active')fail(403,p&&p.status==='suspended'?'Your affiliate account is paused. Contact us about it.':'You are not an affiliate.');
  const wallet=address(to);if(!wallet)fail(400,'That is not a Solana address.');
  if(openOf(user))fail(409,'You already have a payout waiting.');
  settle();const b=balance(user);if(b.available<minUsd*100)fail(400,`You can withdraw from $${minUsd}.`);
  return{to:wallet,cents:b.available}}
 function request(user,to){const r=canRequest(user,to),x={id:crypto.randomBytes(8).toString('hex'),aff:user,cents:r.cents,to:r.to,at:now(),status:'requested'};
  d.payouts.push(x);save();note(user,'Payout requested',`$${(x.cents/100).toFixed(2)} is waiting for approval.`);alert('Payout requested',`${d.people[user].name} · $${(x.cents/100).toFixed(2)}`,'payout-'+x.id);return x}
 const payout=id=>d.payouts.find(p=>p.id===id)||fail(404,'That payout is not known.');
 function decline(id,reason){writable();const x=payout(id);if(x.status!=='requested')fail(409,'That payout can no longer be declined.');
  x.status='rejected';x.reason=text(reason,200);x.done=now();save();tell(x.aff,'Payout declined',x.reason||'Your balance is unchanged.')}

 /* what became of a transfer that was signed: it is only free to be tried again once it can never arrive */
 const checking=new Set();
 async function resolve(x){if(x.status!=='sending'||checking.has(x.id))return x.status;checking.add(x.id);
  try{let s=await payer.status(x.sig);
   if(s==='missing'){const height=await payer.height();if(!(height>x.lastValid+150))return x.status;
    /* asked once more, in case it landed between the two questions */
    s=await payer.status(x.sig)}
   if(x.status!=='sending')return x.status;
   if(s==='confirmed'){x.status='sent';x.done=now();delete x.note;save();tell(x.aff,'Payout sent',`$${(x.cents/100).toFixed(2)} is on its way to your wallet.`)}
   else if(s==='failed'||s==='missing'){x.status='requested';x.note=s==='failed'?'The transfer failed on Solana. You can approve it again.':'The transfer never reached Solana. You can approve it again.';save();alert('Payout did not go through',x.note,'payout-'+x.id)}
   return x.status}
  finally{checking.delete(x.id)}}

 let approving=false;
 async function send(id){writable();if(approving)fail(409,'Another payout is being sent. Try again in a moment.');approving=true;
  try{const x=payout(id);if(x.status!=='requested')fail(409,x.status==='sending'?'This payout is already on its way.':'This payout was already handled.');
   const p=known(x.aff);if(p.status!=='active')fail(409,'This affiliate is paused. Resume them first, or decline the payout.');
   if(banned(x.aff))fail(409,'This account is banned. Lift the ban first, or decline the payout.');
   settle();
   /* refunds since the request are taken into account before anything leaves */
   const customers=Object.keys(d.referred).filter(c=>d.referred[c].aff===x.aff);
   try{await bills.recheck(customers)}catch(e){console.error('payout refund check:',e.message);fail(502,'PayPal cannot be asked about refunds right now. Try again in a few minutes.')}
   const b=balance(x.aff),others=sum(d.payouts.filter(o=>o.aff===x.aff&&o!==x&&TAKEN.includes(o.status)),'cents');
   if(b.earned-b.pending-others<x.cents)fail(409,'Some of this money was refunded or cancelled. Decline it; they can ask again for the new amount.');
   let price=0,wallet=null,latest=null,tx='',sig='';
   try{price=await rate()}catch(e){}if(!(price>0))fail(502,'The SOL price cannot be read right now. Try again in a minute.');
   const lamports=Math.floor(x.cents/100/price*1e9);
   try{wallet=await payer.info()}catch(e){console.error('payout wallet:',e.message);fail(502,'The payout wallet cannot be read right now. Try again in a minute.')}
   if(!wallet)fail(409,'Create the payout wallet first.');
   if(x.to===wallet.address)fail(409,'This payout goes to the payout wallet itself. Decline it.');
   const need=lamports+FEE+KEEP;if(wallet.lamports<need)fail(409,`Top up the payout wallet: it needs ${(need/1e9).toFixed(4)} SOL and holds ${(wallet.lamports/1e9).toFixed(4)} SOL.`);
   try{latest=await payer.latest();tx=await payer.sign(x.to,lamports,latest.blockhash);sig=signatureOf(tx)}
   catch(e){console.error('payout signing:',e.message);fail(502,'The transfer could not be prepared. Nothing was sent.')}
   if(x.status!=='requested')fail(409,'This payout changed in the meantime.');
   /* written down before it is sent: after a crash the signature says what happened */
   Object.assign(x,{status:'sending',sig,lamports,price,lastValid:latest.lastValidBlockHeight,sentAt:now()});delete x.note;
   try{save()}catch(e){Object.assign(x,{status:'requested'});delete x.sig;throw e}
   try{await payer.send(tx)}catch(e){console.error('payout broadcast:',e.message)}
   for(let i=0;i<8&&x.status==='sending';i++){await pause(2000);try{await resolve(x)}catch(e){console.error('payout status:',e.message)}}
   return{ok:true,status:x.status,signature:x.sig||''}}
  finally{approving=false}}
/* a new sale is news for the affiliate. note() keeps one message per key, so asking again changes nothing */
 function news(){for(const[id,p]of Object.entries(d.people)){if(!approved(p))continue;
   for(const c of commissions(id))if(c.at>now()-DAY&&(c.status==='pending'||c.status==='earned'))note(id,'Commission earned',`You earned $${(c.amount/100).toFixed(2)} from a customer's payment.`,'com-'+c.id,c.at)}}
 async function sweep(){if(broken)return;settle();news();for(const x of d.payouts)if(x.status==='sending')try{await resolve(x)}catch(e){console.error('payout status:',e.message)}}

 /* ---- what the pages show ---- */
 const shownPayout=x=>({id:x.id,usd:x.cents/100,sol:x.lamports?x.lamports/1e9:0,to:x.to,at:x.at,done:x.done||0,status:x.status,signature:x.status==='sent'||x.status==='sending'?x.sig:'',reason:x.reason||''});
 function view(user){const p=person(user),base={hold:holdDays,min:minUsd,audiences:AUDIENCE,defaults};
  if(!p)return{...base,state:broken?'off':'none'};
  if(!approved(p))return{...base,state:p.status,name:p.name,reason:p.reason||''};
  settle();const list=commissions(user);
  return{...base,state:p.status,name:p.name,code:p.code,discount:p.discount,pct:p.pct,stats:usd(balance(user,list)),
   commissions:list.slice(0,200).map(c=>({at:c.at,availableAt:c.availableAt,customer:c.customer,plan:c.plan,bill:c.bill,paid:c.paid/100,amount:c.amount/100,status:c.status})),
   payouts:d.payouts.filter(x=>x.aff===user).map(shownPayout).reverse()}}
 async function ownerView(){settle();let wallet=null,walletNote='';
  try{wallet=await payer.info()}catch(e){walletNote=e.message}
  const rows=Object.entries(d.people).map(([id,p])=>({id,...p,...(approved(p)?usd(balance(id)):{})}));
  return{defaults,min:minUsd,hold:holdDays,broken,
   applications:rows.filter(p=>p.status==='pending').sort((a,b)=>a.at-b.at),
   affiliates:rows.filter(approved).sort((a,b)=>b.earned-a.earned),
   payouts:d.payouts.map(x=>({...shownPayout(x),aff:x.aff,name:(person(x.aff)||{}).name||'',note:x.note||''})).reverse().slice(0,200),
   commissions:rows.filter(approved).flatMap(p=>commissions(p.id).map(c=>({id:c.id,aff:p.name,user:c.user,at:c.at,paid:c.paid/100,amount:c.amount/100,status:c.status}))).sort((a,b)=>b.at-a.at).slice(0,100),
   wallet:wallet&&{address:wallet.address,sol:wallet.lamports===null?null:wallet.lamports/1e9},walletNote}}

 return{apply,approve,reject,suspend,edit,cancelCommission,settle,canRequest,request,decline,send,sweep,view,ownerView}}
module.exports={create,signatureOf,AUDIENCE};
