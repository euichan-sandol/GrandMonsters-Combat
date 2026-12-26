import { DatabaseSync } from 'node:sqlite';
import { moveInZone, passGate, isBlocked, blocksShot, near, PLACES, SPAWN, ZONES } from './maps.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { createTransfer, CODE_TTL_MS } from './transfer.mjs';
import { createRecovery } from './recovery.mjs';
import { startBackups } from './backup.mjs';
import { fileURLToPath } from 'node:url';
import { createStats } from './stats.mjs';
import { createQuests } from './quests.mjs';
import { createMobility, destination } from './mobility.mjs';
import { CHAIN, nextStep } from './combo.mjs';
import { createBoss } from './boss.mjs';
import { sendEmote, emoteView } from './social.mjs';
import { MONSTER, statsFor, WALK, meleeReach, meleeHalfAngle, attackInterval, WEAPON_SHOT, CRIT, STATS, critChance, critMultiplier, skill2For, whirlRadius } from './balance.mjs';
import { createEquipment } from './equipment.mjs';
import { createEnhance } from './enhance.mjs';
import { kit, styleOf, nearest, meleeTargets, aroundTargets, facingVector, createProjectiles, SHOTS, isHandSlot } from './combat.mjs';
const db = new DatabaseSync(process.env.GM_DB || 'grand-monsters.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS characters (token TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL UNIQUE, species INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, facing INTEGER NOT NULL)');
if(!db.prepare('PRAGMA table_info(characters)').all().some(column=>column.name==='zone')){
  db.exec("ALTER TABLE characters ADD COLUMN zone TEXT NOT NULL DEFAULT 'village'");
}
if(!db.prepare('PRAGMA table_info(characters)').all().some(column=>column.name==='boss_shortcut')){
  db.exec('ALTER TABLE characters ADD COLUMN boss_shortcut INTEGER NOT NULL DEFAULT 0');
}
const rewards=createRewards(db);
const equipment=createEquipment(db);
const stats=createStats(db,rewards);
const quests=createQuests(db,rewards);
const battle=createBattle({rewards, onKill:(by,mob)=>quests.kill(by,mob.type), hpBonus:id=>equipment.hpBonus(id), statsOf:id=>stats.get(id), defenseBonus:id=>equipment.defenseBonus(id), speciesOf:id=>[...players.values()].find(p=>p.id===id)?.species});
const mobility=createMobility({battle});
const boss=createBoss({battle,rewards});
const shop=createShop(db,{rewards,equipment,battle});
const enhance=createEnhance({rewards,equipment});
const hits=battle.hits, hurts=battle.hurts;
const findCharacter = db.prepare('SELECT id,name,species,x,y,facing,zone,boss_shortcut FROM characters WHERE token=?');
const findName = db.prepare('SELECT 1 FROM characters WHERE name=?');
const createCharacter = db.prepare('INSERT INTO characters (token,id,name,species,x,y,facing) VALUES (?,?,?,?,?,?,?)');
const updatePosition = db.prepare('UPDATE characters SET x=?,y=?,facing=?,zone=?,boss_shortcut=? WHERE token=?');
const savePosition = p => updatePosition.run(p.x,p.y,p.facing,p.zone,Number(Boolean(p.bossShortcutUnlocked)),p.token);
// 관문 안내는 내 화면에만 보낸다. 같은 문 앞에서 계속 밀어도 2초에 한 번.
const NOTICE_MS = 2000;
function notify(p, text, now){ if(!p.notice || now-p.notice.at>=NOTICE_MS) p.notice={seq:now,text,at:now}; }
const players = new Map();
const messages = [];
let nextMessageId = 1;
// 공격·스킬 동작과 타격 결과. 잠깐만 보관하고 나이(ms)를 붙여 보낸다.
let nextSeq = 1;
const ACT_MS = 700;
const cooldownMax = player => statsFor(player.species).skill.cooldownMs;
const cooldownLeft = (player, now) => Math.max(0, cooldownMax(player) - (now - (player.lastSkillAt ?? -Infinity)));
const cooldown2Left = (player, now) => Math.max(0, skill2For(player.species).cooldownMs - (now - (player.lastSkill2At ?? -Infinity)));
// 몬스터를 캐릭터 반대쪽으로 민다. 보스·허수아비·공격 예고 중인 몬스터는 밀리지 않는다.
function shove(player, mob, distance) {
  if(mob.boss||mob.dummy||mob.hp<=0||mob.windup)return;
  const dx=(mob.x-player.x)*4.8, dy=(mob.y-player.y)*2.7, len=Math.hypot(dx,dy)||1;
  const to=destination(player.zone,mob.x,mob.y,dx/len,dy/len,{distance});
  if(mob.minX===undefined||(to.x*4.8>=mob.minX&&to.x*4.8<=mob.maxX)) Object.assign(mob,to,{path:null});
}
// 화면 비율(1% = x 4.8px, y 2.7px) 기준 5방향 + 좌우 반전
function facingFrom(dx, dy) {
  const a = Math.atan2(dy*2.7, Math.abs(dx*4.8))*180/Math.PI;
  const dir = a > 67.5 ? 'down' : a > 22.5 ? 'down-right' : a >= -22.5 ? 'right' : a >= -67.5 ? 'up-right' : 'up';
  return { dir, flip: dx < 0 };
}
let simNow = 0;
// 구역마다 노릴 수 있는 대상과 장애물이 다르다.
const mobsIn = zone => zone==='field' ? battle.mobs : zone==='village' ? battle.dummies : zone==='boss' ? [boss.mob] : [];
const projectiles = Object.fromEntries(Object.keys(ZONES).map(zone => [zone, createProjectiles({
  mobs: mobsIn(zone), solid: (x,y) => blocksShot(zone,x,y), hurt: (mob, s, dx, dy) =>
  battle.damageMob(mob,{by:s.by.id,name:s.by.name,type:s.type,seq:s.seq,amount:s.damage,finisher:s.finisher,heavy:s.type==='skill'||s.type==='skill2',ranged:true,dx,dy,now:simNow,crit:s.crit}) })]));
