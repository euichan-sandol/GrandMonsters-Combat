import { openDatabase, guarded, isDbError } from './db-guard.mjs';
import { baseZone, moveInZone, passGate, travelList, travelTo, snowOpen, SNOW_OPENED, isBlocked, blocksShot, near, PLACES, ABYSS_DOOR, SPAWN, ZONES, ZONE_TITLES, INN, INN_PLACES, SHORE_PLACES, SNOW_LOCKED, DESERT_AREAS } from './maps.mjs';
import { createStorage } from './storage.mjs';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { createStatic } from './static-files.mjs';
import { readPass } from './pass.mjs';
import { createRecall } from './recall.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { createRewards, gearLevel } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { createTransfer, CODE_TTL_MS } from './transfer.mjs';
import { createAccounts } from './accounts.mjs';
import { createRecovery } from './recovery.mjs';
import { createHoly } from './holy.mjs';
import { startBackups } from './backup.mjs';
import { fileURLToPath } from 'node:url';
import { createStats } from './stats.mjs';
import { createQuests } from './quests.mjs';
import { createSalvage } from './salvage.mjs';
import { createPrefs } from './prefs.mjs';
import { createMobility, destination } from './mobility.mjs';
import { CHAIN, nextStep } from './combo.mjs';
import { createBoss } from './boss.mjs';
import { createMush } from './mush.mjs';
import { createGolem } from './golem.mjs';
import { createCold } from './cold.mjs';
import { createGiant } from './giant.mjs';
import { slide as slideSnow } from './snow-terrain.mjs';
import { slide as slideThrone } from './throne-terrain.mjs';
import { createLoot, lootLine } from './loot.mjs';
import { createGearDrop } from './gear-drop.mjs';
import { createSkills, createCasts, castR, rskillFor } from './skills.mjs';
import { weaponSkill, kindOf, KIND_NAME } from './weapon-skills.mjs';
import { SKINS, GEAR_ICONS, ABYSS_ART_IDS, createComicSkins } from './weapon-skins.mjs';
import { skillDamage } from './formulas.mjs';
import { createParty } from './party.mjs';
import { createContrib } from './contrib.mjs';
import { createLinks } from './links.mjs';
import { diet, slim, short } from './diet.mjs';
import { createVariants } from './variants.mjs';
import { createAffix, viewArt } from './affix.mjs';
import { FISHING, AIM, TOUGH, AFFIX, ITEMS as GOODS, POTION_MAX } from './balance.mjs';
import { createTasks } from './tasks.mjs';
import { createRaid, ROOMS, isRoom, cooldownText } from './raid.mjs';
import { liveConfig, applyDifficulty } from './challenge.mjs';
import { createRecords } from './records.mjs';
import { CHALLENGE, BOSS_PERSONAL_COOLDOWN } from './balance.mjs';
import { createBossNotice } from './boss-notice.mjs';
import { mushroom as MUSH_ROOM, altar as ALTAR_ROOM, throne as THRONE_ROOM, ROOM_ZONES } from './rooms.mjs';
import { createRevive } from './revive.mjs';
import { FURY, REVIVE, RAGE, CHARGE, WINDSTEP } from './balance.mjs';
import { createDex } from './dex.mjs';
import { createArrival, summoning } from './arrival.mjs';
import { sendEmote, emoteView, PINGS } from './social.mjs';
import { createForge } from './forge.mjs';
import { createDesert, inDesert } from './desert.mjs';
import { createAnubis } from './anubis.mjs';
import { createAbyssal } from './abyssal.mjs';
import { createSkyGuardian } from './sky-guardian.mjs';
import { createSkyEntry } from './sky-entry.mjs';
import { SKY, SKY_ITEMS, MOUNTS } from './balance.mjs';
import * as SKY_AREA from './sky-terrain.mjs';
import { SKY_GATE } from './maps.mjs';
import * as ABYSS from './abyssal-terrain.mjs';
import { ANUBIS, DESERT, ABYSSAL } from './balance.mjs';
import { createAbyssLoot } from './abyss-loot.mjs';
import { createTrade } from './trade.mjs';
import { createCoop } from './coop.mjs';
import { createFollow, goalStep } from './follow.mjs';
import { COOP, FORGE_DROPS, BARD, MATERIALS } from './balance.mjs';
import { createSongs } from './bard.mjs';
import { VARIANT_MOB, GOBLIN, GEM, GEMS } from './balance.mjs';
import { createTraits } from './traits.mjs';
import { createDragon } from './dragon.mjs';
import { DRAGON } from './balance.mjs';
import { createGoldenGoblin, payGolden, payMaterials } from './goblin.mjs';
import { createDpsMeter } from './dps.mjs';
import { createPerfLog } from './perf-log.mjs';
import { createGm } from './gm.mjs';
import { createBackstep } from './backstep.mjs';
import { createGmCommands } from './gm-commands.mjs';
import { createSiteNotice } from './gm-notice.mjs';
import { createGmSkills } from './gm-skills.mjs';
import { createGuide } from './guide.mjs';
import { logWeaponIcons } from './weapon-icons.mjs';
import { DODGE_BONUS, BACKSTEP, MONSTER, statsFor, WALK, MELEE_MOVE, JUST, meleeReach, meleeHalfAngle, attackInterval, WEAPON_SHOT, CRIT, STATS, critChance, critMultiplier, MP, mpFor, skill2For, whirlRadius, SPECIES, CLUB, clubRadius, dashFor, holyTier, SKILL2, BOSS, MUSH, GOLEM, FROST_GIANT, GEAR_SKILLS, SKILL2_UNLOCK_LEVEL, SKILL_UNLOCK_LEVEL } from './balance.mjs';
import { BAG_SIZE } from './balance.mjs';
import { createEquipment, CATALOG } from './equipment.mjs';
import { createEnhance } from './enhance.mjs';
import { kit, styleOf, nearest, aimed, meleeTargets, aroundTargets, facingVector, createProjectiles, SHOTS, isHandSlot, HIT_RADIUS, handsOf } from './combat.mjs';
import { markAttackSlow, attackSlowFactor } from './attack-slow.mjs';
import { createMounts, mountBonus, isRiding } from './mounts.mjs';
import { createWear } from './wear.mjs';
import { COSMETICS, EMOTE } from './balance.mjs';
import { createCamp, nearFire } from './camp.mjs';
import { createLounge } from './lounge.mjs';
import { createDuel } from './duel.mjs';
import { createAscend } from './ascend.mjs';
import { createFishing } from './fishing.mjs';
import { createChests } from './chests.mjs';
import { createParcels } from './parcel.mjs';
import { createCircle } from './circle.mjs';
import { createMail } from './mail.mjs';
import { createCraftOrders } from './craft-order.mjs';
import { createVillage } from './village.mjs';
import { CAT_PAJAMA_PRICE, COSMETIC_SKINS as COMIC_SHOP, SKIN_TICKET, CIRCLE } from './balance.mjs';
import { AOI_RADIUS, CROWD, DROPS, GZIP_MIN, MAX_PLAYERS, SYNC_STEPS } from './balance.mjs';
import { readCached } from './db-cache.mjs';
import { createCosmetics, COSMETIC_SKINS } from './skins.mjs';
const db = readCached(openDatabase(process.env.GM_DB || 'grand-monsters.sqlite'));
const perfLog = createPerfLog(db);
db.exec('CREATE TABLE IF NOT EXISTS characters (token TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL UNIQUE, species INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, facing INTEGER NOT NULL)');
if(!db.prepare('PRAGMA table_info(characters)').all().some(column=>column.name==='zone')){
  db.exec("ALTER TABLE characters ADD COLUMN zone TEXT NOT NULL DEFAULT 'village'");
}
if(!db.prepare('PRAGMA table_info(characters)').all().some(column=>column.name==='boss_shortcut')){
  db.exec('ALTER TABLE characters ADD COLUMN boss_shortcut INTEGER NOT NULL DEFAULT 0');
}
const arrival=createArrival(db);
const accounts=createAccounts(db);
const rewards=createRewards(db);
const equipment=createEquipment(db);
const dex=createDex(db,rewards,{maxed:id=>equipment.anyMaxed(id),caught:(id,fish)=>fishing.hasCaught(id,fish)});
const stats=createStats(db,rewards);
const quests=createQuests(db,rewards);
const salvage=createSalvage({rewards,equipment,rollGem:(id,chance)=>forge.rollGem(id,chance)});
const traits=createTraits(db);
const ascend=createAscend(db,{rewards,stats});
const speciesCache=new Map();   // 종족은 바뀌지 않는다
equipment.useHands(id=>{
  if(!speciesCache.has(id)){ const row=findRow.get(id); if(!row) return null; speciesCache.set(id,row.species); }
  return handsOf(speciesCache.get(id));
});
// 특성 + 착용 각성석의 효과 값 합
const mod=(id,key)=>traits.value(id,key)+equipment.gemValue(id,key)+ascend.value(id,key);
const dragon=createDragon({mod});
const backstep=createBackstep({dragon});
const isMeleeStyle=style=>style==='melee'||style==='dragon_fighter';
const isDragonKin=player=>player.species===DRAGON.species;
const prefs=createPrefs(db);
const storage=createStorage(db,{rewards,equipment});
const forge=createForge({rewards,equipment,bagFull:(p,item)=>storage.full(p,item)});
const abyssLoot=createAbyssLoot({rewards,equipment,forge,storage,dex});
// 착용 중인 보스 장비 효과
const gearSkill=(id,key)=>Object.entries(GEAR_SKILLS).find(([item,skill])=>skill[key]!==undefined&&equipment.equipped(id,item))?.[1];
// 이동속도·회피 단축은 여러 부위가 가지므로 가장 큰 값을 쓴다
const STRONGEST=new Set(['move','dashCut']);
const perk=(id,key)=>STRONGEST.has(key)?Object.entries(GEAR_SKILLS).reduce((best,[item,skill])=>skill[key]!==undefined&&equipment.equipped(id,item)&&!(best>=skill[key])?skill[key]:best,undefined):gearSkill(id,key)?.[key];
const healBoost=id=>(perk(id,'healBoost')??1)*(1+mod(id,'healRate'));
const castMsOf=id=>perk(id,'reviveMs')??REVIVE.castMs;
const party=createParty({db});
// 보스방은 개인·파티별 인스턴스. 방마다 설정 복사본을 두고 챌린지면 값만 바꾼다.
const BASE_BOSS={boss:BOSS,mushroom:MUSH,altar:GOLEM,throne:FROST_GIANT,anubis:ANUBIS};
const ABYSS_NEED_TEXT='태양신 아누비스를 한 번 처치해야 심해 신전에 들어갈 수 있어요.';
// 북쪽 문을 연 사람 → 그 판의 난이도. 심해를 벗어나거나 감시자를 잡으면 사라진다(다시 봉인부터)
const lairPass=new Map();
const isAbyss=zone=>{ const base=baseZone(zone); return base===ABYSSAL.zone||base===ABYSSAL.lair; };
const CHALLENGE_LOCKED='챌린지 전투는 이 보스를 일반으로 한 번 잡아야 들어갈 수 있어요.';
// 천공 성채에 입장한 사람 → 그 판의 방 번호(입장 전에는 null). 입장료(횟수)를 낸 사람만 들어가고 다시 접속할 수 있다
const skyPass=new Map();
const barred=(zone,p,challenge)=>{
  if(zone===SKY.zone) return skyPass.has(p.id)?null:'천공 성채는 4인 파티가 입장 창에서 함께 들어가야 해요.';
  if(zone===ABYSSAL.lair) return lairPass.has(p.id)?null:'심연의 문이 봉인되어 있어요. 신전의 세 봉인을 먼저 풀어 주세요.';
  if(zone===ABYSSAL.zone) return !dex.count(p.id,ABYSSAL.need)?ABYSS_NEED_TEXT:challenge&&!dex.count(p.id,'abyssal_warden')?'도전은 심해 감시자를 일반으로 한 번 처치해야 열려요.':null;
  return challenge&&!dex.count(p.id,CHALLENGE.bosses[zone].kind)?CHALLENGE_LOCKED:null;
};
const records=createRecords(db);
const skyEntry=createSkyEntry(db);
const raid=createRaid({db,party,barred,exempt:id=>gm.isAdmin(id),wanted:(zone,p)=>(zone===ABYSSAL.zone||zone===ABYSSAL.lair)&&lairPass.get(p.id)===true,create:(zone,key)=>makeRoom(zone,key),setup:(inst,now)=>setChallenge(inst,true,now),remove:inst=>dropRoom(inst)});
const roomGate=(mob,by)=>!(mob.boss||mob.add)||mob.open||raid.holds(mob.zone??'boss',by)||gm.isAdmin(by);
let revive=null;
const praying=p=>revive?.waiting(p,[...players.values()],simNow);
const battle=createBattle({rewards, mod, rebirth:ascend.statBonus, perk, form:(id,now)=>dragon.active(id,now)?DRAGON.buff:null, waiting:p=>baseZone(p.zone??'')===SKY.zone?'praying':praying(p), lookMs:150, canHit:roomGate, gearGuard:id=>gearSkill(id,'hpBelow')??null, mpRegen:id=>gearSkill(id,'mpRegen')?.mpRegen??1, onKill:(by,mob)=>{tasks.add(by,'kill');quests.kill(by,mob.type,baseZone(mob.zone??(mob.add?'boss':'field')));dex.record(by,mob.type);partyXp(by,mob);mobAffix(by,mob);if(mob.zone==='oasis')desert.guardKill(by);}, variant:VARIANT_MOB, onGolden:(mob,now)=>golden.slain(mob,now), hpBonus:id=>equipment.hpBonus(id)+dex.bonus(id).hp, attackBonus:id=>dex.bonus(id).attack, statsOf:id=>stats.get(id), defenseBonus:id=>equipment.defenseBonus(id), mpBonus:id=>equipment.mpBonus(id)+dex.bonus(id).mp, speciesOf:id=>[...players.values()].find(p=>p.id===id)?.species});
const mobility=createMobility({battle});
const variants=createVariants(db), cosmetics=createCosmetics(db,{rewards,price:CAT_PAJAMA_PRICE}), mounts=createMounts(db,{rewards}), wears=createWear(db,{rewards}), comics=createComicSkins(db,{rewards}), tasks=createTasks(db,rewards);
const loot=createLoot({rewards,equipment,variants});
const gearDrop=createGearDrop({rewards,equipment});
const affix=createAffix(db,{equipment});
const addSupply=db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=min(?,qty+excluded.qty)');
const skills=createSkills(db,rewards);
// 남쪽 축제 쉼터: 모닥불 버프와 1:1 친선전
const camp=createCamp(db);
const lounge=createLounge();
rewards.setHuntBonus(id=>{ const b=camp.bonus(id), now=Date.now(); return {xp:b.xp*(1+village.bonus(id,'xp',now)),gold:b.gold*(1+village.bonus(id,'gold',now))}; });
const duel=createDuel(db,{battle,say:(text,now)=>{
  const to=new Set([...players.values()].filter(p=>p.zone==='shore').map(p=>p.id));
  messages.push({id:nextMessageId++,name:'📢 안내',content:text,at:now,to}); if(messages.length>50)messages.shift();
}});
battle.useDuel(duel);
battle.useCamp(camp.warm);
battle.useLounge(id=>lounge.resting([...players.values()].find(p=>p.id===id)));
const casts=createCasts();
// 보스 처치 참여자마다: 의뢰 진행과 전용 장비 추첨
revive=createRevive({battle,party,castMs:castMsOf});
const tough=(id,key)=>playerById(id)?.species===TOUGH.species?TOUGH[key]:1;   // 전사 디버프 저항
const cureAll=id=>{ for(const inst of raid.all()) inst.boss.cure?.(id); };
// 머리 위 상태이상 배지(화면 전용): { 이름: 남은 ms(0 = 시간 없음) }
const statusOf=(p,now)=>{ const st={}, inst=raid.get(p.zone)?.boss;
  if(now<(p.frozenUntil??0)) st.frozen=p.frozenUntil-now;
  if(inst?.ailMs?.(p.id,now)) st[inst.mob.hp>0&&p.zone==='mushroom'?'poison':'burn']=inst.ailMs(p.id,now);
  if(desert.active(p.id)) st.curse=0;
  if(now<(p.crushedUntil??0)) st.slow=p.crushedUntil-now; else if((p.abyssSlow??1)<1||cold.stage(p.id)) st.slow=0;
  const barrier=battle.shield(p.id,now); if(barrier) st.shield=barrier;
  return Object.keys(st).length?st:undefined; };
const mobStatus=(m,now)=>{ const st={}, stun=Math.max(m.stunUntil??0,m.groggyUntil??0)-now, slow=(m.slowUntil??0)-now, guard=(m.guardUntil??0)-now;
  if(m.hp<=0) return undefined;
  if(stun>0) st.stun=stun; if(slow>0) st.slow=slow; if(guard>0) st.shield=guard;
  return Object.keys(st).length?st:undefined; };
const ailingAny=id=>raid.all().some(inst=>inst.boss.ailing?.(id));
const cold=createCold(db,{resist:id=>(1-(perk(id,'chillCut')??0))*tough(id,'chill')});
battle.useCold(cold);
const gm=createGm(db);
battle.useGod(id=>gm.god(id)||gmSkills.shielded(id,simNow));
const meter=createDpsMeter({speciesOf:id=>playerById(id)?.species});
battle.useMeter(meter);
const desert=createDesert({db,party,players:()=>[...players.values()],cleared:id=>dex.count(id,DESERT.need)>0,isDown:id=>battle.isDown(id),isAdmin:id=>gm.isAdmin(id),
  damage:(p,amount,now)=>battle.damagePlayer(p,amount,now),maxHp:id=>battle.view(id,Date.now()).maxHp,golems:()=>battle.desertMobs.filter(m=>m.zone==='canyon'&&m.type==='sand_golem'&&m.hp>0),
  notify:(p,text)=>{const now=Date.now();p.notice={seq:Math.max(now,(p.notice?.seq??0)+1),text,at:now,ms:4000};}});
battle.useHex(id=>{const n=desert.active(id);return n?{hp:n*DESERT.curse.hp,damage:n*DESERT.curse.damage,crit:n*DESERT.curse.crit}:null;});
const shop=createShop(db,{warmth:cold,bagFull:(p,item)=>storage.full(p,item),rewards,equipment,battle,skills,stats,ailments:{has:id=>ailingAny(id)||cold.chill(id)>0.05||frozen(id),cure:id=>{cureAll(id);thaw(id);}}});
// 남쪽 쉼터 낚시·주간 낚시왕과 GM 보물상자
const fishing=createFishing(db,{rewards,shop,flag:(id,name)=>dex.flag(id,name),say:text=>broadcast(text)});
const chests=createChests({rewards,say:text=>broadcast(text)});
const contrib=createContrib();
const online = id => [...players.values()].find(p=>p.id===id);
const links=createLinks({party, online, count:(zone,id)=>contrib.link(zone,id), gainMp:(...a)=>battle.gainMp(...a), maxMp:id=>battle.maxMp(id), boost:id=>mod(id,'linkDmg')});
// 완벽 회피는 보스전 기여도에도 센다
battle.useLinks({ strike:links.strike, dodge:(target,now)=>{ contrib.dodge(target.zone??'field',target.id); links.dodge(target,now); },
  backstep:(target,now)=>{ backstep.dodged(target,now); } });
battle.useAnthem((id,now)=>{ const p=playerById(id); return (p && now<(p.anthemUntil??0) ? COOP[BARD.species].attack : 0)+circle.attack(now); });
const partyNews = new Map();   // 캐릭터 id → 최근 파티 경험치 { seq, xp, at }
function partyXp(by, mob){
  const killer=online(by);
  if(!killer) return;
  for(const {id,xp} of party.xpShare(by,mob.xp,other=>online(other)?.zone===killer.zone)){
    rewards.transact(()=>rewards.grant({characterId:id,xp,gold:0}));
    partyNews.set(id,{seq:nextSeq++,xp,at:Date.now()});
  }
}
// 접속이 끊긴 사람은 3분 동안 '자리비움'으로 파티 자리를 남긴다
function dropPlayer(token){ const p=players.get(token); if(p){ flushPositions(); accounts.seen(token,p.seen); duel.drop(p.id,Date.now()); trade.remove(p.id,Date.now()); coop.remove(p.id); players.delete(token); if(!playerById(p.id)) party.disconnect(p.id,p.seen); } }
const enhance=createEnhance({rewards,equipment});
const trade=createTrade(db,{rewards,equipment,storage});
// 마을 소셜: 공용 상자·우편·제작 의뢰·소환석·분수대
const parcels=createParcels(db,{rewards,equipment,storage,trade});
const circle=createCircle(db,{parcels});
const mail=createMail(db,{rewards,parcels});
const orders=createCraftOrders(db,{rewards,equipment,parcels,mail});
const village=createVillage(db,{rewards,parcels,dex:{flag:(id,name)=>dex.flag(id,name)}});
setInterval(guarded(()=>{ orders.sweep(Date.now()); mail.sweep(Date.now()); },'우편·의뢰 만료'),60000).unref();
// 협동 기술의 피해: 시전자의 공격력 × 배율. 돌진·투척·화살비·공명선이 같이 쓴다.
function coopStrike(caster,s,{from,to,at}){
  const spec=s.spec, own=kit(caster.species,equipment,caster.id);
  const amount=Math.max(1,Math.round((battle.progress(caster).attack+own.attackBonus())*spec.multiplier*(1+mod(caster.id,'linkDmg'))));
  const foes=foesOf({id:caster.id,zone:s.zone});
  let targets=at?aroundTargets(foes,at,spec.radius):alongPath(foes,from,to,spec.width);
  if(s.struck){ targets=targets.filter(m=>!s.struck.has(m.id)); for(const m of targets) s.struck.add(m.id); }
  if(!targets.length) return;
  const origin=at?{...caster,x:at.x,y:at.y,zone:s.zone}:caster;
  for(const mob of targets){
    if(spec.multiplier) battle.damageMob(mob,{by:caster.id,name:caster.name,type:'skill',seq:nextSeq++,amount,heavy:true,ranged:false,blast:true,dx:(mob.x-origin.x)*4.8,dy:(mob.y-origin.y)*2.7,now:simNow});
    if(spec.stunMs && !mob.boss && !mob.dummy && !mob.prison && mob.hp>0) Object.assign(mob,{windup:null,stunUntil:simNow+spec.stunMs});
    if(spec.knockback) shove(origin,mob,spec.knockback);
  }
}
// 앙코르!: 같은 구역 아군에게 공격력 버프 + 궁극기 남은 재사용 시간 단축. 바드는 연주하는 동안 공격·스킬을 못 한다
function encore(caster,s){
  const spec=COOP[caster.species], until=s.at+spec.buffMs+buffBonusMs(caster.id);
  for(const id of s.allies){
    const ally=online(id);
    if(!ally) continue;
    ally.anthemUntil=until;
    ultHaste(ally,spec.ultCut,s.at);
    casts.show(ally.zone,'encore',ally.x,ally.y,30,s.at);
  }
}
// 남은 궁극기 재사용 시간을 ratio 만큼 줄인다
function ultHaste(player,ratio,now){
  if(isDragonKin(player)){ dragon.cut(player.id,Math.round(dragon.cooldownLeft(player.id,now)*ratio),now); return; }
  const left=cooldown3Left(player,now);
  if(left>0) player.lastSkill3At-=Math.round(left*ratio);
}
function slideNote(player,now){
  if(player.zone==='inn') return;
  const own=kit(player.species,equipment,player.id), weapon=own.art().main, from={...player.dash.from,dir:player.dir,flip:player.flip};
  const target=aimed(foesOf(player),from,SHOTS.bard.range,AIM.half);
  const aim=target?[(target.x-from.x)*4.8,(target.y-from.y)*2.7]:facingVector(player.dir,player.flip);
  const amount=Math.max(1,Math.round(battle.progress(player,own.attackParts()).attack*BARD.slideNote.multiplier*(1+mod(player.id,'noteDmg'))*battle.power(player.id,now)));
  shotsOf(player.zone).fire({style:'bard',type:'attack',seq:nextSeq++,by:{id:player.id,name:player.name},from,aim,damage:amount,now,weapon,
    crit:{chance:critOf(player.id),multiplier:critOfHit(player.id,weapon),sure:false}});
}
const coop=createCoop({party, find:id=>online(id), isDown:id=>battle.isDown(id), destination,
  everyone:()=>[...players.values()], hostile:(a,b)=>duel.hostile(a,b),
  facing:p=>facingVector(p.dir,p.flip),
  canUse:(p,now,{ally}={})=>!summoning(p,now)&&recall.startedAt(p.id)===null&&(ally||(!(now<(p.frozenUntil??0))&&(p.species!==DRAGON.species||dragon.active(p.id,now)))),
  onStart:(caster,ally,s)=>{
    if(s.kind==='resonance') resonate(caster,s.at);
    if(s.kind==='encore') encore(caster,s);
    trade.cancel(caster.id,'협동 기술로 거래가 취소됐어요',s.at); trade.cancel(ally.id,'협동 기술로 거래가 취소됐어요',s.at);
    const moved=s.kind==='ride'?[caster,ally]:['throw','rope','bubble'].includes(s.kind)?[ally]:[];
    for(const p of moved){ Object.assign(p,{act:null,charge:null,slide:null,moving:false,coopUntil:s.until+COOP.residualMs}); recall.cancel(p.id); }
  },
  rescue:(ally,kind)=>{ ally.frozenUntil=0; cold.clear(ally.id); if(kind==='bubble') cureAll(ally.id); },
  heal:(ally,ratio,now,caster)=>battle.heal(ally.id,Math.round(battle.view(ally.id,now).maxHp*ratio*(caster?healBoost(caster.id):1)),now),
  cooldownOf:id=>Math.round(COOP.cooldownMs*(1-mod(id,'coopCd'))),
  strike:coopStrike});
