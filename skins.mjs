// 코스메틱 몸통 스킨(고양이 잠옷). 몸통 아틀라스만 바꾸고 무기·방패·오라·판정은 직업 리그를 그대로 쓴다.
// 서버는 createCosmetics, 화면은 createSkinLoader 를 쓴다(이 파일은 두 쪽에서 함께 읽는다).
import { SKIN_TICKET, ticketCostOf, CQB_SKIN_PRICE } from './balance.mjs';

// 외형상점 값 치르기: pay 는 'gold'(기본) 또는 'ticket'. 모자라면 그 이유, 치렀으면 null. 거래(transact) 안에서 부른다
export function payLook(rewards, characterId, pay, price, item) {
  if (pay === 'ticket') return rewards.spendMaterial(characterId, SKIN_TICKET.id, ticketCostOf(item)) ? null : 'ticket';
  if (pay !== 'gold') return 'invalid';
  return rewards.spendGold(characterId, price) ? null : 'gold';
}

const body = (dir, file = 'body_48x48.png') => '/skins/' + dir + '/' + file;
const skin = (name, species, rig, id) => [id, { name, species, rig, body: body(id) }];
export const COSMETIC_SKINS = Object.fromEntries([
  skin('치즈 태비 고양이 잠옷', 0, 'human', 'warrior_cat_pajama'),
  skin('민트 고양이 잠옷', 10, 'elf', 'archer_cat_pajama'),
  skin('용족 고양이 잠옷', 3, 'dragon_kin', 'dragon_cat_pajama'),
  skin('해골 고양이 잠옷', 4, 'skeleton', 'mage_cat_pajama'),
  skin('고블린 고양이 잠옷', 2, 'goblin', 'goblin_cat_pajama'),
  skin('수녀 고양이 잠옷', 11, 'slime_nun', 'nun_cat_pajama'),
  skin('바드 고양이 잠옷', 12, 'elf_bard', 'bard_cat_pajama'),
]);
// CQB 전투복: 몸통 아틀라스의 열 배치가 직업 리그(14열)와 다를 수 있어 frames 로 상태별 열을 적는다.
// ms 는 그 상태의 프레임 간격(walk 는 WALK_RATE 를 곱한 시간축: 200 / 1.9 ≈ 105ms).
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const frames = (walk, attack, skill) => {
  let at = 0; const take = n => range((at += n) - n, n);
  return { idle: take(2), walk: take(walk), attack: take(attack), skill: take(skill), hit: take(1), down: take(1) };
};
export const CQB_MS = { idle: 300, walk: 200, hit: 40 };
// rifle: 착용 중 손에 든 무기 그림을 소총으로(코믹 무기 스킨을 끼면 그쪽이 먼저). claw: 용족 발톱 궤적
const cqb = (name, species, rig, id, { walk = 4, attack = 4, skill = 2, rifle = true, claw = false, lean = false, backHit = [] } = {}) =>
  [id, { name, species, rig, body: body(id), price: CQB_SKIN_PRICE, frames: frames(walk, attack, skill), lean, backHit,
    parts: { ...(rifle && { rifle: body(id, 'rifle.png') }), smear: body(id, 'smear.png'), ...(claw && { claw: body(id, 'claw.png') }) } }];
Object.assign(COSMETIC_SKINS, Object.fromEntries([
  cqb('CQB 휴먼 나이트 전투복', 0, 'human', 'warrior_cqb'),
  cqb('CQB 엘프 아처 전투복', 10, 'elf', 'archer_cqb'),
  cqb('CQB 용족 파이터 전투복', 3, 'dragon_kin', 'dragon_cqb', { attack: 3, rifle: false, claw: true, backHit: ['dragon_kin_dragon'] }),
  cqb('CQB 해골 메이지 윈터', 4, 'skeleton', 'mage_cqb', { walk: 3, attack: 3, skill: 3 }),
  cqb('CQB 고블린 분쇄자 전투복', 2, 'goblin', 'goblin_cqb'),
  cqb('CQB 슬라임 수녀 전투복', 11, 'slime_nun', 'nun_cqb', { lean: true }),
  cqb('CQB 엘프 바드 오퍼레이터', 12, 'elf_bard', 'bard_cqb'),
]));
export const atlasWidth = skin => 48 * (skin.frames ? skin.frames.down[0] + 1 : 14);
// 용족은 변신하면 용 잠옷으로 바뀐다
COSMETIC_SKINS.dragon_cat_pajama.forms = { dragon_kin_dragon: body('dragon_cat_pajama', 'dragon_48x48.png') };
COSMETIC_SKINS.dragon_cqb.forms = { dragon_kin_dragon: body('dragon_cqb', 'dragon_48x48.png') };
const has = id => Object.hasOwn(COSMETIC_SKINS, id ?? '');
export const skinsFor = species => Object.keys(COSMETIC_SKINS).filter(id => COSMETIC_SKINS[id].species === species);
export const validSkin = (species, id) => has(id) && COSMETIC_SKINS[id].species === species;

