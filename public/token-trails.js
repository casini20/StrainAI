
/* ---- tokens as light trails, no check or cross icons ---- */
(()=>{
const TAIL=new WeakMap(),FX=[],calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
/* blue when it arrives, turning mint as it passes the eight checks */
const tone=k=>{const p=Math.min(8,k)/8;return[90-29*p,169+51*p,255-104*p].map(Math.round).join()};
const dot=(c,x,y,r,k)=>{c.beginPath();c.arc(x,y,r,0,6.283);c.fillStyle=k;c.fill()};
window.strainCoin=(c,x,y,f,R,C,label)=>{const now=performance.now(),rgb=tone(f.k);let t=TAIL.get(f)||[];
 const last=t[t.length-1];if(last&&Math.hypot(x-last.x,y-last.y)>90)t=[];
 t.push({x,y,at:now});t=t.filter(p=>now-p.at<420).slice(-26);TAIL.set(f,t);
 c.save();c.lineCap='butt';
 if(!calm)for(let i=1;i<t.length;i++){const a=i/t.length;c.beginPath();c.moveTo(t[i-1].x,t[i-1].y);c.lineTo(t[i].x,t[i].y);c.strokeStyle=`rgba(${rgb},${a*a*.75})`;c.lineWidth=1+a*5;c.stroke()}
 const g=c.createRadialGradient(x,y,0,x,y,20);g.addColorStop(0,`rgba(${rgb},.55)`);g.addColorStop(1,`rgba(${rgb},0)`);dot(c,x,y,20,g);c.lineCap='round';
 c.shadowColor=`rgb(${rgb})`;c.shadowBlur=10;dot(c,x,y,4.5,'#fff');c.shadowBlur=0;
 c.lineWidth=2;for(let i=0;i<8;i++){const a=-1.571+i*.785;c.beginPath();c.arc(x,y,9.5,a+.12,a+.66);c.strokeStyle=i<f.k?`rgb(${rgb})`:`rgba(${C.ink},.18)`;c.stroke()}
 if(label){c.textAlign='center';c.textBaseline='middle';c.font='600 10.5px system-ui,sans-serif';c.fillStyle=`rgba(${C.ink},.92)`;c.fillText(String(f.sym),x,y-22)}
 c.restore()};
window.strainPass=()=>{};
window.strainDrop=(n,sym)=>FX.push({n,sym:String(sym),t:performance.now()});
/* a rejected token breaks up into embers */
window.strainFx=c=>{const now=performance.now();for(let i=FX.length-1;i>=0;i--){const f=FX[i],p=(now-f.t)/1100;if(p>=1){FX.splice(i,1);continue}
 const x=f.n.x+32,y=f.n.y,out=1-(1-p)**3;c.save();c.globalAlpha=1-p;
 if(!calm)for(let j=0;j<16;j++){const a=j*2.4,d=out*(14+(j*7)%19);dot(c,x+Math.cos(a)*d,y+Math.sin(a)*d+p*p*26,(1-p)*(1.2+j%3*.8),j%3?'#ff5570':'#ffb08a')}
 c.textAlign='center';c.textBaseline='middle';c.font='600 10.5px system-ui,sans-serif';c.fillStyle='#ff7a90';c.fillText(f.sym,x,y-36+p*8);c.restore()}};
})();