// 보스전 재합류
const follow=createFollow({party, find:id=>online(id), isDown:id=>battle.isDown(id), alive:(zone,p)=>raid.remaining(zone,p.id,Date.now())<=0,
  fighting:(zone,mate)=>{ const inst=raid.get(mate.zone); return Boolean(inst&&!(inst.boss.respawnAt()>Date.now())); },
  allowed:p=>raid.check(p,Date.now()).ok, unlocked:(id,zone)=>zone!=='throne'||dex.count(id,'frost_giant')>0||snowOpen(kind=>dex.count(id,kind))});
const TRADE_CHAT=/^\/trade(\s|$)/i;
const darkTargets=battle.darkMobs;
const desertList=Object.fromEntries(['oasis','canyon','sphinx'].map(z=>[z,battle.desertMobs.filter(m=>m.zone===z)]));
const volcanoTargets=battle.volcanoMobs;
// 챌린지 입장 자리(보스방 안)
const at=(x,y)=>({x:x/4.8,y:y/2.7});
const ROOM_ENTRY={abyssal_lair:at(ROOM_ZONES.abyssal_lair.ENTRY.x,ROOM_ZONES.abyssal_lair.ENTRY.y),anubis:at(124,208),boss:at(240,204),mushroom:at(MUSH_ROOM.ENTRY.x,MUSH_ROOM.ENTRY.y),altar:at(ALTAR_ROOM.ENTRY.x,ALTAR_ROOM.ENTRY.y),throne:at(THRONE_ROOM.ENTRY.x,THRONE_ROOM.ENTRY.y)};
const BOSSES={abyssal_lair:{type:'abyssal_warden',loot:'abyssal',name:'심해 감시자'},anubis:{type:'anubis',loot:'anubis',name:'태양신 아누비스'},throne:{type:'frost_giant',loot:'giant',name:'빙결 거인'},boss:{type:'boss',loot:'kkurtan',name:'꾸르탄'},mushroom:{type:'mush',loot:'mush',name:'포자왕 버섯킹'},altar:{type:'golem_lord',loot:'golem',name:'심연의 골렘 로드'}};
const bossNotice=createBossNotice({remaining:(zone,id,now)=>raid.remaining(zone,id,now),
  bosses:Object.fromEntries(Object.entries(BOSSES).map(([zone,b])=>[zone,{name:b.name,area:zone===ABYSSAL.lair?'심해 신전':ZONE_TITLES[zone].replace(/ \(.*\)$/,''),icon:zone===ABYSSAL.lair?'🔱':'👹',grade:'boss'}]))});
// 보스방 하나: 그 방만의 보스·설정·투사체를 만든다
function makeSky(key){
  const boss=createSkyGuardian({battle,zone:key,
    holdsScroll:id=>shop.quantity(id,SKY.scroll.id)>0,
    onEvict:(p,now)=>{ battle.giveUp(p.id); skyPass.delete(p.id); notify(p,'천공 성채 공략에 실패했어요…',now); },
    onClear:()=>skyCleared(key)});
  return {boss,live:{reward:SKY.reward},mobs:boss.mobs,shots:makeShots(key,boss.mobs),cleared:false,engagedAt:0,berserk:false};
}
const MAKE_BOSS={boss:createBoss,mushroom:createMush,altar:createGolem,throne:createGiant,anubis:createAnubis};
function makeRoom(zone,key){
  if(zone===SKY.zone) return makeSky(key);
  if(zone===ABYSSAL.zone||zone===ABYSSAL.lair){   // 심해 신전·심연의 방: 난이도 수치는 ABYSSAL.modes, 처치 보상은 그 판의 난이도
    const boss=createAbyssal({battle,rewards,part:zone===ABYSSAL.lair?'lair':'field',zone:key,eligible:id=>raid.holds(key,id),onClear:id=>bossCleared(id,key),onKill:(id,m)=>{tasks.add(id,'kill');quests.kill(id,m.type,zone);if(!m.boss&&!m.add)mobGear(id,zone);}});
    return {boss,live:{get reward(){return boss.reward();}},mobs:boss.mobs,shots:makeShots(key,boss.mobs),cleared:false,engagedAt:0,berserk:false};
  }
  const base={...BASE_BOSS[zone],respawnMs:BOSS_PERSONAL_COOLDOWN[zone]}, live=liveConfig(base);
  const own={mushroom:{mobs:[],resist:id=>(gearSkill(id,'poison')?.poison??1)*tough(id,'dot'),immune:id=>Boolean(perk(id,'poisonImmune'))},
    altar:{mobs:[],resist:id=>tough(id,'dot')},throne:{mobs:[],cold},anubis:{mobs:[]}}[zone]??{};
  const boss=MAKE_BOSS[zone]({battle,rewards,config:live,zone:key,eligible:id=>raid.holds(key,id),onClear:id=>bossCleared(id,key),...own});
  return {boss,base,live,mobs:boss.mobs,shots:makeShots(key,boss.mobs),cleared:false,engagedAt:0,berserk:false};
}
function dropRoom(inst){ runs.delete(inst.key); contrib.reset(inst.key); for(const [id,key] of skyPass) if(key===inst.key) skyPass.delete(id); }
// 천공 성채 처치: 방 안에서 피해를 준 사람마다 확정 깃털 1개 + 완제품 저확률 드랍(사람마다 따로)
const SKY_PRIZES=Object.keys(SKY.drops);
const skyPrizeName=id=>MOUNTS[id]?.name??COSMETICS.items[id]?.name??COMIC_SHOP.items[id]?.name??SKY_ITEMS[id]?.name;
// 직업 전용 무기 스킨은 자기 직업 것만 떨어지고 교환된다
const skyPrizesFor=species=>SKY_PRIZES.filter(id=>(COMIC_SHOP.items[id]?.species??species)===species);
function grantSkyPrize(id,prize){
  if(MOUNTS[prize]) return mounts.grant(id,prize);
  if(COMIC_SHOP.items[prize]) return comics.grant(id,prize);
  if(COSMETICS.items[prize]) return wears.grant(id,prize);
  equipment.ensure(id);
  if(equipment.owns(id,prize)) return false;
  equipment.grant(id,prize); return true;
}
function skyCleared(key){
  const inst=raid.get(key), now=Date.now();
  for(const id of inst.inside){
    const got=['천공의 깃털 '+SKY.feather.per+'개'];
    rewards.transact(()=>{
      rewards.grant({characterId:id,...SKY.reward,hunt:true});
      rewards.addMaterial(id,SKY.feather.id,SKY.feather.per);
      for(const prize of skyPrizesFor(playerById(id)?.species)) if(Math.random()<SKY.drops[prize]*luckyDrop(id) && grantSkyPrize(id,prize)) got.push('★ '+skyPrizeName(prize));
    });
    tasks.add(id,'boss');
    const winner=playerById(id);
    if(winner){ winner.notice={seq:now,text:'☁ 획득: '+got.join(' · '),at:now,ms:7000}; }
    if(got.length>1) broadcast('☁ [천공 성채] '+(winner?.name??'')+'님이 '+got.slice(1).join(', ').replaceAll('★ ','')+' 획득!');
  }
}
const hits=battle.hits, hurts=battle.hurts;
const findCharacter = db.prepare('SELECT id,name,species,x,y,facing,zone,boss_shortcut FROM characters WHERE token=?');
const findName = db.prepare('SELECT 1 FROM characters WHERE name=?');
const createCharacter = db.prepare('INSERT INTO characters (token,id,name,species,x,y,facing) VALUES (?,?,?,?,?,?,?)');
const updatePosition = db.prepare('UPDATE characters SET x=?,y=?,facing=?,zone=?,boss_shortcut=? WHERE token=?');
// 걷는 동안의 위치는 모아서 1초에 한 번 적는다(요청마다 쓰면 서버 CPU·디스크를 가장 많이 먹는다).
// 구역이 바뀐 순간은 바로 적고, 나가기·재접속·서버 종료 때도 남은 것을 적는다.
const unsaved = new Map();   // token → player
// 바뀐 것만 저장한다. 구역이 바뀌면 바로 쓰고, 같은 구역 안의 걸음은 1초마다 모아 쓴다.
const spot = p => p.x+','+p.y+','+p.facing+','+Number(Boolean(p.bossShortcutUnlocked));
const writePosition = p => { const at=p.lounge?.from??p; updatePosition.run(at.x,at.y,p.facing,baseZone(p.zone),Number(Boolean(p.bossShortcutUnlocked)),p.token); p.savedZone=p.zone; p.savedSpot=spot(p); unsaved.delete(p.token); accounts.seen(p.token); };
const savePosition = p => { if(p.savedZone!==p.zone) writePosition(p); else if(p.savedSpot!==spot(p)) unsaved.set(p.token,p); else unsaved.delete(p.token); };
const flushPositions = guarded(() => { for(const p of unsaved.values()) writePosition(p); }, '위치');
setInterval(flushPositions,1000).unref();
for(const signal of ['SIGINT','SIGTERM','SIGHUP','SIGBREAK']) process.on(signal,()=>{ try{flushPositions();}finally{process.exit(0);} });
// 관문 안내는 내 화면에만 보낸다. 같은 문 앞에서 계속 밀어도 2초에 한 번.
const NOTICE_MS = 2000;
function notify(p, text, now){ if(!p.notice || now-p.notice.at>=NOTICE_MS) p.notice={seq:now,text,at:now}; }
// 바닥에 마정석 조각이 떨어지는 구역. 화면 목록과 /pickup 이 같이 쓴다.
const DROP_ZONES = ['field','dark','volcano','snow','oasis','canyon','sphinx'];
// 빙결(서리 슬라임)은 접속 중인 캐릭터에 붙는다
const playerById = id => [...players.values()].find(p=>p.id===id);
const frozen = id => Date.now()<(playerById(id)?.frozenUntil??0);
function thaw(id){ cold.clear(id); const p=playerById(id); if(p)p.frozenUntil=0; }
const players = new Map();
const recall = createRecall();
const messages = [];
let nextMessageId = 1;
// 공격·스킬 동작과 타격 결과. 잠깐만 보관하고 나이(ms)를 붙여 보낸다.
let nextSeq = 1;
const ACT_MS = 700;
const rawWeapon = player => kit(player.species,equipment,player.id).gear().main;
const artWeapon = player => kit(player.species,equipment,player.id).art().main;
const skillCd = player => 1-mod(player.id,'skillCd');   // 비전의 각성석
const cooldownMax = player => Math.round(weaponSkill(rawWeapon(player)).cooldownMs*skillCd(player)*cold.cooldownMult(player.id)*stageCut(player,Date.now()));   // 오한이면 조금 길어진다
const qView = player => { const raw=rawWeapon(player), q=weaponSkill(raw); return {id:q.id,name:q.name,icon:q.icon,kind:kindOf(raw),kindName:KIND_NAME[kindOf(raw)],weapon:CATALOG[raw]?.name??kit(player.species,equipment,player.id).items()[0].name}; };
// 보스 처치 참여자 한 명: 의뢰, 도감, 파티 칭호, 전용 장비 추첨
function bossCleared(id,key){
  const zone=baseZone(key), inst=raid.get(key), trial=Boolean(inst?.challenge);
  const {type,loot:lootId}=BOSSES[zone];
  raid.penalize(zone,id,Date.now());
  const count=kind=>dex.count(id,kind), had=snowOpen(count);
  quests.kill(id,type,zone); dex.record(id,type);
  if(!had&&snowOpen(count)) announceSnow(id);
  tasks.add(id,'boss');
  if(party.members(id).filter(online).length>=2){ dex.flag(id,'partyboss'); tasks.add(id,'partyboss'); }
  const abyss=zone===ABYSSAL.lair;
  if(abyss) lairPass.delete(id);
  if(abyss){   // 심해: 도전 칭호·증표·재료·상위 각성석·6단계 장비
    const got=abyssLoot.clear({id,species:findRow.get(id)?.species},inst.boss.mode(),luckyDrop(id));
    const winner=playerById(id), now=Date.now();
    if(winner) winner.notice={seq:now,text:'🌊 획득: '+got.join(' · '),at:now,ms:6000};
  }else{
    if(trial) dex.flag(id,CHALLENGE.bosses[zone].flag);
    forge.bossClear(id,lootId,trial?CHALLENGE.tokens:1);
  }
  bossSupplies(id,key,trial);
  bossLoot(id,lootId,key,trial);
  // 각성석: 전리품 안내에 덧붙인다(가방이 넘치면 창고로)
  const gem=forge.rollGem(id,(abyss?inst.boss.gemChance():trial?CHALLENGE.gemChance:GEM.bossChance)*luckyDrop(id),lootId);
  if(zone==='anubis') desert.bossDown(id);
  if(gem){
    storage.overflow({id,species:findRow.get(id)?.species},'potion',gem);
    const lucky=playerById(id), now=Date.now(), text='💎 '+GEMS[gem].name+'을 얻었어요!';
    if(lucky) lucky.notice={seq:now,text:lucky.notice&&now-lucky.notice.at<200?lucky.notice.text+' · '+text:text,at:now,ms:5000};
  }
}
// 세 번째 선행 보스를 처음 잡은 순간: 긴 안내 토스트와, 놓쳐도 다시 볼 수 있는 채팅 한 줄
function announceSnow(id){
  const p=playerById(id), now=Date.now();
  if(!p) return;
  p.notice={seq:now,text:SNOW_OPENED,at:now,ms:6000};
  messages.push({id:nextMessageId++,name:'📢 안내',content:SNOW_OPENED,at:now,to:new Set([id])});
  if(messages.length>50)messages.shift();
}
// 드롭: 본인에게는 획득 알림, 새 장비면 같은 구역 사람들의 채팅에 안내
const findNick = db.prepare('SELECT name FROM characters WHERE id=?');
const findRow = db.prepare('SELECT name,species FROM characters WHERE id=?');
const lootNews = new Map();   // 캐릭터 id → 최근 알림
const LOOT_MS = 8000;
let lootSeq = 0;
// 화면과 투사체에 실어 보낼 지금의 변형 이펙트
// 화면에 입히는 무기 색: 변형 무기가 우선, 없으면 태양 세트 무기의 금빛
const weaponLook=(id,species)=>variants.active(id,species)??(/-(sun|abyss)$/.test(equipment.worn(id,'mainhand')??'')?'sun':null);
function refreshVariant(id){ for(const p of players.values()) if(p.id===id) p.variant=weaponLook(id,p.species); }
const critOfHit = (id, weapon) => critMultiplier(weapon) + (perk(id,'critDmg')??0) + mod(id,'critDmg');   // 치명타 피해
const critOf = id => Math.min(CRIT.max, critChance(stats.get(id).luk)+equipment.critBonus(id)+mod(id,'crit')+(dex.bonus(id).crit??0)+(battle.food(id,Date.now())?.buff.crit??0)+(songBuff(playerById(id),'stage',Date.now())?.crit??0));
function bossLoot(id, bossId, key, trial){
  const zone=baseZone(key);
  // 빛 기둥을 세울 자리(보스가 쓰러진 곳)
  const fallen=raid.get(key)?.boss.mob, at=fallen?{x:fallen.x,y:fallen.y}:{};
  // 아직 못 배운 사람에게는 가끔 R 스킬을 바로 가르쳐 주는 책이 나온다
  if(!skills.has(id) && Math.random()<0.3) skills.learn(id);
  if(!bossId) return;
  const mult=(trial?CHALLENGE.loot:1)*luckyDrop(id);
  const found=loot.roll(id,bossId,mult), rare=loot.rollVariant(id,bossId,findRow.get(id)?.species,mult);
  if(rare){ found.push(rare); refreshVariant(id); }
  const extra=rollAffix(id,zone,AFFIX.boss*(trial?CHALLENGE.affix:1)); if(extra) found.push(extra);
  announceLoot(id,found,at,key);
}
// 희귀 옵션 장비: 바탕 단계는 구역과 캐릭터 레벨 중 낮은 쪽(주우면 바로 낄 수 있게)
const luckyDrop = id => 1+village.bonus(id,'drop',Date.now());
function rollAffix(id,zone,chance){
  const level=gearLevel(rewards.progress(id)), tier=Math.min(AFFIX.zoneTier[zone]??1, level>=8?3:level>=4?2:1);
  return affix.roll(id,{species:findRow.get(id)?.species,tier,zone,chance:chance*luckyDrop(id)});
}
// 방어구·장신구·재료 드롭. 가방이 가득 차면 장비는 여관 창고로 간다
function mobGear(by,zone){
  const won=gearDrop.roll(by,zone,luckyDrop(by));
  if(!won.item&&!won.material) return;
  const got=[];
  if(won.material) got.push(MATERIALS[won.material]+' ×1');
  if(won.item){ const species=findRow.get(by)?.species, stored=storage.overflow({id:by,species},'gear',won.item); got.push('['+CATALOG[won.item].name+']'+(stored?' (창고로)':'')); }
  const p=playerById(by), at=Date.now(); if(p) p.notice={seq:at,text:got.join(', ')+' 획득!',at};
}
function mobAffix(by,mob){
  if(mob.add||mob.boss||mob.dummy) return;
  mobGear(by,mob.zone??'field');
  if(mob.zone==='snow'&&Math.random()<FORGE_DROPS.snowIceChance){
    rewards.addMaterial(by,'ice',1);
    const p=playerById(by), at=Date.now(); if(p) p.notice={seq:at,text:'얼음 결정을 얻었어요',at};
  }
  const zone=mob.zone??'field';
  if(mob.variant){
    const got=payMaterials(rewards,by,VARIANT_MOB.materials[zone]);
    const p=playerById(by), at=Date.now(); if(p&&got.length) p.notice={seq:at,text:'변이 개체 처치! '+got.join(', '),at};
  }
  const found=rollAffix(by,zone,AFFIX.mob*(mob.variant?VARIANT_MOB.chestMult:1));
  if(found) announceLoot(by,[found],{x:mob.x,y:mob.y},zone);
}
// 보스 소모품 전리품. 가방이 넘치면 창고로 보낸다.
function bossSupplies(id,key,trial){
  const zone=baseZone(key), got=[], times=trial?CHALLENGE.supplies:1;
  for(const s of raid.get(key)?.live.supplies??[]){
    if(Math.random()>=s.chance) continue;
    addSupply.run(id,s.item,s.qty*times,POTION_MAX); storage.overflow({id,species:findRow.get(id)?.species},'potion',s.item);
    got.push(GOODS[s.item].name+' ×'+s.qty*times);
  }
  const player=playerById(id), now=Date.now();
  if(player&&got.length) player.notice={seq:now,text:BOSSES[zone].name+' 전리품: '+got.join(', '),at:now};
}
function announceLoot(id,found,at,zone){
  for(const drop of found){
    const now=Date.now(), list=(lootNews.get(id)??[]).filter(n=>now-n.at<LOOT_MS);
    lootSeq=Math.max(lootSeq+1,now);   // 서버를 다시 켜도 화면이 새 알림을 놓치지 않게
    // 가방이 가득 차면 새 장비는 여관 창고로(버리지 않는다)
    const species=findRow.get(id)?.species, stored=!drop.duplicate&&storage.overflow({id,species},drop.variant?'variant':'gear',drop.variant??drop.item);
    if(stored&&drop.variant) refreshVariant(id);
    list.push({seq:lootSeq,at:now,...drop,...at,...(stored&&{stored:true})}); lootNews.set(id,list);
    if(drop.duplicate) continue;
    const to=new Set([id,...[...players.values()].filter(p=>p.zone===zone).map(p=>p.id)]);
    messages.push({id:nextMessageId++,name:'📢 안내',content:lootLine(findNick.get(id)?.name??'누군가',drop),rarity:drop.rarity,by:id,at:now,to});
    if(messages.length>50)messages.shift();
  }
}
// 인벤토리 목록: 장착 표시(equipped)가 없는 항목 하나가 가방 1칸이다
function inventoryOf(player, mine) {
  const bag=new Map(storage.bag(player).entries.map(e=>[e.kind+':'+e.id,e]));
  // 가방에 없는 것은 목록에 올리지 않는다(다른 직업의 지급품 검·방패가 '장착 중'으로 보이던 버그).
  // 다만 활·지팡이 직업이 지금 들고 있는 기본 무기는 '장착 중'으로 보인다.
  const gear=mine.items().flatMap(i=>{ const e=bag.get('gear:'+i.id);
    if(e) return [{...i,name:e.name,plus:e.plus,tier:e.tier,...(e.equipped&&{equipped:true})}];
    return mine.fixed&&mine.gear().main===i.id?[{...i,base:true,equipped:true}]:[]; });
  const variant=[...bag.values()].find(e=>e.kind==='variant'&&!e.equipped);
  return [...rewards.inventory(player.id),...shop.potions(player.id),...gear,...(variant?[{id:'variant:'+variant.id,name:variant.name,slot:'mainhand',rarity:'variant',quantity:1,description:variant.note}]:[])];
}
const cooldownLeft = (player, now) => Math.max(0, cooldownMax(player) - (now - (player.lastSkillAt ?? -Infinity)));
// 무기 종류별 Q 스킬(근접·성서·지팡이 일부). 투사체형 Q 는 /skill 에서 바로 쏜다. 돌려주는 값: 맞았는지
function castQ(player,q,weapon,{seq,amount,crit,now,foes,boost}){
  const zone=player.zone, by={id:player.id,name:player.name};
  // 원거리는 정면 범위 안만 겨누고 방향을 돌리지 않는다. 근접은 가까운 적을 바라본다.
  const face=range=>{ if(isRanged(player)) return aimed(foes,player,range,AIM.half);
    const t=nearest(foes,player,range); if(t) Object.assign(player,facingFrom(t.x-player.x,t.y-player.y)); return t; };
  const ahead=px=>{ const [ux,uy]=facingVector(player.dir,player.flip); return {x:player.x+ux*px/4.8,y:player.y+uy*px/2.7}; };
  const strike=(targets,{at=now,knockback=0,stun=0}={})=>{
    for(const mob of targets){
      battle.damageMob(mob,{by:by.id,name:by.name,type:'skill',seq,amount,heavy:true,crit,ranged:false,blast:true,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now:at});
      if(stun && !mob.boss && !mob.dummy && mob.hp>0) Object.assign(mob,{windup:null,stunUntil:at+stun});
      if(knockback) shove(player,mob,knockback);
    }
    return targets.length>0;
  };
  if(q.id==='circle'){ holy.cast(player,weapon,now,equipment.skillPower(player.id)); return true; }
  if(q.id==='blessing'){
    casts.show(zone,'blessing',player.x,player.y,q.range,now);   // 수녀 발밑에서 퍼지는 파동
    const allies=[...players.values()].filter(p=>p.zone===zone && !battle.isDown(p.id) && !duel.hostile(player.id,p.id) &&
      (p.id===player.id || party.members(player.id).includes(p.id) || Math.hypot((p.x-player.x)*4.8,(p.y-player.y)*2.7)<=q.range));
    for(const ally of allies){
      battle.gainMp(ally.id,battle.maxMp(ally.id)*q.mp*healBoost(player.id)*(ally.id===player.id?0.5:1),now);
      ally.blessUntil=Math.max(ally.blessUntil??0,now+Math.round(q.buffMs*healBoost(player.id)));
      casts.show(zone,'angel',ally.x,ally.y,34,now);
    }
    return true;
  }
  if(q.id==='melody'){
    const target=face(q.range), at=target??ahead(q.forward);
    songs.add({kind:'melody',zone,by:by.id,name:by.name,x:at.x,y:at.y,r:q.radius,at:now,durationMs:q.durationMs,tickMs:q.tickMs,slow:q.slow,w:weapon,
      buff:'tempo',bonus:{speed:q.haste},lingerMs:BARD.buffLingerMs+buffBonusMs(player.id),type:'skill',amount,crit});
    songs.step(now);
    return aroundTargets(foes,at,q.radius).length>0;
  }
  if(q.id==='frost'){
    const target=face(q.range), at=target??ahead(q.forward);
    const radius=q.radius+(boost?.radius??0), top=boost===CHARGE.tiers.at(-1);
    shotsOf(zone).frost({seq,by,x:at.x,y:at.y,r:radius,w:weapon,damage:0,crit,now,lasts:SKILL2.skeleton.durationMs*(top?CHARGE.frostSlowMult:1)});   // 피해 없이 둔화 장판
    return strike(aroundTargets(foes,at,radius));
  }
  if(q.id==='spin'){
    casts.show(zone,'iron',player.x,player.y,q.radius,now);
    return strike(aroundTargets(foes,player,q.radius),{knockback:q.knockback});
  }
  face((q.forward??40)+(q.radius??0));
  if(q.id==='triple'){
    const targets=()=>meleeTargets(foes,player,player.dir,player.flip,meleeReach('skill',weapon),meleeHalfAngle(weapon));
    const hit=strike(targets());
    for(let i=1;i<q.hits;i++) casts.schedule(now+i*q.everyMs,t=>{ if(player.zone===zone && !battle.isDown(player.id) && !coop.locked(player.id,t)) strike(targets(),{at:t}); });
    return hit;
  }
  const at=ahead(q.forward);
  casts.show(zone,'quake',at.x,at.y,q.radius,now);
  return strike(aroundTargets(foes,at,q.radius),{knockback:q.knockback,stun:q.stunMs});
}
// 장비창의 '스킬 해금' 안내: 무엇(레벨·아이템)으로 열리는지와 지금 켜졌는지
const CLASS_LINE={12:'연주로 아군을 북돋우고 음표로 쏜다',0:'맞을수록 버티고 보스를 붙잡는다',10:'구르고 쏘면 세진다',4:'모아서 크게 터뜨린다',2:'여럿을 때릴수록 미쳐 날뛴다',11:'쓰러진 동료를 일으킨다',3:'용으로 변해 불을 뿜는다'};
function skillGuide(player){
  const level=gearLevel(rewards.progress(player.id));
  return [
    {name:CLASS_LINE[player.species],need:'직업 특성',on:true},
    {name:'Q 스킬 · '+weaponSkill(rawWeapon(player)).name,need:'처음부터(무기 종류에 따라 바뀜)',on:true},
    {name:'E 스킬',need:'Lv.'+SKILL2_UNLOCK_LEVEL,on:level>=SKILL2_UNLOCK_LEVEL},
    {name:'R 스킬',need:'Lv.'+SKILL_UNLOCK_LEVEL+' 또는 스킬북',on:skills.view(player.id).unlocked},
    // 제작 전용 장비 효과는 착용했을 때만 보인다(목록이 길어지지 않게)
    ...Object.entries(GEAR_SKILLS).map(([item,s])=>({item,name:s.name,text:s.text,need:CATALOG[item].name+' 장착',on:equipment.equipped(player.id,item)})).filter(s=>s.on||!CATALOG[s.item].crafted).map(({item,...s})=>s),
  ];
}
const dragonCooldown = player => Math.round(DRAGON.cooldownMs * skillCd(player) * (gearSkill(player.id,'cooldown')?.cooldown ?? 1) * cold.cooldownMult(player.id));
const cooldown3Max = player => isDragonKin(player) ? dragon.duration(player.id)+dragonCooldown(player) : Math.round(rskillFor(player.species).cooldownMs * skillCd(player) * (gearSkill(player.id,'cooldown')?.cooldown ?? 1) * cold.cooldownMult(player.id) * stageCut(player,Date.now()));
const cooldown3Left = (player, now) => isDragonKin(player) ? dragon.cooldownLeft(player.id, now) : Math.max(0, cooldown3Max(player) - (now - (player.lastSkill3At ?? -Infinity)));
const cooldown2Max = player => Math.round((skill2For(player.species).cooldownMs-mod(player.id,'frostCdMs'))*skillCd(player)*cold.cooldownMult(player.id)*stageCut(player,Date.now()));
const cooldown2Left = (player, now) => Math.max(0, cooldown2Max(player) - (now - (player.lastSkill2At ?? -Infinity)));
// 몬스터를 캐릭터 반대쪽으로 민다. 보스·허수아비·공격 예고 중인 몬스터는 밀리지 않는다.
function shove(player, mob, distance) {
  if(mob.boss||mob.dummy||mob.duelist!==undefined||mob.hp<=0||mob.windup)return;
  const dx=(mob.x-player.x)*4.8, dy=(mob.y-player.y)*2.7, len=Math.hypot(dx,dy)||1;
  const to=destination(player.zone,mob.x,mob.y,dx/len,dy/len,{distance});
  if(mob.minX===undefined||(to.x*4.8>=mob.minX&&to.x*4.8<=mob.maxX)) Object.assign(mob,to,{path:null});
}
// 고블린의 원형 충격파: 안의 적에게 피해를 주고 중심에서 밀쳐낸다. stun 이 있으면 잠깐 기절(예고도 취소).
function quake(player, targets, { type, seq, amount, crit, now, knockback, stun = 0, heavy = true, finisher }) {
  for(const mob of targets){
    battle.damageMob(mob,{by:player.id,name:player.name,type,seq,amount,finisher,heavy,crit,ranged:false,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now});
    if(stun && !mob.boss && !mob.dummy) Object.assign(mob,{windup:null,stunUntil:now+stun});
    shove(player,mob,knockback);
  }
  return targets.length>0;
}
// 어깨 치기: 출발점→도착점 선분에서 width 안에 있는 적
function alongPath(mobs, from, to, width) {
  const ax=from.x*4.8, ay=from.y*2.7, bx=to.x*4.8-ax, by=to.y*2.7-ay, len=bx*bx+by*by;
  return mobs.filter(m=>{ const mx=m.x*4.8-ax, my=m.y*2.7-ay, k=len?Math.max(0,Math.min(1,(mx*bx+my*by)/len)):0;
    return m.hp>0 && Math.hypot(mx-bx*k,my-by*k)-(m.radius??13)<=width; });
}
// 화면 비율(1% = x 4.8px, y 2.7px) 기준 5방향 + 좌우 반전
// prev(이동 중에만 준다): 경계에서 1틱마다 뒤집히지 않게 직전 방향을 조금 더 붙든다
const DIR_ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };
function facingFrom(dx, dy, prev) {
  const a = Math.atan2(dy*2.7, Math.abs(dx*4.8))*180/Math.PI;
  let dir = a > 67.5 ? 'down' : a > 22.5 ? 'down-right' : a >= -22.5 ? 'right' : a >= -67.5 ? 'up-right' : 'up', flip = dx < 0;
  if (prev) {
    if (typeof prev.flip === 'boolean' && flip !== prev.flip && Math.abs(dx*4.8) < Math.hypot(dx*4.8, dy*2.7)*0.15) flip = prev.flip;
    if (prev.dir in DIR_ANGLE && Math.abs(a - DIR_ANGLE[prev.dir]) <= 30.5) dir = prev.dir;
  }
  return { dir, flip };
}
// 평타·Q 한 번. 요청과 충전 자동 발사가 함께 쓴다. boost: 충전 단계(tier)
const isRanged=player=>['bow','staff','holy','bard'].includes(styleOf(player.species));
// 바드의 파티 버프를 받을 사람: 자신, 같은 구역 파티원, range(px) 안의 아군
const alliesOf=(caster,zone,range)=>[...players.values()].filter(p=>p.zone===zone && !battle.isDown(p.id) && !duel.hostile(caster.id,p.id) &&
  (p.id===caster.id || party.members(caster.id).includes(p.id) || (range && Math.hypot((p.x-caster.x)*4.8,(p.y-caster.y)*2.7)<=range)));
