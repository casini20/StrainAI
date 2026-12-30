/* Vercel build: same steps as before, plus the new robot art on the dashboard and setup page. */
const fs=require('fs');
const edit=(f,fn)=>fs.writeFileSync(f,fn(fs.readFileSync(f,'utf8')));
fs.copyFileSync('public/index.html','public/dashboard.html');
fs.copyFileSync('public/welcome/index.html','public/index.html');
/* one accent colour per agent */
const recolor=h=>h.replace(/const PAL=\[[^\]]*\],EXTRA=\{[^}]*\}/,()=>"const PAL=['#2dd4bf','#ff4d6d','#f5bd4f','#3b8bff','#2ee6c0','#a3e635','#a78bfa','#ff7a45'],EXTRA={in:'#22d3ee',core:'#7c83ff',exit:'#ffab2e',watch:'#9be8f5',vault:'#b4a7ff'}");
const hook=html=>{const mark='o=o||BASE;';if(!html.includes(mark))throw new Error('robot() not found');
 return html.replace(mark,()=>mark+'if(window.strainRobot)return window.strainRobot(c,x,y,R,col,glyph,st,t,ph,o,V.fx);').replace('<head>','<head><script src="/robots.js"></script>')};
/* bigger agents, labels moved down to match, fibre links. A missed spot is skipped, not fatal. */
const network=h=>[['robot(cx,x,y+R*.12,R*.92,','robot(cx,x,y+R*.05,R*1.05,'],['R=R0*(core?1.75:n.ag?1:.85)','R=R0*(core?1.5:n.ag?1:.85)'],['w<1200?w*.235:w*.34','w<1200?w*.265:w*.34'],['(w/2+R+230)/w,.6,.855','(w/2+R+230)/w,.6,.9'],['R*(core?2.15:1.45)','R*(core?1.75:1.6)'],['cx.stroke();cx.setLineDash([])})}','window.strainLink?strainLink(cx,e,c1,c2,colOf(e.a),colOf(e.b)):cx.stroke();cx.setLineDash([])})}']].reduce((s,[a,b])=>{if(!s.includes(a)){console.warn('skipped: '+a);return s}return s.replace(a,()=>b)},h);
/* cards under each agent; both edits or neither, so the page can't end up half-patched */
const cards=h=>{const A=' if(V.labels){const s=(core?',B='\n cx.globalAlpha=1;HIT.push({x,y,r:R*1.7';if(!h.includes(A)||!h.includes(B)){console.warn('skipped: cards');return h}
 return h.replace(A,()=>" if(window.strainCard&&V.labels)strainCard(cx,x,ty,nodeName(n),V.stats?sub(n):'',gy,col,dis,small,n.ag?onScreen().st[n.i]:null);else{"+A.slice(1)).replace(B,()=>'}'+B)};
