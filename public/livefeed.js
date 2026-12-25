/* Live feed in the dashboard's bot card, like the landing page: every skipped coin with the reason, buys and sells. */
(()=>{
const card=document.getElementById('trader');if(!card)return;
const css=document.createElement('style');
css.textContent=`
.trader pre{display:none}
.lfh{margin:10px 0 2px;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--mu)}
.lf{flex:1 1 0;min-height:240px;overflow:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(#000 80%,transparent);mask-image:linear-gradient(#000 80%,transparent)}
.lf::-webkit-scrollbar{display:none}
@media(max-width:1100px){.lf{flex:none;height:320px}}
.lf .fl{display:flex;align-items:flex-start;gap:8px;padding:6px 0;border-top:1px solid var(--ln)}
.lf i{font-style:normal;font-size:10px;font-weight:700;width:44px;flex:none;text-align:center;border-radius:5px;padding:2px 0;background:#8883;color:var(--mu)}
.lf .up i{background:#3ddc9722;color:var(--up)}.lf .dn i{background:#ff6b8122;color:var(--dn)}.lf .buy i{background:#4da3ff22;color:#4da3ff}
.lf div div{flex:1;min-width:0;font-size:13px;line-height:1.4;overflow-wrap:anywhere}
.lf small{display:block;font-size:11px;color:var(--mu)}
.lf time{flex:none;font-size:11px;color:var(--mu)}`;
document.head.append(css);
let sandbox=null,events=new Map(),box=null;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const hm=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const amount=v=>+v.toFixed(4)+' SOL';
const held=ms=>ms<60000?Math.round(ms/1000)+'s':Math.round(ms/60000)+' min';
const robot=i=>{try{return AGENTS[i].name}catch(e){return'a check'}};
const add=(key,e)=>{if(!events.has(key))events.set(key,e)};
function take(j){const s=j.s,b=j.bot||{};
 if(j.sb&&j.sb.id!==sandbox){sandbox=j.sb.id;events=new Map()}
 if(s){
  for(const c of s.recent||[])if(c.stop>=0)add('skip'+c.n+c.id,{at:j.now,coin:c.id,skip:true,tag:'SKIP',cls:'',title:'$'+c.sym+': '+robot(c.stop).toLowerCase(),sub:c.why});
  for(const p of s.pos||[])add('buy'+p.t.id+p.t0,{at:p.t0,coin:p.t.id,tag:'BUY',cls:'buy',title:'$'+p.t.sym+', '+amount(p.cost),sub:'passed every check'});
  for(const x of s.closed||[]){const t0=x.at-x.dur;
   /* the buy of a closed trade, unless it was already listed while open */
   if(![...events.keys()].some(k=>k.startsWith('buy'+x.id)&&Math.abs(k.slice(3+x.id.length)-t0)<5000))add('buy'+x.id+t0,{at:t0,coin:x.id,tag:'BUY',cls:'buy',title:'$'+x.sym,sub:'passed every check'});
   add('sell'+x.id+x.at,{at:x.at,coin:x.id,tag:'SOLD',cls:x.pnl>=0?'up':'dn',title:'$'+x.sym+' '+(x.pct>=0?'+':'')+x.pct.toFixed(1)+'%',sub:x.why+' · '+(x.pnl>=0?'+':'')+amount(x.pnl)+' · held '+held(x.dur)})}}
 if(b.error)add('err'+b.error,{at:j.now,tag:'ALERT',cls:'dn',title:'Bot not running',sub:b.error});
 for(const line of b.log||[]){const m=line.match(/^(\d\d:\d\d:\d\d) (WARNING|error|could not|no price|LESSON)(.*)$/);if(!m)continue;
  add('log'+line,{at:Date.parse(new Date(j.now).toISOString().slice(0,10)+'T'+m[1]+'Z'),tag:m[2]==='LESSON'?'LEARN':'ALERT',cls:m[2]==='LESSON'?'':'dn',title:(m[2]+m[3]).replace(/^(WARNING: |LESSON )/,''),sub:''})}
 const newest=[...events].sort((a,b)=>b[1].at-a[1].at);if(newest.length>300)for(const[k]of newest.slice(300))events.delete(k);
 paint()}
/* an entry waits until the sandbox shows that coin's verdict; a skip is then stamped with that moment, so it lands on top */
function shown(){const wait=undecided();return[...events.values()].filter(e=>{
 if(e.coin&&wait.has(e.coin)&&(e.skip?wait.get(e.coin)>=0:wait.get(e.coin)<0)){e.held=true;return false}
 if(e.held){e.held=false;if(e.skip)e.at=Date.now()}return true})}
function rows(){return shown().sort((a,b)=>b.at-a.at).slice(0,60).map(e=>{const row=el('div','fl '+e.cls),mid=el('div','',e.title);
 if(e.sub)mid.append(el('small','',e.sub));row.append(el('i','',e.tag),mid,el('time','',hm(e.at)));return row})}
let top=0;
function mount(){if(card.hidden||!card.firstChild||(box&&box.parentNode===card))return;
 box=el('div','lf');box.addEventListener('scroll',()=>{top=box.scrollTop});card.append(el('div','lfh','Live feed'),box);paint()}
function paint(){if(!box)return;const keep=top;box.replaceChildren(...rows());box.scrollTop=keep}
new MutationObserver(mount).observe(card,{childList:true});
/* the dashboard hands over every new state after it has sent the coins into the sandbox, and says when one is decided */
addEventListener('strain:state',e=>{take(e.detail);mount()});
addEventListener('strain:feed',paint);
mount();
})();
