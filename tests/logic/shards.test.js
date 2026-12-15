import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend, save } from '../../src/logic/storage.js';
import { setClock } from '../../src/logic/clock.js';
import { collection } from '../../src/logic/collection.js';
import { shards, DISMANTLE_SHARDS, EXCHANGE_COST } from '../../src/logic/shards.js';
import { RARITY } from '../../src/data/dolls.js';

beforeEach(() => {
  useStorageBackend();
  setClock(() => 1_000);
});

/** 같은 인형을 n개 얻은 상태로 만든다 */
const own = (dollId, n) => {
  for (let i = 0; i < n; i++) collection.addDoll(dollId);
};

/** key 저장만 실패하는 저장소 (initial: { key: data }로 미리 넣어 둔 값) */
function useFailingStorage(failKey, initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, data]) => [`ppobbo:${k}`, JSON.stringify({ v: 1, data })]));
  useStorageBackend({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (k === `ppobbo:${failKey}`) throw new Error('quota');
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  });
}

test('모든 등급에 분해 보상과 교환 비용이 있고, 교환이 분해보다 비싸다', () => {
  for (const rarity of Object.keys(RARITY)) {
    assert.ok(DISMANTLE_SHARDS[rarity] > 0);
    assert.ok(EXCHANGE_COST[rarity] > DISMANTLE_SHARDS[rarity]);
  }
  assert.deepEqual(shards.getRates(), { dismantle: { ...DISMANTLE_SHARDS }, exchange: { ...EXCHANGE_COST } });
});

test('처음엔 조각이 0개', () => {
  assert.equal(shards.getShards(), 0);
});

test('중복 인형을 분해하면 등급별 조각을 받고 개수가 줄어든다', () => {
  own('chick-yellow', 3);
  const r = shards.dismantle('chick-yellow');
  assert.deepEqual(r, { ok: true, gained: DISMANTLE_SHARDS.common, shards: DISMANTLE_SHARDS.common, count: 2 });
  assert.equal(collection.getCollection()['chick-yellow'].count, 2);
  assert.equal(shards.getShards(), DISMANTLE_SHARDS.common);
});

test('여러 개를 한 번에 분해할 수 있지만 1개는 남긴다', () => {
  own('cat-black', 3);
  assert.deepEqual(shards.dismantle('cat-black', 3), { ok: false, reason: 'last-doll' });
  const r = shards.dismantle('cat-black', 2);
  assert.equal(r.ok, true);
  assert.equal(r.gained, DISMANTLE_SHARDS.rare * 2);
  assert.equal(collection.getCollection()['cat-black'].count, 1);
  assert.deepEqual(shards.dismantle('cat-black'), { ok: false, reason: 'last-doll' });
  assert.equal(shards.getShards(), DISMANTLE_SHARDS.rare * 2);
});

test('없는 인형·잘못된 개수는 분해하지 않는다', () => {
  assert.deepEqual(shards.dismantle('chick-yellow'), { ok: false, reason: 'not-owned' });
  assert.deepEqual(shards.dismantle('dragon-x'), { ok: false, reason: 'unknown-doll' });
  own('chick-yellow', 2);
  assert.deepEqual(shards.dismantle('chick-yellow', 0), { ok: false, reason: 'invalid-amount' });
  assert.deepEqual(shards.dismantle('chick-yellow', 1.5), { ok: false, reason: 'invalid-amount' });
  assert.equal(shards.getShards(), 0);
});

test('조각으로 아직 없는 인형을 얻는다 (doll:won은 보내지 않는다)', () => {
  save('shards', EXCHANGE_COST.common + 5);
  const won = [];
  const off = eventBus.on('doll:won', (p) => won.push(p));
  const r = shards.exchange('chick-cotton');
  off();
  assert.equal(r.ok, true);
  assert.equal(r.cost, EXCHANGE_COST.common);
  assert.equal(r.shards, 5);
  assert.equal(collection.getCollection()['chick-cotton'].count, 1);
  assert.deepEqual(won, []);
});

test('이미 있는 인형이나 조각이 모자라면 교환하지 않는다', () => {
  own('chick-yellow', 1);
  save('shards', 1_000);
  assert.deepEqual(shards.exchange('chick-yellow'), { ok: false, reason: 'already-owned' });
  save('shards', EXCHANGE_COST.epic - 1);
  assert.deepEqual(shards.exchange('chick-rainbow'), { ok: false, reason: 'not-enough-shards' });
  assert.equal(shards.getShards(), EXCHANGE_COST.epic - 1);
  assert.deepEqual(shards.exchange('dragon-x'), { ok: false, reason: 'unknown-doll' });
});

test('분해한 조각을 모아 새 인형과 교환할 수 있다', () => {
  const need = Math.ceil(EXCHANGE_COST.common / DISMANTLE_SHARDS.common);
  own('chick-yellow', need + 1);
  assert.equal(shards.dismantle('chick-yellow', need).ok, true);
  assert.equal(shards.exchange('chick-cotton').ok, true);
  assert.equal(collection.getStats('chick').owned, 2);
});

test('조각이 바뀌면 shards:changed, 인형 수가 바뀌면 collection:changed', () => {
  own('chick-yellow', 2);
  const seen = [];
  const offs = [
    eventBus.on('shards:changed', ({ shards: n }) => seen.push(['shards', n])),
    eventBus.on('collection:changed', ({ collection: c }) => seen.push(['collection', c['chick-yellow'].count])),
  ];
  shards.dismantle('chick-yellow');
  offs.forEach((off) => off());
  assert.deepEqual(seen, [
    ['shards', DISMANTLE_SHARDS.common],
    ['collection', 1],
  ]);
});

test('도감 저장에 실패하면 받은 조각을 되돌린다', () => {
  useFailingStorage('collection', { collection: { 'chick-yellow': { count: 2, obtainedAt: 1, lastObtainedAt: 1 } } });
  assert.deepEqual(shards.dismantle('chick-yellow'), { ok: false, reason: 'save-failed' });
  assert.equal(shards.getShards(), 0);
  assert.equal(collection.getCollection()['chick-yellow'].count, 2);
});

test('교환한 인형을 도감에 저장하지 못하면 조각을 되돌린다', () => {
  useFailingStorage('collection', { shards: 500 });
  assert.deepEqual(shards.exchange('chick-cotton'), { ok: false, reason: 'save-failed' });
  assert.equal(shards.getShards(), 500);
});

test('조각 저장에 실패하면 인형을 빼지 않는다', () => {
  useFailingStorage('shards', { collection: { 'chick-yellow': { count: 2, obtainedAt: 1, lastObtainedAt: 1 } } });
  assert.deepEqual(shards.dismantle('chick-yellow'), { ok: false, reason: 'save-failed' });
  assert.equal(collection.getCollection()['chick-yellow'].count, 2);
});

test('깨진 조각 값은 0으로 본다', () => {
  save('shards', -3);
  assert.equal(shards.getShards(), 0);
  save('shards', 'x');
  assert.equal(shards.getShards(), 0);
});
