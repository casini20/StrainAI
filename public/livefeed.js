/* Shows the bot log in the dashboard card as a live feed, like the one on the landing page. */
(()=>{
const card=document.getElementById('trader');if(!card)return;
const css=document.createElement('style');
css.textContent=`
.trader pre.lf{white-space:normal;overflow:auto;font-family:inherit}
.trader pre.lf .fl{display:flex;align-items:flex-start;gap:8px;padding:6px 0;text-indent:0;border-top:1px solid var(--ln);font-size:12px;line-height:1.5}
.lf i{font-style:normal;font-size:10px;font-weight:700;width:44px;flex:none;text-align:center;border-radius:5px;padding:1px 0;background:#8883;color:var(--mu)}
.lf .fl.up i{background:#3ddc9722;color:var(--up)}.lf .fl.dn i{background:#ff6b8122;color:var(--dn)}.lf .fl.buy i{background:#4da3ff22;color:#4da3ff}
.lf .fl .tx{display:block;flex:1;min-width:0;padding:0;border:0;text-indent:0;overflow-wrap:anywhere}
.lf time{flex:none;color:var(--mu);font-size:11px}`;
document.head.append(css);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
/* the server writes each line as "HH:MM:SS message", in UTC */
const clock=s=>new Date(new Date().toISOString().slice(0,10)+'T'+s+'Z').toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
function kind(m){let x;
 if(x=m.match(/^BOUGHT (.*)/))return['BUY','buy',x[1]];
 if(x=m.match(/^SOLD (.*)/))return['SOLD',/result -/.test(m)?'dn':'up',x[1]];
 if(x=m.match(/^skipped (.*)/))return['SKIP','',x[1]];
 if(/^(WARNING|error|could not|no price|no clear)/.test(m))return['ALERT','dn',m.replace(/^WARNING: /,'')];
 return['BOT','',m]}
function paint(){const pre=card.querySelector('pre:not(.lf)');if(!pre)return;
 const rows=[...pre.children].map(s=>{const t=s.textContent,p=t.match(/^(\d\d:\d\d:\d\d) ([\s\S]*)$/),[tag,cls,text]=kind(p?p[2]:t);
  const row=el('span','fl '+cls);row.append(el('i','',tag),el('span','tx',text),el('time','',p?clock(p[1]):''));return row});
 pre.classList.add('lf');pre.replaceChildren(...rows)}
new MutationObserver(paint).observe(card,{childList:true});paint();
})();
