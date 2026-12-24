'use strict';
const test=require('node:test'),assert=require('node:assert');
const strategy=require('../strategy.js');

test('Scout refuses large and unknown market caps, and the limit can be changed',()=>{
 const s=strategy(),scout=s.AGENTS[0],ok=mc=>scout.run({age:5,mc}).ok;
 assert.equal(s.cfg.maxMc,500000);
 assert.equal(ok(400000),true);assert.equal(ok(600000),false);assert.equal(ok(0),false);assert.equal(ok(undefined),false);
 s.cfg.maxMc=2000000;assert.equal(ok(600000),true)});
