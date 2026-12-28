/* Front-facing agents with the old sandbox's bob and blink. build.js hooks robot() and the node labels to call this. */
(()=>{
const INK='#0b0d1c';
const mix=(h,p)=>{const n=parseInt(h.slice(1),16),f=v=>Math.round(p>0?v+(255-v)*p:v*(1+p));return`rgb(${f(n>>16)},${f(n>>8&255)},${f(n&255)})`};
/* badge: shell colour, accent, eye shape */
const BOT={IN:['#dbe4fa','#22d3ee','pill'],1:['#c8d4ec','#2dd4bf','soft'],2:['#d92f49','#ff6b7d','angry'],3:['#8f99b5','#ffc74d','soft'],4:['#2b66dd','#8fd6ff','angry'],5:['#1fa9a4','#62f5df','pill'],6:['#2c3854','#6dff8a','pill'],7:['#c6b4ff','#8b5cf6','goggle'],8:['#a11d33','#6fbcff','angry'],'★':['#cfc9ff','#8d7bff','angry'],W:['#dfe6fa','#38bdf8','iris'],EX:['#f2a01e','#5ee7ff','wide'],H:['#cdd7f2','#7cc4ff','pill']};
/* five skins per bot: original, three finishes and one special outfit */
const FIN={night:['#2b3356'],ice:['#eef6ff','#38bdf8'],gold:['#e6a92b','#fff1a8']};
const SP={IN:['Astronaut','#f4f6fb','#ff8a3d'],1:['Ranger','#a9a06a','#ffd23f'],2:['Police','#274690','#ffd23f'],3:['Hacker','#2a3145','#39ff88'],4:['Shark','#5f7d9c','#bff4ff'],5:['Banker','#3a4258','#ffd23f'],6:['Rave','#5a2390','#ff4fd8'],7:['Professor','#7a5fc0','#ffd23f'],8:['Samurai','#34313c','#ff5a4d'],'★':['Emperor','#e9b23a','#fff3c4'],W:['Night Eye','#262b40','#ff4d61'],EX:['Pilot','#8a5a38','#ffd23f'],H:['Pharaoh','#d9ad4e','#35c9d6']};
const gid=id=>({in:'IN',core:'★',exit:'EX',watch:'W',vault:'H'})[id]||String(+id.slice(1)+1);
window.strainSkins=id=>[['Original',''],['Midnight','night'],['Arctic','ice'],['Gold','gold'],[(SP[gid(id)]||SP['★'])[0],'sp']].map(([n,sk])=>({n,sk}));
window.strainRobot=(c,x,y,R,col,glyph,st,t,ph,o)=>{
 const g=o&&o.id&&BOT[gid(o.id)]?gid(o.id):BOT[glyph]?String(glyph):'★',sk=(o&&o.sk)||'',sp=sk==='sp',fin=sp?SP[g].slice(1):FIN[sk];
 let [shell,acc,shape]=BOT[g];if(fin){shell=fin[0];acc=fin[1]||acc}else if(o&&o.c&&(sk==='tint'||(!o.id&&o.n!=='Rookie')))shell=o.c;
 const still=!t||(o&&o.a===false)||matchMedia('(prefers-reduced-motion:reduce)').matches,T=still?0:t/620+ph;
 const blink=!still&&(t+ph*900)%4200<130,look=still?0:Math.sin(t/1100+ph)*2.5,sway=still?0:Math.sin(T)*2.5;
 const f=(d,k,w=3)=>{const p=new Path2D(d);c.fillStyle=k;c.fill(p);if(w){c.lineWidth=w;c.strokeStyle=INK;c.stroke(p)}};
 const l=(d,k,w)=>{c.lineWidth=w;c.strokeStyle=k;c.stroke(new Path2D(d))};
 const O=(a,b,rx,ry=rx)=>`M${a-rx} ${b}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0Z`;
 const B=(a,b,w,h,r)=>`M${a+r} ${b}h${w-2*r}q${r} 0 ${r} ${r}v${h-2*r}q0 ${r} ${-r} ${r}h${2*r-w}q${-r} 0 ${-r} ${-r}v${2*r-h}q0 ${-r} ${r} ${-r}Z`;
 const G=(k,a,b)=>{const q=c.createLinearGradient(-24,a,24,b);q.addColorStop(0,mix(k,.38));q.addColorStop(.5,k);q.addColorStop(1,mix(k,-.45));return q};
 const both=fn=>[-1,1].forEach(fn);
 c.save();c.translate(x,y);c.scale(R/55,R/55);c.lineJoin=c.lineCap='round';
 f(O(0,81,32,5),'rgba(0,0,0,.5)',0);
 c.translate(!still&&st===-1?Math.sin(t/35)*2:0,still?0:Math.sin(T)*2.4-(st===1?Math.abs(Math.sin(t/130))*5:0));
 if(g==='W'){ /* hovering one-eyed drone */
  f(`M-10 36L0 ${52+(still?0:Math.sin(t/70)*5)}L10 36Z`,acc,0);l('M0-48V-66',INK,6);f(O(0,-70,6),acc);
  both(s=>f(B(s*48-9,-20+s*sway,18,32,8),G(shell,-20,14)));f(O(0,-6,45),G(shell,-50,40));f(O(0,-6,30),'#0d1226');
  const h=blink?2:st===1?9:21;f(O(look*2,-6,21,h),st===-1?'#ff5570':acc,0);f(O(look*2,-6,10,Math.min(10,h)),'#08152b',0);f(O(look*2-7,-13,4),'#fff',0);
  for(let i=0;i<12;i++){const a=i*.524;l(`M${Math.cos(a)*35} ${-6+Math.sin(a)*35}L${Math.cos(a)*40} ${-6+Math.sin(a)*40}`,INK,2)}
  both(q=>{f(O(q*48,-4+q*sway,6),'#0d1226',2);f(O(q*48,-4+q*sway,2.5),acc,0)});f(B(-19,30,38,15,6),'#0d1226',2.5);f(O(-10,37.5,3.5),still||(t%1400)<800?'#ff4d61':'#5a1d27',0);
  c.fillStyle='#fff';c.font='800 10px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('LIVE',6,38);
  c.restore();return}
 const tx=(v,a,b,n,k)=>{c.fillStyle=k;c.font=`800 ${n}px system-ui,sans-serif`;c.textAlign='center';c.textBaseline='middle';c.fillText(v,a,b)};
 if(g==='1'){f(B(-37,8,74,42,15),G('#2b7a5e',8,50));f(B(-40,2,80,13,6),'#c9a46a',2.5)}
 if(g==='★')f('M-28 14Q-60 42-54 74Q-27 62 0 74Q27 62 54 74Q60 42 28 14Z',G(sp?'#b3202f':'#4a32a8',14,74));
 /* legs, arms, torso */
 both(s=>{f(B(s*13-7,46,14,22,6),G(shell,46,68));f(B(s*15-12,64,24,14,6),G(g==='EX'?'#2b2b36':shell,64,78))});
 both(s=>{const h=40+s*sway,d=`M${s*20} 22Q${s*36} 24 ${s*38} ${h}`;l(d,INK,16);l(d,mix(shell,-.18),10);f(O(s*39,h+4,9),G(shell,h-5,h+13))});
 if(g==='3'){f('M-28 12Q0 6 28 12L34 62Q0 70-34 62Z',G('#b98545',8,66));f('M-22 12L0 30L-14 36ZM22 12L0 30L14 36Z','#8a5f2c',2);l('M0 32V64',INK,2)}
 else{f('M-25 14Q0 6 25 14L20 50Q0 60-20 50Z',G(shell,8,56));
  if(g==='6'){f(B(-13,22,26,20,5),'#0d1226',2.5);[0,1,2,3].forEach(i=>{const h=4+11*Math.abs(Math.sin((still?1:t/260)+i*1.4));f(B(-10+i*5.4,39-h,3.6,h,1),acc,0)})}
  else{f(O(0,31,11),'#0d1226',2.5);
   if(g==='★')f('M0 20L3 28L11 31L3 34L0 42L-3 34L-11 31L-3 28Z','#fff',0);
   else if(g==='4')f('M0 23q9 11 0 16q-9-5 0-16Z',acc,0);
   else if(g==='5'){f(O(0,31,7),acc,0);f('M0 31V24A7 7 0 0 1 7 31Z','#fff',0)}
   else if(g==='EX')l('M-6 26l5 5l-5 5M1 26l5 5l-5 5',acc,3);
   else if(g==='H')both(s=>l(`M-6 ${31+s*4}h12`,acc,3));
   else f(O(0,31,4.5),acc,0)}}
 /* head pieces that sit behind */
 if(g==='2')both(s=>f(`M${s*38}-56L${s*48}-88L${s*16}-70Z`,G(shell,-88,-56)));
 if(g==='4'){both(s=>f(`M${s*28}-66L${s*60}-90L${s*48}-58L${s*62}-50L${s*40}-34Z`,G(shell,-90,-34)));f('M-10-66L0-100L10-66Z',G(shell,-100,-66))}
 if(g==='5'){l('M0-70V-78',INK,6);f('M-10-76L0-96L10-76Z',acc)}
 if(g==='7')both(s=>{const d=`M${s*16}-68q${s*4}-24 ${s*22}-20q${s*8} 4 ${s*2} 10`;l(d,INK,10);l(d,shell,5)});
 if(g==='8'){f('M-8-70L0-96L8-70Z',G(shell,-96,-70));both(s=>f(B(s*34-13,10,26,20,8),G('#6e1224',10,30)))}
 if(g==='EX'){both(s=>f(`M${s*40}-52L${s*72}-66L${s*58}-44L${s*68}-38L${s*40}-20Z`,G(shell,-66,-20)));f('M-12-68L12-96L12-66Z',G(shell,-96,-66))}
 if(g==='IN'){l('M0-70V-82',INK,6);c.beginPath();c.ellipse(0,-88,16,6,0,0,6.283);c.lineWidth=3.5;c.strokeStyle=acc;c.stroke();f(O(0,-88,4.5),acc,2)}
 /* ears, helmet, visor */
 both(s=>f(g==='H'?O(s*47,-32,13):B(s*45-7,-44,14,24,6),G(g==='6'?acc:shell,-46,-18)));
 f(g==='8'?'M-50-30L-44-66L-20-76H20L44-66L50-30L34 8H-34Z':g==='5'||g==='H'?B(-45,-72,90,80,g==='H'?18:32):'M-45-31Q-45-73 0-73Q45-73 45-31Q45 8 0 8Q-45 8-45-31Z',G(shell,-74,10));
 l('M-32-56q9-12 24-13','rgba(255,255,255,.6)',5);
 if(shape!=='goggle'){f(B(-35,-52,70,40,18),'#0d1226');l('M-26-44q5-5 14-5','rgba(255,255,255,.18)',4)}
 /* eyes */
 const k=st===-1?'#ff5570':acc,Y=-32;
 both(s=>{const X=s*15+look;
  if(shape==='goggle'){f(O(s*17,Y,17),'#0d1226',4);l(O(s*17,Y,17),shell,2);if(blink||st===1)return l(`M${s*17-8} ${Y+2}q8-10 16 0`,'#5ee7ff',4);f(O(s*17+look,Y,9),st===-1?k:'#5ee7ff',0);f(O(s*17+look-3,Y-3,3),'#fff',0);return}
  c.shadowColor=k;c.shadowBlur=7;
  if(blink)l(`M${X-7} ${Y}h14`,k,4);
  else if(st===1)l(`M${X-8} ${Y+4}q8-13 16 0`,k,5);
  else if(shape==='angry'||st===-1)f(`M${X+s*11} ${Y-10}L${X-s*9} ${Y-1}Q${X-s*6} ${Y+10} ${X+s*6} ${Y+7}Z`,k,0);
  else if(shape==='soft')f(`M${X-9} ${Y-3}Q${X} ${Y-12} ${X+9} ${Y-3}Q${X} ${Y+13} ${X-9} ${Y-3}Z`,k,0);
  else if(shape==='wide')f(B(X-10,Y-6,20,12,6),k,0);
  else f(B(X-6,Y-10,12,21,6),k,0);
  c.shadowBlur=0});
 if(g==='7')l('M-1-32h2',INK,5);
 /* role pieces in front */
 const hy=40+sway;
 if(g==='1'){ /* Scout: hood, binoculars, map and a big magnifier that sweeps */
  if(!sp)f('M-52 12Q-60-62-4-92Q8-98 8-86Q60-66 52 12Q40 0 37-22Q34-58 0-58Q-34-58-37-22Q-40 0-52 12Z',G('#1f9e92',-96,12));if(!sp)l('M-45 0Q-52-54-6-84','rgba(255,255,255,.35)',3);
  l('M-17 13L-9 30M17 13L9 30',INK,3);both(q=>{f(B(q*10-9,27,18,19,6),'#1d2238');f(O(q*10,41,5),acc,1.5)});f(B(-3,31,6,6,2),'#1d2238',1.5);
  f(`M-72 ${hy-10}l11-4l11 4l11-4v27l-11 4l-11-4l-11 4Z`,'#f4e3b8',2.5);l(`M-67 ${hy+11}q7-14 13-5t11-12`,'#e5484d',2.5);f(O(-43,hy-7,3.5),'#e5484d',1.5);
  const m=22+(still?0:Math.sin(t/900)*7);l(`M40 ${hy+6}L${m+13} -15`,INK,12);l(`M40 ${hy+6}L${m+13} -15`,'#c99a4a',7);
  f(O(m,-32,21),'#0d1226',0);if(blink)l(`M${m-10}-32h20`,acc,5);else{f(O(m,-32,10,13),'#8ffcf0',0);f(O(m-3,-37,3.5),'#fff',0)}
  l(O(m,-32,21),INK,10);l(O(m,-32,21),'#ffd36a',5.5);l(`M${m-13}-38q3-9 13-11`,'rgba(255,255,255,.8)',3)}
 if(g==='3'){l(O(15,-32,14),acc,3.5);if(!sp){f(O(0,-60,56,10),G('#8a5a2a',-70,-50));f('M-31-62L-26-90Q0-78 26-90L31-62Q0-54-31-62Z',G('#a06a32',-92,-56));l('M-30-66q30 9 60 0','#3d2710',6)}}
 if(g==='IN'){f(O(54,hy-4,15),'#ffc933');l(O(54,hy-4,9),'#a86f00',2.5);l(`M54 ${hy-10}v12`,'#a86f00',3)}
 if(g==='2'){f(`M-62 ${hy-20}L-44 ${hy-26}L-26 ${hy-20}Q-28 ${hy+8}-44 ${hy+16}Q-60 ${hy+8}-62 ${hy-20}Z`,G('#e23a54',hy-26,hy+16));l(`M-51 ${hy-7}l5 6l10-12`,'#fff',4)}
 if(g==='5'){[0,1,2].forEach(i=>f(O(54,hy+8-i*8,13,5),'#ffc933',2.5))}
 if(g==='7'){f('M-25 14L-7 13L0 34L7 13L25 14L23 54H4L0 36L-4 54H-23Z','#f7f5ff',2.5);l('M-17 24v11',acc,3);l('M-12 26v9','#ff5c8a',3);
  f(B(34,hy-22,40,32,5),'#141a33');l(`M40 ${hy+2}l8-8l7 4l13-14`,'#5ee7ff',3);f(O(68,hy-16,3),'#5dffa0',0)}
 if(g==='8'){f('M4 18L30 10L56 18Q54 52 30 68Q6 52 4 18Z',G('#d92f49',10,68));f(B(19,34,22,18,4),'#ffd9de',2.5);l('M23 34v-5a7 7 0 0 1 14 0v5',INK,4)}
 if(g==='★'){both(s=>f(B(s*31-12,11,24,16,8),G('#7c6bff',11,27)));f('M-27-66L-32-98L-14-84L0-102L14-84L32-98L27-66Q0-74-27-66Z',G('#d9d4ff',-102,-66));f(O(0,-80,5),'#4f8cff',2)}
 if(g==='EX'){f(B(36,hy-25,42,32,6),'#3a2708');tx('EXIT',57,hy-15,13,'#ffd23f');l(`M45 ${hy-2}h22m-7-6l7 6l-7 6`,'#ffd23f',3.5)}
 if(g==='H'){ /* History: clock, reading glasses, an open ledger and archive boxes */
  both(q=>l(O(q*15,-32,12,13),'#ffd98a',3));l('M-3-35h6','#ffd98a',3);
  if(!sp){f(O(0,-75,18),'#ffd36a');f(O(0,-75,13),'#fff',1.5);const a=still?1:t/700;[0,1,2,3].forEach(i=>f(O(Math.sin(i*1.571)*10,-75-Math.cos(i*1.571)*10,1.4),INK,0));
  l(`M0-75L${Math.sin(a)*9} ${-75-Math.cos(a)*9}`,INK,2.5);l(`M0-75L${Math.sin(a/12+2)*6} ${-75-Math.cos(a/12+2)*6}`,INK,3.5)}
  f('M-44 27Q-22 18 0 30Q22 18 44 27V60Q22 51 0 63Q-22 51-44 60Z','#8a4f2c');f('M-39 27Q-20 21-2 31V58Q-20 48-39 55Z','#fff6dc',1.5);f('M39 27Q20 21 2 31V58Q20 48 39 55Z','#fff6dc',1.5);
  [34,41,48].forEach(v=>{l(`M-33 ${v-3}q13-4 25 4`,'#7d86a3',2);l(`M33 ${v-3}q-13-4-25 4`,'#7d86a3',2)});
  const p=still?0:Math.abs(Math.sin(t/1300));f(`M0 31Q${28*p} ${31-14*(1-p)-6} ${36*p} ${28}V${54}Q${20*p} ${48} 0 58Z`,'#fffdf4',1.5);f('M7 56v16l5-5l5 5V54Z','#e5484d',1.5);
  both(q=>f(O(q*42,48,9),G(shell,40,57)));
  [0,1].forEach(i=>{f(B(32,68-i*14,34,13,3),i?'#4f7dff':'#3b5fd0',2.5);f(B(42,72-i*14,14,5,1.5),'#fff',0)})}
 /* shared hardware: seams, rivets, belt, knees, arm bands */
 l('M-25-66q25 5 50 0','rgba(11,13,28,.3)',2);if(g!=='1')both(q=>f(O(q*38,-53,2.5),'#fff',1.2));
 if(!'38H'.includes(g)){f(B(-21,47,42,7,3),'#1a1e33',2);f(B(-5,46,10,9,2),acc,1.5)}
 both(q=>{f(O(q*13,58,4),acc,1.5);l(`M${q*15-9} 74h18`,'rgba(255,255,255,.5)',2)});
 if(g!=='H')both(q=>l(`M${q*36-5} ${32+q*sway*.6}l10 ${q*4}`,acc,4));
 if(g==='IN'){f(O(0,31,13),'#06202b',2.5);l(O(0,31,7),'rgba(94,241,255,.5)',1.2);const a=still?.8:t/350;l(`M0 31L${Math.cos(a)*11} ${31+Math.sin(a)*11}`,acc,2.5);f(O(5,26,2),'#fff',0);
  f(B(-72,hy-24,36,17,6),acc,2.5);tx('NEW',-54,hy-15,11,'#04222b')}
 if(g==='2'){f(B(40,hy-22,28,36,3),'#f4f6ff',2.5);[-14,-8,-2].forEach(v=>l(`M45 ${hy+v}h18`,'#8a93a8',2));f(`M54 ${hy}l11 19H43Z`,'#ffd23f',2);tx('!',54,hy+12,12,INK)}
 if(g==='3'){f('M-4 13h8l3 16l-7 7l-7-7Z','#c0392b',1.5);[40,52].forEach(v=>f(O(-7,v,2.6),'#3d2710',0));f(B(38,hy-16,38,28,4),'#eaf2ff',2.5);f(O(47,hy-7,4.5),'#5b6b8c',0);f(`M40 ${hy+6}q7-11 14 0Z`,'#5b6b8c',0);tx('</>',65,hy-3,11,'#1d4ed8')}
 if(g==='4'){f(B(42,hy-24,24,42,10),'#081a3a');const w=17+(still?0:Math.sin(t/700)*7);f(B(45,hy+15-w,18,w,5),'#35d0ff',0);[hy-10,hy,hy+8].forEach(v=>l(`M45 ${v}h7`,'#fff',1.5));f(`M54 ${hy-40}q10 12 0 16q-10-4 0-16Z`,'#35d0ff',2)}
 if(g==='5'){f(O(-55,hy-8,17),'#fff',2.5);f(`M-55 ${hy-8}v-17a17 17 0 0 1 16 22Z`,'#ffc933',1.5);f(`M-55 ${hy-8}l16 5a17 17 0 0 1-27 9Z`,acc,1.5);f(B(-13,-92,26,11,5),'#0d1226',2);[-7,0,7].forEach(v=>f(O(v,-86.5,2.5),acc,0))}
 if(g==='6'){l('M-47-38Q-47-84 0-84Q47-84 47-38',INK,10);l('M-47-38Q-47-84 0-84Q47-84 47-38',acc,5);both(q=>f(B(q*48-9,-46,18,30,8),'#1a1e33'));
  f(`M55 ${hy-28}l13 17h-7v17h-12v-17h-7Z`,'#4ade80',2.5);f(`M-55 ${hy+14}l13-17h-7v-17h-12v17h-7Z`,'#ff5570',2.5)}
 if(g==='8'){f(B(-20,-99,40,17,8),'#0d1226',2.5);f(O(-9,-90.5,5),st===1?'#3b1620':'#ff4d61',0);f(O(9,-90.5,5),st===1?'#3ddc97':'#12352a',0);both(q=>[0,1].forEach(i=>l(`M${q*34-9+i*8} 27l8-13`,'#ffd23f',3.5)))}
 if(g==='★'){l(`M39 ${hy+6}L60 ${hy-24}`,INK,10);l(`M39 ${hy+6}L60 ${hy-24}`,'#e8b84a',5);f(`M46 ${hy-36}l12-10l20 24l-12 10Z`,'#c9963a',2.5);l('M-20 15Q0 27 20 15','#e8b84a',3.5)}
 /* special outfits */
 if(sp){
  if(g==='IN'){f(O(0,-36,55,50),'rgba(190,235,255,.16)');l('M-38-62q12-18 32-20','#fff',5);f(B(-30,6,60,9,4),acc,2.5)}
  if(g==='1'){f(O(0,-62,56,10),'#c9a46a');f('M-33-62Q-33-96 0-96Q33-96 33-62Q0-54-33-62Z','#d9b77c');l('M-32-68q32 9 64 0','#6b4a2b',6)}
  if(g==='2'){f('M-40-60Q-40-92 0-94Q40-92 40-60Q0-72-40-60Z','#1c2f66');f('M-46-59Q0-78 46-59Q30-50 0-56Q-30-50-46-59Z','#0d1226');f('M-9-88h18v10q-9 10-18 0Z','#ffd23f',2)}
  if(g==='3'){f('M-54 14Q-64-72 0-90Q64-72 54 14Q38 6 39-22Q38-60 0-60Q-38-60-39-22Q-38 6-54 14Z','#151a29');l('M-12 14v18M12 14v18',acc,2.5)}
  if(g==='4'){f('M-16-68Q2-112 34-106Q18-92 22-68Z','#7c9cbb');f('M-24 1l6 9l6-8l6 8l6-9l6 9l6-8l6 8l6-9Z','#fff',2)}
  if(g==='5'){f(O(0,-70,42,8),'#1b1f2e');f(B(-25,-106,50,36,4),'#1b1f2e');f(B(-25,-83,50,9,1),'#e5484d',0)}
  if(g==='6'){f('M-38-64Q-32-98 4-96Q38-94 40-62Q0-76-38-64Z',acc);f('M-34-68Q-64-72-70-58Q-52-54-32-60Z',acc)}
  if(g==='7'){f(B(-23,-78,46,13,3),'#1c1f33');f('M-48-80L0-98L48-80L0-64Z','#262b45');l('M32-77v22',acc,3);f(O(32,-52,4.5),acc,1.5)}
  if(g==='8'){both(q=>f(`M${q*14}-72Q${q*58}-82 ${q*54}-112Q${q*40}-90 ${q*6}-86Z`,'#e9b23a'));f(O(0,-72,8),acc)}
  if(g==='★'){f('M-31-66L-38-110L-17-88L0-116L17-88L38-110L31-66Q0-76-31-66Z','#ffd23f');[-38,0,38].forEach(v=>f(O(v,v?-110:-116,4.5),'#ff4d61',1.5))}
  if(g==='EX'){f('M-48-32Q-48-80 0-80Q48-80 48-32Q26-60 0-60Q-26-60-48-32Z','#5b3a22');both(q=>{f(O(q*17,-64,13,11),'#e9b23a',2.5);f(O(q*17,-64,8,6.5),'#bff4ff',0)})}
  if(g==='H'){f('M-52 16L-60-44Q-50-96 0-96Q50-96 60-44L52 16L35 8L39-44Q36-64 0-64Q-36-64-39-44L-35 8Z','#e9b23a');[-56,-42,-28,-14,0].forEach(v=>both(q=>l(`M${q*42} ${v}l${q*14} 2`,'#1f4e9e',4.5)));f(O(0,-80,7),acc,2)}}
 if(o&&o.b){f(O(0,31,11),'#0d1226',2.5);tx(o.b,0,32,11,'#fff')}
 c.restore()};
/* plain name box: no outline, no dot */
window.strainCard=(c,x,y,name,sub,glyph,col,off,narrow,tot)=>{
 const title=name.replace(/\b\w/g,m=>m.toUpperCase()),F=(s,w)=>`${w} ${s}px system-ui,sans-serif`,big=F(narrow?9.5:11.5,600),tiny=F(10,400);
 c.save();c.textAlign='center';c.font=big;let w=c.measureText(title).width;c.font=tiny;w=Math.max(w,c.measureText(sub).width)+18;
 const h=sub?32:20,top=y-13;c.beginPath();c.roundRect?c.roundRect(x-w/2,top,w,h,8):c.rect(x-w/2,top,w,h);c.fillStyle='rgba(20,22,32,.88)';c.fill();
 c.font=big;c.fillStyle=off?'#737a94':'#fff';c.fillText(title,x,top+14);if(sub){c.font=tiny;c.fillStyle='#8a90ab';c.fillText(sub,x,top+26)}
 if(tot&&tot.p+tot.f){c.fillStyle='#ff5570';c.fillRect(x-w/2+8,top+h-3,w-16,2);c.fillStyle='#22c55e';c.fillRect(x-w/2+8,top+h-3,(w-16)*tot.p/(tot.p+tot.f),2)}
 c.restore()};
})();
/* ---- sandbox: clean track, stage captions, status pads, readable coins ---- */
(()=>{
const FX=[],coin=(c,x,y,fill,edge,ch)=>{c.beginPath();c.arc(x,y,10,0,6.283);c.fillStyle=fill;c.fill();c.lineWidth=2;c.strokeStyle=edge;c.stroke();c.fillStyle='#17110a';c.font='800 11px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(ch,x,y+.5)};
window.strainCaps=(c,C,layout,by,R)=>{if(layout!=='circle')return;c.save();
 /* radar rings and a slow sweep (about 25 s a turn) behind the Decision Maker */
 const o=by.core,d=Math.hypot(by.a0.x-o.x,by.a0.y-o.y),ring=k=>{c.beginPath();c.arc(o.x,o.y,d*k,0,6.283)};
 if(c.createConicGradient){const g=c.createConicGradient(matchMedia('(prefers-reduced-motion:reduce)').matches?-2.6:performance.now()/4000,o.x,o.y);
  g.addColorStop(0,'rgba(90,140,255,0)');g.addColorStop(.17,'rgba(90,140,255,.16)');g.addColorStop(.171,'rgba(90,140,255,0)');c.fillStyle=g;ring(1.45);c.fill()}
 c.lineWidth=1;c.strokeStyle='rgba(120,150,255,.16)';[.55,1,1.45].forEach(k=>{ring(k);c.stroke()});
 c.strokeStyle='rgba(120,150,255,.07)';for(let i=0;i<8;i++){const x=Math.cos(i*.785)*d,y=Math.sin(i*.785)*d;c.beginPath();c.moveTo(o.x+x*.55,o.y+y*.55);c.lineTo(o.x+x*1.45,o.y+y*1.45);c.stroke()}
c.textAlign='center';c.font='700 10px system-ui,sans-serif';c.fillStyle=`rgba(${C.ink},.42)`;
 c.fillText('1  FIND',by.in.x,by.in.y-R*2.5);c.fillText('2  CHECK',(by.a0.x+by.a1.x)/2,by.a0.y-R*1.4);c.fillText('3  WATCH & SELL',by.watch.x,by.watch.y-R*2.5);c.restore()};
window.strainPad=(c,x,y,R,col,st,C,core)=>{const rx=R*(core?1.15:1);c.save();c.beginPath();c.ellipse(x,y+R*1.52,rx,rx*.27,0,0,6.283);
 c.fillStyle=`rgba(${C.ink},.08)`;c.fill();c.lineWidth=st?3:1.5;c.strokeStyle=st===1?C.up:st===-1?C.dn:col;c.globalAlpha*=st?1:.6;c.stroke();c.restore()};
/* coin with its ticker and how many of the eight checks it has passed */
window.strainCoin=(c,x,y,f,R,C,label)=>{c.save();coin(c,x,y,'#ffc93c','#fff0b8',String(f.sym).replace('$','')[0]||'?');
 if(label){const s=`${f.sym}  ${Math.min(8,f.k)}/8`;c.font='600 10.5px system-ui,sans-serif';const w=c.measureText(s).width+16;
  c.beginPath();c.roundRect?c.roundRect(x-w/2,y-34,w,19,9.5):c.rect(x-w/2,y-34,w,19);c.fillStyle='#151826';c.fill();c.lineWidth=1;c.strokeStyle='#ffc93c';c.stroke();c.fillStyle='#fff';c.fillText(s,x,y-24)}
 c.restore()};
window.strainDrop=(n,sym)=>FX.push({n,ch:String(sym).replace('$','')[0]||'?',t:performance.now()});
window.strainPass=n=>FX.push({n,t:performance.now()});
window.strainFx=c=>{const now=performance.now();for(let i=FX.length-1;i>=0;i--){const f=FX[i],p=(now-f.t)/1100;if(p>=1){FX.splice(i,1);continue}
 const{x,y}=f.n;c.save();c.globalAlpha=1-p*p;
 if(f.ch){const X=x+30+p*16,Y=y+p*p*70;coin(c,X,Y,'#ff5570','#ffd0d8',f.ch);coin(c,X+13,Y-10,'#2a0d14','#ff5570','');c.strokeStyle='#ff8095';c.lineWidth=2.5;c.beginPath();c.moveTo(X+9,Y-14);c.lineTo(X+17,Y-6);c.moveTo(X+17,Y-14);c.lineTo(X+9,Y-6);c.stroke()}
 else{const Y=y-26-p*20;c.beginPath();c.arc(x+26,Y,9,0,6.283);c.fillStyle='#22c55e';c.fill();c.strokeStyle='#fff';c.lineWidth=2.5;c.beginPath();c.moveTo(x+22,Y);c.lineTo(x+25,Y+3);c.lineTo(x+30,Y-3);c.stroke()}
 c.restore()}};
document.head.insertAdjacentHTML('beforeend','<style>#nvw{background-image:radial-gradient(ellipse at 50% 46%,rgba(90,120,255,.11),transparent 60%),radial-gradient(rgba(130,145,190,.17) 1px,transparent 1.5px);background-size:100% 100%,24px 24px}</style>');
})();
