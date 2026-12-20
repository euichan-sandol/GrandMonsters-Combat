import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMotionState, updateMotion, triggerMotion, sampleMotion, MOTION } from '../client/src/actor-motion.mjs';
const sample=(s,t,o)=>sampleMotion(s,t,o);
const start=()=>createMotionState('actor-17',0);
test('walking, start, stop and turn have bounded integer pixel poses',()=>{
  const s=start(); updateMotion(s,{moving:true,facing:1},100);
  assert.equal(sample(s,130).sx,1.10);
  assert.equal(sample(s,160).dy,-2);
  assert.equal(sample(s,225).sy,.92);
  updateMotion(s,{moving:false,facing:1},300);
  assert.equal(sample(s,300).sx,1.06); assert.equal(sample(s,440).sx,1);
  updateMotion(s,{moving:false,facing:-1},500);
  assert.equal(sample(s,550).sx,.3); assert.equal(sample(s,600).sx,1);
  for(let t=0;t<700;t++) {const p=sample(s,t); assert.ok(Number.isInteger(p.dx)&&Number.isInteger(p.dy));}
});
test('combat events replace previous events and have specified peaks',()=>{
  const s=start(); triggerMotion(s,'attack',100,1);
  assert.equal(sample(s,180).dx,-3); assert.equal(sample(s,230).dx,8); assert.equal(sample(s,350).dx,0);
  triggerMotion(s,'attack',400,-1); assert.equal(sample(s,530).dx,-8);
  triggerMotion(s,'hit',600,1); assert.equal(sample(s,600).sx,1.25);
  assert.equal(sample(s,679).flash,1); assert.equal(sample(s,680).flash,0);
  triggerMotion(s,'dodge',800,1); assert.equal(sample(s,890).ghosts.length,3);
  triggerMotion(s,'perfect',1100,1); assert.equal(sample(s,1180).dy,-4);
  triggerMotion(s,'down',1400,1); assert.equal(sample(s,1550).sy,.5);
  triggerMotion(s,'revive',1700,1); assert.equal(sample(s,1770).sy,1.2);
  triggerMotion(s,'enter',1900,1); assert.equal(sample(s,1900).dy,-10);
});
test('reduced motion suppresses movement and ghosts, retaining short hit flash',()=>{
  const s=start(); triggerMotion(s,'hit',0,1);
  const p=sample(s,20,{reduced:true});
  assert.deepEqual([p.dx,p.dy,p.sx,p.sy,p.rot,p.ghosts.length,p.flash],[0,0,1,1,0,0,1]);
  triggerMotion(s,'dodge',100,1);
  assert.equal(sample(s,150,{reduced:true}).ghosts.length,0);
});
test('idle jumps are deterministic by id and tilt can be disabled',()=>{
  const a=start(), b=start(); assert.equal(a.idleJumpAt,b.idleJumpAt);
  assert.ok(a.idleJumpAt>=5000 && a.idleJumpAt<=9000);
  updateMotion(a,{moving:true,facing:1},100);
  assert.equal(sample(a,200,{tilt:false}).rot,0);
  assert.ok(MOTION.attackMs===250);
});

