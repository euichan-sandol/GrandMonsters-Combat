import { DatabaseSync } from 'node:sqlite';
import { moveInVillage } from './village-collision.mjs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRewards } from './rewards.mjs';
import { moveInField } from './field-terrain.mjs';
import { createEquipment } from './equipment.mjs';
const db = new DatabaseSync(process.env.GM_DB || 'grand-monsters.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS characters (token TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL UNIQUE, species INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, facing INTEGER NOT NULL)');
if(!db.prepare('PRAGMA table_info(characters)').all().some(column=>column.name==='zone')){
  db.exec("ALTER TABLE characters ADD COLUMN zone TEXT NOT NULL DEFAULT 'village'");
}
const acorns=[[27,35],[40,29],[63,42],[73,65],[45,60]].map(([x,y],index)=>({id:index,x,y,hp:30,maxHp:30,downAt:0,spawnId:randomUUID()}));
const rewards=createRewards(db);
const equipment=createEquipment(db);
const findCharacter = db.prepare('SELECT id,name,species,x,y,facing,zone FROM characters WHERE token=?');
const findName = db.prepare('SELECT 1 FROM characters WHERE name=?');
const createCharacter = db.prepare('INSERT INTO characters (token,id,name,species,x,y,facing) VALUES (?,?,?,?,?,?,?)');
const updatePosition = db.prepare('UPDATE characters SET x=?,y=?,facing=?,zone=? WHERE token=?');
const players = new Map();
const messages = [];
let nextMessageId = 1;
// 공격·스킬 동작과 타격 결과. 잠깐만 보관하고 나이(ms)를 붙여 보낸다.
let nextSeq = 1;
const hits = [];
const ACT_MS = 700;
const SKILL_COOLDOWN = 3000;
// 화면 비율(1% = x 4.8px, y 2.7px) 기준 5방향 + 좌우 반전
function facingFrom(dx, dy) {
  const a = Math.atan2(dy*2.7, Math.abs(dx*4.8))*180/Math.PI;
  const dir = a > 67.5 ? 'down' : a > 22.5 ? 'down-right' : a >= -22.5 ? 'right' : a >= -67.5 ? 'up-right' : 'up';
  return { dir, flip: dx < 0 };
}
const files = new Map([['/', ['play/index.html','text/html; charset=utf-8']], ['/village.png',['Visuals/GM-08.png','image/png']]]);
for (let i=0;i<10;i++) files.set('/sprites/'+i+'.png',['play/sprites/'+i+'.png','image/png']);
files.set('/field.png',['play/field.png','image/png']);
files.set('/skin-rig.mjs',['skin-rig.mjs','text/javascript; charset=utf-8']);
files.set('/rig-preview.html',['play/rig-preview.html','text/html; charset=utf-8']);
files.set('/human-v23/human_rig_v2.3.json',['assets/human-v2.3-gemini/human_rig_v2.3.json','application/json']);
for (const n of ['human_body_48x48','offhand_knight_shield','weapon_shortsword','weapon_greatsword','slash_1','slash_2']) files.set('/human-v23/'+n+'.png',['assets/human-v2.3-gemini/'+n+'.png','image/png']);
files.set('/elf-v23/elf_archer_rig_v2.3.json',['assets/elf-archer-v2.3-gemini/elf_archer_rig_v2.3.json','application/json']);
for (const n of ['elf_archer_body_48x48','bow','arrow','smear']) files.set('/elf-v23/'+n+'.png',['assets/elf-archer-v2.3-gemini/'+n+'.png','image/png']);
files.set('/skeleton-v23/skeleton_mage_rig_v2.3.json',['assets/skeleton-mage-v2.3-gemini/skeleton_mage_rig_v2.3.json','application/json']);
for (const n of ['skeleton_mage_body_48x48','staff','magic_orb','smear']) files.set('/skeleton-v23/'+n+'.png',['assets/skeleton-mage-v2.3-gemini/'+n+'.png','image/png']);
files.set('/field-terrain.mjs',['field-terrain.mjs','text/javascript; charset=utf-8']);
files.set('/field-renderer.mjs',['field-renderer.mjs','text/javascript; charset=utf-8']);
files.set('/field-sprites.png',['Visuals/GM-09.png','image/png']);
files.set('/equip-icons.png',['Visuals/GM-10.png','image/png']);
files.set('/acorn.png',['play/acorn.png','image/png']);
const server = http.createServer(async (req, res) => {
  try {
    const file = files.get(req.url.startsWith('/rig-preview.html?') ? '/rig-preview.html' : req.url);
    if (req.method === 'GET' && file) {
      const data = await readFile(new URL(file[0], import.meta.url));
      res.writeHead(200, {'Content-Type': file[1]}).end(data);
      return;
    }
    if (req.method !== 'POST' || !['/join','/move','/leave','/chat','/attack','/skill','/pickup','/equip','/unequip'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    const now = Date.now();
    for(const mob of acorns) if(mob.downAt && now-mob.downAt>=10000){mob.hp=mob.maxHp;mob.downAt=0;mob.spawnId=randomUUID();}
    for (const [id,p] of players) if (now-p.seen>15000) players.delete(id);
    let raw='';
    for await (const chunk of req) {
      raw+=chunk;
      if(raw.length>2048){res.writeHead(413).end();return;}
    }
    const {id,dx,dy,species,nickname,message,drop,slot,item}=JSON.parse(raw || '{}');
    let token=id;
    if (req.url === '/equip' || req.url === '/unequip') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=req.url==='/equip'?equipment.equip(player.id,slot,item):equipment.unequip(player.id,slot);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({...result,equipment:equipment.state(player.id)}));
      return;
    }
    if (req.url === '/leave') {
      players.delete(token);
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/attack' || req.url === '/skill') {
      const type=req.url==='/skill'?'skill':'attack';
      const player=players.get(token);
      if(!player || player.zone!=='field'){res.writeHead(403).end();return;}
      if(now-(player.lastAttackAt ?? 0)<450){res.writeHead(429).end();return;}
      if(type==='skill' && now-(player.lastSkillAt ?? 0)<SKILL_COOLDOWN){res.writeHead(429).end();return;}
      player.lastAttackAt=now;
      if(type==='skill')player.lastSkillAt=now;
      const seq=nextSeq++;
      let target;
      let nearest=75;
      for(const mob of acorns){
        const distance=Math.hypot((mob.x-player.x)*4.8,(mob.y-player.y)*2.7);
        if(mob.hp>0 && distance<=nearest){target=mob;nearest=distance;}
      }
      if(target){
        // 맞는 대상을 바라본다(모든 화면에서 같은 방향).
        Object.assign(player,facingFrom(target.x-player.x,target.y-player.y));
      }
      player.act={type,seq,at:now};
      if(target){
        const damage=(rewards.progress(player.id).attack+equipment.attackBonus(player.id))*(type==='skill'?2:1);
        const nextHp=Math.max(0,target.hp-damage);
        hits.push({seq,type,mob:target.id,by:player.id,damage:target.hp-nextHp,heavy:type==='skill'||equipment.gear(player.id).main==='greatsword',dx:(target.x-player.x)*4.8,dy:(target.y-player.y)*2.7,hp:nextHp,at:now});
        if(nextHp===0){
          rewards.recordKill({killId:target.spawnId,characterId:player.id,name:player.name,x:target.x,y:target.y});
          target.downAt=now;
        }
        target.hp=nextHp;
      }
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({hit:Boolean(target),seq,dir:player.dir,flip:player.flip}));
      return;
    }
    if (req.url === '/pickup') {
      const player=players.get(token);
      if(!player || player.zone!=='field'){res.writeHead(403).end();return;}
      const result=rewards.pickup({dropId:typeof drop==='string'?drop:'',characterId:player.id,x:player.x,y:player.y});
      const code=result.ok?200:({missing:404,owner:403,taken:409,far:422})[result.reason];
      res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/chat') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const content=typeof message==='string'?message.trim():'';
      if(!content || [...content].length>160 || /[\x00-\x1f\x7f]/u.test(content)){
        res.writeHead(400).end();return;
      }
      if(now-(player.lastMessageAt ?? 0)<500){res.writeHead(429).end();return;}
      player.lastMessageAt=now;
      messages.push({id:nextMessageId++,name:player.name,content});
      if(messages.length>50)messages.shift();
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/join') {
      if (!players.has(token) && players.size >= 10) { res.writeHead(409).end(); return; }
      let p;
      if (token) {
        p=findCharacter.get(token);
        if(!p){res.writeHead(404).end();return;}
      } else {
        const name=typeof nickname==='string'?nickname.normalize('NFKC').trim():'';
        if (!/^[\p{L}\p{N}_-]{2,16}$/u.test(name) || !Number.isInteger(species) || species<0 || species>9) {
          res.writeHead(400).end();return;
        }
        if(findName.get(name)){res.writeHead(422).end();return;}
        token=randomUUID();
        p={id:randomUUID(),name,species,x:46+players.size%4*4,y:68,facing:1,zone:'village'};
        createCharacter.run(token,p.id,name,species,p.x,p.y,p.facing);
      }
      players.set(token,{dir:'down',flip:p.facing<0,...p,seen:now,moving:false});
    } else {
      const p=players.get(token);
      if(!p){res.writeHead(404).end();return;}
      if (![dx,dy].every(n=>typeof n==='number' && Number.isFinite(n) && Math.abs(n)<=1)) {res.writeHead(400).end();return;}
      const step=Math.min(0.75,(now-p.seen)*0.0075)/Math.max(1,Math.hypot(dx,dy));
      const previousX=p.x, previousY=p.y;
      if(p.zone==='village') {
        Object.assign(p,moveInVillage(p.x,p.y,dx*step,dy*step));
        if(p.y<5 && Math.abs(p.x-50)<3 && dy<0){
          Object.assign(p,{zone:'field',x:50,y:89});
        }
      } else {
        const moved=moveInField(p.x,p.y,dx*step,dy*step);
        p.x=Math.max(2,Math.min(98,moved.x));
        p.y=Math.max(3,Math.min(97,moved.y));
        if(p.y>96 && Math.abs(p.x-50)<4 && dy>0){
          Object.assign(p,{zone:'village',x:50,y:10});
        }
      }
      if(dx) p.facing=Math.sign(dx);
      p.moving=p.x!==previousX || p.y!==previousY;
      if(p.moving && (dx||dy)) Object.assign(p,facingFrom(dx,dy));
      if(p.moving) updatePosition.run(p.x,p.y,p.facing,p.zone,token);
      p.seen=now;
    }
    const zone=players.get(token).zone;
    while(hits.length && now-hits[0].at>ACT_MS)hits.shift();
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({
      token, self:players.get(token).id, messages, zone, monsters:zone==='field'?acorns.map(({spawnId,...m})=>m):[], drops:zone==='field'?rewards.drops():[], progress:rewards.progress(players.get(token).id), inventory:[...rewards.inventory(players.get(token).id),...equipment.items(players.get(token).id)], equipment:equipment.state(players.get(token).id), hits:zone==='field'?hits.map(({at,...h})=>({...h,age:now-at})):[], players:[...players.values()].filter(p=>p.zone===zone).map(({id,name,x,y,species,facing,moving,dir,flip,act})=>({id,name,x,y,species,facing,moving,dir,flip,gear:equipment.gear(id),act:act&&now-act.at<ACT_MS?{type:act.type,seq:act.seq,age:now-act.at}:null}))
    }));
  } catch { if (!res.headersSent) res.writeHead(400); res.end(); }
});
server.listen(Number(process.env.GM_PORT || 8787),'127.0.0.1');

