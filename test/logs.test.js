const test=require('node:test'),assert=require('node:assert'),logs=require('../logs.js');
test('console lines are kept, numbered, and secrets are blanked',()=>{
 const printed=[],fake={log:(...a)=>printed.push(a),info(){},warn(){},error(){}};logs.capture(fake);
 process.env.TEST_SECRET_KEY='supersecretvalue123';
 fake.log('key is',process.env.TEST_SECRET_KEY,'url https://x.test/?api-key=abc123def');fake.error('Bearer abcdefghijklmnop');
 const got=logs.since(0);delete process.env.TEST_SECRET_KEY;
 assert.equal(got.length,2);assert.ok(!got[0].t.includes('supersecret'));assert.ok(!got[0].t.includes('abc123def'));
 assert.ok(!got[1].t.includes('abcdefghij'));assert.equal(got[1].level,'error');assert.equal(logs.since(got[0].n).length,1);assert.equal(printed.length,1);
 const s=logs.stats();assert.ok(s.ram.used>0&&s.ram.used<=s.ram.total)});