const buffBonusMs=id=>mod(id,'buffMs')+(perk(id,'songMs')??0);   // 지휘자 특성·하프의 파티 버프 연장
const songs=createSongs({
  mobs:f=>{ const caster=playerById(f.by); return caster && caster.zone===f.zone ? foesOf(caster) : []; },
  allies:f=>{ const caster=playerById(f.by); return caster ? alliesOf(caster,f.zone,f.r) : []; },
  hit(f,mob,now){
    battle.damageMob(mob,{by:f.by,name:f.name,type:f.type,seq:nextSeq++,amount:f.amount,heavy:false,crit:f.crit,ranged:false,blast:true,dx:(mob.x-f.x)*4.8,dy:(mob.y-f.y)*2.7,now});
  },
});
// 장판에서 받은 바드 버프(하프: tempo, 그랜드 피날레: stage). 벗어나면 lingerMs 뒤에 풀린다
const songBuff=(p,key,now)=>p?.[key] && p[key].until>now ? p[key] : null;
const songSpeed=(p,now)=>Math.max(songBuff(p,'tempo',now)?.speed??1,songBuff(p,'stage',now)?.speed??1);
const stageCut=(p,now)=>1-(songBuff(p,'stage',now)?.cooldownCut??0);
function strikeNow(player,type,now,boost=CHARGE.tiers[0]){
  battle.engage(player.id,now);
  const step=type==='attack'?nextStep(player.chain,now,swing(player,now)):0;
  if(step) player.chain={step,at:now};
  const finisher=step===3;
  player.lastAttackAt=now;
  markAttackSlow(player,now);
  if(type==='skill')player.lastSkillAt=now;
  const seq=nextSeq++;
  const style=styleOf(player.species), own=kit(player.species,equipment,player.id);
  const spec=statsFor(player.species);
  const attack=battle.progress(player,own.attackParts()).attack;
  const q=weaponSkill(own.gear().main);
  // 바람 걸음: 구르기 뒤 잠깐, 정해진 수의 평타만
  const gale=player.gale, galeShot=type==='attack'&&style==='bow'&&player.species===WINDSTEP.species&&gale?.left>0&&now<=gale.until;
  if(galeShot) gale.left--;
  const perfect=galeShot&&(player.dodge?.at??-Infinity)>=gale.at;   // 완벽 회피로 굴렀으면 3발 모두 치명타
  // 마법·신성 평타는 MP 를 쓴다. 모자라면 약한 탄이 대신 나간다(MP 0)
  const weak=type==='attack' && !battle.spendBasic(player.id,finisher,now);
  const amount=Math.max(1,Math.round(attack*(type==='skill'?(q.coef??0)*(1+equipment.skillPower(player.id)):spec.basic*(finisher?spec.finisher:1))*(type==='skill'?boost.mult*(boost===CHARGE.tiers[0]?1:1+mod(player.id,'chargeDmg')):galeShot?WINDSTEP.multiplier:1)*(weak?MP.weak:1)*(style==='bard'&&(type==='attack'||q.id==='riff')?1+mod(player.id,'noteDmg'):1)*battle.power(player.id,now)));
  // 원거리는 정면 범위 안의 가까운 대상에게만 조준이 보정된다(방향은 그대로). 근접은 보고 있는 방향 그대로 휘두른다.
  const weapon=own.art().main, shot=isMeleeStyle(style)||style==='club'?null:{...SHOTS[style],...WEAPON_SHOT[weapon]};
  const range=!shot?0:type==='skill'?shot.skillRange:shot.range;
  const foes=foesOf(player), target=isMeleeStyle(style)||style==='club'||(style==='holy'&&type==='skill')||(type==='skill'&&(q.id==='frost'||q.id==='melody'))?null:aimed(foes,player,range+(type==='skill'?q.extraRange??0:galeShot?WINDSTEP.range:0),AIM.half);
  const combo=type==='attack'&&isDragonKin(player)?backstep.take(player,now):null;
  if(combo) return followUp(player,{combo,seq,attack,now,weapon,style});
  if(type==='attack'&&isDragonKin(player)&&dragon.active(player.id,now)) return breathe(player,{seq,step,finisher,attack,now,weapon,style});
  if(type==='attack'&&(isMeleeStyle(style)||style==='club')){
    const near=nearest(foes.filter(m=>!m.airborne),player,meleeReach(type,weapon)+HIT_RADIUS);
    if(near) Object.assign(player,facingFrom(near.x-player.x,near.y-player.y));
  }
  player.act={type,seq,at:now,step};
  let hit=Boolean(target);
  // 완벽 회피 뒤 첫 평타는 확정 치명타(맞힐 대상이 있을 때 소모)
  const sure=type==='attack' && now<(player.sureCritUntil ?? 0);
  const crit={chance:critOf(player.id),multiplier:critOfHit(player.id,weapon),sure:sure||Boolean(perfect)||(type==='skill'&&equipment.equipped(player.id,'kkur-rage-ring'))};
  if(type==='skill' && (isMeleeStyle(style)||style==='club'||q.id==='circle'||q.id==='blessing'||q.id==='frost'||q.id==='melody')){
    hit=castQ(player,q,weapon,{seq,amount,crit,now,foes,boost});
  } else if(style==='club'){
      const targets=meleeTargets(foes,player,player.dir,player.flip,meleeReach(type,weapon)+(finisher?CLUB.finisherReach+(battle.frenzy(player.id,now)?RAGE.finisherRadius:0):0),finisher?CLUB.finisherHalfAngle:meleeHalfAngle(weapon));
      hit=targets.length>0;
      if(sure && hit) player.sureCritUntil=0;
      quake(player,targets,{type,seq,amount,crit,now,finisher,heavy:finisher||weapon==='hammer_war',knockback:finisher?CLUB.knockback:6,stun:finisher?(battle.frenzy(player.id,now)?RAGE.stunMs:0)+mod(player.id,'stunMs'):0});
  } else if(isMeleeStyle(style)){
    const targets=meleeTargets(foes,player,player.dir,player.flip,meleeReach(type,weapon),meleeHalfAngle(weapon));
    hit=targets.length>0;
    if(sure && hit) player.sureCritUntil=0;
    for(const mob of targets){
      const clawed=isDragonKin(player)&&!dragon.active(player.id,now);
      const value=clawed&&type==='attack'?Math.round(amount*(1+mod(player.id,'clawDmg'))):amount;
      battle.damageMob(mob,{by:player.id,name:player.name,type,seq,amount:value,finisher,
        heavy:type==='skill'||weapon==='greatsword',crit,ranged:false,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now});
      // 용조 난무: 3타에 맞은 적은 1.5초 동안 피를 흘린다
      if(clawed&&finisher&&mod(player.id,'bleed')&&!mob.dummy) for(let n=1;n<=3;n++){
        const spawn=mob.spawnId, by=player.id, name=player.name, bleed=Math.max(1,Math.round(value*mod(player.id,'bleed')));
        casts.schedule(now+n*500,at=>{ if(mob.spawnId===spawn) battle.damageMob(mob,{by,name,type:'poison',seq,amount:bleed,heavy:false,ranged:false,dx:0,dy:0,now:at}); });
      }
      if(finisher) shove(player,mob,CHAIN.knockback);
    }
  } else {
    const aim=target?[(target.x-player.x)*4.8,(target.y-player.y)*2.7]:facingVector(player.dir,player.flip);
    // 배율은 balance.mjs (연사는 화살 1발당)
    if(sure && target) player.sureCritUntil=0;
    const shoot={style,type,seq,by:{id:player.id,name:player.name},from:player,aim,damage:amount,now,weapon,crit,finisher,
      ...(galeShot&&{gale:true,pierceMax:WINDSTEP.pierce,extraRange:WINDSTEP.range}),...(boost.radius&&{grow:boost.radius})};
    // 2차 각성(궁수): 사거리·기본 화살 관통
    const reach=mod(player.id,'projRange');
    if(reach) shoot.extraRange=(shoot.extraRange??0)+reach;
    if(type!=='skill'&&mod(player.id,'pierceArrows')){ shoot.pierce=true; delete shoot.pierceMax; }
    if(type!=='skill') shotsOf(player.zone).fire(shoot);
    else if(q.id==='rapid'||q.id==='riff') for(let n=0;n<q.shots;n++) shotsOf(player.zone).fire({...shoot,spread:[(n%2?1:-1)*n],delay:n*q.everyMs});
    else if(q.id==='pierce') shotsOf(player.zone).fire({...shoot,spread:[0],pierce:true,extraRange:q.extraRange+reach});
    else shotsOf(player.zone).fire(shoot);
  }
  return {weak,hit,style,seq,step,dir:player.dir,flip:player.flip,cooldown:cooldownLeft(player,now),interval:swing(player,now)};
}
let simNow = 0;
// 용폼 평타: 앞으로 뿜는 화염 브레스. 부채꼴 안의 모두에게 맞는다.
function breathe(player,{seq,step,finisher,attack,now,weapon,style,surge=null}){
  resonate(player,now);
  // surge: 백스텝 뒤의 강화 브레스(더 세고 길고 넓다)
  const base=dragon.breath(player.id,now), b=surge?{damage:base.damage*surge.damage,range:base.range+BACKSTEP.surge.range}:base, foes=foesOf(player);
  const rule=surge?{...DRAGON.breath,multiplier:BACKSTEP.surge.multiplier,halfAngle:BACKSTEP.surge.halfAngle}:DRAGON.breath;
  const near=nearest(foes.filter(m=>!m.airborne),player,b.range);
  if(near) Object.assign(player,facingFrom(near.x-player.x,near.y-player.y));
  const spec=statsFor(player.species);
  const amount=Math.max(1,Math.round((attack*rule.multiplier*(finisher?spec.finisher:1)+battle.view(player.id,now).maxHp*rule.hpRatio)*b.damage));
  const sure=surge?.sure||now<(player.sureCritUntil ?? 0);
  const crit={chance:critOf(player.id),multiplier:critOfHit(player.id,weapon),sure};
  const targets=meleeTargets(foes,player,player.dir,player.flip,b.range,rule.halfAngle);
  if(sure && targets.length) player.sureCritUntil=0;
  for(const mob of targets){
    battle.damageMob(mob,{by:player.id,name:player.name,type:'attack',seq,amount,finisher,heavy:finisher,crit,ranged:true,blast:true,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now});
    if(finisher) shove(player,mob,CHAIN.knockback);
  }
  const [ux,uy]=facingVector(player.dir,player.flip);
  casts.show(player.zone,'breath',player.x,player.y,b.range,now,{by:player.id,ux,uy,boost:dragon.boost(player.id,now)});
  player.act={type:'attack',seq,at:now,step};
  return {weak:false,hit:targets.length>0,style,seq,step,dir:player.dir,flip:player.flip,cooldown:cooldownLeft(player,now),interval:swing(player,now)};
}
// 2단계: 인간폼은 돌진 펀치, 용폼은 강화 브레스
function followUp(player,{combo,seq,attack,now,weapon,style}){
  const {powered,damage}=combo;
  if(dragon.active(player.id,now)) return {...breathe(player,{seq,step:1,finisher:false,attack,now,weapon,style,surge:{damage,sure:powered}}),surge:true,powered};
  const rule=BACKSTEP.lunge, foes=foesOf(player), target=nearest(foes.filter(m=>!m.airborne),player,rule.aim);
  let [ux,uy]=facingVector(player.dir,player.flip), distance=rule.distance;
  if(target){
    const dx=(target.x-player.x)*4.8, dy=(target.y-player.y)*2.7, gap=Math.hypot(dx,dy);
    if(gap){ ux=dx/gap; uy=dy/gap; }
    distance=Math.max(0,Math.min(rule.distance,Math.round(gap-(target.radius??13)-14)));
  }
  if(!(now<(player.rootUntil??0))){
    const before={zone:player.zone,x:player.x,y:player.y};
    const gate=mobility.lunge(player,{ux,uy,distance,now});
    const locked=desert.barred(player,before.zone);
    if(locked){ Object.assign(player,before,{dash:null}); notify(player,locked,now); }
    duel.confine(player);
    if(gate?.blocked) notify(player,gate.blocked,now);
    savePosition(player);
  }
  if(target) Object.assign(player,facingFrom(target.x-player.x||ux,target.y-player.y));
  const spec=statsFor(player.species);
  const amount=Math.max(1,Math.round(attack*rule.multiplier*damage*(1+mod(player.id,'clawDmg'))));
  const sure=powered||now<(player.sureCritUntil??0);
  const crit={chance:critOf(player.id),multiplier:critOfHit(player.id,weapon),sure};
  const hits=meleeTargets(foesOf(player),player,player.dir,player.flip,rule.reach,rule.halfAngle);
  // 겨눈 적은 5방향 반올림 때문에 빠지지 않게 한다
  if(target&&!hits.includes(target)&&Math.hypot((target.x-player.x)*4.8,(target.y-player.y)*2.7)<=rule.reach+HIT_RADIUS) hits.push(target);
  if(sure&&hits.length) player.sureCritUntil=0;
  for(const mob of hits){
    battle.damageMob(mob,{by:player.id,name:player.name,type:'attack',seq,amount,finisher:true,heavy:true,crit,ranged:false,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now});
    shove(player,mob,rule.knockback);
  }
  player.act={type:'attack',seq,at:now,step:spec.finisher?3:1};
  return {weak:false,hit:hits.length>0,style,seq,step:3,dir:player.dir,flip:player.flip,cooldown:cooldownLeft(player,now),interval:swing(player,now),lunge:true,powered};
}
// 용폼 백스텝이 출발점에 남기는 화염 잔열
function ember(player,from,now){
  const rule=BACKSTEP.ember, zone=player.zone, by=player.id, name=player.name, seq=nextSeq++, stunned=new Set();
  const amount=Math.max(1,Math.round(battle.progress(player,kit(player.species,equipment,player.id).attackParts()).attack*rule.ratio));
  casts.show(zone,'ember',from.x,from.y,rule.radius,now,{by});
  for(let n=0;n<rule.ticks;n++) casts.schedule(now+n*rule.tickMs,at=>{
    if(players.get(player.token)!==player||player.zone!==zone) return;
    for(const mob of foesOf(player)){
      if(mob.hp<=0||mob.airborne||Math.hypot((mob.x-from.x)*4.8,(mob.y-from.y)*2.7)>rule.radius+(mob.radius??13)) continue;
      battle.damageMob(mob,{by,name,type:'poison',seq:seq+n/10,amount,heavy:false,ranged:false,dx:0,dy:0,now:at});
      if(!stunned.has(mob)&&!mob.boss&&!mob.dummy&&mob.duelist===undefined){ stunned.add(mob); Object.assign(mob,{windup:null,stunUntil:at+rule.stunMs}); }
    }
  });
}
// 혈염 공명: 같은 구역의 가까운 파티원 체력을 조금 흡수해 브레스를 키운다(HP 30% 이하인 파티원은 제외)
function resonate(player,now){
  const gap=p=>Math.hypot((p.x-player.x)*4.8,(p.y-player.y)*2.7);
  const mates=party.members(player.id);
  const near=[...players.values()].filter(p=>p.id!==player.id && mates.includes(p.id) && p.zone===player.zone && !duel.hostile(player.id,p.id) && !duel.holding(p.id) && gap(p)<=DRAGON.resonance.radius)
    .sort((a,b)=>gap(a)-gap(b));
  const taken=dragon.resonate(player.id,near.map(p=>p.id),now,(id,ratio,floor)=>battle.drain(id,ratio,floor));
  // fx·fy: 연결선이 시작하는 용족 자리. 화면은 'target' 과 'by' 당사자에게 "혈염 공명!" 을 띄운다.
  for(const {id,hp} of taken){ const ally=near.find(p=>p.id===id); casts.show(player.zone,'drain',ally.x,ally.y,18,now,{by:player.id,target:id,fx:player.x,fy:player.y,hp}); }
  return taken;
}
const swing=(player,now)=>attackInterval(artWeapon(player))/(dragon.active(player.id,now)?1:1+mod(player.id,'clawHaste'))/(mod(player.id,'furyHaste')&&battle.fury(player.id)>=mod(player.id,'furyAt')?1+mod(player.id,'furyHaste'):1)*(battle.frenzy(player.id,now)?RAGE.intervalMult:1)*cold.cooldownMult(player.id);
const chargeTier=(player,now)=>{ const held=(now-player.charge.at)*(player.id?chargeRate(player.id):1); let tier=0; CHARGE.tiers.forEach((t,i)=>{ if(held>=t.at) tier=i; }); return tier; };
// 충전 속도(혹한 결정 지팡이)
const chargeRate=id=>(perk(id,'chargeRate')??1)*(1+mod(id,'chargeRate'));
// 충전한 Q 발사. MP 가 모자란 단계는 한 단계 낮춰 쏜다
function releaseCharge(player,now){
  if(!player.charge)return null;
  let tier=chargeTier(player,now);
  player.charge=null;
  const base=battle.skillCost(player.id,'skill');
  const extra=t=>1+(CHARGE.tiers[t].mp-1)*(1-(perk(player.id,'tierMpCut')??0));
  while(tier>0 && !battle.spendMp(player.id,Math.round(base*extra(tier)),now)) tier--;
  if(tier===0 && !battle.spendMp(player.id,base,now)) return {reason:'mp'};
  return {...strikeNow(player,'skill',now,CHARGE.tiers[tier]),tier:tier+1};
}
// 전사의 도발 함성: 반경 안 적은 전사를 노리고, 전사와 파티원은 잠깐 덜 아프다
function shout(player,foes,seq,now){
  const tauntMs=FURY.tauntMs+(perk(player.id,'tauntMs')??0);
  const within=o=>Math.hypot((o.x-player.x)*4.8,(o.y-player.y)*2.7);
  for(const mob of foes){
    if(mob.hp<=0||mob.dummy||mob.leashed||within(mob)-(mob.radius??0)>FURY.radius+mod(player.id,'tauntRadius')||!roomGate(mob,player.id))continue;
    Object.assign(mob,{tauntBy:player.id,tauntUntil:now+tauntMs});
    if(!mob.boss&&!mob.add)Object.assign(mob,{targetId:player.id,provokedUntil:now+tauntMs});
  }
  const guard=(p,value)=>{ p.furyGuard=now<(p.furyUntil??0)?Math.max(p.furyGuard,value):value; p.furyUntil=now+FURY.selfMs; };
  guard(player,FURY.selfGuard);
  for(const p of players.values()) if(p!==player&&p.zone===player.zone&&!battle.isDown(p.id)&&!duel.hostile(player.id,p.id)&&party.members(player.id).includes(p.id)&&within(p)<=FURY.radius+mod(player.id,'tauntRadius')) guard(p,FURY.partyGuard);
  battle.useFury(player.id);
  player.shout={seq,at:now};
}
// 구역마다 노릴 수 있는 대상과 장애물이 다르다.
const mobsIn = zone => raid.get(zone)?.mobs ?? (zone==='field' ? battle.mobs : zone==='village' ? battle.dummies : zone==='dark' ? darkTargets : zone==='volcano' ? volcanoTargets : zone==='snow' ? battle.snowMobs : desertList[zone] ? desertList[zone] : zone==='shore' ? duel.proxies : []);
// 그 사람이 때릴 수 있는 대상. 쉼터에서는 결투 상대뿐이다.
const foesOf = player => player.zone==='shore' ? duel.foes(player.id) : mobsIn(player.zone);
function makeShots(zone, mobs){
  return createProjectiles({
  mobs, solid: (x,y) => blocksShot(zone,x,y), widen: (s,near,at) => links.widen(s.by.id,near,at), hurt: (mob, s, dx, dy) =>
  { let amount=s.damage, crit=s.crit;
    // 정밀 저격: 쏜 사람과 맞은 적이 멀면 화살이 세지고 치명타가 오른다
    const range=mod(s.by.id,'sniperRange'), from=range&&playerById(s.by.id);
    if(from&&Math.hypot((mob.x-from.x)*4.8,(mob.y-from.y)*2.7)>=range){ amount=Math.round(amount*(1+mod(s.by.id,'sniperDmg'))); if(crit) crit={...crit,chance:Math.min(CRIT.max,crit.chance+mod(s.by.id,'sniperCrit'))}; }
    battle.damageMob(mob,{by:s.by.id,name:s.by.name,type:s.type,seq:s.seq,amount,finisher:s.finisher,heavy:s.type==='skill'||s.type==='skill2',ranged:true,blast:Boolean(s.explode),dx,dy,now:simNow,crit}); } });
}
const projectiles = Object.fromEntries(Object.keys(ZONES).filter(z=>!ROOMS[z]).map(z=>[z,makeShots(z,mobsIn(z))]));
const NO_SHOTS = makeShots('none',[]);
const shotsOf = zone => raid.get(zone)?.shots ?? projectiles[zone] ?? NO_SHOTS;
// 사냥터 돌발 이벤트: 황금 보물 고블린. 화면 위 배너와 전체 채팅으로 알린다.
const ZONE_NAMES={field:'도토리 초원',dark:'어두운 숲',volcano:'화산 고대 유적',snow:'서리바람 고개',oasis:'오아시스',canyon:'모래바람의 협곡',sphinx:'스핑크스의 제단'};
let eventNews=null;
function broadcast(content){
  const at=Date.now();
  eventNews={seq:Math.max(at,(eventNews?.seq??0)+1),text:content,at};
  messages.push({id:nextMessageId++,name:'📢 안내',content,at});
  if(messages.length>50)messages.shift();
}
function goldenReward(id,zone,at){
  const got=payGolden(rewards,id,zone);
  const p=playerById(id), now=Date.now();
  if(!p) return;
  p.notice={seq:now,text:'황금 고블린 보상: '+got.join(' · '),at:now,ms:5000};
  const found=rollAffix(id,zone,GOBLIN.chestChance);
  if(found) announceLoot(id,[found],at,zone);
}
const golden=createGoldenGoblin({
  lists:{field:battle.mobs,dark:battle.darkMobs,volcano:battle.volcanoMobs,snow:battle.snowMobs},
  onAppear:zone=>broadcast('✨ [돌발] '+ZONE_NAMES[zone]+'에 황금 보물 고블린이 나타났습니다! ('+Math.round(GOBLIN.lifeMs/1000)+'초 안에 처치하세요!)'),
  onEscape:zone=>broadcast('💨 [돌발] '+ZONE_NAMES[zone]+'의 황금 보물 고블린이 포탈을 열고 도망쳤습니다.'),
  onSlain:(zone,fighters,at)=>{
    for(const {id} of fighters) goldenReward(id,zone,at);
    const names=fighters.map(f=>f.name).filter(Boolean);
    broadcast('🏆 [돌발] '+(names.length?names.join(', ')+'님이 ':'')+ZONE_NAMES[zone]+'의 황금 보물 고블린을 처치했습니다!');
  } });
