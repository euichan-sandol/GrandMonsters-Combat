import { test } from "node:test";
import assert from "node:assert/strict";
import { RAID, chargePath, chargePoint, chargeDuration, inChargeStrip, moveRaid } from "../shared/raid.mjs";
import { RaidCombat } from "../server/rules/raid-combat.mjs";

const make = () => {
  const events = [];
  const r = new RaidCombat({ emit: e => events.push(e) });
  const p = r.add("a", { id: "A" }, 0);
  p.x = RAID.bossX; p.y = RAID.bossY + 100;
  r.tick(0, 0);
  return { r, p, events };
};
function startCharge(r) {
  const at = r.phaseAt + RAID.telegraphMs;
  r.tick(0, at);
  assert.equal(r.phase, "charge");
  return at;
}
function hitMiddle(r, p) {
  const at = startCharge(r), mid = chargePoint(r.path, .5);
  p.x = mid.x; p.y = mid.y;
  r.tick(0, at + RAID.chargeMs / 2);
  return at;
}

test("warning geometry clips to the arena and matches the swept strip", () => {
  const path = chargePath(910,270,950,270);
  assert.equal(path.wall, true);
  assert.ok(Math.abs(path.endX - 920) < 1e-6);
  assert.ok(Math.abs(chargeDuration(path) - 250*10/140) < 1e-6);
  const line = chargePath(480,190,480,290);
  assert.deepEqual(chargePoint(line,.5), { x:480, y:260 });
  assert.equal(inChargeStrip(492,260,line,.4,.6), true);
  assert.equal(inChargeStrip(493,260,line,.4,.6), false);
  assert.equal(inChargeStrip(480,300,line,.4,.6), false);
  assert.equal(inChargeStrip(480,190,chargePath(920,270,930,270)), false);
  const moved = moveRaid(500,300,0,-40,500,270);
  assert.ok(moved.y >= 297);
});

test("solo charges twice, locks aim, then recovers", () => {
  const { r,p } = make();
  assert.equal(r.phase, "telegraph"); assert.equal(r.chargeNumber,1);
  const first = { ...r.path };
  p.x += 100; r.tick(0,300);
  assert.deepEqual(r.path,first);
  let at = startCharge(r);
  r.tick(0,at+RAID.chargeMs);
  assert.equal(r.phase,"telegraph"); assert.equal(r.chargeNumber,2);
  at = startCharge(r);
  r.tick(0,at+RAID.chargeMs);
  assert.equal(r.phase,"recover");
  const recoverAt = r.phaseAt;
  r.tick(0,recoverAt+RAID.recoverMs-1); assert.equal(r.phase,"recover");
  r.tick(0,recoverAt+RAID.recoverMs); assert.equal(r.phase,"telegraph");
});

test("two players alternate targets and get a counterattack window", () => {
  const { r,p } = make();
  const q = r.add("b",{id:"B"},0);
  q.x=550; q.y=290;
  assert.equal(r.targetId,"A");
  const at=startCharge(r);
  p.x=700; p.y=400; q.x=720; q.y=400;
  r.tick(0,at+RAID.chargeMs);
  assert.equal(r.phase,"recover"); assert.equal(r.chargeNumber,1);
  r.tick(0,r.phaseAt+RAID.recoverMs);
  assert.equal(r.phase,"telegraph"); assert.equal(r.targetId,"B");
});

test("one hit per charge, hit immunity and perfect dodge bonus is consumed on a hit only", () => {
  const { r,p,events } = make();
  let at=hitMiddle(r,p);
  assert.equal(p.hp,75);
  r.tick(0,at+RAID.chargeMs);
  assert.equal(events.filter(e=>e.type==="hit").length,1);
  at=startCharge(r);
  const mid=chargePoint(r.path,.5);
  p.x=mid.x; p.y=mid.y;
  assert.ok(r.dodge("a",at+100));
  r.tick(0,at+125);
  assert.equal(p.hp,75); assert.equal(p.bonus,true);
  assert.equal(events.filter(e=>e.type==="perfect").length,1);
  r.tick(0,at+RAID.chargeMs+100);
  p.x=800; p.y=400; assert.ok(r.attack("a",at+500)); assert.equal(p.bonus,true);
  p.x=r.bossX+40; p.y=r.bossY;
  const hp=r.hp;
  assert.ok(r.attack("a",at+850)); assert.equal(r.hp,hp-15); assert.equal(p.bonus,false);
  assert.ok(r.attack("a",at+1200)); assert.equal(r.hp,hp-25);
});

