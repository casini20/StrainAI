/* The rule library for visitors: the landing page and /start. It looks like the Rule presets page of the dashboard.
   Live presets come from the bot server (/presets); when it cannot be reached the built-in sets are shown, without results.
   It lives in a shadow root, so the styles of the page around it do not touch it. */
(()=>{
const DEF={tp:40,sl:15,hold:30,maxMc:500000};
/* as in rulesets.js */
const READY=[['balanced','Balanced',2,'The rules every new sandbox starts with.',{}],['careful','Careful',1,'Stricter checks, quick exits.',{tp:30,sl:10}],['shield','Rug shield',1,'The tightest safety checks on creator, insiders and holders.',{sl:12}],['deep','Deep liquidity',1,'Bigger pools and more holders, so selling is easier.',{maxMc:2000000,tp:30,sl:12,hold:45}],['scalper','Scalper',2,'Small targets, tight stop, out within minutes.',{tp:20,sl:8,hold:8}],['bold','Bold',3,'Looser checks, bigger targets.',{tp:60,sl:20}],['micro','Micro cap',3,'Only very small coins: larger swings both ways.',{maxMc:100000,tp:80,sl:20,hold:20}],['runner','Let it run',3,'Wide stops and a long time limit for the rare big mover.',{tp:150,sl:20,hold:90}]]
 .map(([id,name,risk,note,r])=>({id:'g-'+id,name,risk,note,group:'ready',rules:{...DEF,...r}}));
const TABS=[['all','All'],['learned','Learned'],['ready','Ready-made'],['community','Community']];
const ORDERS=[['best','Recommended'],['trades','Most trades'],['profit','Most profit'],['win','Highest win rate'],['avg','Best per trade'],['drop','Smallest drop']];
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const num=v=>Number(v).toLocaleString('en-US'),pp=v=>(v>0?'+':'')+v.toFixed(Math.abs(v)>=100?0:1)+'%';
const amount=v=>v>=1e6?+(v/1e6).toFixed(1)+'M':Math.round(v/1e3)+'K';
function spark(c){if(!c||c.length<3)return'<svg class="spk" viewBox="0 0 200 44" preserveAspectRatio="none" aria-label="Not enough trades for a line"><line x1="0" x2="200" y1="22" y2="22" stroke="#2e2e2e" stroke-dasharray="3 5" vector-effect="non-scaling-stroke"/></svg>';
 const lo=Math.min(0,...c),sp=Math.max(0,...c)-lo||1,X=i=>(i/(c.length-1)*200).toFixed(1),Y=v=>(41-(v-lo)/sp*38).toFixed(1),col=c[c.length-1]>=0?'#3ddc97':'#ff6b81',d=c.map((v,i)=>(i?'L':'M')+X(i)+' '+Y(v)).join('');
 return`<svg class="spk" viewBox="0 0 200 44" preserveAspectRatio="none" role="img" aria-label="Replay result over time"><path d="${d}L200 ${Y(0)}L0 ${Y(0)}Z" fill="${col}" opacity=".12"/><line x1="0" x2="200" y1="${Y(0)}" y2="${Y(0)}" stroke="#2e2e2e" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`}
const CSS=`*{box-sizing:border-box}
dialog{width:min(1040px,95vw);max-width:none;height:min(820px,90vh);max-height:none;padding:0;background:#000;color:#f4f4f4;border:1px solid #2e2e2e;border-radius:18px;font:13px/1.45 "Inter Tight",Inter,system-ui,sans-serif;overscroll-behavior:contain}dialog::backdrop{background:rgba(0,0,0,.8)}
.in{height:100%;overflow:auto;padding:0 22px 22px}.top{position:sticky;top:0;z-index:2;background:#000;padding:20px 0 12px}.h{display:flex;justify-content:space-between;gap:16px}h3{margin:0;font-size:22px}p{margin:4px 0 0;color:#858585}
button,select,input{font:inherit;color:inherit}button,select{cursor:pointer}.x{flex:none;width:34px;height:34px;border-radius:50%;border:1px solid #2e2e2e;background:none}
.f{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}input{flex:1 1 220px;background:#070809;border:1px solid #2e2e2e;border-radius:10px;padding:9px 12px}.seg{display:flex;flex-wrap:wrap;gap:4px}.seg button{background:none;border:1px solid #2e2e2e;border-radius:99px;padding:6px 13px;color:#858585}.seg button.on{background:#f4f4f4;border-color:#f4f4f4;color:#000}
label{display:flex;align-items:center;gap:6px;color:#858585}select{background:#070809;border:1px solid #2e2e2e;border-radius:8px;padding:6px 8px;color:#f4f4f4}
.count{margin:4px 0 12px;font-weight:600;font-size:15px}.count small{margin-left:8px;font-weight:400;font-size:12px;color:#858585}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
article{display:flex;flex-direction:column;gap:10px;background:#070809;border:1px solid #1b1b1b;border-radius:16px;padding:16px}article:hover{border-color:#333}article.sel{border-color:#3ddc97}
.n{display:flex;justify-content:space-between;gap:8px;align-items:center}.n b{font-size:15px}.risk{display:inline-flex;gap:3px;align-items:flex-end}.risk i{width:4px;height:6px;border-radius:2px;background:#2e2e2e}.risk i+i{height:9px}.risk i+i+i{height:12px}.risk i.f1{background:#f4f4f4}
.pv{font-size:11px;background:#123527;color:#3ddc97;border-radius:99px;padding:2px 8px;white-space:nowrap}.by,.t{color:#858585;font-size:12px}.note{color:#999;min-height:36px}
.spk{width:100%;height:44px;display:block}.s{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}.s small{display:block;color:#858585;font-size:11px}.s b{font:500 13px "IBM Plex Mono",ui-monospace,monospace}.up{color:#3ddc97}.dn{color:#ff6b81}
.tags{display:flex;flex-wrap:wrap;border:1px solid #1b1b1b;border-radius:6px;overflow:hidden;width:max-content;max-width:100%}.tags span{font:11px "IBM Plex Mono",ui-monospace,monospace;color:#858585;padding:5px 10px;box-shadow:1px 0 0 #1b1b1b}
.use{margin-top:auto;border:0;border-radius:10px;padding:10px;background:#3ddc97;color:#04150d;font-weight:600}
.empty{grid-column:1/-1;color:#858585}
@media(max-width:600px){.in{padding:0 14px 14px}.top{position:static}.g{grid-template-columns:minmax(0,1fr)}}`;
let root,dlg,lib=null,tab='all',order='best',least=0,find='',opts={};
const takes=s=>s.kept||0;
function shown(){const q=find.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const a=lib.presets.filter(s=>(tab==='all'||s.group===tab)&&takes(s)>=least&&q.every(w=>(s.name+' '+(s.by||'StrainAI')+' '+(s.note||'')+' '+['','low','medium','high'][s.risk||0]+' '+s.group).toLowerCase().includes(w)));
 if(order==='best')return a;const v=s=>order==='trades'?takes(s):takes(s)?({profit:s.total,win:s.win,avg:s.avg,drop:s.dd}[order]??-1e9):-1e9;
 return a.sort((x,y)=>v(y)-v(x)||takes(y)-takes(x))}
const card=s=>{const r=s.rules,st=lib.live&&s.kept!=null;
 return`<article class="${s.id===opts.selected?'sel':''}"><div class="n"><b>${esc(s.name)}</b>${s.proven?'<span class="pv">Held up</span>':`<span class="risk" aria-label="Risk ${['','low','medium','high'][s.risk||0]}">${[1,2,3].map(i=>`<i class="${i<=s.risk?'f1':''}"></i>`).join('')}</span>`}</div>
 <span class="by">by ${esc(s.group==='community'?s.by||'a member':'StrainAI')}</span><span class="note">${esc(s.note)}</span>
 ${st?`${spark(s.curve)}<div class="s"><span><small>Takes</small><b>${s.kept}</b></span><span><small>Won</small><b>${s.kept?Math.round(s.win*100)+'%':'–'}</b></span><span><small>Per trade</small><b class="${s.kept?(s.avg>0?'up':s.avg<0?'dn':''):''}">${s.kept?pp(s.avg):'–'}</b></span></div><span class="t">Tested on ${num(lib.coins)} coins</span>`:''}
 ${r?`<div class="tags"><span>TP ${r.tp}%</span><span>SL ${r.sl}%</span><span>${r.hold}m</span><span>cap $${amount(r.maxMc)}</span></div>`:''}
 <button type="button" class="use" data-use="${esc(s.id)}">${s.id===opts.selected?'Selected':'Use preset'}</button></article>`};
function list(){const q=s=>root.querySelector(s);
 q('.seg').innerHTML=TABS.map(([k,l])=>`<button type="button" data-tab="${k}" class="${tab===k?'on':''}" aria-pressed="${tab===k}">${l}</button>`).join('');
 q('.sub').textContent=!lib?'Loading the live library…':lib.live?'Presets learn from the trades of all sandboxes. Past results do not predict future ones.':'The live library cannot be reached right now. These are the built-in sets.';
 if(!lib){q('.count').textContent='';q('.g').innerHTML='';return}
 const a=shown();q('.count').innerHTML=`${a.length} preset${a.length===1?'':'s'}${lib.live?`<small>library tested on ${num(lib.coins)} coins</small>`:''}`;
 q('.g').innerHTML=a.map(card).join('')||'<div class="empty">No preset matches your search or filter.</div>'}
function make(){const host=document.createElement('div');document.body.appendChild(host);root=host.attachShadow({mode:'open'});
 root.innerHTML=`<style>${CSS}</style><dialog aria-label="Rule presets"><div class="in"><div class="top"><div class="h"><div><h3>Rule presets</h3><p class="sub"></p></div><button type="button" class="x" aria-label="Close">✕</button></div>
 <div class="f"><input type="search" placeholder="Search presets: careful, scalper, held up…" aria-label="Search presets" autocomplete="off"><div class="seg" role="group" aria-label="Show"></div></div>
 <div class="f"><label>Sort by<select class="o">${ORDERS.map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></label><label>Trades<select class="m"><option value="0">Any</option><option value="10">10 or more</option><option value="30">30 or more</option><option value="100">100 or more</option></select></label></div></div>
 <div class="count"></div><div class="g"></div></div></dialog>`;
 dlg=root.querySelector('dialog');
 dlg.addEventListener('input',e=>{const t=e.target;if(t.type==='search')find=t.value;else if(t.className==='o')order=t.value;else if(t.className==='m')least=+t.value;list()});
 dlg.addEventListener('click',e=>{if(e.target===dlg)return dlg.close();const b=e.target.closest('button');if(!b)return;
  if(b.className==='x')dlg.close();else if(b.dataset.tab){tab=b.dataset.tab;list()}else if(b.dataset.use){const p=lib.presets.find(x=>x.id===b.dataset.use);dlg.close();opts.onUse(p)}})}
async function open(o){opts=o;if(!dlg)make();list();dlg.showModal();if(lib&&lib.live)return;
 try{const r=await fetch('/presets',{headers:{'ngrok-skip-browser-warning':'1'},signal:AbortSignal.timeout(8000)});if(!r.ok)throw 0;const j=await r.json();if(!j.presets.length)throw 0;lib={...j,live:true}}catch(e){lib={presets:READY,live:false}}
 list()}
window.ruleLib=open;
})();