// 열린 신전에 있는 사람은 북쪽 문 통행권을 얻는다. 보스방에서 돌아와도 문은 열려 있다
function abyssDoor(everyone){
  for(const p of everyone){
    const base=baseZone(p.zone), inst=base===ABYSSAL.zone?raid.get(p.zone):null;
    p.lairOpen=false;
    if(!inst){ if(base!==ABYSSAL.zone&&base!==ABYSSAL.lair) lairPass.delete(p.id); continue; }
    if(lairPass.get(p.id)===inst.challenge&&!inst.boss.opened()) inst.boss.unseal();
    p.lairOpen=inst.boss.opened();
    if(p.lairOpen) lairPass.set(p.id,inst.challenge);
  }
}
// 탑승 여부(서버 판정). 내가 공격·회피한 시각과 맞은 시각 중 나중 것이 마지막 전투 시각이다
function ride(p,now){
  const hurt=battle.hurtAt(p.id);
  if(hurt!==undefined && !(p.lastCombatAt>=hurt)) p.lastCombatAt=hurt;
  p.riding=!p.lounge&&isRiding({mount:p.mount,down:battle.isDown(p.id),lastCombatAt:p.lastCombatAt},now);
  return p.riding;
}
let advancedAt=0, regenAt=0;
function advance(now){
  // 사람이 많으면 요청마다 시뮬레이션을 다시 돌리지 않고 advanceMs 안의 것은 다음 틱에 합친다
  if(crowded()&&now>=advancedAt&&now-advancedAt<CROWD.advanceMs) return;
  advancedAt=now;
  gm.newPass();
  const everyone=[...players.values()];   // 한 틱에서 한 번만 만든다
  const room=raid.update(now,everyone);
  for(const {player,text} of room.ejected){ notify(player,text,now); savePosition(player); }
  abyssDoor(everyone);
  for(const p of everyone){
    p.unshaken=battle.frenzy(p.id,now)>0;
    if(!p.charge) continue;
    if(battle.isDown(p.id)) p.charge=null;
    else if((now-p.charge.at)*chargeRate(p.id)>=CHARGE.autoMs) releaseCharge(p,now);
  }
  simNow=now; for(const p of Object.values(projectiles)) p.step(now);
  for(const inst of raid.all()) inst.shots.step(now);
  coop.step(now);
  songs.step(now);
  follow.step(everyone,now);
  for(const p of players.values()) if(p.coopUntil&&now<p.coopUntil+200) savePosition(p);
  gmCommands.step(now);
  const targets=everyone.filter(p=>battle.isDown(p.id)||!gm.hidden(p.id));
  for(const p of revive.step(now,everyone,hurts)){ p.rose={seq:now,at:now}; const shelter=mod(p.risenBy,'reviveInvulnMs'); if(shelter) p.invulnUntil=p.coopUntil=now+shelter; savePosition(p); }
  for(const p of battle.step(now,targets)) savePosition(p);
  const connected=everyone.filter(p=>p.seen===undefined||now-p.seen<=MONSTER.targetTimeoutMs);
  duel.step(now,connected.filter(p=>!gm.hidden(p.id)));
  fishing.step(now,connected);
  chests.step(now);
  camp.step(now,connected,p=>!duel.involved(p.id)&&!battle.isDown(p.id));
  for(const p of players.values()) if(p.lounge) lounge.step(p,now,battle.isDown(p.id)||duel.holding(p.id)?now:battle.hurtAt(p.id)??0);
  golden.step(now,connected.filter(p=>!gm.hidden(p.id)),{isDown:battle.isDown,connected:connected.length});
  for(const inst of raid.all()) for(const p of inst.boss.step(now,targets)) savePosition(p);
  desert.step(now);
  settleChallenge(now,everyone);
  trade.step(now,id=>online(id),id=>battle.isDown(id),hurts);
  holy.step(now,everyone);
  cold.step(now,everyone,{isDown:battle.isDown,hurt:(p,ratio)=>battle.damagePlayer(p,Math.ceil(battle.view(p.id,now).maxHp*ratio),now)});
  for(const p of players.values()) if(battle.isDown(p.id)) p.frozenUntil=0;
  for(const p of players.values()) if(gm.god(p.id)){ p.frozenUntil=0; cold.clear(p.id); }
  casts.step(now);
  // 회복은 지난 시간만큼 차므로, 사람이 많으면 더 띄엄띄엄 계산해도 속도가 같다
  if(!crowded()||now-regenAt>=CROWD.regenMs){ regenAt=now; readPass(()=>{ for(const p of everyone) battle.regen(p.id,p.zone,now); }); }
  collect(now);
}
// 보스전 기여도: 새 치유·피격 기록을 모으고, 보스가 쓰러지면 요약을 만든다
const fieldIds = new Set([...battle.darkMobs,...battle.volcanoMobs,...battle.snowMobs,...battle.desertMobs].filter(m=>!m.boss).map(m=>m.id));   // 보스전과 무관한 숲 몬스터
let healSeen=0, hurtSeen=0;
const reports = new Map();   // 구역 → { seq, at, name, rows }
// 챌린지는 그 판 동안만. 처치 뒤 다시 나타났거나 방에 서 있는 사람이 없으면 일반으로 돌린다.
function setChallenge(inst,on,now){
  inst.challenge=on; inst.berserk=false; inst.engagedAt=0;
  if(inst.boss.setMode){ inst.boss.setMode(on); return; }
  applyDifficulty(inst.live,inst.base,on,CHALLENGE,inst.zone);
  inst.boss.reset(now);
}
function settleChallenge(now,everyone){
  for(const inst of raid.all()){
    if(inst.boss.setMode) continue;   // 심해 신전의 난이도는 그 방이 없어질 때까지 유지
    if(inst.boss.respawnAt()>now){ inst.cleared=true; continue; }
    if(inst.cleared){ inst.cleared=false; if(inst.challenge) setChallenge(inst,false,now); continue; }
    if(!inst.challenge) continue;
    const here=everyone.filter(p=>p.zone===inst.key&&!battle.isDown(p.id)&&(p.seen===undefined||now-p.seen<=MONSTER.targetTimeoutMs));
    if(!here.length){ setChallenge(inst,false,now); continue; }
    // 광폭화: 전투를 시작하고 제한 시간이 지나면 공격이 더 세진다. 보스가 초기화되면 함께 풀린다
    const engaged=inst.boss.view(now).engaged;
    if(!engaged){ inst.engagedAt=0; if(inst.berserk){ inst.berserk=false; applyDifficulty(inst.live,inst.base,true,CHALLENGE,inst.zone); } continue; }
    inst.engagedAt||=now;
    if(!inst.berserk&&now-inst.engagedAt>=CHALLENGE.berserk.afterMs[inst.zone]){
      inst.berserk=true; applyDifficulty(inst.live,inst.base,true,CHALLENGE,inst.zone,CHALLENGE.berserk.damage);
      for(const p of here) p.notice={seq:now,text:'🔥 광폭화! 보스의 공격이 훨씬 세졌어요',at:now,ms:5000};
    }
  }
}
// 명예의 전당: 전투 시작 시각과 그동안 쓰러진 사람을 모은다
const runs = new Map();   // 구역 → { start, died:Set, gm }
function track(zone,b,now){
  if(b.mob.hp<=0) return;
  if(b.mob.hp===b.mob.maxHp && !b.view(now).engaged){ runs.delete(zone); return; }
  let run=runs.get(zone);
  if(!run) runs.set(zone,run={start:now,died:new Set(),gm:false});
  for(const p of players.values()) if(p.zone===zone){
    if(battle.isDown(p.id)) run.died.add(p.id);
    if(gm.isAdmin(p.id)&&!gm.hidden(p.id)) run.gm=true;   // GM 이 낀 판은 기록하지 않는다
  }
}
// 명예의 전당은 보스방을 옮기기 전과 같은 칸에 이어 적는다
const fameKey=zone=>baseZone(zone)===ABYSSAL.lair?ABYSSAL.zone:baseZone(zone);
function keepRecord(zone,clear,rows){
  const run=runs.get(zone); runs.delete(zone);
  const party=rows.filter(row=>row.damage||row.helped);
  if(!run||run.gm||!party.length) return;
  const trial=Boolean(raid.get(zone)?.challenge), ms=Math.max(1,clear.at-run.start), names=party.map(row=>row.name), name=BOSSES[baseZone(zone)].name;
  const {first,rank}=records.add({boss:fameKey(zone),challenge:trial,ms,names,noDeath:!run.died.size,dodges:party.reduce((sum,row)=>sum+row.dodges,0),at:Date.now()});
  // TOP 5 에 새로 오른 파티원에게만 개인 알림(1위 전체 채팅은 아래 그대로)
  if(rank) for(const row of party){
    const p=playerById(row.id), now=Date.now(), text='🏆 명예의 전당 '+(trial?'[챌린지] ':'')+name+' '+rank+'위에 이름이 올랐어요!';
    if(p) p.notice={seq:now,text:p.notice&&now-p.notice.at<200?p.notice.text+' · '+text:text,at:now,ms:5000};
  }
  if(first) broadcast('🏆 [명예의 전당] 신기록! '+(trial?'[챌린지] ':'')+name+' '+(ms/1000).toFixed(1)+'초 — '+names.join(', '));
}
function collect(now){
  for(const h of holy.heals) if(h.id>healSeen){ healSeen=h.id; contrib.heal(h.zone,h.by,h.amount,h.player); }
  for(const h of hurts) if(h.id>hurtSeen){ hurtSeen=h.id; if(!fieldIds.has(h.mob)) contrib.taken(h.zone??'field',h.player,h.damage); }
  for(const inst of raid.all()){
    if(inst.zone===SKY.zone) continue;   // 보상은 skyCleared 가 처치 순간에 준다
    const zone=inst.key, b=inst.boss, clear=b.lastClear();
    track(zone,b,now);
    if(clear && reports.get(zone)?.seq!==clear.at){
      const rows=contrib.report(zone,clear.damage).filter(row=>raid.holds(zone,row.id)).map(row=>({...row,...findRow.get(row.id)}));
      // 피해는 없어도 동료를 치유한 사람은 같은 보상을 받는다
      const reward=inst.live.reward;
      for(const row of rows) if(!row.damage && row.helped){ rewards.transact(()=>{ rewards.grant({characterId:row.id,...reward}); bossCleared(row.id,zone); }); }
      // 완벽 회피를 여러 번 한 사람은 마정석을 더 받는다
      for(const row of rows) if(row.damage||row.helped){
        const bonus=row.dodges>=DODGE_BONUS.need?Math.round(reward.shards*DODGE_BONUS.shards):0;
        if(bonus) rewards.transact(()=>rewards.grant({characterId:row.id,xp:0,gold:0,shards:bonus}));
        row.bonus=bonus; row.reward={...reward,shards:reward.shards+bonus};
      }
      if(!runs.get(zone)?.gm) circle.bossKill(now);   // 서클 주간 목표는 한 판에 한 번
      keepRecord(zone,clear,rows);
      reports.set(zone,{seq:clear.at,at:now,name:(inst.challenge?'[챌린지] ':'')+BOSSES[inst.zone].name,rows});
    } else if(b.mob.hp===b.mob.maxHp) contrib.reset(zone);   // 아직 시작 전이거나 초기화된 판
  }
  for(const [key,report] of reports) if(!raid.get(key)&&now-report.at>=REPORT_MS) reports.delete(key);
}
const REPORT_MS = 8000;
const canPick=(inst,now)=>{ const b=inst.boss; return b.mob.hp>0&&b.mob.hp===b.mob.maxHp&&!b.view(now).engaged&&!(b.respawnAt()>now); };
const bossState=(zone,now,id)=>{ const inst=raid.get(zone); if(!inst) return null; const b=inst.boss;
  if(b.setMode&&b.warden.state()==='dormant') return null;   // 봉인 전에는 감시자가 없다
  return {...b.view(now),challenge:inst.challenge,...(inst.zone==='anubis'&&canPick(inst,now)&&{pick:{unlocked:gm.isAdmin(id)||dex.count(id,'anubis')>0}}),mark:b.mob.hp>0&&now<(b.mob.markUntil??0),
    ...(inst.challenge&&!b.setMode&&b.mob.hp>0&&{berserk:inst.berserk,berserkIn:inst.engagedAt?Math.max(0,inst.engagedAt+CHALLENGE.berserk.afterMs[inst.zone]-now):CHALLENGE.berserk.afterMs[inst.zone]})}; };
// 천공 성채 화면 상태: 데스 카운트·스크롤·알림
const skyScene=(zone,now,id)=>{ const inst=raid.get(zone); if(inst?.zone!==SKY.zone) return undefined; const note=inst.boss.notice(now);
  return { ...inst.boss.status(), myScrolls:shop.quantity(id,SKY.scroll.id), down:[...inst.inside].filter(x=>battle.isDown(x)).length, notice:note&&{...note,age:now-note.seq} }; };
// 새 화면(pv 3)에는 예고·보호막 마감·알림·데스 카운트를 바뀔 때만 보낸다(skyCue 는 diet 가 도장이 같으면 뺀다)
function packSky(full,zone,now){
  const inst=raid.get(zone);
  if(inst?.zone!==SKY.zone || !full.boss) return;
  const {live,cue}=inst.boss.wire(now), {notice,...scene}=full.sky;
  full.skyCue={...cue,mark:full.boss.mark,scene,notice:notice&&{seq:notice.seq,text:notice.text}};
  full.boss=live; delete full.sky;
}
// 보스방 자리에 선 사람을 바로 방에 넣는다. 못 들어가면 방 밖으로
function settleRoom(p,now){
  if(!isRoom(p.zone)||raid.get(p.zone)) return true;
  const done=raid.enter(p,now);
  if(!done.ok){ raid.eject(p); notify(p,done.text,now); }
  return done.ok;
}
// 치장 소품 탭(장식·발자국): 사고 끼고 벗으면 접속 중인 화면에 바로 알린다
function wearOps(tab){
  return { view:p=>({gold:rewards.progress(p.id).gold,tickets:comics.tickets(p.id),tab,wears:wears.shop(p.id,tab)}), ops:{
    buy:(p,d)=>wears.buy(p.id,d.item,d.pay), equip:(p,d)=>{ const done=wears.set(p.id,d.item,d.on!==false);
      if(done.ok) for(const other of players.values()) if(other.id===p.id) other.wear=wears.active(other.id);
      return done; } } };
}
// 마을 소셜 한 창구. 조회는 'xxx', 조작은 'xxx-yyy' 이고 답에는 그 창의 최신 상태(view)를 싣는다.
const VILLAGE_OPS = {
  chest: { place:'chest', view:(p,now)=>circle.view(p,now), ops:{ in:(p,d,now)=>circle.deposit(p,d,now), out:(p,d,now)=>circle.withdraw(p,d.slot,now) } },
  mail: { place:'mailbox', view:(p,now)=>mail.view(p,now), ops:{ send:(p,d,now)=>mail.send(p,{to:d.to,item:d},now), claim:(p,d,now)=>mail.claim(p,d.mailId,now) } },
  order: { place:'craft', view:(p,now)=>({...orders.view(p,now),stone:village.stoneView(p)}), ops:{ post:(p,d)=>orders.post(p,d), cancel:(p,d,now)=>orders.cancel(p,d.orderId,now),
    accept:(p,d,now)=>orders.accept(p,d.orderId,now), complete:(p,d,now)=>orders.complete(p,d.orderId,now), stone:p=>village.craftStone(p) } },
  wish: { place:'wish', view:(p,now)=>village.view(p,now), ops:{ pray:(p,d,now)=>village.wish(p,now) } },
  skin: { view:p=>({price:CAT_PAJAMA_PRICE,tickets:comics.tickets(p.id),gold:rewards.progress(p.id).gold,skins:cosmetics.shop(p.id,p.species)}), ops:{
    buy:(p,d)=>cosmetics.buy(p.id,p.species,d.skin,d.pay), equip:(p,d)=>{ const done=cosmetics.set(p.id,p.species,d.skin??null);
      if(done.ok) for(const other of players.values()) if(other.id===p.id) other.cosmetic=cosmetics.active(other.id,other.species);
      return done; } } },
  mount: { view:p=>({gold:rewards.progress(p.id).gold,tickets:comics.tickets(p.id),mounts:mounts.shop(p.id)}), ops:{
    buy:(p,d)=>mounts.buy(p.id,d.mount,d.pay), equip:(p,d)=>{ const done=mounts.set(p.id,d.mount??null);
      if(done.ok) for(const other of players.values()) if(other.id===p.id) other.mount=mounts.active(other.id);
      return done; } } },
  comic: { view:p=>({gold:rewards.progress(p.id).gold,price:COMIC_SHOP.price,tickets:comics.tickets(p.id),comics:comics.shop(p.id)}), ops:{
    buy:(p,d)=>comics.buy(p.id,d.item,d.pay), equip:(p,d)=>{ const done=comics.set(p.id,d.item,d.on!==false,p.species);
      if(done.ok) for(const other of players.values()) if(other.id===p.id) other.comic=comics.active(other.id);
      return done; } } },
  deco: wearOps('deco'),
  trail: wearOps('trail'),
  stone: { view:p=>village.stoneView(p), ops:{ use:(p,d,now)=>village.summon(p,isRoom(p.zone)?raid.get(p.zone)?.boss:null,now) } },
};
function villageAction(player,op,data,now){
  const [group,action,extra]=String(op).split('-');
  const spec=Object.hasOwn(VILLAGE_OPS,group)?VILLAGE_OPS[group]:null;
  if(!spec||extra!==undefined||typeof data!=='object'||(action!==undefined&&!Object.hasOwn(spec.ops,action))) return {ok:false,reason:'invalid'};
  if(spec.place&&!near(player,PLACES[spec.place]??SHORE_PLACES[spec.place])) return {ok:false,reason:'far'};
  if(action!==undefined&&battle.isDown(player.id)) return {ok:false,reason:'down'};
  const done=action===undefined?{ok:true}:spec.ops[action](player,data,now);
  return {...done,view:spec.view(player,now)};
}
// 접속 중 화면에 늘 필요한 것만(우편 수, 주간 목표, 소원 버프, 소환석)
const socialView=(p,now)=>{ const kills=circle.kills(now), buff=village.buff(p.id,now);
  return {mail:mail.count(p.id),circle:{kills,need:CIRCLE.weeklyKills,on:kills>=CIRCLE.weeklyKills},buff:buff&&{name:buff.name,min:Math.ceil((buff.until-now)/60000)},stones:village.stones(p.id)}; };
const reportFor = (id, now) => [...reports.values()].find(r=>now-r.at<REPORT_MS && r.rows.some(row=>row.id===id)) ?? null;
function partyView(id, now){
  const invite=party.invitation(id,now), news=partyNews.get(id);
  return {
    leader:party.leader(id),
    members:party.members(id).map(member=>{ const p=online(member);
      if(!p){ const row=findRow.get(member); return row&&{id:member,name:row.name,species:row.species,zone:'',hp:1,maxHp:1,mp:0,maxMp:1,down:false,away:true}; }
      if(member!==id&&gm.hidden(member)) return null;
      const {hp,maxHp,mp,maxMp}=battle.view(member,now);
      const ping=p.emote&&Object.hasOwn(PINGS,p.emote.kind)&&now-p.emote.at<2000?{kind:p.emote.kind,seq:p.emote.seq,age:now-p.emote.at,x:p.x,y:p.y}:null;
      return {id:member,...(ping&&{ping}),name:p.name,species:p.species,zone:baseZone(p.zone),hp,maxHp,mp,maxMp,down:battle.isDown(member)}; }).filter(Boolean),
    invite:invite&&{...invite,name:online(invite.from)?.name??''},
    xp:news&&now-news.at<5000?{seq:news.seq,xp:news.xp}:null,
  };
}
db.exec('CREATE TABLE IF NOT EXISTS gm_log (at INTEGER NOT NULL, who TEXT NOT NULL, command TEXT NOT NULL, result TEXT NOT NULL)');
const siteNotice=createSiteNotice();
const writeGmLog=db.prepare('INSERT INTO gm_log (at,who,command,result) VALUES (?,?,?,?)');
const gmCommands=createGmCommands({ meter, notice:siteNotice, gm, players:()=>[...players.values()], battle, cold, cures:[cureAll], chest:now=>chests.start(now), boss:zone=>raid.get(zone)?.boss, notify, save:savePosition,
  ticket:(p,qty)=>{ rewards.addMaterial(p.id,SKIN_TICKET.id,qty); return rewards.material(p.id,SKIN_TICKET.id); },
  goblin:(zone,now)=>{ const at=golden.summon(now,zone,[...players.values()]); return at&&ZONE_NAMES[at]; },
  rare:p=>{ const level=gearLevel(rewards.progress(p.id)), found=affix.roll(p.id,{species:p.species,tier:level>=8?3:level>=4?2:1,zone:p.zone,chance:1});
    if(!found) return null; announceLoot(p.id,[found],{x:p.x,y:p.y},p.zone); return found.name+' 지급'; },
  record:({at,who,command,result})=>{ writeGmLog.run(at,who,command,result); console.log('[GM] '+who+': '+command+' → '+result); } });
