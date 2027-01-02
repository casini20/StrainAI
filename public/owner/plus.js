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
/* Console: the server's log as it happens and how busy it is, so no terminal is needed to look. */
(()=>{
const KEEP=800;let lines=[],info=null,boot='',after=0,busy=false,paused=false,q='',problem='';
const mb=b=>b>=1073741824?(b/1073741824).toFixed(1)+' GB':Math.round(b/1048576)+' MB';
const up=s=>s<3600?Math.floor(s/60)+' min':s<86400?Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min':Math.floor(s/86400)+' d '+Math.floor(s%86400/3600)+' h';
const clock=t=>new Date(t).toLocaleTimeString('en-GB');
function statsHtml(){if(!info)return'';const s=info.stats,pc=o=>Math.round(o.used/o.total*100)+'%';
 return[['Bot CPU',s.cpu===null?'–':s.cpu+'%','of '+(s.cores>1?s.cores+' cores, per core':'1 core')],['RAM',pc(s.ram),mb(s.ram.used)+' of '+mb(s.ram.total)+' · bot '+mb(s.bot)],
  ['Disk',s.disk?pc(s.disk):'–',s.disk?mb(s.disk.used)+' of '+mb(s.disk.total):''],['Running for',up(s.uptime),(s.version?'version '+s.version+' · ':'')+'Node '+s.node]]
  .map(x=>`<div class="card"><small>${x[0]}</small><b>${esc(x[1])}</b><small>${esc(x[2])}</small></div>`).join('')}
function logHtml(){const w=q.toLowerCase(),shown=w?lines.filter(l=>l.t.toLowerCase().includes(w)):lines;
 return shown.map(l=>`<div class="${l.level}"><time>${clock(l.at)}</time> ${esc(l.t)}</div>`).join('')||`<div class="mu">${info?'Nothing to show.':'Connecting…'}</div>`}
function paint(){const box=document.getElementById('clog');if(!box)return;
 const end=box.scrollHeight-box.scrollTop-box.clientHeight<40;
 document.getElementById('cstats').innerHTML=statsHtml();
 const st=document.getElementById('cstate');st.textContent=problem||(paused?'Paused':info?'Live':'Connecting…');st.className='tag'+(problem?' bad':'');
 document.getElementById('crestart').hidden=!(info&&info.restart);
 if(!paused){box.innerHTML=logHtml();if(end)box.scrollTop=box.scrollHeight}}
async function poll(){if(busy||!D||tab!=='Console'||document.hidden)return;busy=true;
 try{const j=await api('/console-api?boot='+boot+'&after='+after);if(j.boot!==boot){lines=[];boot=j.boot;after=0}
  info=j;for(const l of j.lines)if(l.n>after){lines.push(l);after=l.n}lines=lines.slice(-KEEP);problem=''}
 catch(e){problem=e.status===404?'Your server needs the latest files':'Server not answering'}
 busy=false;paint()}
VIEWS.Console=()=>{setTimeout(()=>{const box=document.getElementById('clog');if(box){box.scrollTop=box.scrollHeight}poll()},0);
 return`<div class="stats" id="cstats">${statsHtml()}</div><div class="card"><div class="row" style="margin-bottom:10px"><span class="tag" id="cstate">${paused?'Paused':'Connecting…'}</span><input id="cfind" placeholder="Search the log" value="${esc(q)}" style="flex:1;min-width:140px">
 <button id="cpause">${paused?'Resume':'Pause'}</button><button id="ccopy">Copy</button><button id="crestart" class="d"${info&&info.restart?'':' hidden'}>Restart bot</button></div><div id="clog" class="clog">${logHtml()}</div>
 <p class="mu">The last ${KEEP} lines since the bot started. Keys and secrets are blanked. This page can only read the log and restart the bot: it cannot run commands.</p></div>`};
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.id==='cpause'){paused=!paused;b.textContent=paused?'Resume':'Pause';paint()}
 else if(b.id==='ccopy')navigator.clipboard.writeText(lines.map(l=>clock(l.at)+' '+l.t).join('\n')).then(()=>say('Log copied.'),()=>say('Could not copy.'));
 else if(b.id==='crestart'&&confirm('Restart the bot? It is away for a few seconds and a trade in progress is checked again after.')){b.disabled=true;
  try{await api('/console-api',{action:'restart'});say('Restarting. The log comes back in about 15 seconds.')}catch(x){say(x.message)}b.disabled=false}});
document.addEventListener('input',e=>{if(e.target.id!=='cfind')return;q=e.target.value;const box=document.getElementById('clog');box.innerHTML=logHtml();box.scrollTop=box.scrollHeight});
/* the free ngrok address has a monthly request limit, so only while this tab is open and visible */
setInterval(poll,5000);
})();
