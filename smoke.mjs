import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { MAX_PLAYERS } from './balance.mjs';
import { once } from 'node:events';
const port=18787;
const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,GM_PORT:String(port),GM_DB:":memory:"},stdio:'inherit'});
const base='http://127.0.0.1:'+port;
const post=(url,body)=>fetch(base+url,{method:'POST',body:body&&JSON.stringify(body)});
try {
  let ready;
  for(let i=0;i<30;i++){
    try{ready=await fetch(base);break;}catch{await new Promise(r=>setTimeout(r,50));}
  }
  assert.equal(ready.status,200);
  assert.match(await ready.text(),/GrandMonsters/);
  for(const p of ["/title.jpg","/charselect/human.png","/charselect/elf.png","/charselect/skeleton.png","/charselect/slime_nun.png?v=nun1","/sprites/11.png","/slime-nun-v23/slime_nun_rig_v2.3.json?v=nun1","/slime-nun-v23/slime_nun_body_48x48.png","/slime-nun-v23/cross_gold.png","/slime-nun-v23/holy_wave.png","/charselect/goblin.png?v=goblin1","/goblin-v23/goblin_rig_v2.3.json?v=goblin1","/goblin-v23/goblin_body_48x48.png","/goblin-v23/hammer_war.png","/goblin-v23/shock_2.png","/sound.mjs","/maps.mjs","/map-view.mjs","/map/smithy.png","/map/fence_post.png"])assert.equal((await fetch(base+p)).status,200,p);
  assert.equal((await fetch(base+'/map/fountain.png')).headers.get('content-type'),'image/png');
  const a=await (await post('/join',{nickname:'PlayerA',species:0})).json();
  const b=await (await post('/join',{nickname:'PlayerB',species:4})).json();
  assert.equal(b.players.length,2);
  assert.ok(!JSON.stringify(b.players).includes(a.token));
  await new Promise(r=>setTimeout(r,110));
  await post('/move',{id:a.token,dx:1,dy:0});
  const view=await (await post('/move',{id:b.token,dx:0,dy:0})).json();
  assert.ok(view.players.find(p=>p.id===a.self).x>a.players[0].x);
  for(let i=0;i<MAX_PLAYERS-2;i++)assert.equal((await post('/join',{nickname:'Test'+i,species:[0,4,10][i%3]})).status,200);
  assert.equal((await post('/join',{nickname:'TooMany',species:0})).status,409);
  assert.equal((await post('/join',{nickname:'NoSlime',species:1})).status,409);
  const issued=await (await post('/transfer-code',{id:a.token})).json();
  const moved=await (await post('/join',{code:issued.code})).json();
  assert.equal(moved.token,a.token);
  assert.equal((await post('/join',{code:issued.code})).status,410);
  await post('/leave',{id:b.token});
  assert.equal((await post('/join',{nickname:'NoSlime',species:1})).status,400);
  console.log('PASS: page, map, separate sessions, movement propagation, capacity');
} finally {child.kill();await once(child,'exit');}