test("wipe blocks input and resets health, boss and attempt without changing identity", () => {
  const { r,p,events } = make();
  p.hp=25;
  hitMiddle(r,p);
  assert.equal(p.down,true); assert.equal(r.phase,"wipe");
  assert.equal(r.input("a",1,0,r.phaseAt),false);
  assert.equal(r.attack("a",r.phaseAt),false);
  assert.equal(r.dodge("a",r.phaseAt),false);
  const wipeAt=r.phaseAt;
  r.tick(0,wipeAt+RAID.wipeMs-1); assert.equal(r.phase,"wipe");
  r.tick(0,wipeAt+RAID.wipeMs);
  assert.equal(r.phase,"ready"); assert.equal(p.hp,RAID.playerHp);
  assert.equal(p.id,"A"); assert.equal(p.down,false); assert.equal(r.hp,RAID.bossHp);
  assert.equal(r.bossX,RAID.bossX); assert.equal(r.bossY,RAID.bossY);
  assert.ok(events.some(e=>e.type==="phase" && e.phase==="wipe"));
});

test("leaving a surviving player with only downed members triggers a reset, empty rooms reset", () => {
  const { r,p } = make();
  const q=r.add("b",{id:"B"},0); q.down=true; q.hp=0;
  r.remove("a"); r.tick(0,100);
  assert.equal(r.phase,"wipe");
  r.remove("b"); assert.equal(r.phase,"ready"); assert.equal(r.hp,RAID.bossHp);
  assert.equal(r.players.size,0); assert.equal(p.id,"A");
});

// A deterministic player uses only movement, dodge and attack inputs at 16ms intervals.
for (const count of [1,2]) test(`${count}-player simulated clear meets the provisional time target`, () => {
  let wipes=0, perfect=0, hits=0;
  const r=new RaidCombat({emit:e=>{
    if(e.type==="phase" && e.phase==="wipe") wipes++;
    if(e.type==="perfect") perfect++;
    if(e.type==="attack" && e.hit) hits++;
  }});
  for(let i=0;i<count;i++) r.add("p"+i,{id:"p"+i},0);
  let t=0;
  for(;t<=300000 && r.phase!=="defeated";t+=16) {
    for(const [sid,p] of r.players) {
      if(p.down || r.phase==="wipe") continue;
      const dx=r.bossX-p.x, dy=r.bossY-p.y, n=Math.hypot(dx,dy);
      let dodged=false;
      if(r.phase==="telegraph" && r.path && inChargeStrip(p.x,p.y,r.path)) {
        const x=r.path.endX-r.path.x, y=r.path.endY-r.path.y, l=x*x+y*y;
        const f=l?((p.x-r.path.x)*x+(p.y-r.path.y)*y)/l:0;
        const until=r.phaseAt+RAID.telegraphMs+f*chargeDuration(r.path)-t;
        if(until>0 && until<=140 && !p.knock && t>=p.dodgeImmuneUntil) {
          r.input(sid,-y/Math.sqrt(l),x/Math.sqrt(l),t);
          dodged=r.dodge(sid,t);
        }
      }
      if(!dodged && t>=p.dodgeUntil) {
        r.input(sid,n>48?dx/n:0,n>48?dy/n:0,t);
        if(n<=56 && !p.knock) r.attack(sid,t);
      }
    }
    r.tick(16,t);
  }
  assert.equal(r.phase,"defeated");
  // The first raid boss is an early monster (1000 HP, set by the owner), so the target is a short fight, not the 2-5 minutes of a late boss.
  assert.ok(t>=10000 && t<=120000, "clear time in milliseconds: "+t);
  assert.equal(wipes,0); assert.ok(perfect>0); assert.ok(hits>0);
});
