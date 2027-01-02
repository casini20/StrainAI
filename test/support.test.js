'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');
test('support: each user sees only their own questions, three may wait, replies are kept',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sup-')),S=require('../support.js').create(dir);
 const q=S.ask('ann','a@x.nl','How do I start?','Starting');S.ask('ann','a@x.nl','two two','Second');S.ask('ann','a@x.nl','three','Third');
 assert.throws(()=>S.ask('ann','a@x.nl','four','Fourth'),e=>e.code===429);assert.equal(S.mine('bob').length,0);
 S.reply(q.id,'Press Start.');assert.equal(S.mine('ann').at(-1).seen,false);S.seen('ann',Date.now());assert.equal(S.mine('ann').at(-1).seen,true);assert.equal(require('../support.js').create(dir).mine('ann').at(-1).reply,'Press Start.');
 fs.rmSync(dir,{recursive:true,force:true})});
