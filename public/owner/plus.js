/* Owner page upgrade: a richer Overview. Loads after the page's own script. */
(()=>{
const DAY=864e5,midnight=t=>new Date(t).setHours(0,0,0,0);
const short=i=>new Date(midnight(Date.now())-(29-i)*DAY+DAY/2).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
function series(list,time,value){const out=Array(30).fill(0),today=midnight(Date.now());
 for(const x of list){const t=time(x);if(!t)continue;const i=29-Math.round((today-midnight(t))/DAY);if(i>=0&&i<30)out[i]+=value(x)}return out}
function chart(v,label,fmt,cls){const max=Math.max(...v);
 return max?`<div class="bars ${cls}" role="img" aria-label="${label}">${v.map((n,i)=>`<i style="height:${n/max*100}%" title="${short(i)}: ${fmt(n)}"></i>`).join('')}</div><div class="axis"><span>${short(0)}</span><span>Today</span></div>`:'<p class="mu">Nothing in the last 30 days.</p>'}
const row=(text,button)=>`<div class="ev"><div>${text}</div>${button||''}</div>`;

VIEWS.Overview=()=>{const s=D.stats,m=D.members,now=Date.now(),full=D.source==='supabase';
 const prev=D.payments.filter(p=>p.at>now-60*DAY&&p.at<=now-30*DAY).reduce((a,p)=>a+(p.usd||0),0);
 const change=prev?Math.round((s.revenue30-prev)/prev*100):0;
 const soon=m.filter(x=>x.paidUntil>now&&x.paidUntil<now+7*DAY),owed=D.affiliates.filter(a=>a.owed>0),program=D.program||{payouts:[],applications:[]},asked=program.payouts.filter(x=>x.status==='requested'),unconfirmed=m.filter(x=>!x.confirmed).length;
 const todo=[...soon.map(x=>row(`${esc(who(x))}<br><small>${esc(x.paidPlan)} ends ${day(x.paidUntil)}</small>`,`<button data-member="${esc(x.id)}">Manage</button>`)),
  ...asked.map(x=>row(`${esc(x.name)}<br><small>asks for a ${usd(x.usd)} payout</small>`,'<button data-tab="Affiliates">Review</button>')),
  ...(program.applications.length?[row(`${program.applications.length} affiliate application${program.applications.length>1?'s':''} to review`,'<button data-tab="Affiliates">Review</button>')]:[]),
  ...owed.map(a=>row(`${esc(a.affiliate)}<br><small>${usd(a.owed)} commission owed</small>`,'<button data-tab="Affiliates">View</button>')),
  ...(unconfirmed?[row(`${unconfirmed} never confirmed their email`)]:[])];
 const facts=[['Members',s.members],['Paying now',s.paying],['Paying share',(s.members?Math.round(s.paying/s.members*100):0)+'%'],
  ['Signed in, 7 days',full?m.filter(x=>x.lastSeen>now-7*DAY).length:'–'],['Members’ live sandboxes',m.reduce((a,x)=>a+(x.live||0),0)],['Revenue, total',usd(s.revenue)]];
 const mix=['free','plus','max'].map(p=>[p,m.filter(x=>x.plan===p).length]);
 return`<div class="duo lead"><div class="card"><small>Revenue, last 30 days</small><b class="big">${usd(s.revenue30)}</b>
   <small>${prev?(change<0?'Down ':'Up ')+Math.abs(change)+'% on the 30 days before':'No payments in the 30 days before'}</small>
   ${chart(series(D.payments,p=>p.at,p=>p.usd||0),'Revenue per day',usd,'')}</div>
  <div class="card"><small>New members, last 7 days</small><b class="big">${s.new7}</b><small>Daily sign-ups over 30 days</small>
   ${chart(series(m,x=>x.joined,()=>1),'Sign-ups per day',n=>n+' new','new')}</div></div>
 <div class="stats">${facts.map(f=>`<div class="card"><small>${f[0]}</small><b>${f[1]}</b></div>`).join('')}</div>
 <div class="duo"><div class="card"><h2>Needs your attention</h2>${todo.join('')||'<p class="mu">You’re all caught up.</p>'}</div>
  <div class="card"><h2>Plans</h2><div class="mix">${mix.map(([p,n])=>`<i class="${p}" style="width:${m.length?n/m.length*100:0}%"></i>`).join('')}</div>
   ${mix.map(([p,n])=>`<div class="key"><span><i class="${p}"></i>${p[0].toUpperCase()+p.slice(1)}</span><b>${n}</b></div>`).join('')}<p class="mu">${s.banned} banned</p></div></div>
 <div class="card"><h2>Latest news</h2>${D.events.slice(0,10).map(e=>row(`${esc(e.title)}<br><small>${esc(e.body)}</small>`,`<small>${when(e.at)}</small>`)).join('')||'<p class="mu">New sign-ups and payments show up here.</p>'}</div>`};

/* click anywhere on a member row to manage them */
document.addEventListener('click',e=>{if(e.target.closest('button,a,input,select'))return;const tr=e.target.closest('#rows tr'),b=tr&&tr.querySelector('[data-member]');if(b)b.click()});
if(D)render();
})();