// ready(id): 그림 파일이 있는 스킨인가(없으면 '준비 중'으로 두고 팔지 않는다)
export function createCosmetics(db, { rewards, price, ready = () => true }) {
  db.exec('CREATE TABLE IF NOT EXISTS character_cosmetics (character_id TEXT PRIMARY KEY, skin TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS character_skins (character_id TEXT NOT NULL, skin TEXT NOT NULL, PRIMARY KEY (character_id,skin))');
  const find = db.prepare('SELECT skin FROM character_cosmetics WHERE character_id=?');
  const put = db.prepare('INSERT INTO character_cosmetics (character_id,skin) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET skin=excluded.skin');
  const clear = db.prepare('DELETE FROM character_cosmetics WHERE character_id=?');
  const owned = db.prepare('SELECT 1 FROM character_skins WHERE character_id=? AND skin=?');
  const add = db.prepare('INSERT INTO character_skins (character_id,skin) VALUES (?,?)');
  const owns = (id, skin) => Boolean(owned.get(id, skin));
  const priceOf = skin => COSMETIC_SKINS[skin].price ?? price;
  // 사지 않았거나 다른 직업 것이면 벗은 것으로 본다
  const active = (id, species) => { const skin = find.get(id)?.skin; return validSkin(species, skin) && owns(id, skin) ? skin : null; };
  const entry = (id, species, skin) => ({ id: skin, name: COSMETIC_SKINS[skin].name, species: COSMETIC_SKINS[skin].species, price: priceOf(skin), tickets: ticketCostOf(COSMETIC_SKINS[skin]), ready: ready(skin),
    fits: COSMETIC_SKINS[skin].species === species, owned: owns(id, skin), on: active(id, species) === skin });
  return {
    active, owns,
    buy(id, species, skin, pay = 'gold') {
      if (!has(skin) || !ready(skin)) return { ok: false, reason: 'invalid' };
      if (!validSkin(species, skin)) return { ok: false, reason: 'species' };
      return rewards.transact(() => {
        if (owns(id, skin)) return { ok: false, reason: 'owned' };
        const short = payLook(rewards, id, pay, priceOf(skin), COSMETIC_SKINS[skin]);
        if (short) return { ok: false, reason: short };
        add.run(id, skin);
        return { ok: true, name: COSMETIC_SKINS[skin].name };
      });
    },
    set(id, species, skin) {
      if (skin === null) { clear.run(id); return { ok: true }; }
      if (!validSkin(species, skin)) return { ok: false, reason: 'species' };
      if (!owns(id, skin)) return { ok: false, reason: 'owner' };
      put.run(id, skin);
      return { ok: true };
    },
    shop: (id, species) => Object.keys(COSMETIC_SKINS).map(skin => entry(id, species, skin)),
    // 장비창 표시용: 입은 것 → 가진 것 → 첫 번째. 이 직업의 스킨이 없으면 null
    view(id, species) {
      const mine = skinsFor(species), skin = active(id, species) ?? mine.find(s => owns(id, s)) ?? mine[0];
      return skin ? entry(id, species, skin) : null;
    },
  };
}

// 처음 요청될 때만 받는다. 받는 중이거나 실패하면 null → 기본 직업 몸통을 그린다.
// 실패한 그림은 RETRY_MS 뒤에 다시 받는다(한 번 끊겼다고 그 화면에서만 스킨이 계속 안 보이지 않게).
export const SKIN_RETRY_MS = 5000;
export function createSkinLoader(load, clock = Date.now) {
  const cache = new Map();
  return (id, rigKind) => {
    if (!has(id)) return null;
    const skin = COSMETIC_SKINS[id], src = skin.rig === rigKind ? skin.body : skin.forms?.[rigKind];
    if (!src) return null;
    let entry = cache.get(src);
    if (!entry || (entry.failedAt !== undefined && clock() - entry.failedAt >= SKIN_RETRY_MS)) {
      cache.set(src, entry = { image: null });
      load(src).then(async image => {
        if (image.width !== atlasWidth(skin) || image.height !== 240) return;
        if (skin.frames) {
          const names = Object.keys(skin.parts);
          const parts = await Promise.all(names.map(n => load(skin.parts[n])));
          image.look = { frames: skin.frames, ms: CQB_MS, lean: skin.lean, backHit: skin.backHit.includes(rigKind), ...Object.fromEntries(names.map((n, i) => [n, parts[i]])) };
        }
        entry.image = image;
      }).catch(() => { entry.failedAt = clock(); });
    }
    return entry.image;
  };
}