/* skin picker inside the existing Customize panel. All edits or none. */
const skins=h=>{
 const swap=[["...(LOOK[id]||{})});","...(LOOK[id]||{}),id});"],
  ["if(typeof o.a==='boolean')r.a=o.a;return r}","if(typeof o.a==='boolean')r.a=o.a;if(typeof o.sk==='string'&&/^[a-z]{2,8}$/.test(o.sk))r.sk=o.sk;return r}"],
  ["function skinOf(key,id){","function skinOf(key,id){if(key[0]==='t'){const k=strainSkins(id)[+key.slice(1)];return k?{...BASE,...k,id}:null}"],
  ["const sameSkin=(l,k,col)=>l.m===k.m&&l.e===k.e&&l.t===k.t&&l.g===k.g&&col===k.c;","const sameSkin=(l,k,col)=>(l.sk||'')===(k.sk||'');"],
  ["${lsl('g','Glow',l.g,0,100,5,v=>v+'%')}",""],
  ["else setLook(id,{m:k.m,e:k.e,t:k.t,c:k.c,g:k.g});","else setLook(id,{m:k.m,e:k.e,t:k.t,c:k.c,g:k.g,sk:k.sk||null});"],
  ["{m:null,e:null,t:null,c:null,g:null}","{m:null,e:null,t:null,c:null,g:null,sk:null}"]];
 const cut=[[' <div class="fld"><span>Skin catalog',' <details class="ft"'," <div class=\"fld\"><span>Skins</span><div class=\"skg\">${strainSkins(id).map((k,i)=>skinCard('t'+i,k,l,col,false)).join('')}</div></div>\n"],
  [' <div class="fld"><span>Colour</span>'," ${lsl('g'",""]];
 const miss=swap.map(p=>p[0]).concat(...cut.map(p=>p.slice(0,2))).filter(a=>!h.includes(a));
 if(miss.length){console.warn('skipped: skins',miss);return h}
 for(const[a,z,put]of cut){const i=h.indexOf(a),j=h.indexOf(z,i);h=h.slice(0,i)+put+h.slice(j)}
 return swap.reduce((s,[a,z])=>s.replace(a,()=>z),h)};
/* cleaner sandbox. Each feature applies whole or is skipped. */
const look2=h=>[
 [["function edges(t,dt){","function edges(t,dt){window.strainCaps&&strainCaps(cx,C,V.layout,by,R0);"]],
 [[" if(V.fx)f.tr.forEach((p,j)=>{"," if(window.strainCoin){strainCoin(cx,x,y,f,R0,C,V.tokens);continue}\n if(V.fx)f.tr.forEach((p,j)=>{"]],
 [["if(f.stop===i){n.st=-1;","if(f.stop===i){window.strainDrop&&strainDrop(n,f.sym);n.st=-1;"],["}else{n.st=1;n.stT=T+1100}}","}else{window.strainPass&&strainPass(n);n.st=1;n.stT=T+1100}}"],["function bubble(t){","function bubble(t){window.strainFx&&strainFx(cx);"]],
 [["const halo=cx.createRadialGradient(x,y,R*.5,x,y,R*(core?3:2.1));","if(window.strainPad)strainPad(cx,x,y,R,colOf(n),st,C,core);else{const halo=cx.createRadialGradient(x,y,R*.5,x,y,R*(core?3:2.1));"],["cx.arc(x,y,R*(core?3:2.1),0,6.283);cx.fill();","cx.arc(x,y,R*(core?3:2.1),0,6.283);cx.fill()}"]]
].reduce((s,pairs)=>{const miss=pairs.filter(([a])=>!s.includes(a));if(miss.length){console.warn('skipped: sandbox',miss[0][0]);return s}return pairs.reduce((t,[a,z])=>t.replace(a,()=>z),s)},h);
/* tokens as light trails: loaded after robots.js, whose coins and pass/reject popups it replaces */
const trails=h=>h.replace('<script src="/robots.js"></script>',m=>m+'<script src="/token-trails.js"></script>');
edit('public/dashboard.html',h=>look2(skins(cards(network(recolor(trails(hook(h))))))).replace(/<\/body>(?![\s\S]*<\/body>)/,'<script src=/livefeed.js></script></body>'));
edit('public/start/index.html',hook);
/* Vercel Web Analytics on every page but the owner's. Only the page path is sent: what follows ? or # can hold
   sign-in tokens and payment ids. */
const stats="<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};va('beforeSend',function(e){return Object.assign({},e,{url:e.url.split(/[?#]/)[0]})})</script><script defer src=\"/_vercel/insights/script.js\"></script>";
for(const p of['index','dashboard','login/index','start/index','checkout/index','profile/index','upgrade/index','welcome/index','terms/index','privacy/index','affiliates/index','affiliates/dashboard/index'])edit(`public/${p}.html`,h=>h.includes('/_vercel/insights/')?h:h.replace('</head>',()=>stats+'</head>'));