// GM 전용 운영자 스킬과 안내 표지판
const gmSkills=createGmSkills({ gm, players:()=>[...players.values()], battle, mobsIn, party,
  release:(p,now)=>{ p.frozenUntil=0; p.slide=null; p.gmPush=null; p.crushedUntil=0; p.abyssSlow=1; p.storm=false; cold.clear(p.id); desert.lift(p.id); cureAll(p.id); },
  // GM 스킬이 한 번이라도 쓰인 보스 판은 명예의 전당·서클 목표에 올리지 않는다(투명 상태 포함)
  onUse:(p,kind,now)=>{ if(!raid.get(p.zone)) return; const run=runs.get(p.zone); if(run) run.gm=true; else runs.set(p.zone,{start:now,died:new Set(),gm:true}); } });
const guide=createGuide({ desert, party, cleared:(id,boss)=>dex.count(id,boss)>0, abyss:zone=>baseZone(zone)===ABYSSAL.zone?raid.get(zone)?.boss:null });
const tick = guarded(advance, '게임 진행');
setInterval(()=>tick(Date.now()),30).unref();
const files = new Map([['/', ['play/index.html','text/html; charset=utf-8']]]);
for (let i=0;i<=10;i++) files.set('/sprites/'+i+'.png',['play/sprites/'+i+'.png','image/png']);
files.set('/formulas.mjs',['formulas.mjs','text/javascript; charset=utf-8']);
files.set('/weapon-skins.mjs',['weapon-skins.mjs','text/javascript; charset=utf-8']);
for (const n of readdirSync(new URL('assets/skins-v1/',import.meta.url))) if(n.endsWith('.png')) files.set('/skins-v1/'+n,['assets/skins-v1/'+n,'image/png']);
for (const dir of ['', 'tiles/', 'boss/', 'ui/', 'monsters/']) for (const n of readdirSync(new URL('assets/sky-citadel/'+dir,import.meta.url))) { const type={png:'image/png',webp:'image/webp'}[n.split('.').at(-1)]; if(type) files.set('/sky-art/'+dir+n,['assets/sky-citadel/'+dir+n,type]); }
for (const id of ABYSS_ART_IDS) files.set('/abyssal-weapons/'+id+'.png',['assets/abyssal-weapons-v1/'+id+'.png','image/png']);
for (const id of GEAR_ICONS) files.set('/crafted/'+id+'.png',['assets/crafted-v1/'+id+'.png','image/png']);
for (const id of Object.keys(SKINS)) if (SKINS[id].dir === 'crafted') { files.set('/crafted/'+id+'.png',['assets/crafted-v1/'+id+'.png','image/png']); files.set('/crafted/rig/'+id+'.png',['assets/crafted-v1/rig/'+id+'.png','image/png']); }
for (const id of Object.keys(SKINS)) if (!SKINS[id].dir) { files.set('/weapons/'+id+'.png',['assets/weapons-t2t3/'+id+'.png','image/png']); files.set('/weapons/rig/'+id+'.png',['assets/weapons-t2t3/rig/'+id+'.png','image/png']); }
files.set('/rooms.mjs',['rooms.mjs','text/javascript; charset=utf-8']);
files.set('/skin-rig.mjs',['skin-rig.mjs','text/javascript; charset=utf-8']);
files.set('/skins.mjs',['skins.mjs','text/javascript; charset=utf-8']);
for (const s of Object.values(COSMETIC_SKINS)) for (const path of [s.body,...Object.values(s.forms??{}),...Object.values(s.parts??{})]) files.set(path,['assets'+path,'image/png']);
files.set('/equip-model.mjs',['play/equip-model.mjs','text/javascript; charset=utf-8']);
logWeaponIcons();
files.set('/social-ui.mjs',['play/social-ui.mjs','text/javascript; charset=utf-8']);
for (const f of readdirSync(new URL('assets/village_social',import.meta.url))) files.set('/map/'+f,['assets/village_social/'+f,'image/png']);
for (const f of readdirSync(new URL('assets/vanity',import.meta.url))) files.set('/vanity/'+f,['assets/vanity/'+f,'image/png']);
files.set('/roster.mjs',['play/roster.mjs','text/javascript; charset=utf-8']);
files.set('/pool.mjs',['pool.mjs','text/javascript; charset=utf-8']);
files.set('/lite.mjs',['play/lite.mjs','text/javascript; charset=utf-8']);
files.set('/perf-meter.mjs',['play/perf-meter.mjs','text/javascript; charset=utf-8']);
files.set('/glow-cache.mjs',['glow-cache.mjs','text/javascript; charset=utf-8']);
files.set('/quest-fold.mjs',['play/quest-fold.mjs','text/javascript; charset=utf-8']);
files.set('/weapon-art.mjs',['weapon-art.mjs','text/javascript; charset=utf-8']);
files.set('/rig-preview.html',['play/rig-preview.html','text/html; charset=utf-8']);
files.set('/human-v23/human_rig_v2.3.json',['assets/human-v2.3-gemini/human_rig_v2.3.json','application/json']);
for (const n of ['human_body_48x48','offhand_knight_shield','weapon_shortsword','weapon_greatsword','slash_1','slash_2']) files.set('/human-v23/'+n+'.png',['assets/human-v2.3-gemini/'+n+'.png','image/png']);
files.set('/elf-v23/elf_archer_rig_v2.3.json',['assets/elf-archer-v2.3-gemini/elf_archer_rig_v2.3.json','application/json']);
for (const n of ['elf_archer_body_48x48','bow','arrow','smear']) files.set('/elf-v23/'+n+'.png',['assets/elf-archer-v2.3-gemini/'+n+'.png','image/png']);
files.set('/skeleton-v23/skeleton_mage_rig_v2.3.json',['assets/skeleton-mage-v2.3-gemini/skeleton_mage_rig_v2.3.json','application/json']);
for (const n of ['skeleton_mage_body_48x48','staff','magic_orb','smear']) files.set('/skeleton-v23/'+n+'.png',['assets/skeleton-mage-v2.3-gemini/'+n+'.png','image/png']);
files.set('/goblin-v23/goblin_rig_v2.3.json',['assets/goblin-v2.3-gemini/goblin_rig_v2.3.json','application/json']);
for (const n of ['goblin_body_48x48','hammer_wood','axe_iron','hammer_war','shock_1','shock_2']) files.set('/goblin-v23/'+n+'.png',['assets/goblin-v2.3-gemini/'+n+'.png','image/png']);
files.set('/sprites/11.png',['play/sprites/1.png','image/png']);
files.set('/sprites/12.png',['play/sprites/10.png','image/png']);   // 바드는 엘프의 기본 그림
for (const n of ['dragon_kin_rig_v2.3','dragon_kin_dragon_rig_v2.3']) files.set('/dragon-kin-v23/'+n+'.json',['assets/dragon-kin-v2.3/'+n+'.json','application/json']);
for (const n of ['dragon_kin_body_48x48','dragon_kin_dragon_48x48',...['base','iron','obsidian','frost','molten','inferno','sun'].flatMap(t=>['claw_'+t+'_l','claw_'+t+'_r']),'claw_base_icon','claw_slash','dragon_slash','breath_1','breath_2','breath_3','molten']) files.set('/dragon-kin-v23/'+n+'.png',['assets/dragon-kin-v2.3/'+n+'.png','image/png']);
files.set('/slime-nun-v23/slime_nun_rig_v2.3.json',['assets/slime-nun-v2.3-gemini/slime_nun_rig_v2.3.json','application/json']);
for (const n of ['slime_nun_body_48x48','cross_wood','cross_silver','cross_gold','holy_ring','holy_wave']) files.set('/slime-nun-v23/'+n+'.png',['assets/slime-nun-v2.3-gemini/'+n+'.png','image/png']);
for (const n of ['opening','summon-fx','tutorial']) files.set('/'+n+'.mjs',['play/'+n+'.mjs','text/javascript; charset=utf-8']);
for (const n of ['opening_page1','opening_page2']) files.set('/opening/'+n+'.png',['assets/opening/'+n+'.png','image/png']);
files.set('/balance.mjs',['balance.mjs','text/javascript; charset=utf-8']);
for (const n of ['innkeeper_idle_0','innkeeper_idle_1','innkeeper_ladle','innkeeper_smile','blacksmith_idle_0','blacksmith_idle_1','potion_idle_0','potion_idle_1','potion_wink','potion_cheer']) files.set('/shop-npcs/'+n+'.png',['assets/shop-npcs-derpy-v2.3-gemini/'+n+'.png','image/png']);
files.set('/gm-tools.mjs',['play/gm-tools.mjs','text/javascript; charset=utf-8']);
files.set('/notice-banner.mjs',['play/notice-banner.mjs','text/javascript; charset=utf-8']);
files.set('/step3-ui.mjs',['play/step3-ui.mjs','text/javascript; charset=utf-8']);
files.set('/step4-ui.mjs',['play/step4-ui.mjs','text/javascript; charset=utf-8']);
files.set('/world-map.mjs',['world-map.mjs','text/javascript; charset=utf-8']);
files.set('/world-map-ui.mjs',['play/world-map-ui.mjs','text/javascript; charset=utf-8']);
files.set('/perf-report.mjs',['play/perf-report.mjs','text/javascript; charset=utf-8']);
files.set('/shore-ui.mjs',['play/shore-ui.mjs','text/javascript; charset=utf-8']);
for (const f of readdirSync(new URL('assets/shore-events-v1',import.meta.url))) if(f.endsWith('.png')) files.set('/shore-v1/'+f,['assets/shore-events-v1/'+f,'image/png']);
files.set('/fame-wall.mjs',['play/fame-wall.mjs','text/javascript; charset=utf-8']);
files.set('/ascend-view.mjs',['play/ascend-view.mjs','text/javascript; charset=utf-8']);
files.set('/ground.mjs',['ground.mjs','text/javascript; charset=utf-8']);
files.set('/blacksmith-cat.png',['assets/shop-npcs-derpy-v2.3-gemini/blacksmith-cat.png','image/png']);
files.set('/place.mjs',['play/place.mjs','text/javascript; charset=utf-8']);
files.set('/feel.mjs',['play/feel.mjs','text/javascript; charset=utf-8']);
files.set('/gm-skin.mjs',['play/gm-skin.mjs','text/javascript; charset=utf-8']);
files.set('/gm-v2.3/gm_body_48x48.png',['assets/gm-v2.3/gm_body_48x48.png','image/png']);
files.set('/maps.mjs',['maps.mjs','text/javascript; charset=utf-8']);
files.set('/lounge-view.mjs',['play/lounge-view.mjs','text/javascript; charset=utf-8']);
files.set('/shore-layout.mjs',['shore-layout.mjs','text/javascript; charset=utf-8']);
for (const f of readdirSync(new URL('assets/campprops-v1',import.meta.url))) if(f.endsWith('.png')) files.set('/map/'+f,['assets/campprops-v1/'+f,'image/png']);
files.set('/map-view.mjs',['play/map-view.mjs','text/javascript; charset=utf-8']);
files.set('/emotes.mjs',['play/emotes.mjs','text/javascript; charset=utf-8']);
for (const [id] of EMOTE.list) files.set('/emotes/'+id+'.png',['assets/emotes-v1/'+id+'.png','image/png']);
for (const f of readdirSync(new URL('assets/fishing-v1',import.meta.url))) if(f.endsWith('.png')) files.set('/fishing/'+f,['assets/fishing-v1/'+f,'image/png']);
files.set('/fish-art.mjs',['play/fish-art.mjs','text/javascript; charset=utf-8']);
files.set('/colosseum-view.mjs',['play/colosseum-view.mjs','text/javascript; charset=utf-8']);
for (const f of readdirSync(new URL('assets/colosseum-v1',import.meta.url))) if(f.endsWith('.png')) files.set('/colosseum/'+f,['assets/colosseum-v1/'+f,'image/png']);
for (const f of readdirSync(new URL('assets/inn-v1',import.meta.url))) if(f.endsWith('.png')) files.set('/map/'+f,['assets/inn-v1/'+f,'image/png']);
for (const n of Object.keys(JSON.parse(readFileSync(new URL('assets/map-derpy-v2.3-gemini/map_v2.3.json',import.meta.url),'utf8')).sprites)) files.set('/map/'+n+'.png',['assets/map-derpy-v2.3-gemini/'+n+'.png','image/png']);
files.set('/boss-view.mjs',['play/boss-view.mjs','text/javascript; charset=utf-8']);
files.set('/boss-juice.mjs',['play/boss-juice.mjs','text/javascript; charset=utf-8']);
files.set('/boss/boss_rig_v2.3.json',['assets/boss-kkureutan-v2.3-gemini/boss_rig_v2.3.json','application/json']);
for (const n of ['idle','walk','charge','flop','down']) for (let i=0;i<4;i++) files.set('/boss/'+n+'_'+i+'.png',['assets/boss-kkureutan-v2.3-gemini/'+n+'_'+i+'.png','image/png']);
for (const n of ['slime','acorn','mushroom','goblin','armedGoblin','boar','skeletonKnight','golem']) for (const f of ['idle_0','idle_1','attack_0','attack_1','hit']) files.set('/mobs/'+n+'/'+f+'.png',['assets/monsters-derpy-v2.3-gemini/'+n+'_'+f+'.png','image/png']);
files.set('/dark-renderer.mjs',['dark-renderer.mjs','text/javascript; charset=utf-8']);
for (const n of ['idle','walk','roar','slam','down']) for (let i=0;i<4;i++) files.set('/golem/'+n+'_'+i+'.png',['assets/boss-golem-lord-v2.3/'+n+'_'+i+'.png','image/png']);
for (const n of readdirSync(new URL('assets/volcano-v2.3/',import.meta.url))) files.set('/volcano/'+n,['assets/volcano-v2.3/'+n,'image/png']);
for (const n of readdirSync(new URL('assets/desert-v1/',import.meta.url))) { if(!n.endsWith('.png')||n.startsWith('source-')) continue;
  files.set('/desert/'+n,['assets/desert-v1/'+n,'image/png']);
  const m=n.match(/^(mummy|scorpion|sandworm|sand_golem)_(idle0|idle1|attack|hit)\.png$/);
  if(m) for(const name of ({idle0:['idle_0'],idle1:['idle_1'],attack:['attack_0','attack_1'],hit:['hit']})[m[2]]) files.set('/mobs/'+m[1]+'/'+name+'.png',['assets/desert-v1/'+n,'image/png']); }
for (const n of readdirSync(new URL('assets/abyssal-v1/',import.meta.url))) { if(!n.endsWith('.png')) continue;
  files.set('/abyssal/'+n,['assets/abyssal-v1/'+n,'image/png']);
  const m=/^(abyss_scout|abyss_squid|coral_golem|abyss_jelly|abyss_core)_(idle0|idle1|dodge|attack)\.png$/.exec(n);
  if(m) for(const name of ({idle0:['idle_0'],idle1:['idle_1'],attack:['attack_0','attack_1'],dodge:['hit']})[m[2]]) files.set('/mobs/'+m[1]+'/'+name+'.png',['assets/abyssal-v1/'+n,'image/png']); }
