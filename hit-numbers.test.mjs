// 몹을 때리면 때린 사람 본인 화면과 남의 화면 모두에 피해 숫자가 떠야 한다.
// 화면의 playHit 를 그대로 떼어 실행한다. 아래에 없는 이름을 부르면 ReferenceError 로 실패한다.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = page.indexOf('function playHit(h){');
const source = page.slice(from, page.indexOf('\n}\n', from) + 3);

function run(by, over = {}) {
  const popped = [], played = [];
  const node = () => ({ style: { left: '50%', top: '50%' }, classList: { add() {}, remove() {} }, animate() {}, sprite: null, lastElementChild: null, gold: 0 });
  const mob = { ...node(), lastElementChild: node() };
  const env = {
    seenHits: new Set(), pendingMob: new Map(), actors: new Map(), ultBy: new Map(), selfId: 'me',
    othersBurst: () => true, fx: null, dropLoot() {}, world: { querySelector: () => mob }, sound: { play: name => played.push(name) },
    feelKind: () => 'attack', isSkill: () => false, HEAVY_WEAPONS: new Set(), HEFT: {}, lastBossState: null, feel: null, vfxMap: null, currentZone: 'field',
    shakeCamera() {}, FEEL: { shake: { attack: 1, finish: 1 }, knock: { attack: 1 }, flashMs: 1, mobFlashMs: 1 }, calm: { matches: false }, derpy: null,
    setMonsterHp() {}, bossView: { hit() {}, position: () => ({ x: 50, y: 50 }) }, popNumber: text => popped.push(text), setTimeout: fn => fn(),
  };
  const playHit = new Function(...Object.keys(env), source + 'return playHit;')(...Object.values(env));
  playHit({ id: 1, by, mob: 3, type: 'attack', damage: 42, hp: 100, dx: 1, dy: 0, age: 0, ranged: false, ...over });
  return { popped, played };
}

for (const [who, by] of [['본인', 'me'], ['다른 사람', 'other']]) {
  test(who + '이 때린 몹 위에 피해 숫자가 뜬다', () => {
    assert.deepEqual(run(by).popped, [42]);
    assert.deepEqual(run(by, { crit: true }).popped, ['CRIT! 42']);
    assert.deepEqual(run(by, { mob: 200 }).popped, [42], '보스');
    assert.deepEqual(run(by, { ranged: true, type: 'skill' }).popped, [42], '원거리 스킬');
  });
}
test('타격음은 본인 타격에만 난다', () => {
  assert.equal(run('me').played.length, 1);
  assert.equal(run('other').played.length, 0);
});
