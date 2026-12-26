import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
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
  assert.match(await ready.text(),/그마을 이동 테스트/);
  assert.equal((await fetch(base+'/village.png')).headers.get('content-type'),'image/png');
  const a=await (await post('/join',{nickname:'PlayerA',species:2})).json();
  const b=await (await post('/join',{nickname:'PlayerB',species:4})).json();
  assert.equal(b.players.length,2);
  assert.ok(!JSON.stringify(b.players).includes(a.token));
  await new Promise(r=>setTimeout(r,110));
  await post('/move',{id:a.token,dx:1,dy:0});
  const view=await (await post('/move',{id:b.token,dx:0,dy:0})).json();
  assert.ok(view.players.find(p=>p.id===a.self).x>a.players[0].x);
  for(let i=0;i<8;i++)assert.equal((await post('/join',{nickname:'Test'+i,species:i})).status,200);
  assert.equal((await post('/join')).status,409);
  console.log('PASS: page, map, separate sessions, movement propagation, capacity');
} finally {child.kill();await once(child,'exit');}