files.set('/desert/signpost.png',['assets/map-derpy-v2.3-gemini/signpost.png','image/png']);
files.set('/gm-skill-view.mjs',['play/gm-skill-view.mjs','text/javascript; charset=utf-8']);
files.set('/guide-view.mjs',['play/guide-view.mjs','text/javascript; charset=utf-8']);
files.set('/abyssal-terrain.mjs',['abyssal-terrain.mjs','text/javascript; charset=utf-8']);
files.set('/abyssal-view.mjs',['play/abyssal-view.mjs','text/javascript; charset=utf-8']);
files.set('/sky-terrain.mjs',['sky-terrain.mjs','text/javascript; charset=utf-8']); files.set('/sky-frames.mjs',['sky-frames.mjs','text/javascript; charset=utf-8']); files.set('/sky-view.mjs',['play/sky-view.mjs','text/javascript; charset=utf-8']);
files.set('/desert-terrain.mjs',['desert-terrain.mjs','text/javascript; charset=utf-8']);
files.set('/desert-view.mjs',['play/desert-view.mjs','text/javascript; charset=utf-8']);
for (const n of readdirSync(new URL('assets/snow-v2.3/',import.meta.url))) if(n.endsWith('.png')) files.set('/snow/'+n,['assets/snow-v2.3/'+n,'image/png']);
for (const n of readdirSync(new URL('assets/snow-mobs-v2.3/',import.meta.url))) { const m=n.match(/^(frost_slime|snow_charger)_(.+)\.png$/); files.set(m?'/mobs/'+m[1]+'/'+m[2]+'.png':'/snow/'+n,['assets/snow-mobs-v2.3/'+n,'image/png']); }
files.set('/snow-terrain.mjs',['snow-terrain.mjs','text/javascript; charset=utf-8']); files.set('/throne-terrain.mjs',['throne-terrain.mjs','text/javascript; charset=utf-8']);
for (const n of ['idle','walk','charge','slam','down']) for (let i=0;i<4;i++) files.set('/giant/'+n+'_'+i+'.png',['assets/boss-ice-giant-v2.3/'+n+'_'+i+'.png','image/png']);
files.set('/giant-view.mjs',['play/giant-view.mjs','text/javascript; charset=utf-8']);
files.set('/giant-view.pose.mjs',['play/giant-view.pose.mjs','text/javascript; charset=utf-8']);
files.set('/portal-fx.mjs',['play/portal-fx.mjs','text/javascript; charset=utf-8']);
files.set('/golem-view.mjs',['play/golem-view.mjs','text/javascript; charset=utf-8']);
files.set('/volcano-terrain.mjs',['volcano-terrain.mjs','text/javascript; charset=utf-8']);
files.set('/dark-terrain.mjs',['dark-terrain.mjs','text/javascript; charset=utf-8']);
for (const n of ['poison_slime','moss_goblin']) for (const f of ['idle_0','idle_1','walk_0','walk_1','attack_0','attack_1','hit']) files.set('/mobs/'+n+'/'+f+'.png',['assets/zone4-v2.3-gemini/'+n+'_'+f+'.png','image/png']);
for (const n of ['idle','walk','breath','slam','down']) for (let i=0;i<4;i++) files.set('/mush/'+n+'_'+i+'.png',['assets/zone4-v2.3-gemini/mush_king_'+n+'_'+i+'.png','image/png']);
files.set('/mush-view.mjs',['play/mush-view.mjs','text/javascript; charset=utf-8']);
files.set('/derpy.mjs',['play/derpy.mjs','text/javascript; charset=utf-8']);
files.set('/ult-fx.mjs',['play/ult-fx.mjs','text/javascript; charset=utf-8']);
files.set('/recall-fx.mjs',['play/recall-fx.mjs','text/javascript; charset=utf-8']);
files.set('/finisher-look.mjs',['play/finisher-look.mjs','text/javascript; charset=utf-8']);
files.set('/combat-fx.mjs',['play/combat-fx.mjs','text/javascript; charset=utf-8']);
files.set('/pixel-vfx.mjs',['play/pixel-vfx.mjs','text/javascript; charset=utf-8']);
for (const n of ['combat-vfx','rare-drop-chest']) files.set('/vfx/'+n+'.png',['assets/vfx-v2.3/'+n+'.png','image/png']);
files.set('/vfx/vfx-v1.png',['assets/vfx-v1/vfx-v1.png','image/png']);
files.set('/vfx-map.mjs',['play/vfx-map.mjs','text/javascript; charset=utf-8']);
files.set('/field-terrain.mjs',['field-terrain.mjs','text/javascript; charset=utf-8']);
files.set('/field-renderer.mjs',['field-renderer.mjs','text/javascript; charset=utf-8']);
files.set('/equip-icons.png',['Visuals/GM-10.png','image/png']);
// TOP 5 도트 에셋(tools/build_top5_art_v1.py). 원본 시트(source/)는 내보내지 않는다.
files.set('/top5-v1/altar.png',['assets/top5-v1/altar.png','image/png']);
for (const d of ['weapons','skills','hud','marks','aura']) for (const f of readdirSync(new URL('assets/top5-v1/'+d,import.meta.url))) files.set('/top5-v1/'+d+'/'+f,['assets/top5-v1/'+d+'/'+f,'image/png']);
// 06~14번 도트 에셋(tools/build_pack2_art_v1.py)
for (const d of ['mats','gems','food','shelter','boss','pings','vfx','volcano']) for (const f of readdirSync(new URL('assets/pack2-v1/'+d,import.meta.url))) files.set('/pack2-v1/'+d+'/'+f,['assets/pack2-v1/'+d+'/'+f,'image/png']);
for (const n of ['jua-latin','jua-korean']) files.set('/ui/'+n+'.woff2',['assets/fonts/'+n+'.woff2','font/woff2']);
for (const n of ['attack','skill','dash','potion','stat','inventory','equip','settings']) files.set('/ui/'+n+'.png',['assets/ui-icons-v2.3-gemini/'+n+'.png','image/png']);
files.set('/sound.mjs',['play/sound.mjs','text/javascript; charset=utf-8']);
files.set('/sfx.mjs',['play/sfx.mjs','text/javascript; charset=utf-8']);
files.set('/telegraph.mjs',['play/telegraph.mjs','text/javascript; charset=utf-8']);
files.set('/crowd-fx.mjs',['play/crowd-fx.mjs','text/javascript; charset=utf-8']);
files.set('/item-popup.mjs',['play/item-popup.mjs','text/javascript; charset=utf-8']);
files.set('/status-badges.mjs',['play/status-badges.mjs','text/javascript; charset=utf-8']);
files.set('/bgm.mjs',['play/bgm.mjs','text/javascript; charset=utf-8']);
files.set('/mount-view.mjs',['play/mount-view.mjs','text/javascript; charset=utf-8']);
files.set('/wear-view.mjs',['play/wear-view.mjs','text/javascript; charset=utf-8']);
for (const n of readdirSync(new URL('assets/cosmetics-v1/',import.meta.url))) if(n.endsWith('.png')) files.set('/cosmetics/'+n,['assets/cosmetics-v1/'+n,'image/png']);
for (const n of readdirSync(new URL('assets/mounts-v1/',import.meta.url))) if(n.endsWith('.png')) files.set('/mounts/'+n,['assets/mounts-v1/'+n,'image/png']);
// 배경음악 파일: assets/audio/bgm/<구역>.ogg|mp3|wav 를 넣고 서버를 다시 켜면 그 구역에서 튼다.
const bgmDir = new URL('assets/audio/bgm/', import.meta.url), bgmNames = [];
if (existsSync(bgmDir)) for (const n of readdirSync(bgmDir)) {
  const m = /^[a-z0-9_]+\.(ogg|mp3|wav)$/i.exec(n);
  if (!m) continue;
  bgmNames.push(n);
  files.set('/bgm/'+n,['assets/audio/bgm/'+n,{ogg:'audio/ogg',mp3:'audio/mpeg',wav:'audio/wav'}[m[1].toLowerCase()]]);
}
files.set('/shot-impact.mjs',['play/shot-impact.mjs','text/javascript; charset=utf-8']);
files.set('/input-buffer.mjs',['play/input-buffer.mjs','text/javascript; charset=utf-8']);
files.set('/elf-bard-v23/elf_bard_rig_v2.3.json',['assets/elf-bard-v2.3/elf_bard_rig_v2.3.json','application/json']);
files.set('/elf-bard-v23/elf_bard_body_48x48.png',['assets/elf-bard-v2.3/elf_bard_body_48x48.png','image/png']);
for (const id of Object.keys(SKINS)) if (SKINS[id].dir === 'bard') for (const kind of ['icons','rig']) files.set('/bard/'+kind+'/'+id+'.png',['assets/elf-bard-v2.3/'+kind+'/'+id+'.png','image/png']);
for (const n of ['note','chord','clef','burst']) for (const t of ['basic','frost','sun']) files.set('/bard/vfx/'+n+'_'+t+'.png',['assets/elf-bard-v2.3/vfx/'+n+'_'+t+'.png','image/png']);
for (const n of ['human','elf','skeleton','goblin','slime_nun','dragon_kin','elf_bard']) files.set('/charselect/'+n+'.png',['assets/charselect-v2/'+n+'.png','image/png']);
files.set('/quest-board.mjs',['play/quest-board.mjs','text/javascript; charset=utf-8']);
files.set('/title.jpg',['assets/title-v1/title.jpg','image/jpeg']);
files.set('/acorn.png',['play/acorn.png','image/png']);
files.set('/magic-shard.png',['play/magic-shard.png','image/png']);
files.set('/manifest.json',['play/manifest.json','application/manifest+json; charset=utf-8']);
for (const n of [180,192,512]) files.set('/icons/icon-'+n+'.png',['assets/pwa-icons/icon-'+n+'.png','image/png']);
const transfer=createTransfer();
const recovery=createRecovery(db);
if(process.env.GM_DB!==':memory:') startBackups(db,process.env.GM_BACKUP_DIR||fileURLToPath(new URL('db-backups',import.meta.url)));
// 새로 만들 수 있는 캐릭터: 인간·스켈레톤·엘프·고블린·슬라임 수녀. 예전에 만든 다른 종족은 그대로 접속된다.
const PLAYABLE=[0,2,3,4,10,11,12];
// 선택창 카드 한 장에 필요한 것만. 토큰은 내보내지 않는다.
function characterSummary({token,id,name,species,zone,updatedAt}){
  const playing=players.get(token), at=baseZone(playing?.zone??zone);
  const weapon=kit(species,equipment,id).state().slots.find(s=>s.slot==='mainhand')?.item?.name??null;
  return {id,name,species,level:rewards.progress(id).level,zone:at,zoneName:(ZONE_TITLES[at]??'초보자 마을').replace(/ \(.*\)$/,''),updatedAt:updatedAt??null,online:Boolean(playing),weapon};
}
const holy=createHoly({battle, boost:healBoost, cure:cureAll, hostile:duel.hostile});   // 한기는 모닥불·음식으로 푼다
const sendFile = createStatic();
// ── 인원이 많을 때를 위한 것들(balance.mjs AOI_RADIUS·CROWD) ─────────────────────────
const crowded=()=>players.size>CROWD.from;
// 같은 구역에서 내 시야 반경 안(나·파티원·결투 중인 사람은 거리와 상관없이)
function nearOnly(me,zone,now){
  const mates=new Set(party.members(me.id)), list=[], far=new Set();
  for(const p of players.values()){
    if(p.zone!==zone||(p.id!==me.id&&gm.hidden(p.id))) continue;
    if(p.id===me.id||mates.has(p.id)||duel.involved(p.id)||Math.hypot((p.x-me.x)*4.8,(p.y-me.y)*2.7)<=AOI_RADIUS) list.push(p);
    else far.add(p.id);
  }
  return {list,far};
}
const peerBase=(now)=>({id,name,x,y,species,facing,moving,dir,flip,act,dash,dodge,emote,blessUntil,arriving,summon,variant,cosmetic,mount,riding,wear,comic,shout,rose,caught,charge,frozenUntil,gmPose:pose,just,lounge:seated,zone:at,crushedUntil,abyssSlow})=>({id,...(seated&&{lounge:seated.kind}),...(just&&now-just.at<ACT_MS&&{just:{seq:just.seq,age:now-just.at}}),...ascend.look(id),...(gm.isAdmin(id)&&{isAdmin:true,hidden:gm.hidden(id),god:gm.god(id),...(pose&&(pose.kind!=='bonk'||now-pose.at<ACT_MS)&&{pose:{kind:pose.kind,seq:pose.seq,age:now-pose.at}})}),...recall.look(id,now),...(now<(frozenUntil??0)&&{frozen:true}),...(species===RAGE.species&&{frenzy:battle.frenzy(id,now)}),...(charge&&{charge:{tier:chargeTier({id,charge},now)+1,t:now-charge.at}}),...(species===0&&{fury:battle.fury(id)}),...(duel.crowned(id)&&{crown:duel.streak(id)}),...(fishing.casting(id)&&{fishing:true}),...(fishing.castRod(id)==='golden'&&{rodGold:true}),...(dragon.active(id,now)&&!battle.isDown(id)&&{dragonForm:dragon.left(id,now)}),...(battle.shield(id,now)&&{shield:true}),st:statusOf({id,zone:at,frozenUntil,crushedUntil,abyssSlow},now),...(shout&&now-shout.at<ACT_MS&&{shout:{seq:shout.seq,age:now-shout.at}}),...(revive.praying(id)&&{praying:{at:revive.praying(id).at,age:now-revive.praying(id).at}}),...(rose&&now-rose.at<ACT_MS&&{rose:{seq:rose.seq,age:now-rose.at}}),...(caught&&now-caught.at<FISHING.popMs&&{caught:(({at,...c})=>({...c,age:now-at}))(caught)}),arriving:Boolean(arriving),summon:summon&&summoning({summon},now)?{seq:summon.seq,age:now-summon.at}:null,bless:Math.max(0,(blessUntil??0)-now),dodge:dodge&&now-dodge.at<ACT_MS?{seq:dodge.seq,age:now-dodge.at}:null,name,x,y,species,facing,moving,dir,flip,dash:dash&&now-dash.at<ACT_MS?{kind:dash.kind,seq:dash.seq,age:now-dash.at}:null,gear:{...enhance.gear({id,species}),...(variant&&{variant}),...(cosmetic&&{cosmetic}),...(mount&&{mount,riding:Boolean(riding)}),...(wear&&{wear}),...comic}, title:dex.title(id),down:battle.isDown(id),life:(({hp,maxHp})=>({hp,maxHp}))(battle.view(id,now)),emote:emoteView({emote},now),act:act&&now-act.at<ACT_MS?{type:act.type,seq:act.seq,step:act.step,ult:act.ult,age:now-act.at}:null});
// 남에게 보이는 모습은 인원이 많으면 peerMs 동안 한 번만 만든다(100명이면 요청마다 100명분을 다시 만들지 않게)
const peerCache=new Map();   // id → { at, entry, stamp, json, keyed, next }
// 새 화면(pv 2)용 도장 = 겉모습(이름·장비·상태) + 자리(x·y·방향). 겉모습이 같으면 자리만 보낸다.
// 아래 동작의 age 는 화면이 새 seq 를 처음 볼 때만 읽으므로 도장에서 뺀다(빼지 않으면 요청마다 전부 다시 보낸다)
const ONE_SHOT=['act','emote','just','dodge','dash','shout','rose','caught','summon'];
function deltaOf(made){
  if(made.next) return made.next;
  const {x,y,facing,moving,dir,flip,...rest}=made.entry;
  for(const key of ONE_SHOT) if(rest[key]) rest[key]={...rest[key],age:0};
  const look=hashOf(JSON.stringify(rest,short),7), stamp=look+hashOf(JSON.stringify([x,y,facing,moving,dir,flip],short),5);
  return made.next={look,stamp,move:[tenth(x),tenth(y),facing,moving?1:0,dir,flip?1:0],keyed:made.json.slice(0,-1)+',"k":"'+stamp+'"}'};
}
const hashOf=(text,n)=>createHash('sha1').update(text).digest('base64').slice(0,n);
const tenth=v=>Math.round(v*10)/10;
function peerOf(p,now,fresh){
  const hit=peerCache.get(p.id);
  // 화면이 덜 자주 물어보는 만큼 남의 모습도 더 오래 다시 쓴다
  if(!fresh&&crowded()&&hit&&now-hit.at<Math.max(CROWD.peerMs,(SYNC_STEPS.find(([over])=>players.size>over)?.[1]??0)-10)) return hit;
  const entry=slim({players:[peerBase(now)(p)]}).players[0];
  const json=JSON.stringify(entry,short), stamp=hashOf(json,8);
  const made={at:now,entry,stamp,json,keyed:json.slice(0,-1)+',"k":"'+stamp+'"}',next:null};
  if(peerCache.size>400) peerCache.clear();
  peerCache.set(p.id,made);
  return made;
}
// 내 가방·장비·의뢰 창 정보는 DB 를 여러 번 읽어 만든다. 인원이 많으면 heavyMs 동안 다시 쓰고, 내가 무언가 하면(이동 외 요청) 바로 버린다
const heavyCache=new Map();   // token → { 이름: [만든 시각, 값, 도장] }
const keptSlots=new WeakMap();   // 값 → 그 칸(도장을 한 번만 찍는다)
function keep(token,name,now,build){
  if(!crowded()) return build();
  let mine=heavyCache.get(token);
  if(!mine){ if(heavyCache.size>400) heavyCache.clear(); heavyCache.set(token,mine={}); }
  if(!mine[name]||now-mine[name][0]>=CROWD.heavyMs){
    mine[name]=[now,build()];
    if(mine[name][1]&&typeof mine[name][1]==='object') keptSlots.set(mine[name][1],mine[name]);
  }
  return mine[name][1];
}
// 화면이 이미 갖고 있는 모습(pk 에 도장이 있음)은 { id, same } 만 보낸다. 서 있는 사람은 거의 여기에 해당한다.
// 새 화면(pv 2)은 겉모습이 같고 자리만 바뀐 사람을 { id, m:[x,y,facing,moving,dir,flip], k } 로 받는다. 돌려주는 값은 JSON 조각이다.
function peersFor(me,list,now,pk,pv){
  const held=new Set(Array.isArray(pk)?pk:[]), admin=gm.isAdmin(me.id), looks=new Set();
  if(pv>=2) for(const k of held) if(typeof k==='string') looks.add(k.slice(0,7));
  return list.map(p=>{
    const made=peerOf(p,now,p.id===me.id);
    if(admin) return JSON.stringify({...made.entry,dbg:{cold:cold.stage(p.id),frozen:now<(p.frozenUntil??0)}},short);
    const own=pv>=2?deltaOf(made):made;
    if(held.has(own.stamp)) return '{"id":"'+p.id+'","same":"'+own.stamp+'"}';
    if(pv>=2&&looks.has(own.look)) return JSON.stringify({id:p.id,m:own.move,k:own.stamp});
    return Array.isArray(pk)?own.keyed:made.json;
  });
}
// 몬스터 목록은 보는 사람과 상관없다. 사람이 많으면 구역마다 snapshotMs 에 한 번만 만들고 그 JSON 을 함께 쓴다.
const monsterList=(zone,now)=>(zone==='shore'?[]:mobsIn(zone)).filter(m=>!m.boss).map(m=>(({id,add,x,y,hp,maxHp,downAt,state,dummy,type,facing,gold,burrowed,guardUntil,attackSeq,struckAt,windup,slowUntil,markUntil,alertAt,groggyUntil,charge,variant,golden,escaping,left})=>({...(variant&&{variant:true}),...(golden&&{golden:true,left:Math.ceil(left/1000),...(escaping&&{escape:true})}),...(now<(groggyUntil??0)&&hp>0&&{groggy:true}),...(charge&&{charging:true}),...(burrowed&&hp>0&&{burrowed:true}),...(now<(guardUntil??0)&&hp>0&&{guard:true}),alert:hp>0&&alertAt&&now-alertAt<1600?alertAt:0,id,add,x,y,hp,maxHp,downAt,state,dummy,type,facing,gold,slow:hp>0&&now<(slowUntil??0),mark:hp>0&&now<(markUntil??0),attack:attackSeq&&now-struckAt<ACT_MS?{seq:attackSeq,age:now-struckAt}:null,tele:windup&&hp>0?(({at,...area})=>({...area,at,age:now-at}))(windup):null,st:mobStatus(m,now)}))(m));
const mobSnapshots=new Map();   // 구역 + 화면 판 → { at, json }
function monstersJson(zone,now,pv){
  const key=zone+(pv>=2?'+':''), hit=mobSnapshots.get(key);
  if(crowded()&&hit&&now-hit.at<CROWD.snapshotMs) return hit.json;
  const {monsters}=slim({monsters:monsterList(zone,now)});
  if(pv>=2) for(const m of monsters){ m.x=tenth(m.x); m.y=tenth(m.y); }
  const json=JSON.stringify(monsters,short);
  if(mobSnapshots.size>100) mobSnapshots.clear();
  mobSnapshots.set(key,{at:now,json});
  return json;
}
const dropSnapshot=(zone,now,pv)=>{
  if(!DROP_ZONES.includes(zone)) return [];
  const list=rewards.drops(now,zone);
  // 새 화면은 남은 시간을 점멸 여부로만 쓴다. 값이 그대로면 목록을 다시 보내지 않는다
  return pv>=2?list.map(d=>({...d,x:tenth(d.x),y:tenth(d.y),left:d.left<=DROPS.blinkMs?DROPS.blinkMs:DROPS.ttlMs})):list;
};
const server = http.createServer(async (req, res) => {
  try {
    const file = files.get(req.url.split('?')[0]);   // ?v=… 는 캐시 무효화용
    // 치장 소품 설정은 balance.mjs 한곳의 값을 그대로 화면에 내려 준다
    if (req.method === 'GET' && req.url === '/wear-config.mjs') {
      res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'}).end('export default '+JSON.stringify(COSMETICS)+';');
      return;
    }
    if (req.method === 'GET' && req.url === '/bgm/list.json') {
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(bgmNames));
      return;
    }
    if (req.method === 'GET' && file) {
      await sendFile(req, res, new URL(file[0], import.meta.url), file[1]);
      return;
    }
    if (req.method !== 'POST' || !['/join','/move','/lounge','/gm-skill','/guide','/leave','/giveup','/ascend','/charge','/chat','/attack','/skill','/skill3','/pickup','/storage','/door','/travel','/abyssal','/sky','/equip','/unequip','/variant','/buy','/sell','/use','/rest','/dash','/stat','/quest','/salvage','/craft','/trade','/coop','/follow','/prefs','/emote','/transfer-code','/keep-code','/skill2','/enhance','/party','/dex','/opening','/tutorial','/recall','/gm','/fame','/gem','/trait','/duel','/desert','/characters','/fish','/chest','/perf-report','/world','/cosmetic','/village','/anubis-mode'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    const now = Date.now();
    db.refresh();   // 다른 프로세스가 저장 파일을 고쳤으면 읽기 캐시를 버린다
    gm.newPass();
    for (const [id,p] of players) if (now-p.seen>15000) dropPlayer(id);
    party.sweep(now);
    let raw='';
    for await (const chunk of req) {
      raw+=chunk;
      if(raw.length>4096){res.writeHead(413).end();return;}
    }
    const {prize,id,dx,dy,species,nickname,message,drop,slot,item,qty,items:picked,confirm,bgmVolume,bgmMuted,shop:shopId,stats:wanted,code,action,quest,difficulty,emote,level,offer,version,target:invitee,have,on,kind,dest,cmd,arg,gem:gemId,trait,choice,question,account,characterId,claim,fish,food,report:perfReport,skin:cosmeticSkin,op,data,pk,pv,mid}=JSON.parse(raw || '{}');
    let token=id, joinedAccount=null;
    if(req.url!=='/move'){
      heavyCache.delete(token);
      // 무언가 한 사람의 구역은 몬스터 모습을 새로 만든다
      const at=players.get(token)?.zone; mobSnapshots.delete(at); mobSnapshots.delete(at+'+');
    }
    // 얼어붙은 동안에는 공격·스킬·이동기·귀환을 받지 않는다
    if (['/attack','/skill','/skill2','/skill3','/charge','/dash','/recall'].includes(req.url) && now<(players.get(token)?.frozenUntil??0)) {
      res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:false,reason:'frozen'}));
      return;
    }
    // 젤리 방울 안에서 공격·회피를 누르면 방울이 터지고 그 조작은 그대로 처리한다(자력 탈출)
    if (['/attack','/skill','/skill2','/skill3','/charge','/dash'].includes(req.url) && players.has(token) && coop.bubbled(players.get(token).id)) coop.release(players.get(token).id,now);
    if (['/attack','/skill','/skill2','/skill3','/charge','/dash','/recall','/door','/travel'].includes(req.url) && players.has(token) && coop.locked(players.get(token).id,now)) {
      res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:false,reason:'coop'}));
      return;
    }
    if (['/attack','/skill','/skill2','/skill3','/charge'].includes(req.url) && players.has(token) && coop.performing(players.get(token).id,now)) {
      res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:false,reason:'encore'}));
      return;
    }
    // 소환되는 동안에는 공격·스킬·이동기를 받지 않는다
    if (['/attack','/skill','/skill2','/dash'].includes(req.url) && players.has(token) && summoning(players.get(token),now)) {
      res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:false,reason:'summon'}));
      return;
    }
    // 공격·스킬(용 변신 포함)·회피가 받아들여지면 바로 탈것에서 내린다. 거절된 조작(안전 구역·쿨타임·MP 부족)은 그대로 둔다
    if (['/attack','/skill','/skill2','/skill3','/charge','/dash','/gm-skill'].includes(req.url) && players.has(token)) {
      const rider=players.get(token), writeHead=res.writeHead.bind(res);
      res.writeHead=(status,...rest)=>{ if(status<300) Object.assign(rider,{lastCombatAt:now,riding:false}); return writeHead(status,...rest); };
    }
    // 앉아 있다가 다른 조작(전투·귀환·이동)을 하면 먼저 일어선다
    if (['/attack','/skill','/skill2','/skill3','/charge','/dash','/gm-skill','/recall','/travel','/door'].includes(req.url) && players.has(token)) lounge.leave(players.get(token));
    // 내 캐릭터 목록. 이 기기가 가진 토큰(claim)을 계정에 연결하고, 계정 코드(code)가 오면 그 계정으로 바꿔 탄다.
    if (req.url === '/characters') {
      let mine=accounts.find(account);
      if(code!==undefined){ mine=accounts.byCode(code); if(!mine){res.writeHead(410).end();return;} }
      if(!mine&&Array.isArray(claim)&&claim.some(t=>typeof t==='string'&&findCharacter.get(t))) mine=accounts.create();
      if(mine) accounts.claim(mine.key,claim);
      flushPositions();
      const characters=mine?accounts.characters(mine.key).map(c=>characterSummary(c)):[];
      const current=Array.isArray(claim)&&typeof claim[0]==='string'?findCharacter.get(claim[0])?.id:undefined;
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({account:mine?.key??null,accountCode:mine?.code??null,selected:current??null,characters}));
      return;
    }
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
      const result=!gearKit.allows(slot,item,req.url==='/unequip')?{ok:false,reason:'fixed'}:
        req.url==='/unequip'&&equipment.worn(player.id,slot)&&storage.bag(player).used>=BAG_SIZE?{ok:false,reason:'bag'}:req.url==='/equip'?equipment.equip(player.id,slot,item):equipment.unequip(player.id,slot);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({...result,equipment:{...gearKit.state(),variant:variants.view(player.id,player.species),cosmetic:cosmetics.view(player.id,player.species)}}));
      return;
    }
    if (req.url === '/buy' || req.url === '/sell' || req.url === '/use') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=req.url==='/buy'?shop.buy({player,shop:shopId,item,qty}):req.url==='/sell'?shop.sell({player,shop:shopId,item,qty,confirm}):shop.use({player,item,now});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/enhance') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=battle.isDown(player.id)?{ok:false,reason:'down'}:enhance.attempt({player,shop:shopId,slot,level});
      if(result.ok) dex.refresh(player.id);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/gem') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='list'?{ok:true,...forge.gemView(player.id)}:battle.isDown(player.id)?{ok:false,reason:'down',...forge.gemView(player.id)}:forge.gem({player,mode:action,item,gemId});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/ascend') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const busy=battle.isDown(player.id)?'down':duel.involved(player.id)?'duel':null;
      const result=action==='list'?{ok:true,...ascend.view(player)}:busy?{ok:false,reason:busy,...ascend.view(player)}:action==='awaken'?ascend.choose(player,choice):action==='rebirth'?ascend.rebirth(player,confirm):{ok:false,reason:'invalid',...ascend.view(player)};
      // 환생 직후에는 새 최대치로 HP·MP 를 채운다
      if(result.ok&&action==='rebirth') battle.restore(player.id);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/trait') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='list'?{ok:true,...traits.view(player)}:battle.isDown(player.id)?{ok:false,reason:'down',...traits.view(player)}:traits.choose(player,trait);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/salvage') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='list'?{ok:true,items:salvage.list(player.id)}:battle.isDown(player.id)?{ok:false,reason:'down',items:salvage.list(player.id)}:salvage.run({player,mode:action,ids:picked,confirm});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/craft') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='list'?{ok:true,...forge.view(player.id)}:battle.isDown(player.id)?{ok:false,reason:'down',...forge.view(player.id)}:forge.craft({player,id:item});
      if(result.ok&&action!=='list') dex.refresh(player.id);
      if(result.ok&&result.quality==='master'){   // 명품 축하 한 줄(전체 채팅)
        messages.push({id:nextMessageId++,name:'📢 안내',content:'✨ '+player.name+'님이 명품 ['+result.name+']을(를) 만들었어요!',at:now});
        if(messages.length>50)messages.shift();
      }
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/trade') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const target=online(invitee), busy=battle.isDown(player.id);
      const partnerOf=()=>{ const s=trade.view(player.id,now)?.session; return s?[...players.values()].find(p=>p!==player&&p.name===s.theirs.name):null; };
      const result=action==='decline'?trade.decline(player.id):action==='cancel'?{ok:trade.cancel(player.id,'거래를 취소했어요',now)}
        :busy?{ok:false,reason:'down'}
        :action==='request'?(!target||gm.hidden(target.id)?{ok:false,reason:'offline'}:trade.request(player,target,now))
        :action==='accept'?(()=>{ const partner=online(trade.requester(player.id,now)), done=trade.accept(player,partner,now); if(done.ok){ player.slide=null; partner.slide=null; } return done; })()
        :action==='offer'?trade.offer(player,offer)
        :action==='ready'?trade.ready(player,version)
        :action==='confirm'?trade.confirm(player,partnerOf(),version,now)
        :action==='list'?{ok:true,items:trade.tradable(player.id)}
        :action==='gift'?(!target?{ok:false,reason:'offline'}:!party.members(player.id).includes(target.id)||target===player?{ok:false,reason:'party'}:target.zone!==player.zone?{ok:false,reason:'far'}
          :trade.busy(player.id)||trade.busy(target.id)?{ok:false,reason:'busy'}:trade.gift(player,target,{kind,id:item,qty},now))
        :{ok:false,reason:'invalid'};
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/coop') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='release'?coop.release(player.id,now):coop.use(player,now);
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/prefs') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=prefs.set(player.id,{bgmVolume,bgmMuted});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/rest') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=!near(player,INN_PLACES.rest)?{ok:false,reason:'far'}:battle.isDown(player.id)?{ok:false,reason:'down'}:{ok:true,healed:battle.heal(player.id,Infinity),mana:battle.gainMp(player.id,Infinity,now)};
      if(result.ok){ cureAll(player.id); thaw(player.id); }   // 푹 쉬면 중독·화상도 풀린다
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    // 여관 문 앞에서 '들어가기'(문으로 걸어 들어가는 것과 같다)
    if (req.url === '/door') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const ok=near(player,PLACES.inn)&&!battle.isDown(player.id);
      if(ok){ Object.assign(player,{zone:'inn',...INN.entry,moving:false,charge:null}); savePosition(player); }
      res.writeHead(ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok}));
      return;
    }
    // 원정 포탈: 목록과 이동. 처치 기록은 누를 때마다 서버에서 다시 본다
    if (req.url === '/follow') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const reply=result=>res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      if(action!=='go'){reply({ok:false,reason:'invalid'});return;}
      if(now<(player.frozenUntil??0)||summoning(player,now)||coop.locked(player.id,now)){reply({ok:false,reason:'busy'});return;}
      const result=follow.go(player,now);
      if(result.ok){ settleRoom(player,now); savePosition(player); }
      reply(result);
      return;
    }
    if (req.url === '/travel') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const count=kind=>dex.count(player.id,kind);
      const reply=result=>res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      if(!near(player,PLACES.travel)){reply({ok:false,reason:'far'});return;}
      // 심해 감시자는 챌린지 표(CHALLENGE.bosses)가 아니라 자기 방의 난이도를 쓴다
      const zoneFor=id=>id==='abyss'?ABYSSAL.lair:id?Object.keys(CHALLENGE.bosses).find(zone=>CHALLENGE.bosses[zone].dest===id):undefined;
      const need=zone=>zone===ABYSSAL.lair?'abyssal_warden':CHALLENGE.bosses[zone].kind;
      // 내 보스 상태: 재도전 대기 > 내 파티가 공략 중 > 입장 가능
      const status=zone=>{ const left=raid.remaining(zone,player.id,now); return left>0?{status:'respawn',respawnRemainMs:left}:{status:raid.fighting(zone,player.id,now)?'fighting':'alive'}; };
      if(action==='list'){reply({ok:true,list:travelList(count,player.bossShortcutUnlocked).map(t=>{const zone=zoneFor(t.id);return zone?{...t,...status(zone),challenge:{unlocked:count(need(zone))>0}}:t.id==='anubis'?{...t,...status('anubis')}:t;})});return;}
      if(dest==='sky'){reply({ok:false,reason:count('abyssal_warden')>0?'sky':'locked'});return;}   // 해금 뒤에는 4인 입장 창에서 함께 들어간다
      if(battle.isDown(player.id)){reply({ok:false,reason:'down'});return;}
      if(now<(player.frozenUntil??0)||summoning(player,now)){reply({ok:false,reason:'busy'});return;}
      let to=travelTo(dest,count,player.bossShortcutUnlocked);
      const zone=difficulty==='challenge'?zoneFor(dest):null;
      if(difficulty==='challenge'){
        // 챌린지는 보스방 안으로 바로 들어간다
        const why=!zone?'invalid':!count(need(zone))?'challenge-locked':null;
        if(why){reply({ok:false,reason:why});return;}
        to={ok:true,zone,...ROOM_ENTRY[zone]};
      }
      if(!to.ok){reply(to);return;}
      // 사막에 들어갈 수 없는 상태(파티 2명 미만 등)면 포탈로도 못 간다
      if(dest==='anubis'||(dest==='abyss'&&difficulty!=='challenge')){ const why=desert.barred({id:player.id,zone:'desert'},'village'); if(why){reply({ok:false,reason:'desert',text:why});return;} }
      const before={zone:player.zone,x:player.x,y:player.y};
      Object.assign(player,{zone:to.zone,x:to.x,y:to.y,moving:false,charge:null,slide:null,atTravel:false});
      if(isRoom(player.zone)){
        if(to.zone===ABYSSAL.lair) lairPass.set(player.id,true);   // 원정 포탈의 심해 챌린지는 봉인을 건너뛰고 보스방으로
        const done=raid.enter(player,now,{challenge:difficulty==='challenge'});
        if(!done.ok){ Object.assign(player,before); if(to.zone===ABYSSAL.lair) lairPass.delete(player.id); reply({ok:false,reason:done.reason,text:done.text}); return; }
      }
      if(to.zone==='boss') player.bossShortcutUnlocked=true;
      savePosition(player);
      reply({ok:true,zone:to.zone});
      return;
    }
    // 아누비스 난이도: 신전 안에서, 보스가 온전하고 아직 싸우기 전에만 바꾼다. 챌린지는 안에 있는 모두가 일반 처치를 해야 한다
    if (req.url === '/anubis-mode') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const reply=result=>res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      const inst=raid.get(player.zone);
      if(inst?.zone!=='anubis'){reply({ok:false,reason:'far'});return;}
      if(battle.isDown(player.id)){reply({ok:false,reason:'down'});return;}
      if(!canPick(inst,now)){reply({ok:false,reason:'fighting',text:'전투가 시작된 뒤에는 난이도를 바꿀 수 없어요'});return;}
      const on=difficulty==='challenge';
      const inside=[...players.values()].filter(p=>p.zone===inst.key);
      if(on&&inside.some(p=>!gm.isAdmin(p.id)&&barred('anubis',p,true))){reply({ok:false,reason:'challenge-locked',text:'안에 있는 모두가 아누비스를 일반으로 한 번 잡아야 해요'});return;}
      setChallenge(inst,on,now);
      for(const p of inside) notify(p,on?'⚔ 아누비스 챌린지! 광폭화 전에 쓰러뜨리세요':'아누비스가 일반 난이도로 돌아왔어요',now);
      reply({ok:true,challenge:on});
      return;
    }
    if (req.url === '/abyssal') {   // 심해 신전 문: 난이도 목록과 입장
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const reply=result=>res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      if(!near(player,{zone:'desert',...at(ABYSS_DOOR.x,ABYSS_DOOR.y),range:52})){reply({ok:false,reason:'far'});return;}
      if(action==='list'){
        const left=raid.remaining(ABYSSAL.lair,player.id,now), free=gm.isAdmin(player.id);
        reply({ok:true,remain:left,modes:Object.entries(ABYSSAL.modes).map(([id,m])=>{
          const why=free?null:barred(ABYSSAL.zone,player,id==='challenge');
          return {id,name:m.name,unlocked:!why,...(why&&{lock:why}),windowSec:m.igniteWindowMs/1000,chalice:m.chaliceGoal,reward:m.reward};
        })});
        return;
      }
      const mode=difficulty;
      if(action!=='enter'||!Object.hasOwn(ABYSSAL.modes,mode??'')){reply({ok:false,reason:'invalid'});return;}
      if(battle.isDown(player.id)){reply({ok:false,reason:'down'});return;}
      if(now<(player.frozenUntil??0)||summoning(player,now)){reply({ok:false,reason:'busy'});return;}
      const left=raid.remaining(ABYSSAL.lair,player.id,now);
      if(left>0){reply({ok:false,reason:'cooldown',text:cooldownText(left)});return;}
      lairPass.delete(player.id);   // 문에서 새로 들어오면 봉인부터
      const before={zone:player.zone,x:player.x,y:player.y};
      Object.assign(player,{zone:ABYSSAL.zone,...at(ABYSS.ENTRY.x,ABYSS.ENTRY.y),moving:false,charge:null,slide:null});
      const done=raid.enter(player,now,{challenge:mode==='challenge'});
      if(!done.ok){ Object.assign(player,before); reply({ok:false,reason:done.reason,text:done.text}); return; }
      savePosition(player);
      reply({ok:true,zone:ABYSSAL.zone});
      return;
    }
    if (req.url === '/sky') {   // 천공 성채: 입장 창·입장·깃털 교환·부활
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const reply=result=>res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      // 입구: 심해 감시자의 방 동쪽 문, 또는 마을 원정 포탈
      const gate=baseZone(player.zone)===ABYSSAL.lair?{zone:player.zone,...at(...SKY_GATE),range:70}:{...PLACES.travel,range:90};
      const info=(now)=>({ok:true,left:skyEntry.left(player.id,now),daily:SKY.daily,feathers:rewards.material(player.id,SKY.feather.id),price:SKY.feather.exchange,
        party:party.members(player.id).length,size:SKY.partySize,
        shop:skyPrizesFor(player.species).map(id=>({id,name:skyPrizeName(id),kind:MOUNTS[id]?'탈것':COMIC_SHOP.items[id]?'무기 스킨':COSMETICS.items[id]?(COSMETICS.items[id].slot==='trail'?'발자국':'장식'):'장비',
          owned:MOUNTS[id]?mounts.owns(player.id,id):COMIC_SHOP.items[id]?comics.owns(player.id,id):COSMETICS.items[id]?wears.owns(player.id,id):equipment.owns(player.id,id)}))});
      if(action==='info'){reply(info(now));return;}
      if(action==='exchange'){
        if(!skyPrizesFor(player.species).includes(prize)){reply({ok:false,reason:'invalid'});return;}
        let why=null;
        try{ rewards.transact(()=>{
          if(!grantSkyPrize(player.id,prize)) why='owned';
          else if(!rewards.spendMaterial(player.id,SKY.feather.id,SKY.feather.exchange)) throw new Error('feather');
        }); }catch(error){ if(error.message!=='feather') throw error; why='feather'; }
        reply(why?{ok:false,reason:why,text:why==='owned'?'이미 가지고 있어요.':'천공의 깃털이 모자라요.'}:{...info(now),name:skyPrizeName(prize)});
        return;
      }
      const inst=raid.get(player.zone), fight=inst?.zone===SKY.zone?inst.boss:null;
      if(action==='rise'){   // 쓰러진 본인이 파티 데스 카운트를 써서 일어난다
        reply(fight&&fight.rise(player,now)?{ok:true}:{ok:false,reason:'deaths',text:'남은 데스 카운트가 없어요.'});return;
      }
      if(action==='scroll'){   // 살아 있는 사람(또는 본인)이 스크롤 한 장으로 쓰러진 파티원을 일으킨다
        if(!fight){reply({ok:false,reason:'far'});return;}
        const downed=[...players.values()].filter(p=>p.zone===inst.key&&battle.isDown(p.id));
        const target=downed.find(p=>p.id!==player.id)??downed[0];
        if(!target){reply({ok:false,reason:'none',text:'쓰러진 파티원이 없어요.'});return;}
        const done=fight.useScroll(target,now,()=>shop.take(player.id,SKY.scroll.id));
        reply(done?{ok:true}:{ok:false,reason:'scroll',text:shop.quantity(player.id,SKY.scroll.id)?'이번 공략의 스크롤은 이미 썼어요.':'부활 스크롤이 없어요. 물약 상점에서 살 수 있어요.'});
        return;
      }
      if(action!=='enter'){reply({ok:false,reason:'invalid'});return;}
      if(baseZone(player.zone)===SKY.zone){reply({ok:false,reason:'invalid'});return;}
      if(!near(player,gate)){reply({ok:false,reason:'far',text:'천공 성채 입구에서 멀어요.'});return;}
      const solo=gm.isAdmin(player.id);   // GM 은 다른 보스방처럼 조건·횟수 없이 혼자서도 들어간다
      const ids=solo?[player.id]:party.members(player.id);
      const here=ids.map(id=>playerById(id)).filter(Boolean);
      if(!solo){
        const members=ids.map(id=>{ const p=playerById(id); return { id, name:p?.name??findRow.get(id)?.name??'파티원',
          near:Boolean(p&&p.zone===player.zone&&Math.hypot((p.x-player.x)*4.8,(p.y-player.y)*2.7)<=SKY.gatherRange&&now-p.seen<=MONSTER.targetTimeoutMs),
          ready:Boolean(p&&!battle.isDown(id)&&!(now<(p.frozenUntil??0))&&!summoning(p,now)&&!duel.holding(id)),
          level:rewards.progress(id).level, rebirth:ascend.count(id), awakening:ascend.type(id), cleared:dex.count(id,SKY.need)>0 }; });
        const why=skyEntry.check(members,now);
        if(why){reply({ok:false,...why});return;}
        rewards.transact(()=>skyEntry.charge(ids,now));
      }
      let key=null;
      for(const p of here){
        skyPass.set(p.id,null);
        lairPass.delete(p.id); lounge.leave(p);
        Object.assign(p,{zone:SKY.zone,...at(SKY_AREA.ENTRY.x,SKY_AREA.ENTRY.y),moving:false,charge:null,slide:null,atSky:false,atTravel:false});
        const done=raid.enter(p,now);
        if(!done.ok){ skyPass.delete(p.id); raid.eject(p); notify(p,done.text,now); }
        else { key=done.key; skyPass.set(p.id,key); if(p.id!==player.id) notify(p,'☁ 천공 성채에 입장했어요',now); }
        savePosition(p);
      }
      reply({ok:true,zone:SKY.zone,left:skyEntry.left(player.id,now)});
      return;
    }
    if (req.url === '/storage') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const reply=result=>res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({...result,...(result.reason!=='far'&&storage.view(player))}));
      if(!near(player,INN_PLACES.storage)){reply({ok:false,reason:'far'});return;}
      if(action==='list'){reply({ok:true});return;}
      if(battle.isDown(player.id)){reply({ok:false,reason:'down'});return;}
      reply(action==='deposit'?storage.deposit(player,kind,item):action==='withdraw'?storage.withdraw(player,kind,item):{ok:false,reason:'action'});
      return;
    }
    if (req.url === '/dash') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      player.snowUnlocked=snowOpen(kind=>dex.count(player.id,kind));
      player.slide=null;
      if(now<(player.rootUntil??0)){res.writeHead(429,{'Content-Type':'application/json'}).end(JSON.stringify({ok:false,reason:'cooldown'}));return;}
      const before={zone:player.zone,x:player.x,y:player.y};
      const result=mobility.use(player,{dx,dy,now,cooldownMult:cold.dashMult(player.id)*(1-mod(player.id,'dashCd')),cooldownCut:perk(player.id,'dashCut')??0});
      if(result.ok && result.kind==='bash'){
        const spec=dashFor(player.species), own=kit(player.species,equipment,player.id);
        const amount=Math.max(1,Math.round((battle.progress(player).attack+own.attackBonus())*spec.multiplier));
        quake(player,alongPath(foesOf(player),player.dash.from,player,spec.width),{type:'bash',seq:nextSeq++,amount,now,knockback:spec.knockback});
      }
      const locked=result.ok&&desert.barred(player,before.zone);
      if(locked){ Object.assign(player,before,{dash:null}); notify(player,locked,now); }
      duel.confine(player);
      // 2차 각성(수호자): 이동기 뒤 짧은 보호막
      const ward=result.ok&&mod(player.id,'moveShield');
      if(ward) battle.shield(player.id,ward,mod(player.id,'moveShieldMs'),now);
      if(result.ok && result.kind==='backstep'){
        backstep.start(player,now);
        if(dragon.active(player.id,now)) ember(player,player.dash.from,now);
        result.comboMs=BACKSTEP.comboMs;
      }
      // 백스텝 슬라이드: 출발 지점에서 바라보던 쪽으로 견제 음표 1발
      if(result.ok && result.kind==='slide' && !coop.performing(player.id,now)) slideNote(player,now);
      if(result.ok) player.charge=null;   // 피하면 충전은 버린다(MP 소모 없음)
      if(result.ok && result.kind==='roll' && player.species===WINDSTEP.species)
        player.gale={at:now,until:now+(dashFor(player.species).invulnMs??0)+WINDSTEP.windowMs+mod(player.id,'windowMs'),left:WINDSTEP.shots+(perk(player.id,'arrows')??0)};
      if(result.ok) player.act=null;   // 이동기는 진행 중인 공격 동작을 끊는다
      if(result.ok)savePosition(player);
      if(result.blocked)notify(player,result.blocked,now);
      if(result.travel) player.travelSeq=(player.travelSeq??0)+1;
      if(result.abyss) player.abyssSeq=(player.abyssSeq??0)+1;
      const code=result.ok?200:({invalid:400,down:423,cooldown:429})[result.reason];
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/desert') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='quiz'?desert.start(player):action==='answer'?desert.answer(player,choice,question,now):{ok:false,reason:'invalid'};
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({...result,desert:desert.view(player,now)}));
      return;
    }
    if (req.url === '/variant') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=typeof on==='boolean'?variants.setOn(player.id,player.species,on):{ok:false,reason:'invalid'};
      if(result.ok) refreshVariant(player.id);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/cosmetic') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=cosmetics.set(player.id,player.species,cosmeticSkin);
      if(result.ok) for(const p of players.values()) if(p.id===player.id) p.cosmetic=cosmetics.active(p.id,p.species);
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/village') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=villageAction(player,op,data??{},now);
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/fame') {
      if(!players.has(token)){res.writeHead(404).end();return;}
      // 챌린지 보스 5종 + 심해 감시자(기록 칸은 신전 이름)
      // 멤버마다 지금의 각성·환생 표시를 붙인다(저장된 기록은 그대로)
      const marked=rows=>rows.map(r=>({...r,marks:r.names.map(ascend.markOf)}));
      const fame=[...Object.keys(CHALLENGE.bosses),ABYSSAL.zone].map(zone=>({boss:zone,name:BOSSES[zone===ABYSSAL.zone?ABYSSAL.lair:zone].name,normal:marked(records.top(zone,false)),challenge:marked(records.top(zone,true))}));
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true,fame}));
      return;
    }
    if (req.url === '/quest') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      // 수락·보상 수령은 게시판 앞에서만, 포기는 어디서나
      const at=Date.now(), daily=tasks.has(quest);
      const result=action==='abandon'?quests.abandon(player.id,quest):!near(player,PLACES.quest)?{ok:false,reason:'far'}:action==='all'?quests.claimAll(player.id,tasks,at):action!=='claim'?quests.accept(player.id,quest):daily?tasks.claim(player.id,quest,at):quests.claim(player.id,quest);
      // 과제 보상은 의뢰와 같은 알림으로 보여 주고, 의뢰 보상 수령은 오늘의 심부름으로 센다
      if(action==='claim'&&result.ok){ if(daily)quests.announce(player.id,result.reward,at); else tasks.add(player.id,'quest',at); }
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
    if (req.url === '/recall') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      player.slide=null;
      const result=recall.start(player,{now,hp:battle.view(player.id,now).hp,down:battle.isDown(player.id)});
      res.writeHead(result.ok?200:400,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/leave') {
      dropPlayer(token);
      res.writeHead(204).end();
      return;
    }
    // 쉼터는 친선전이 시작된 두 사람만 공격할 수 있다. 결투 중에는 물약·협동 기술을 쓰지 않는다.
    if (players.get(token)?.zone==='shore') {
      const self=players.get(token).id;
      advance(now);
      const reason=['/attack','/skill','/skill2','/skill3','/charge'].includes(req.url)&&!duel.fighting(self)?'safe'
        :req.url==='/dash'&&duel.holding(self)?'countdown':['/use','/rest','/coop'].includes(req.url)&&duel.involved(self)?'duel':null;
      if(reason){ res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:false,reason})); return; }
    }
    if (req.url === '/fish' || req.url === '/chest') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      let result;
      if(battle.isDown(player.id)) result={ok:false,reason:'down'};
      else if(req.url==='/chest') result=chests.open(player,Number(slot),now);
      else result=action==='cast'?fishing.cast(player,now):action==='hook'?fishing.hook(player,now):action==='cancel'?fishing.cancel(player)
        :action==='rod-buy'?fishing.buyRod(player,item,now):action==='rod-equip'?fishing.equipRod(player,item):action==='sell'?fishing.sell(player):action==='cook'?fishing.cook(player,food,fish):action==='claim'?fishing.claim(player,now)
        :action==='board'?{ok:true,...fishing.board(player,now)}:{ok:false,reason:'invalid'};
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/duel') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      advance(now);
      const result=action==='cheer'?duel.cheer(player,now):action==='request'?duel.request(player,online(invitee),now):action==='accept'?duel.accept(player,now):action==='decline'?duel.decline(player):{ok:false,reason:'invalid'};
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    // 여관은 안전 구역: 공격·스킬을 받지 않는다
    if (['/attack','/skill','/skill2','/skill3','/charge'].includes(req.url) && players.get(token)?.zone==='inn') {
      res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:false,reason:'safe'}));
      return;
    }
    if (req.url === '/charge') {
      const player=players.get(token);
      if(!player){res.writeHead(403).end();return;}
      advance(now);
      const reply=(status,body)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify({cooldown:cooldownLeft(player,now),...body}));
      if(player.species!==CHARGE.species){reply(400,{reason:'invalid'});return;}
      if(battle.isDown(player.id)){reply(423,{});return;}
      if(on===true){
        if(!player.charge){
          if(now-(player.lastAttackAt ?? 0)<swing(player,now) || cooldownLeft(player,now)>0){reply(429,{});return;}
          if(battle.view(player.id,now).mp<battle.skillCost(player.id,'skill')){reply(409,{reason:'mp'});return;}
          player.charge={at:now}; player.act=null;
        }
        reply(200,{charging:true});return;
      }
      if(action==='cancel'){player.charge=null;reply(200,{});return;}
      reply(200,releaseCharge(player,now)??{});   // 이미 자동 발사됐으면 아무 일도 없다
      return;
    }
    if (req.url === '/giveup') {
      const player=players.get(token);
      if(!player){res.writeHead(403).end();return;}
      const ok=battle.giveUp(player.id);
      advance(now);
      res.writeHead(ok?204:409).end();
      return;
    }
    if (req.url === '/attack' || req.url === '/skill') {
      const type=req.url==='/skill'?'skill':'attack';
      const player=players.get(token);
      if(!player){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      // 수녀: 쓰러진 파티원 곁에서는 평타가 '기도'
      if(type==='attack' && revive.start(player,[...players.values()],now)){
        res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({pray:true,cooldown:cooldownLeft(player,now),interval:250}));return;
      }
      // 백스텝 연계 평타는 직전 평타의 간격을 기다리지 않는다
      const combo=type==='attack'&&backstep.open(player,now);
      if(player.charge || (!combo&&now-(player.lastAttackAt ?? 0)<swing(player,now)) || (type==='skill' && cooldownLeft(player,now)>0)){
        res.writeHead(429,{'Content-Type':'application/json'}).end(JSON.stringify({cooldown:cooldownLeft(player,now)}));return;
      }
      // MP 는 다른 조건을 모두 통과한 뒤에 쓴다
      if(type==='skill' && !battle.spendMp(player.id,battle.skillCost(player.id,'skill'),now)){res.writeHead(409,{'Content-Type':'application/json'}).end(JSON.stringify({reason:'mp'}));return;}
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(strikeNow(player,type,now)));
      return;
    }
    if (req.url === '/skill2') {
      const player=players.get(token);
      if(!player){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      const own=kit(player.species,equipment,player.id), weapon=own.art().main;
      if(gearLevel(rewards.progress(player.id))<SKILL2_UNLOCK_LEVEL){res.writeHead(403,{'Content-Type':'application/json'}).end(JSON.stringify({reason:'locked'}));return;}
      const reply=(status,body)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify({cooldown:cooldownLeft(player,now),cooldown2:cooldown2Left(player,now),...body}));
      if(player.charge || now-(player.lastAttackAt ?? 0)<attackInterval(weapon)*cold.cooldownMult(player.id) || cooldown2Left(player,now)>0){reply(429,{});return;}
      if(!battle.spendMp(player.id,battle.skillCost(player.id,'skill2'),now)){reply(409,{reason:'mp'});return;}
      battle.engage(player.id,now);
      player.lastAttackAt=now; player.lastSkill2At=now; markAttackSlow(player,now);
      const seq=nextSeq++, spec=skill2For(player.species), style=styleOf(player.species);
      const amount=Math.max(1,Math.round(battle.progress(player,own.attackParts()).attack*spec.multiplier*(1+equipment.skillPower(player.id))*battle.power(player.id,now)));
      const crit={chance:critOf(player.id),multiplier:critOfHit(player.id,weapon),sure:false};
      const foes=foesOf(player), by={id:player.id,name:player.name};
      let hit=false;
      if(spec.id==='leap'){
        const target=nearest(foes,player,CLUB.leapRange);
        if(target) Object.assign(player,facingFrom(target.x-player.x,target.y-player.y));
        let [ux,uy]=facingVector(player.dir,player.flip), distance=spec.distance;
        if(target){ const tx=(target.x-player.x)*4.8, ty=(target.y-player.y)*2.7, len=Math.hypot(tx,ty); if(len>1){ux=tx/len;uy=ty/len;distance=Math.min(spec.distance,Math.max(0,len-14));} }
        const from={x:player.x,y:player.y};
        Object.assign(player,destination(player.zone,player.x,player.y,ux,uy,{distance}));
        player.dash={kind:'leap',seq,at:now,from};
        duel.confine(player);
        savePosition(player);
        hit=quake(player,aroundTargets(foes,player,clubRadius(spec,weapon)),{type:'skill2',seq,amount,crit,now,knockback:spec.knockback,stun:mod(player.id,'stunMs')});
      } else if(spec.id==='rhythm'){
        casts.show(player.zone,'rhythm',player.x,player.y,spec.radius,now);
        hit=quake(player,aroundTargets(foes,player,spec.radius),{type:'skill2',seq,amount,crit,now,knockback:spec.knockback});
        for(const ally of alliesOf(player,player.zone,spec.radius))
          if(Math.hypot((ally.x-player.x)*4.8,(ally.y-player.y)*2.7)<=spec.radius)
            battle.gainMp(ally.id,battle.maxMp(ally.id)*(spec.mpShare+mod(player.id,'mpShare'))*(ally.id===player.id?BARD.selfEffect:1),now);
      } else if(spec.id==='wave'){
        const targets=aroundTargets(foes,player,spec.radius[holyTier(weapon)]);
        hit=quake(player,targets,{type:'skill2',seq,amount,crit,now,knockback:spec.knockback});
        const blessed=holy.bless(player,[...players.values()],weapon,now), mend=mod(player.id,'waveHeal');
        if(hit&&mend) for(const ally of blessed){
          const healed=battle.heal(ally.id,Math.round(battle.view(ally.id,now).maxHp*mend*healBoost(player.id)));
          if(healed) holy.heals.push({id:'w'+seq+':'+ally.id,zone:player.zone,player:ally.id,by:player.id,amount:healed,at:now});
        }
      } else if(spec.id==='whirl' && player.species===0 && battle.fury(player.id)>=FURY.max){
        shout(player,foes,seq,now);
        hit=true;
      } else if(spec.id==='whirl'){
        const targets=aroundTargets(foes,player,whirlRadius(weapon));
        hit=targets.length>0;
        for(const mob of targets){
          const dx=(mob.x-player.x)*4.8, dy=(mob.y-player.y)*2.7;
          battle.damageMob(mob,{...by,by:player.id,type:'skill2',seq,amount,heavy:true,crit,ranged:false,dx,dy,now});
          shove(player,mob,spec.knockback);
        }
      } else {
        const range=spec.id==='fan'?{...SHOTS[style],...WEAPON_SHOT[weapon]}.skillRange:spec.range;
        const target=aimed(foes,player,range,AIM.half);
        hit=Boolean(target);
        const aim=target?[(target.x-player.x)*4.8,(target.y-player.y)*2.7]:facingVector(player.dir,player.flip);
        if(spec.id==='fan') shotsOf(player.zone).fire({style,type:'skill2',seq,by,from:player,aim,damage:amount,now,weapon,crit});
        else {
          const at=target??{x:player.x+facingVector(player.dir,player.flip)[0]*spec.forward/4.8,y:player.y+facingVector(player.dir,player.flip)[1]*spec.forward/2.7};
          shotsOf(player.zone).frost({seq,by,x:at.x,y:at.y,r:weapon==='flame-staff'?spec.upgradedRadius:spec.radius,w:weapon,damage:amount,crit,now});
        }
      }
      const shouted=player.shout?.seq===seq;
      player.act=shouted?null:{type:'skill2',seq,at:now};
      reply(200,{hit,style,seq,dir:player.dir,flip:player.flip,interval:attackInterval(weapon),...(shouted&&{shout:true})});
      return;
    }
    if (req.url === '/skill3') {
      const player=players.get(token);
      if(!player){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      const own=kit(player.species,equipment,player.id), weapon=own.art().main, spec=rskillFor(player.species);
      const reply=(status,body)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify({cooldown3:cooldown3Left(player,now),...body}));
      if(!skills.sync(player.id)){reply(403,{reason:'locked'});return;}
      if(isDragonKin(player)){
        if(dragon.cooldownLeft(player.id,now)>0){reply(429,{});return;}
        if(!battle.spendMp(player.id,battle.skillCost(player.id,'skill3'),now)){reply(409,{reason:'mp'});return;}
        battle.engage(player.id,now); player.charge=null;
        dragon.transform(player.id,now,dragonCooldown(player));
        const seq=nextSeq++;
        casts.show(player.zone,'dragon',player.x,player.y,40,now,{by:player.id});
        player.act={type:'skill2',seq,at:now,ult:1};
        reply(200,{seq,dir:player.dir,flip:player.flip,form:dragon.left(player.id,now),interval:attackInterval(weapon)});
        return;
      }
      if(player.charge || now-(player.lastAttackAt ?? 0)<attackInterval(weapon)*cold.cooldownMult(player.id) || cooldown3Left(player,now)>0){reply(429,{});return;}
      if(!battle.spendMp(player.id,battle.skillCost(player.id,'skill3'),now)){reply(409,{reason:'mp'});return;}
      battle.engage(player.id,now);
      player.lastAttackAt=now; player.lastSkill3At=now; markAttackSlow(player,now);
      const seq=nextSeq++, zone=player.zone, by={id:player.id,name:player.name};
      const amount=Math.max(1,Math.round(battle.progress(player,own.attackParts()).attack*spec.multiplier*(1+equipment.skillPower(player.id))*battle.power(player.id,now)));
      const crit={chance:critOf(player.id),multiplier:critOfHit(player.id,weapon),sure:false};
      const nearestIn=range=>isRanged(player)?aimed(foesOf(player),player,range,AIM.half):nearest(foesOf(player),player,range);
      const target=spec.range && spec.id!=='angel' ? nearestIn(spec.range) : null;
      if(target && !isRanged(player)) Object.assign(player,facingFrom(target.x-player.x,target.y-player.y));
      castR(player,amount,now,{
        casts, look:variants.active(player.id,player.species), foes:()=>foesOf(player), nearest:nearestIn, facing:facingVector(player.dir,player.flip),
        strike(targets,value,{at=now,knockback=0,stun=0,blast=false}={}){
          for(const mob of targets){
            battle.damageMob(mob,{by:by.id,name:by.name,type:'skill2',seq,amount:value,heavy:true,crit,ranged:false,blast,dx:(mob.x-player.x)*4.8,dy:(mob.y-player.y)*2.7,now:at});
            if(stun && !mob.boss && !mob.dummy) Object.assign(mob,{windup:null,stunUntil:at+stun});
            if(knockback) shove(player,mob,knockback);
          }
        },
        // 파티원은 같은 맵 어디서든, 파티가 아니면 가까이 있는 사람
        allies:()=>[...players.values()].filter(p=>p.zone===zone && !battle.isDown(p.id) && !duel.hostile(player.id,p.id) &&
          (p.id===player.id || party.members(player.id).includes(p.id) || Math.hypot((p.x-player.x)*4.8,(p.y-player.y)*2.7)<=spec.range)),
        bless(ally,angel){ holy.angel(player,ally,angel,now); },
        stage(r){
          songs.add({kind:'finale',zone,by:by.id,name:by.name,x:player.x,y:player.y,r:r.radius,at:now,durationMs:r.durationMs,tickMs:r.tickMs,w:weapon,
            buff:'stage',bonus:{...r.buff},lingerMs:BARD.buffLingerMs+buffBonusMs(player.id),type:'skill2',amount,crit});
          songs.step(now);
        },
        heal(ally,ratio){
          const healed=battle.heal(ally.id,Math.round(battle.view(ally.id,now).maxHp*ratio*(1+equipment.skillPower(player.id))*healBoost(player.id)));
          if(healed) holy.heals.push({id:'r'+seq+':'+ally.id,zone,player:ally.id,by:player.id,amount:healed,at:now});
        },
      });
      player.act={type:'skill2',seq,at:now,ult:1};
      reply(200,{seq,dir:player.dir,flip:player.flip,interval:attackInterval(weapon)});
      return;
    }
    if (req.url === '/pickup') {
      const player=players.get(token);
      if(!player || !DROP_ZONES.includes(player.zone)){res.writeHead(403).end();return;}
      advance(now);
      if(battle.isDown(player.id)){res.writeHead(423).end();return;}
      const result=rewards.pickup({dropId:typeof drop==='string'?drop:'',characterId:player.id,x:player.x,y:player.y,zone:player.zone});
      const code=result.ok?200:({missing:404,owner:403,taken:409,far:422})[result.reason];
      res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/opening') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const first=arrival.markSeen(player.id);
      player.arriving=false;
      if(first){
        Object.assign(player,{moving:false,dir:'down',summon:{seq:nextSeq++,at:now}});   // 생성 때 잡은 마을 자리에 그대로 나타난다
      }
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true,summon:first}));
      return;
    }
    if (req.url === '/tutorial') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      arrival.markTutorial(player.id); player.seenTutorial=true;
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/dex') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=action==='title'?dex.equip(player.id,typeof invitee==='string'?invitee:null):action==='claim'?dex.claim(player.id,invitee):{ok:true};
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({...result,dex:dex.view(player.id)}));
      return;
    }
    if (req.url === '/party') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const target=online(invitee);
      const result=action==='invite'?(!target?{ok:false,reason:'offline'}:target.zone!==player.zone?{ok:false,reason:'far'}:party.invite(player.id,target.id,now))
        :action==='accept'?party.accept(player.id,now):action==='decline'?party.decline(player.id):action==='leave'?party.leave(player.id):{ok:false,reason:'invalid'};
      res.writeHead(result.ok?200:409,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    // 전체 지도: 이 캐릭터에게 잠긴 구역과 보스 쿨타임
    if (req.url === '/world') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const count=kind=>dex.count(player.id,kind), locks={};
      if(!snowOpen(count)){ locks.snow=SNOW_LOCKED; if(!count('frost_giant')) locks.throne=SNOW_LOCKED; }
      for(const zone of Object.keys(DESERT_AREAS)){ const why=desert.barred({id:player.id,zone},zone==='anubis'?'desert':'snow'); if(why) locks[zone]=why; }
      if(!gm.isAdmin(player.id)&&!dex.count(player.id,ABYSSAL.need)) locks[ABYSSAL.zone]=locks[ABYSSAL.lair]=ABYSS_NEED_TEXT;
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
        .end(JSON.stringify({locks,raid:Object.fromEntries(Object.keys(ROOMS).map(z=>[z,raid.remaining(z,player.id,now)]))}));
      return;
    }
    if (req.url === '/perf-report') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=perfLog.add(player,perfReport,now);
      res.writeHead(result.ok?200:429,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (req.url === '/lounge') {   // 쉼터 소품: 앉기·휴식·포즈·어항 구경
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const done=battle.isDown(player.id)||duel.holding(player.id)?{ok:false,status:409}:lounge.use(player,typeof data?.id==='string'?data.id:'',now,[...players.values()]);
      res.writeHead(done.status??200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(done));
      return;
    }
    if (req.url === '/emote') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const result=sendEmote(player,emote,nextSeq++,now);
      if(result==='ok'&&player.zone==='shore') duel.cheer(player,now);   // 관전자의 이모티콘은 응원 폭죽이 된다
      res.writeHead({ok:204,invalid:400,cooldown:429}[result]).end();
      return;
    }
    if (req.url === '/gm') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const done=gm.isAdmin(player.id)&&typeof cmd==='string'&&cmd.length<=20?gmCommands.run(player,cmd,typeof arg==='string'?arg.slice(0,cmd==='notice'?160:cmd==='give'?60:20):'',now):{ok:false};
      res.writeHead(done.ok?200:403,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(done));
      return;
    }
    if (req.url === '/gm-skill') {   // GM 전용 스킬: 권한이 없으면 403
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      const done=gmSkills.use(player,typeof kind==='string'?kind:'',now);
      if(done.ok) savePosition(player);
      res.writeHead(done.status??200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(done));
      return;
    }
    if (req.url === '/guide') {
      const player=players.get(token);
      if(!player){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(guide.read(player,typeof data?.id==='string'?data.id:'',now)));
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
      // /gm 명령은 누가 보내도 채팅에 올리지 않는다. 권한 확인은 gmCommands 안에서 한다.
      if(/^\/gm(\s|$)/i.test(content)){
        const [,what='',...rest]=content.split(/\s+/);
        const done=gmCommands.run(player,what.toLowerCase(),rest.join(' '),now);
        if(done.ok) player.notice={seq:now,text:done.text,at:now,...(done.text.includes('\n')&&{ms:15000})};
        // 공지 명령은 권한이 없으면 툴바와 똑같이 403 으로 거부한다
        res.writeHead(!done.ok&&what.toLowerCase()==='notice'?403:204).end();
        return;
      }
      if(TRADE_CHAT.test(content)){
        const name=content.replace(TRADE_CHAT,'').trim(), target=[...players.values()].find(p=>p.name===name&&!gm.hidden(p.id));
        const done=!target?{ok:false,reason:'offline'}:trade.request(player,target,now);
        const why={offline:'그 이름의 접속자가 없어요',self:'나와는 거래할 수 없어요',far:'같은 구역에 있어야 해요',busy:'상대가 거래 중이에요'};
        player.notice={seq:now,text:done.ok?name+'님에게 거래를 신청했어요':why[done.reason],at:now};
        res.writeHead(204).end();
        return;
      }
      if(player.gmPose) player.gmPose=null;
      messages.push({id:nextMessageId++,name:player.name,content});
      if(messages.length>50)messages.shift();
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/join') {
      if (characterId !== undefined) {
        // 목록에서 고른 캐릭터: 이 계정에 연결된 것만 들어갈 수 있다
        token=accounts.tokenFor(account,characterId);
        if(!token){res.writeHead(403).end();return;}
      } else if (code !== undefined) {
        token=recovery.find(code)??transfer.peek(code,now);
        if(!token){res.writeHead(410).end();return;}
      }
      if (!players.has(token) && players.size >= MAX_PLAYERS) { res.writeHead(409).end(); return; }
      let p;
      if (token) {
        flushPositions();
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
      joinedAccount=accounts.ensure(account).key;
      accounts.link(joinedAccount,token);
      accounts.seen(token,now);
      if (styleOf(p.species)==='melee') equipment.defaultLoadout(p.id);
      const {boss_shortcut,...saved}=p;
      storage.migrate(saved);
      players.set(token,{dir:'down',flip:p.facing<0,...saved,arriving:!arrival.seen(p.id),variant:weaponLook(p.id,p.species),cosmetic:cosmetics.active(p.id,p.species),mount:mounts.active(p.id),wear:wears.active(p.id),comic:comics.active(p.id),seenTutorial:arrival.seenTutorial(p.id),bossShortcutUnlocked:Boolean(boss_shortcut),token,seen:now,moving:false});
    } else {
      const p=players.get(token);
      if(!p){res.writeHead(404).end();return;}
      if (![dx,dy].every(n=>typeof n==='number' && Number.isFinite(n) && Math.abs(n)<=1)) {res.writeHead(400).end();return;}
      const walked=Math.min(WALK.maxStepMs,Math.max(0,now-p.seen));
      const step=walked*WALK.perMs*attackSlowFactor(p,now,walked)*(now<(p.blessUntil??0)?SKILL2.slime_nun.speed:1)*songSpeed(p,now)*(p.charge?CHARGE.moveMult:1)*(now<(p.hasteUntil??0)?JUST.speed:1)*(isAbyss(p.zone)?p.abyssSlow??1:1)*cold.speed(p.id)*(perk(p.id,'move')??1)*(1+mod(p.id,'moveSpeed'))*(MELEE_MOVE.species.includes(p.species)?1+MELEE_MOVE.bonus:1)*(dragon.active(p.id,now)?DRAGON.buff.speed:1)*(1-desert.curse(p.id)*DESERT.curse.move)*(p.storm?DESERT.storm.slow:1)*(1+village.bonus(p.id,'speed',now))*(1+(ride(p,now)?mountBonus(p.mount):0))*(now<(p.rootUntil??0)?0:1)/Math.max(1,Math.hypot(dx,dy));
      advance(now);
      const previousX=p.x, previousY=p.y, previousZone=p.zone, previousShortcut=p.bossShortcutUnlocked;
      if((dx||dy)&&(p.gmPose||p.gmWatch)){ p.gmPose=null; p.gmWatch=null; }
      if(dx||dy) lounge.leave(p);
      if(battle.isDown(p.id)) {
        dragon.end(p.id,now);
        // 쓰러진 동안은 움직이지 않는다.
      } else if(!summoning(p,now) && !(now<(p.frozenUntil??0)) && !coop.locked(p.id,now) && !duel.holding(p.id)) {
        p.snowUnlocked=snowOpen(kind=>dex.count(p.id,kind));
        const slideIce=p.zone==='snow'?slideSnow:baseZone(p.zone)==='throne'?slideThrone:null;
        if(slideIce){
          // 설원·얼음 왕좌는 얼음 위에서 관성이 남는다(속도는 서버가 기억한다)
          const ms=walked, speed=ms?step/ms:0;
          const to=slideIce(p.x,p.y,p.slide,dx*speed,dy*speed,ms);
          p.x=to.x; p.y=to.y; p.slide=to.v;
        } else Object.assign(p,moveInZone(p.zone,p.x,p.y,dx*step,dy*step));
        duel.confine(p);
        const gate=passGate(p,dx,dy);
        const locked=desert.barred(p,previousZone);
        if(locked){ Object.assign(p,{zone:previousZone,x:previousX,y:previousY}); notify(p,locked,now); }
        if(gate?.blocked) notify(p,gate.blocked,now);
        if(gate?.travel) p.travelSeq=(p.travelSeq??0)+1;
        if(gate?.abyss) p.abyssSeq=(p.abyssSeq??0)+1;
        if(gate?.sky) p.skySeq=(p.skySeq??0)+1;
        if(isRoom(p.zone)&&!raid.get(p.zone)){
          const done=raid.enter(p,now);
          if(!done.ok){ Object.assign(p,{zone:previousZone,x:previousX,y:previousY,bossShortcutUnlocked:previousShortcut}); notify(p,done.text,now); }
        }
      }
      // 다른 구역으로 갔거나 쓰러짐·빙결·소환 중이면 미끄러지던 속도를 버린다
      if((p.zone!=='snow'&&baseZone(p.zone)!=='throne')||battle.isDown(p.id)||now<(p.frozenUntil??0)||summoning(p,now)) p.slide=null;
      if(dx && !battle.isDown(p.id)) p.facing=Math.sign(dx);
      const shifted=p.x!==previousX || p.y!==previousY;
      p.moving=shifted && Boolean(dx||dy);   // 손을 떼고 미끄러지는 동안은 걷는 모션을 쓰지 않는다
      if((dx||dy) && !battle.isDown(p.id)) Object.assign(p,facingFrom(dx,dy,p));
      if(shifted) savePosition(p);
      // 요청이 겹쳐 도착해도 시간이 거꾸로 가지 않게 한다
      p.seen=Math.max(p.seen,now);
      const casting=recall.startedAt(p.id);
      if(casting!==null && recall.update(p,{now,hp:battle.view(p.id,now).hp,down:battle.isDown(p.id),input:Boolean(dx||dy),hurt:hurts.some(h=>h.player===p.id&&h.at>=casting)})==='done') savePosition(p);
    }
    advance(now);
    const zone=players.get(token).zone;
    const mine=kit(players.get(token).species,equipment,players.get(token).id);
    collect(now);
    const flying=shotsOf(zone).view(now);
    while(hits.length && now-hits[0].at>ACT_MS)hits.shift();
    while(hurts.length && now-hurts[0].at>ACT_MS)hurts.shift();
      for(const p of players.values()) if(p.mount) ride(p,now);
    // 그 사람의 변형 이펙트를 투사체·폭발·장판·치유진에 함께 실어 보낸다
    const worn=new Map([...players.values()].filter(p=>p.variant).map(p=>[p.id,p.variant]));
    const looked=item=>worn.has(item.by)?{...item,v:worn.get(item.by)}:item;
    const sky=holy.view(zone,now);
    const viewer=players.get(token), seeing=nearOnly(viewer,zone,now);
    // 그 사람의 시야 밖 플레이어가 만든 이펙트는 보내지 않는다(플레이어가 아닌 것은 그대로)
    const inView=by=>!seeing.far.has(by);
    let seenPeersJson;
    const full=readPass(()=>{ seenPeersJson=peersFor(viewer,seeing.list,now,pk,pv); return ({
      recall:recall.view(players.get(token).id,now), travel:players.get(token).travelSeq??0, revive:{canPray:Boolean(revive.candidate(players.get(token),[...players.values()],now)),coming:battle.isDown(players.get(token).id)&&Boolean(praying(players.get(token))),praying:revive.praying(players.get(token).id)?now-revive.praying(players.get(token).id).at:null,castMs:castMsOf(players.get(token).id)}, token, self:players.get(token).id, bossShortcutUnlocked:players.get(token).bossShortcutUnlocked, snowUnlocked:snowOpen(kind=>dex.count(players.get(token).id,kind)), cold:cold.view(players.get(token),now), frozen:Math.max(0,(players.get(token).frozenUntil??0)-now), snowShots:zone==='snow'?battle.snowShots():[], ...(inDesert(baseZone(zone))&&{desert:{...desert.view(players.get(token),now),shots:battle.desertShots(baseZone(zone))}}), notice:players.get(token).notice&&now-players.get(token).notice.at<NOTICE_MS?{seq:players.get(token).notice.seq,text:players.get(token).notice.text,ms:players.get(token).notice.ms}:null, stats:stats.get(players.get(token).id), prefs:prefs.get(players.get(token).id), critRule:{base:CRIT.base+equipment.critBonus(players.get(token).id)+mod(players.get(token).id,'crit')+(battle.food(players.get(token).id,now)?.buff.crit??0),perLuk:STATS.luk.crit,max:CRIT.max}, defense:battle.defense(players.get(token).id), penalty:players.get(token).penalty??null, weakLeft:battle.weakLeft(players.get(token).id,now), food:(f=>f&&{id:f.id,left:f.left})(battle.food(players.get(token).id,now)), skillR:{...skills.view(players.get(token).id),cooldown:cooldown3Left(players.get(token),now),cooldownMax:cooldown3Max(players.get(token)),mp:battle.skillCost(players.get(token).id,'skill3'),name:rskillFor(players.get(token).species).name,icon:rskillFor(players.get(token).species).icon,...(isDragonKin(players.get(token))&&{form:dragon.left(players.get(token).id,now),boost:dragon.boost(players.get(token).id,now)})}, songs:songs.view(zone,now),
      anthem:Math.max(0,(players.get(token).anthemUntil??0)-now), performing:coop.performing(players.get(token).id,now),
      siteNotice:siteNotice.view(now), ...(notices=>notices.length&&{boss_respawn_notice:notices})(bossNotice.view(players.get(token).id,now)), casts:casts.view(zone,now), gmfx:gmSkills.view(zone,now), sureCrit:Math.max(0,(players.get(token).sureCritUntil??0)-now), quest:keep(token,'quest',now,()=>({...quests.view(players.get(token).id,now),tasks:tasks.view(players.get(token).id,now)})), dashCooldown:mobility.left(players.get(token).id,now), cooldown:cooldownLeft(players.get(token),now), cooldownMax:cooldownMax(players.get(token)), cooldown2:cooldown2Left(players.get(token),now), hitCombo:battle.combo.view(players.get(token).id,now), cooldown2Max:cooldown2Max(players.get(token)), mpCost:{skill:battle.skillCost(players.get(token).id,'skill'),skill2:battle.skillCost(players.get(token).id,'skill2')}, life:MONSTER.attack.enabled?battle.view(players.get(token).id,now):null, raid:Object.fromEntries(Object.keys(ROOMS).map(z=>[z,raid.remaining(z,players.get(token).id,now)])), event:eventNews&&now-eventNews.at<8000?{seq:eventNews.seq,text:eventNews.text,age:now-eventNews.at}:null, skill2Level:SKILL2_UNLOCK_LEVEL, messages:messages.filter(m=>(!m.to||m.to.has(players.get(token).id))&&(!(pv>=2&&mid<nextMessageId)||m.id>mid)).map(({to,at,...m})=>at?{...m,age:now-at}:m), seenOpening:!players.get(token).arriving, seenTutorial:players.get(token).seenTutorial, party:partyView(players.get(token).id,now), trade:trade.view(players.get(token).id,now), coop:coop.view(players.get(token),now), coopState:coop.look(zone,now),follow:follow.option(players.get(token),now),goal:{step:goalStep(kind=>dex.count(players.get(token).id,kind),rewards.progress(players.get(token).id).xp)}, social:socialView(players.get(token),now), forge:keep(token,'forge',now,()=>(forge.view(players.get(token).id))), dex:dex.summary(players.get(token).id,now), report:reportFor(players.get(token).id,now), loot:(lootNews.get(players.get(token).id)??[]).filter(n=>now-n.at<LOOT_MS).map(({at,...n})=>n), zone:baseZone(zone), ...(zone==='shore'&&{shore:{...duel.view(players.get(token),now),fameSeq:records.seq(),crowd:[...players.values()].filter(nearFire).length,warm:camp.warm(players.get(token).id),festival:camp.festival(players.get(token).id,now),fishing:fishing.view(players.get(token),now),chests:chests.view(now)}}), campBuff:camp.left(players.get(token).id,now), drops:dropSnapshot(zone,now,pv), progress:keep(token,'progress',now,()=>(battle.progress(players.get(token),kit(players.get(token).species,equipment,players.get(token).id).attackParts()))), formula:keep(token,'formula',now,()=>({...battle.attackInfo(players.get(token),kit(players.get(token).species,equipment,players.get(token).id).attackParts()),maxHpPerVit:STATS.vit.hp,next:battle.statPreview(players.get(token),kit(players.get(token).species,equipment,players.get(token).id).attackParts())})), qSkill:qView(players.get(token)), inventory:keep(token,'inventory',now,()=>(inventoryOf(players.get(token),mine))), equipment:keep(token,'equipment',now,()=>({...mine.state(),variant:variants.view(players.get(token).id,players.get(token).species),cosmetic:cosmetics.view(players.get(token).id,players.get(token).species)})), skillGuide:keep(token,'skillGuide',now,()=>(skillGuide(players.get(token)))), enhance:keep(token,'enhance',now,()=>(enhance.view(players.get(token)))), shots:flying.shots.filter(s=>s.by.id===players.get(token).id||(!gm.hidden(s.by.id)&&inView(s.by.id))).map(s=>looked({...s,by:s.by.id,...(pv>=2&&{x:tenth(s.x),y:tenth(s.y)})})), blasts:flying.blasts.filter(b=>inView(b.by)).map(looked), fields:flying.fields.filter(f=>inView(f.by)).map(looked), holy:{...sky,circles:sky.circles.map(looked)}, hits:hits.filter(h=>h.zone===zone&&inView(h.by)).map(({at,zone:_,...h})=>({...h,age:now-at})), hurts:hurts.filter(h=>(h.zone??'field')===zone&&inView(h.player)).map(({at,zone:_,...h})=>({...h,age:now-at})), boss:bossState(zone,now,players.get(token).id), sky:skyScene(zone,now,players.get(token).id), skyGate:players.get(token).skySeq??0, abyssGate:players.get(token).abyssSeq??0, ...(raid.get(zone)?.boss.scene&&{abyssal:raid.get(zone).boss.scene(now,players.get(token).id)}), links:links.view(zone,now), bossClear:raid.all().reduce((found,inst)=>found??inst.boss.clearFor(players.get(token).id,now),null), pop:seeing.list.length+seeing.far.size, ...(players.size>SYNC_STEPS.at(-1)[0]&&{syncMs:SYNC_STEPS.find(([over])=>players.size>over)[1]})
    }); });
    if(joinedAccount) full.account=joinedAccount;
    // 사람·몬스터 목록은 미리 만든 JSON 조각을 그대로 이어 붙인다(같은 것을 사람 수만큼 다시 직렬화하지 않는다)
    if(pv>=3) packSky(full,zone,now);
    const rest=JSON.stringify(diet(full,have,keptSlots,pv>=2?['drops','skyCue']:[]),short);
    const state=rest.slice(0,-1)+',"players":['+seenPeersJson.join(',')+'],"monsters":'+monstersJson(zone,now,pv)+'}';
    // 위치 동기화는 초당 10번이라 압축해 보낸다(느린 회선에서 응답이 밀리지 않게)
    // 작은 응답은 압축해도 거의 줄지 않아 CPU 만 쓴다
    const gzip=state.length>=GZIP_MIN&&/\bgzip\b/.test(req.headers['accept-encoding']??'');
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store',...(gzip&&{'Content-Encoding':'gzip'})}).end(gzip?gzipSync(state,{level:1}):state);
  } catch (error) {
    // 저장 파일이 오래 잠긴 요청만 503 으로 알리고(화면은 다음 요청에서 다시 시도), 서버는 계속 돈다
    if (isDbError(error)) console.warn('요청 저장 실패:', req.url, error.message);
    if (!res.headersSent) res.writeHead(isDbError(error) ? 503 : 400); res.end();
  }
});
server.listen(Number(process.env.GM_PORT || 8787),'127.0.0.1');

