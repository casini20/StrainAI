/* The owner's console: the last lines the server printed, and how busy the machine is. Used by runner.js, which only
   answers the owner. Read only: nothing typed in a browser is ever run on the server. Keys and secrets are blanked. */
'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),util=require('util');
const KEEP=800,lines=[];let seq=0;
/* a new number at every start, so the page knows to begin again */
const boot=Date.now().toString(36);
const SECRET=/KEY|SECRET|TOKEN|PASSWORD|PRIVATE|RPC_URL|AUTHTOKEN/;
function clean(text,env=process.env){let s=String(text);
 for(const[k,v]of Object.entries(env))if(v&&v.length>=8&&SECRET.test(k)&&s.includes(v))s=s.split(v).join('•••');
 return s.replace(/((?:api[-_]?key|token|secret)=)[^&\s"']+/gi,'$1•••').replace(/(Bearer )[A-Za-z0-9._-]{8,}/g,'$1•••').slice(0,2000)}
function add(level,args){for(const t of clean(util.format(...args)).split('\n')){lines.push({n:++seq,at:Date.now(),level,t});if(lines.length>KEEP)lines.shift()}}
/* everything still goes to the normal log too */
let on=false;
function capture(to=console){if(on&&to===console)return;if(to===console)on=true;
 for(const[name,level]of[['log',''],['info',''],['warn','warn'],['error','error']]){const real=to[name].bind(to);to[name]=(...a)=>{try{add(level,a)}catch(e){}real(...a)}}}
/* the code this process was started with */
function commit(dir){try{const git=path.join(dir,'.git'),head=fs.readFileSync(path.join(git,'HEAD'),'utf8').trim();if(!head.startsWith('ref: '))return head.slice(0,7);
 const ref=head.slice(5);try{return fs.readFileSync(path.join(git,ref),'utf8').trim().slice(0,7)}
 catch(e){const line=fs.readFileSync(path.join(git,'packed-refs'),'utf8').split('\n').find(l=>l.endsWith(' '+ref));return line?line.slice(0,7):''}}catch(e){return''}}
const version=commit(__dirname);
let last={cpu:process.cpuUsage(),at:Date.now(),pct:null};
/* the bot's share of one core since the previous look (at least a second ago) */
function cpu(){const now=Date.now(),ms=now-last.at;if(ms>=1000){const u=process.cpuUsage(last.cpu);last={cpu:process.cpuUsage(),at:now,pct:Math.round((u.user+u.system)/10/ms*10)/10}}return last.pct}
function stats(){let free=os.freemem(),disk=null;
 /* Linux counts its file cache as used; what is available is the honest figure */
 try{const m=/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo','utf8'));if(m)free=m[1]*1024}catch(e){}
 try{const d=fs.statfsSync(__dirname);disk={total:d.blocks*d.bsize,used:(d.blocks-d.bavail)*d.bsize}}catch(e){}
 return{cpu:cpu(),cores:os.cpus().length,bot:process.memoryUsage().rss,ram:{total:os.totalmem(),used:os.totalmem()-free},disk,uptime:Math.round(process.uptime()),version,node:process.version}}
const since=n=>lines.filter(l=>l.n>n);
module.exports={capture,add,clean,since,stats,boot}
