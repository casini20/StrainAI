/* Support questions: signed-in users ask, the owner reads and answers them on /owner.
   Kept in trader-support.json, per question: id, user, email, at, text, reply, replied. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const KEEP=1000,OPEN=3,MAX=1000;
const clean=t=>String(t==null?'':t).replace(/[\u0000-\u0009\u000b-\u001f]/g,' ').trim();
function create(dir,now=Date.now){
 const FILE=path.join(dir,'trader-support.json');let list=[],broken=false;
 try{list=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('trader-support.json is damaged; repair or remove it.')}}
 const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(list));fs.renameSync(FILE+'.tmp',FILE)};
 const text=t=>{if(broken)throw{code:503,msg:'Support is not available right now.'};const s=clean(t);
  if(s.length<3)throw{code:400,msg:'Write your message first.'};if(s.length>MAX)throw{code:400,msg:`Keep it under ${MAX} characters.`};return s};
 return{
  mine:user=>list.filter(x=>x.user===user).map(({id,at,text,reply,replied})=>({id,at,text,reply,replied})),
  all:()=>list,
  ask(user,email,t){const s=text(t);if(list.filter(x=>x.user===user&&!x.reply).length>=OPEN)throw{code:429,msg:`You have ${OPEN} questions waiting. We answer those first.`};
   const q={id:crypto.randomBytes(8).toString('hex'),user,email,at:now(),text:s,reply:'',replied:0};list.unshift(q);list.length=Math.min(list.length,KEEP);save();return q},
  reply(id,t){const s=text(t),q=list.find(x=>x.id===id);if(!q)throw{code:404,msg:'That question does not exist any more.'};q.reply=s;q.replied=now();save();return q}}}
module.exports={create};