function advance(now){
  simNow=now; for(const p of Object.values(projectiles)) p.step(now);
  for(const p of battle.step(now,[...players.values()])) savePosition(p);
  for(const p of boss.step(now,[...players.values()])) savePosition(p);
}
setInterval(()=>advance(Date.now()),30).unref();
const files = new Map([['/', ['play/index.html','text/html; charset=utf-8']]]);
for (let i=0;i<=10;i++) files.set('/sprites/'+i+'.png',['play/sprites/'+i+'.png','image/png']);
files.set('/skin-rig.mjs',['skin-rig.mjs','text/javascript; charset=utf-8']);
files.set('/weapon-art.mjs',['weapon-art.mjs','text/javascript; charset=utf-8']);
files.set('/rig-preview.html',['play/rig-preview.html','text/html; charset=utf-8']);
files.set('/human-v23/human_rig_v2.3.json',['assets/human-v2.3-gemini/human_rig_v2.3.json','application/json']);
for (const n of ['human_body_48x48','offhand_knight_shield','weapon_shortsword','weapon_greatsword','slash_1','slash_2']) files.set('/human-v23/'+n+'.png',['assets/human-v2.3-gemini/'+n+'.png','image/png']);
files.set('/elf-v23/elf_archer_rig_v2.3.json',['assets/elf-archer-v2.3-gemini/elf_archer_rig_v2.3.json','application/json']);
for (const n of ['elf_archer_body_48x48','bow','arrow','smear']) files.set('/elf-v23/'+n+'.png',['assets/elf-archer-v2.3-gemini/'+n+'.png','image/png']);
files.set('/skeleton-v23/skeleton_mage_rig_v2.3.json',['assets/skeleton-mage-v2.3-gemini/skeleton_mage_rig_v2.3.json','application/json']);
for (const n of ['skeleton_mage_body_48x48','staff','magic_orb','smear']) files.set('/skeleton-v23/'+n+'.png',['assets/skeleton-mage-v2.3-gemini/'+n+'.png','image/png']);
files.set('/balance.mjs',['balance.mjs','text/javascript; charset=utf-8']);
for (const n of ['blacksmith_idle_0','blacksmith_idle_1','potion_idle_0','potion_idle_1']) files.set('/shop-npcs/'+n+'.png',['assets/shop-npcs-derpy-v2.3-gemini/'+n+'.png','image/png']);
files.set('/maps.mjs',['maps.mjs','text/javascript; charset=utf-8']);
files.set('/map-view.mjs',['play/map-view.mjs','text/javascript; charset=utf-8']);
for (const n of Object.keys(JSON.parse(readFileSync(new URL('assets/map-derpy-v2.3-gemini/map_v2.3.json',import.meta.url),'utf8')).sprites)) files.set('/map/'+n+'.png',['assets/map-derpy-v2.3-gemini/'+n+'.png','image/png']);
files.set('/boss-view.mjs',['play/boss-view.mjs','text/javascript; charset=utf-8']);
files.set('/boss-juice.mjs',['play/boss-juice.mjs','text/javascript; charset=utf-8']);
files.set('/boss/boss_rig_v2.3.json',['assets/boss-kkureutan-v2.3-gemini/boss_rig_v2.3.json','application/json']);
for (const n of ['idle','walk','charge','flop','down']) for (let i=0;i<4;i++) files.set('/boss/'+n+'_'+i+'.png',['assets/boss-kkureutan-v2.3-gemini/'+n+'_'+i+'.png','image/png']);
for (const n of ['slime','acorn','mushroom','goblin','armedGoblin','boar','skeletonKnight','golem']) for (const f of ['idle_0','idle_1','attack_0','attack_1','hit']) files.set('/mobs/'+n+'/'+f+'.png',['assets/monsters-derpy-v2.3-gemini/'+n+'_'+f+'.png','image/png']);
files.set('/derpy.mjs',['play/derpy.mjs','text/javascript; charset=utf-8']);
files.set('/combat-fx.mjs',['play/combat-fx.mjs','text/javascript; charset=utf-8']);
files.set('/field-terrain.mjs',['field-terrain.mjs','text/javascript; charset=utf-8']);
files.set('/field-renderer.mjs',['field-renderer.mjs','text/javascript; charset=utf-8']);
files.set('/equip-icons.png',['Visuals/GM-10.png','image/png']);
for (const n of ['jua-latin','jua-korean']) files.set('/ui/'+n+'.woff2',['assets/fonts/'+n+'.woff2','font/woff2']);
for (const n of ['attack','skill','dash','potion','stat','inventory','equip','settings']) files.set('/ui/'+n+'.png',['assets/ui-icons-v2.3-gemini/'+n+'.png','image/png']);
files.set('/sound.mjs',['play/sound.mjs','text/javascript; charset=utf-8']);
files.set('/shot-impact.mjs',['play/shot-impact.mjs','text/javascript; charset=utf-8']);
files.set('/input-buffer.mjs',['play/input-buffer.mjs','text/javascript; charset=utf-8']);
for (const n of ['human','elf','skeleton']) files.set('/charselect/'+n+'.png',['assets/charselect-v2/'+n+'.png','image/png']);
files.set('/title.jpg',['assets/title-v1/title.jpg','image/jpeg']);
files.set('/acorn.png',['play/acorn.png','image/png']);
files.set('/magic-shard.png',['play/magic-shard.png','image/png']);
files.set('/manifest.json',['play/manifest.json','application/manifest+json; charset=utf-8']);
for (const n of [180,192,512]) files.set('/icons/icon-'+n+'.png',['assets/pwa-icons/icon-'+n+'.png','image/png']);
const transfer=createTransfer();
const recovery=createRecovery(db);
if(process.env.GM_DB!==':memory:') startBackups(db,process.env.GM_BACKUP_DIR||fileURLToPath(new URL('db-backups',import.meta.url)));
// 새로 만들 수 있는 캐릭터: 인간·스켈레톤·엘프. 예전에 만든 다른 종족은 그대로 접속된다.
const PLAYABLE=[0,4,10];
const server = http.createServer(async (req, res) => {
  try {
    const file = files.get(req.url.startsWith('/rig-preview.html?') ? '/rig-preview.html' : req.url);
    if (req.method === 'GET' && file) {
      const data = await readFile(new URL(file[0], import.meta.url));
      res.writeHead(200, {'Content-Type': file[1]}).end(data);
      return;
    }
    if (req.method !== 'POST' || !['/join','/move','/leave','/chat','/attack','/skill','/pickup','/equip','/unequip','/buy','/sell','/use','/rest','/dash','/stat','/quest','/emote','/transfer-code','/keep-code','/skill2','/enhance'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    const now = Date.now();
    for (const [id,p] of players) if (now-p.seen>15000) players.delete(id);
    let raw='';
    for await (const chunk of req) {
      raw+=chunk;
      if(raw.length>2048){res.writeHead(413).end();return;}
    }
    const {id,dx,dy,species,nickname,message,drop,slot,item,qty,shop:shopId,stats:wanted,code,action,quest,emote,level}=JSON.parse(raw || '{}');
    let token=id;
    if (req.url === '/keep-code') {
      if(!players.has(token)){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({code:recovery.get(token)}));
      return;
    }
    if (req.url === '/transfer-code') {
      if(!players.has(token)){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({code:transfer.issue(token,now),ttlMs:CODE_TTL_MS}));
      return;
    }
    if (req.url === '/equip' || req.url === '/unequip') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const gearKit=kit(player.species,equipment,player.id);
      const result=!gearKit.allows(slot,item,req.url==='/unequip')?{ok:false,reason:'fixed'}:req.url==='/equip'?equipment.equip(player.id,slot,item):equipment.unequip(player.id,slot);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({...result,equipment:gearKit.state()}));
      return;
    }
    if (req.url === '/buy' || req.url === '/sell' || req.url === '/use') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=req.url==='/buy'?shop.buy({player,shop:shopId,item,qty}):req.url==='/sell'?shop.sell({player,shop:shopId,item,qty}):shop.use({player,item,now});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/enhance') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=battle.isDown(player.id)?{ok:false,reason:'down'}:enhance.attempt({player,shop:shopId,slot,level});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/rest') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=!near(player,PLACES.inn)?{ok:false,reason:'far'}:battle.isDown(player.id)?{ok:false,reason:'down'}:{ok:true,healed:battle.heal(player.id,Infinity)};
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/dash') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=mobility.use(player,{dx,dy,now});
      if(result.ok) player.act=null;   // 이동기는 진행 중인 공격 동작을 끊는다
      if(result.ok)savePosition(player);
      if(result.blocked)notify(player,result.blocked,now);
      const code=result.ok?200:({invalid:400,down:423,cooldown:429})[result.reason];
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/quest') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      // 수락은 게시판 앞에서만, 포기는 어디서나
      const result=action==='abandon'?quests.abandon(player.id):!near(player,PLACES.quest)?{ok:false,reason:'far'}:quests.accept(player.id,quest);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/stat') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=stats.allocate(player.id,wanted);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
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
      if(!player){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      if(now-(player.lastAttackAt ?? 0)<attackInterval(kit(player.species,equipment,player.id).gear().main) || (type==='skill' && cooldownLeft(player,now)>0)){
        res.writeHead(429,{'Content-Type':'application/json'}).end(JSON.stringify({cooldown:cooldownLeft(player,now)}));return;
      }
      const step=type==='attack'?nextStep(player.chain,now,attackInterval(kit(player.species,equipment,player.id).gear().main)):0;
      if(step) player.chain={step,at:now};
      const finisher=step===3;
      player.lastAttackAt=now;
      if(type==='skill')player.lastSkillAt=now;
      const seq=nextSeq++;
      const style=styleOf(player.species), own=kit(player.species,equipment,player.id);
      const spec=statsFor(player.species);
      const attack=battle.progress(player).attack+own.attackBonus();
      const amount=Math.max(1,Math.round(attack*(type==='skill'?spec.skill.multiplier:spec.basic*(finisher?spec.finisher:1))));
      // 원거리는 가까운 대상을 바라보고 쏜다. 근접은 보고 있는 방향 그대로 휘두른다.
      const weapon=own.gear().main, shot=style==='melee'?null:{...SHOTS[style],...WEAPON_SHOT[weapon]};
      const range=!shot?0:type==='skill'?shot.skillRange:shot.range;
      const foes=mobsIn(player.zone), target=style==='melee'?null:nearest(foes,player,range);
      if(target) Object.assign(player,facingFrom(target.x-player.x,target.y-player.y));
      player.act={type,seq,at:now,step};
      let hit=Boolean(target);
      // 완벽 회피 뒤 첫 평타는 확정 치명타(맞힐 대상이 있을 때 소모)
      const sure=type==='attack' && now<(player.sureCritUntil ?? 0);
      const crit={chance:critChance(stats.get(player.id).luk),multiplier:critMultiplier(weapon),sure};
      if(style==='melee'){
        const targets=meleeTargets(foes,player,player.dir,player.flip,meleeReach(type,weapon),meleeHalfAngle(weapon));
        hit=targets.length>0;
        if(sure && hit) player.sureCritUntil=0;
        for(const mob of targets){
          battle.damageMob(mob,{by:player.id,name:player.name,type,seq,amount,finisher,
            heavy:type==='skill'||weapon==='greatsword',crit,ranged:false,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now});
          if(finisher) shove(player,mob,CHAIN.knockback);
        }
      } else {
        const aim=target?[(target.x-player.x)*4.8,(target.y-player.y)*2.7]:facingVector(player.dir,player.flip);
        // 배율은 balance.mjs (연사는 화살 1발당)
        if(sure && target) player.sureCritUntil=0;
        projectiles[player.zone].fire({style,type,seq,by:{id:player.id,name:player.name},from:player,aim,damage:amount,now,weapon,crit,finisher});
      }
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({hit,style,seq,step,dir:player.dir,flip:player.flip,cooldown:cooldownLeft(player,now),interval:attackInterval(kit(player.species,equipment,player.id).gear().main)}));
      return;
    }
    if (req.url === '/skill2') {
      const player=players.get(token);
      if(!player){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      const own=kit(player.species,equipment,player.id), weapon=own.gear().main;
      const reply=(status,body)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify({cooldown:cooldownLeft(player,now),cooldown2:cooldown2Left(player,now),...body}));
      if(now-(player.lastAttackAt ?? 0)<attackInterval(weapon) || cooldown2Left(player,now)>0){reply(429,{});return;}
      player.lastAttackAt=now; player.lastSkill2At=now;
      const seq=nextSeq++, spec=skill2For(player.species), style=styleOf(player.species);
      const amount=Math.max(1,Math.round((battle.progress(player).attack+own.attackBonus())*spec.multiplier));
      const crit={chance:critChance(stats.get(player.id).luk),multiplier:critMultiplier(weapon),sure:false};
      const foes=mobsIn(player.zone), by={id:player.id,name:player.name};
      let hit=false;
      if(spec.id==='whirl'){
        const targets=aroundTargets(foes,player,whirlRadius(weapon));
        hit=targets.length>0;
        for(const mob of targets){
          const dx=(mob.x-player.x)*4.8, dy=(mob.y-player.y)*2.7;
          battle.damageMob(mob,{...by,by:player.id,type:'skill2',seq,amount,heavy:true,crit,ranged:false,dx,dy,now});
          shove(player,mob,spec.knockback);
        }
      } else {
        const range=spec.id==='fan'?{...SHOTS[style],...WEAPON_SHOT[weapon]}.skillRange:spec.range;
        const target=nearest(foes,player,range);
        if(target) Object.assign(player,facingFrom(target.x-player.x,target.y-player.y));
        hit=Boolean(target);
        const aim=target?[(target.x-player.x)*4.8,(target.y-player.y)*2.7]:facingVector(player.dir,player.flip);
        if(spec.id==='fan') projectiles[player.zone].fire({style,type:'skill2',seq,by,from:player,aim,damage:amount,now,weapon,crit});
        else {
          const at=target??{x:player.x+facingVector(player.dir,player.flip)[0]*spec.forward/4.8,y:player.y+facingVector(player.dir,player.flip)[1]*spec.forward/2.7};
          projectiles[player.zone].frost({seq,by,x:at.x,y:at.y,r:weapon==='flame-staff'?spec.upgradedRadius:spec.radius,w:weapon,damage:amount,crit,now});
        }
      }
      player.act={type:'skill2',seq,at:now};
      reply(200,{hit,style,seq,dir:player.dir,flip:player.flip,interval:attackInterval(weapon)});
      return;
    }
    if (req.url === '/pickup') {
      const player=players.get(token);
      if(!player || player.zone!=='field'){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      const result=rewards.pickup({dropId:typeof drop==='string'?drop:'',characterId:player.id,x:player.x,y:player.y});
      const code=result.ok?200:({missing:404,owner:403,taken:409,far:422})[result.reason];
      res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/emote') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=sendEmote(player,emote,nextSeq++,now);
      res.writeHead({ok:204,invalid:400,cooldown:429}[result]).end();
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
      if (code !== undefined) {
        token=recovery.find(code)??transfer.peek(code,now);
        if(!token){res.writeHead(410).end();return;}
      }
      if (!players.has(token) && players.size >= 10) { res.writeHead(409).end(); return; }
      let p;
      if (token) {
        p=findCharacter.get(token);
        if(!p){res.writeHead(404).end();return;}
      } else {
        const name=typeof nickname==='string'?nickname.normalize('NFKC').trim():'';
        if (!/^[\p{L}\p{N}_-]{2,16}$/u.test(name) || !PLAYABLE.includes(species)) {
          res.writeHead(400).end();return;
        }
        if(findName.get(name)){res.writeHead(422).end();return;}
        token=randomUUID();
        p={id:randomUUID(),name,species,x:SPAWN.x-6+players.size%4*4,y:SPAWN.y,facing:1,zone:'village'};
        createCharacter.run(token,p.id,name,species,p.x,p.y,p.facing);
      }
      // 예전 배치에서 저장된 위치가 새 건물·물 속이면 분수대 앞으로
      if(!ZONES[p.zone] || isBlocked(p.zone,p.x*4.8,p.y*2.7)) p={...p,...SPAWN,zone:'village'};
      if (code !== undefined) transfer.consume(code);
      const {boss_shortcut,...saved}=p;
      players.set(token,{dir:'down',flip:p.facing<0,...saved,bossShortcutUnlocked:Boolean(boss_shortcut),token,seen:now,moving:false});
    } else {
      const p=players.get(token);
      if(!p){res.writeHead(404).end();return;}
      if (![dx,dy].every(n=>typeof n==='number' && Number.isFinite(n) && Math.abs(n)<=1)) {res.writeHead(400).end();return;}
      const step=Math.min(WALK.maxStepMs,now-p.seen)*WALK.perMs/Math.max(1,Math.hypot(dx,dy));
      advance(now);
      const previousX=p.x, previousY=p.y;
      if(battle.isDown(p.id)) {
        // 쓰러진 동안은 움직이지 않는다.
      } else {
        Object.assign(p,moveInZone(p.zone,p.x,p.y,dx*step,dy*step));
        const gate=passGate(p,dx,dy);
        if(gate?.blocked) notify(p,gate.blocked,now);
      }
      if(dx && !battle.isDown(p.id)) p.facing=Math.sign(dx);
      p.moving=p.x!==previousX || p.y!==previousY;
      if((dx||dy) && !battle.isDown(p.id)) Object.assign(p,facingFrom(dx,dy));
      if(p.moving) savePosition(p);
      p.seen=now;
    }
    advance(now);
    const zone=players.get(token).zone;
    const mine=kit(players.get(token).species,equipment,players.get(token).id);
    const flying=projectiles[zone].view(now);
    while(hits.length && now-hits[0].at>ACT_MS)hits.shift();
    while(hurts.length && now-hurts[0].at>ACT_MS)hurts.shift();
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({
      token, self:players.get(token).id, bossShortcutUnlocked:players.get(token).bossShortcutUnlocked, notice:players.get(token).notice&&now-players.get(token).notice.at<NOTICE_MS?{seq:players.get(token).notice.seq,text:players.get(token).notice.text}:null, stats:stats.get(players.get(token).id), critRule:{base:CRIT.base,perLuk:STATS.luk.crit,max:CRIT.max}, sureCrit:Math.max(0,(players.get(token).sureCritUntil??0)-now), quest:quests.view(players.get(token).id,now), dashCooldown:mobility.left(players.get(token).id,now), cooldown:cooldownLeft(players.get(token),now), cooldownMax:cooldownMax(players.get(token)), cooldown2:cooldown2Left(players.get(token),now), hitCombo:battle.combo.view(players.get(token).id,now), cooldown2Max:skill2For(players.get(token).species).cooldownMs, life:MONSTER.attack.enabled?battle.view(players.get(token).id,now):null, messages, zone, monsters:mobsIn(zone).filter(m=>!m.boss).map(({id,x,y,hp,maxHp,downAt,state,dummy,type,facing,gold,attackSeq,struckAt,windup,slowUntil})=>({id,x,y,hp,maxHp,downAt,state,dummy,type,facing,gold,slow:hp>0&&now<(slowUntil??0),attack:attackSeq&&now-struckAt<ACT_MS?{seq:attackSeq,age:now-struckAt}:null,tele:windup&&hp>0?(({at,...area})=>({...area,at,age:now-at}))(windup):null})), drops:zone==='field'?rewards.drops():[], progress:battle.progress(players.get(token)), inventory:[...rewards.inventory(players.get(token).id),...shop.potions(players.get(token).id),...mine.items()], equipment:mine.state(), enhance:enhance.view(players.get(token)), shots:flying.shots.map(s=>({...s,by:s.by.id})), blasts:flying.blasts, fields:flying.fields, hits:hits.filter(h=>h.zone===zone).map(({at,zone:_,...h})=>({...h,age:now-at})), hurts:hurts.filter(h=>(h.zone??'field')===zone).map(({at,zone:_,...h})=>({...h,age:now-at})), boss:zone==='boss'?boss.view(now):null, bossClear:boss.clearFor(players.get(token).id,now), players:[...players.values()].filter(p=>p.zone===zone).map(({id,name,x,y,species,facing,moving,dir,flip,act,dash,dodge,emote})=>({id,dodge:dodge&&now-dodge.at<ACT_MS?{seq:dodge.seq,age:now-dodge.at}:null,name,x,y,species,facing,moving,dir,flip,dash:dash&&now-dash.at<ACT_MS?{kind:dash.kind,seq:dash.seq,age:now-dash.at}:null,gear:enhance.gear({id,species}),down:battle.isDown(id),life:(({hp,maxHp})=>({hp,maxHp}))(battle.view(id,now)),emote:emoteView({emote},now),act:act&&now-act.at<ACT_MS?{type:act.type,seq:act.seq,step:act.step,age:now-act.at}:null}))
    }));
  } catch { if (!res.headersSent) res.writeHead(400); res.end(); }
});
server.listen(Number(process.env.GM_PORT || 8787),'127.0.0.1');

