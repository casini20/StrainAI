'use strict';
const test=require('node:test'),assert=require('node:assert');
const{retrier}=require('../trader.js');

test('a failing step waits longer each time and does not flood the log',async()=>{
 let t=1e6,calls=0,down=true;const lines=[],run=retrier(m=>lines.push(m),()=>t);
 const step=async()=>{calls++;if(down)throw new Error('Solana RPC answered 429')};
 for(let i=0;i<240;i++){await run(step,60000);t+=500} /* two minutes of the bot's loop */
 assert.ok(calls<=8,`asked ${calls} times`);assert.strictEqual(lines.length,2);
 down=false;t+=60000;const before=calls;await run(step,60000);await run(step,60000);
 assert.strictEqual(calls,before+2,'back to normal speed after a success')});
