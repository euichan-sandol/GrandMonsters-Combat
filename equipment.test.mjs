import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEquipment } from './equipment.mjs';
import { createRewards } from './rewards.mjs';

const fresh = () => createEquipment(new DatabaseSync(':memory:'));

test('starter weapon is granted once, unequipped, bonus 0', () => {
  const e = fresh();
  e.ensure('a'); e.ensure('a');
  const s = e.state('a');
  assert.equal(s.slots.length, 9);
  assert.equal(s.slots[0].slot, 'mainhand');
  assert.equal(s.slots[0].item, null);
  assert.equal(s.slots[0].available.name, '기본 검');
  assert.equal(s.attackBonus, 0);
  assert.deepEqual(s.slots[0].options.map(o => o.id), ['training-weapon', 'greatsword']);
  assert.equal(s.slots[1].available.id, 'knight-shield');
  assert.ok(s.slots.slice(2).every(x => x.item === null && x.available === null));
});

test('equip adds +2 and unequip restores, keeping ownership', () => {
  const e = fresh();
  assert.deepEqual(e.equip('a', 'mainhand', 'training-weapon'), { ok: true });
  assert.equal(e.attackBonus('a'), 2);
  assert.equal(e.state('a').slots[0].item.id, 'training-weapon');
  assert.deepEqual(e.unequip('a', 'mainhand'), { ok: true });
  assert.equal(e.attackBonus('a'), 0);
  assert.equal(e.state('a').slots[0].available.id, 'training-weapon');
  assert.deepEqual(e.equip('a', 'mainhand', 'training-weapon'), { ok: true });
});

test('validates slot, item and owner; characters are independent', () => {
  const e = fresh();
  assert.equal(e.equip('a', 'head', 'training-weapon').reason, 'mismatch');
  assert.equal(e.equip('a', 'nope', 'training-weapon').reason, 'slot');
  assert.equal(e.equip('a', 'mainhand', 'super-sword').reason, 'item');
  assert.equal(e.equip('a', 'mainhand', '__proto__').reason, 'item');
  assert.equal(e.unequip('a', 'nope').reason, 'slot');
  e.equip('a', 'mainhand', 'training-weapon');
  assert.equal(e.attackBonus('b'), 0);
  assert.equal(e.state('b').slots[0].item, null);
});

test('attack combines level attack and equipment bonus', () => {
  const db = new DatabaseSync(':memory:');
  const r = createRewards(db), e = createEquipment(db);
  e.equip('a', 'mainhand', 'training-weapon');
  assert.equal(r.progress('a').attack + e.attackBonus('a'), 12);
  e.unequip('a', 'mainhand');
  assert.equal(r.progress('a').attack + e.attackBonus('a'), 10);
});

test('equipment persists across reopening a SQLite file without duplicates', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'gm-equip-')), 't.sqlite');
  let db = new DatabaseSync(file);
  let e = createEquipment(db);
  e.equip('a', 'mainhand', 'training-weapon');
  e.ensure('b');
  db.close();
  db = new DatabaseSync(file);
  e = createEquipment(db);
  e.ensure('a'); e.ensure('b');
  assert.equal(e.attackBonus('a'), 2);
  assert.equal(e.state('b').slots[0].item, null);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM equipment_items WHERE character_id=?').get('a').n, 3);
  e.unequip('a', 'mainhand');
  db.close();
  db = new DatabaseSync(file);
  e = createEquipment(db);
  assert.equal(e.attackBonus('a'), 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM equipment_items WHERE character_id=?').get('a').n, 3);
  db.close();
});

test('greatsword and shield are mutually exclusive', () => {
  const e = fresh();
  e.equip('a', 'mainhand', 'training-weapon');
  e.equip('a', 'offhand', 'knight-shield');
  assert.deepEqual(e.gear('a'), { main: 'training-weapon', off: 'knight-shield' });
  e.equip('a', 'mainhand', 'greatsword');
  assert.deepEqual(e.gear('a'), { main: 'greatsword', off: null });
  assert.equal(e.attackBonus('a'), 6);
  e.equip('a', 'offhand', 'knight-shield');
  assert.deepEqual(e.gear('a'), { main: null, off: 'knight-shield' });
});

test('근접 기본 장착은 한 번만: 빈손이면 검·방패, 해제하거나 다른 무기를 든 캐릭터는 그대로', () => {
  const e = fresh();
  e.defaultLoadout('a');
  assert.deepEqual(e.gear('a'), { main: 'training-weapon', off: 'knight-shield' });
  e.unequip('a', 'offhand');
  e.defaultLoadout('a');
  assert.deepEqual(e.gear('a'), { main: 'training-weapon', off: null });
  e.equip('b', 'mainhand', 'greatsword');
  e.defaultLoadout('b');
  assert.deepEqual(e.gear('b'), { main: 'greatsword', off: null });
});
