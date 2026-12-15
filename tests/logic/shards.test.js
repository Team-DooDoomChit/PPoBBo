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

/**
 * 일부 저장이 실패하는 저장소 (initial: { key: data }로 미리 넣어 둔 값)
 * fail: 항상 실패할 key, 또는 (key, n) => 실패 여부 (n = 그 key를 몇 번째로 저장하는지, 1부터)
 */
function useFailingStorage(fail, initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, data]) => [`ppobbo:${k}`, JSON.stringify({ v: 1, data })]));
  const writes = new Map();
  const shouldFail = typeof fail === 'function' ? fail : (key) => key === fail;
  useStorageBackend({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      const key = k.replace(/^ppobbo:/, '');
      const n = (writes.get(key) ?? 0) + 1;
      writes.set(key, n);
      if (shouldFail(key, n)) throw new Error('quota');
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
  own('hamster-scarf', 3);
  const r = shards.dismantle('hamster-scarf');
  assert.deepEqual(r, { ok: true, gained: DISMANTLE_SHARDS.common, shards: DISMANTLE_SHARDS.common, count: 2 });
  assert.equal(collection.getCollection()['hamster-scarf'].count, 2);
  assert.equal(shards.getShards(), DISMANTLE_SHARDS.common);
});

test('여러 개를 한 번에 분해할 수 있지만 1개는 남긴다', () => {
  own('hamster-hula', 3);
  assert.deepEqual(shards.dismantle('hamster-hula', 3), { ok: false, reason: 'last-doll' });
  const r = shards.dismantle('hamster-hula', 2);
  assert.equal(r.ok, true);
  assert.equal(r.gained, DISMANTLE_SHARDS.common * 2);
  assert.equal(collection.getCollection()['hamster-hula'].count, 1);
  assert.deepEqual(shards.dismantle('hamster-hula'), { ok: false, reason: 'last-doll' });
  assert.equal(shards.getShards(), DISMANTLE_SHARDS.common * 2);
});

test('없는 인형·잘못된 개수는 분해하지 않는다', () => {
  assert.deepEqual(shards.dismantle('hamster-scarf'), { ok: false, reason: 'not-owned' });
  assert.deepEqual(shards.dismantle('dragon-x'), { ok: false, reason: 'unknown-doll' });
  own('hamster-scarf', 2);
  assert.deepEqual(shards.dismantle('hamster-scarf', 0), { ok: false, reason: 'invalid-amount' });
  assert.deepEqual(shards.dismantle('hamster-scarf', 1.5), { ok: false, reason: 'invalid-amount' });
  assert.equal(shards.getShards(), 0);
});

test('조각으로 아직 없는 인형을 얻는다 (doll:won은 보내지 않는다)', () => {
  save('shards', EXCHANGE_COST.common + 5);
  const won = [];
  const off = eventBus.on('doll:won', (p) => won.push(p));
  const r = shards.exchange('cat-scarf');
  off();
  assert.equal(r.ok, true);
  assert.equal(r.cost, EXCHANGE_COST.common);
  assert.equal(r.shards, 5);
  assert.equal(collection.getCollection()['cat-scarf'].count, 1);
  assert.deepEqual(won, []);
});

test('이미 있는 인형이나 조각이 모자라면 교환하지 않는다', () => {
  own('hamster-scarf', 1);
  save('shards', 1_000);
  assert.deepEqual(shards.exchange('hamster-scarf'), { ok: false, reason: 'already-owned' });
  save('shards', EXCHANGE_COST.common - 1);
  assert.deepEqual(shards.exchange('momonga-scarf'), { ok: false, reason: 'not-enough-shards' });
  assert.equal(shards.getShards(), EXCHANGE_COST.common - 1);
  assert.deepEqual(shards.exchange('dragon-x'), { ok: false, reason: 'unknown-doll' });
});

test('분해한 조각을 모아 새 인형과 교환할 수 있다', () => {
  const need = Math.ceil(EXCHANGE_COST.common / DISMANTLE_SHARDS.common);
  own('hamster-scarf', need + 1);
  assert.equal(shards.dismantle('hamster-scarf', need).ok, true);
  assert.equal(shards.exchange('cat-scarf').ok, true);
  assert.equal(collection.getStats('bunny').owned, 2);
});

test('조각이 바뀌면 shards:changed, 인형 수가 바뀌면 collection:changed', () => {
  own('hamster-scarf', 2);
  const seen = [];
  const offs = [
    eventBus.on('shards:changed', ({ shards: n }) => seen.push(['shards', n])),
    eventBus.on('collection:changed', ({ collection: c }) => seen.push(['collection', c['hamster-scarf'].count])),
  ];
  shards.dismantle('hamster-scarf');
  offs.forEach((off) => off());
  assert.deepEqual(seen, [
    ['collection', 1],
    ['shards', DISMANTLE_SHARDS.common],
  ]);
});

const TWO_DUPES = { 'hamster-scarf': { count: 2, obtainedAt: 1, lastObtainedAt: 1 } };

test('분해: 도감 저장에 실패하면 조각을 주지 않는다', () => {
  useFailingStorage('collection', { collection: TWO_DUPES });
  assert.deepEqual(shards.dismantle('hamster-scarf'), { ok: false, reason: 'save-failed' });
  assert.equal(shards.getShards(), 0);
  assert.equal(collection.getCollection()['hamster-scarf'].count, 2);
});

test('분해: 조각 저장에 실패하면 뺀 인형을 되돌린다 (얻은 시각은 그대로)', () => {
  useFailingStorage('shards', { collection: TWO_DUPES });
  assert.deepEqual(shards.dismantle('hamster-scarf'), { ok: false, reason: 'save-failed' });
  assert.equal(shards.getShards(), 0);
  assert.deepEqual(collection.getCollection()['hamster-scarf'], TWO_DUPES['hamster-scarf']);
});

test('분해: 인형 되돌리기까지 실패해도 조각은 늘지 않는다', (t) => {
  t.mock.method(console, 'warn', () => {});
  // 조각 저장은 항상 실패, 도감은 첫 저장(인형 빼기)만 성공
  useFailingStorage((key, n) => key === 'shards' || (key === 'collection' && n > 1), {
    collection: { 'hamster-scarf': { count: 5, obtainedAt: 1, lastObtainedAt: 1 } },
  });
  for (let i = 0; i < 3; i++) assert.equal(shards.dismantle('hamster-scarf').ok, false);
  assert.equal(shards.getShards(), 0);
  assert.equal(collection.getCollection()['hamster-scarf'].count, 4);
  assert.equal(console.warn.mock.callCount(), 1);
});

test('교환: 도감 저장에 실패하면 조각을 되돌린다', () => {
  useFailingStorage('collection', { shards: 500 });
  assert.deepEqual(shards.exchange('cat-scarf'), { ok: false, reason: 'save-failed' });
  assert.equal(shards.getShards(), 500);
});

test('교환: 조각 저장에 실패하면 인형을 주지 않는다', () => {
  useFailingStorage('shards', { shards: 500 });
  assert.deepEqual(shards.exchange('cat-scarf'), { ok: false, reason: 'save-failed' });
  assert.equal(collection.getCollection()['cat-scarf'], undefined);
  assert.equal(shards.getShards(), 500);
});

test('교환: 조각 되돌리기까지 실패해도 인형을 공짜로 얻지 않는다', (t) => {
  t.mock.method(console, 'warn', () => {});
  // 도감 저장은 항상 실패, 조각은 첫 저장(차감)만 성공
  useFailingStorage((key, n) => key === 'collection' || (key === 'shards' && n > 1), { shards: 500 });
  assert.deepEqual(shards.exchange('cat-scarf'), { ok: false, reason: 'save-failed' });
  assert.equal(collection.getCollection()['cat-scarf'], undefined);
  assert.equal(console.warn.mock.callCount(), 1);
});

test('깨진 조각 값은 0으로 본다', () => {
  save('shards', -3);
  assert.equal(shards.getShards(), 0);
  save('shards', 'x');
  assert.equal(shards.getShards(), 0);
});
