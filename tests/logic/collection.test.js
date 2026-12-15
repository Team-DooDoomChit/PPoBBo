import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend, save, load } from '../../src/logic/storage.js';
import { setClock } from '../../src/logic/clock.js';
import { collection } from '../../src/logic/collection.js';
import { DOLLS, getDollsByMachine } from '../../src/data/dolls.js';

let t = 1_000;
beforeEach(() => {
  useStorageBackend();
  t = 1_000;
  setClock(() => t);
});

test('처음엔 비어 있다', () => {
  assert.deepEqual(collection.getCollection(), {});
  assert.deepEqual(collection.getStats(), { owned: 0, total: DOLLS.length, rate: 0 });
});

test('처음 얻으면 새 인형으로 저장', () => {
  const r = collection.addDoll('hamster-scarf');
  assert.equal(r.ok, true);
  assert.equal(r.isNew, true);
  assert.deepEqual(collection.getCollection()['hamster-scarf'], { count: 1, obtainedAt: 1000, lastObtainedAt: 1000 });
});

test('중복 획득 시 개수 증가, 첫 획득 시각은 유지', () => {
  collection.addDoll('hamster-scarf');
  t = 5_000;
  const r = collection.addDoll('hamster-scarf');
  assert.equal(r.isNew, false);
  assert.deepEqual(r.entry, { count: 2, obtainedAt: 1000, lastObtainedAt: 5000 });
});

test('카탈로그에 없는 인형은 저장하지 않는다', () => {
  assert.deepEqual(collection.addDoll('dragon-x'), { ok: false, reason: 'unknown-doll' });
  assert.deepEqual(collection.getCollection(), {});
});

test('doll:won 이벤트로 자동 저장', () => {
  eventBus.emit('doll:won', { machineId: 'bunny', dollId: 'cat-scarf' });
  assert.equal(collection.getCollection()['cat-scarf'].count, 1);
});

test('저장되면 collection:changed 발생', () => {
  const seen = [];
  const off = eventBus.on('collection:changed', ({ collection: c }) => seen.push(Object.keys(c)));
  collection.addDoll('hamster-scarf');
  off();
  assert.deepEqual(seen, [['hamster-scarf']]);
});

test('getCollection은 복사본 (밖에서 바꿔도 저장값 그대로)', () => {
  collection.addDoll('hamster-scarf');
  collection.getCollection()['hamster-scarf'].count = 999;
  assert.equal(collection.getCollection()['hamster-scarf'].count, 1);
});

test('수집률: 전체 / 기계별', () => {
  const bears = getDollsByMachine('bear');
  bears.forEach((d) => collection.addDoll(d.id));
  collection.addDoll(bears[0].id); // 중복은 수집률에 영향 없음
  assert.deepEqual(collection.getStats('bear'), { owned: bears.length, total: bears.length, rate: 100 });
  const all = collection.getStats();
  assert.equal(all.owned, bears.length);
  assert.equal(all.rate, Math.round((bears.length / DOLLS.length) * 100));
});

test('도감 목록: 카탈로그 순서 + 보유 여부', () => {
  collection.addDoll('hamster-scarf');
  const entries = collection.getEntries('bunny');
  assert.deepEqual(entries.map((e) => e.doll.id), getDollsByMachine('bunny').map((d) => d.id));
  const hamster = entries.find((e) => e.doll.id === 'hamster-scarf');
  assert.equal(hamster.owned, true);
  assert.equal(hamster.count, 1);
  assert.equal(entries.find((e) => e.doll.id === 'bunny-scarf').owned, false);
});

test('새로고침 후에도 유지 (저장소에서 다시 읽음)', () => {
  collection.addDoll('hamster-hula');
  assert.equal(load('collection', {})['hamster-hula'].count, 1);
});

test('다른 탭에서 얻은 인형을 덮어쓰지 않는다', () => {
  collection.addDoll('hamster-scarf');
  // 다른 탭이 cat-scarf를 저장
  save('collection', { ...load('collection', {}), 'cat-scarf': { count: 1, obtainedAt: 2, lastObtainedAt: 2 } });
  collection.addDoll('hamster-hula');
  assert.deepEqual(Object.keys(collection.getCollection()).sort(), ['cat-scarf', 'hamster-hula', 'hamster-scarf']);
});

test('깨진 항목과 카탈로그에 없는 항목은 버리고 나머지는 살린다', () => {
  save('collection', {
    'hamster-scarf': { count: 2, obtainedAt: 10 },
    'cat-scarf': { count: -1, obtainedAt: 10 },
    'hamster-hula': 'broken',
    'removed-doll': { count: 1, obtainedAt: 10 },
  });
  assert.deepEqual(Object.keys(collection.getCollection()), ['hamster-scarf']);
  save('collection', ['not', 'an', 'object']);
  assert.deepEqual(collection.getCollection(), {});
});

test('카탈로그에서 빠진(단종) 인형 기록은 다음 저장 때 저장소에서 지운다', () => {
  save('collection', {
    'chick-yellow': { count: 3, obtainedAt: 10 }, // #121에서 빠진 인형
    'cat-scarf': { count: -1, obtainedAt: 10 }, // 깨진 항목
  });
  collection.addDoll('hamster-scarf');
  const stored = load('collection', {});
  assert.deepEqual(Object.keys(stored), ['hamster-scarf']);
  assert.equal(collection.getStats().owned, 1);
});

test('pruneRetired: 단종·깨진 기록만 지우고 남은 기록은 그대로 둔다', () => {
  const kept = { count: 2, obtainedAt: 10, lastObtainedAt: 20 };
  save('collection', {
    'chick-yellow': { count: 3, obtainedAt: 10 },
    'cat-black': { count: 1, obtainedAt: 10 },
    'hamster-hula': kept,
    'cat-scarf': 'broken',
  });
  const changed = [];
  const off = eventBus.on('collection:changed', ({ collection: c }) => changed.push(c));
  const result = collection.pruneRetired();
  off();
  assert.deepEqual(result, { ok: true, removed: ['chick-yellow', 'cat-black', 'cat-scarf'] });
  assert.deepEqual(load('collection', {}), { 'hamster-hula': kept });
  assert.deepEqual(changed, [{ 'hamster-hula': kept }]);
});

test('pruneRetired: 지울 게 없으면 저장하지 않는다', () => {
  collection.addDoll('hamster-hula');
  let saves = 0;
  const off = eventBus.on('collection:changed', () => saves++);
  assert.deepEqual(collection.pruneRetired(), { ok: true, removed: [] });
  off();
  assert.equal(saves, 0);
});

test('저장 실패 시 ok=false, collection:error 발생', () => {
  useStorageBackend({ getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem() {} });
  assert.deepEqual(collection.addDoll('hamster-scarf'), { ok: false, reason: 'save-failed' });
  const errors = [];
  const off = eventBus.on('collection:error', (p) => errors.push(p));
  eventBus.emit('doll:won', { dollId: 'hamster-scarf' });
  off();
  assert.deepEqual(errors, [{ dollId: 'hamster-scarf', reason: 'save-failed' }]);
});

test('중복 빼기(분해): 1개는 남기고, 첫 획득 기록은 그대로', () => {
  collection.addDoll('hamster-scarf');
  collection.addDoll('hamster-scarf');
  collection.addDoll('hamster-scarf');
  assert.deepEqual(collection.removeDuplicates('hamster-scarf', 2), { ok: true, entry: { count: 1, obtainedAt: 1000, lastObtainedAt: 1000 } });
  assert.deepEqual(collection.removeDuplicates('hamster-scarf'), { ok: false, reason: 'last-doll' });
  assert.deepEqual(collection.removeDuplicates('cat-scarf'), { ok: false, reason: 'not-owned' });
  assert.deepEqual(collection.removeDuplicates('hamster-scarf', 0), { ok: false, reason: 'invalid-amount' });
  assert.deepEqual(collection.removeDuplicates('dragon-x'), { ok: false, reason: 'unknown-doll' });
});

test('중복 되돌리기: 뺀 만큼 다시 늘리고, 얻은 시각은 바꾸지 않는다', () => {
  collection.addDoll('hamster-scarf');
  collection.addDoll('hamster-scarf');
  collection.removeDuplicates('hamster-scarf');
  setClock(() => 9_000);
  assert.deepEqual(collection.restoreDuplicates('hamster-scarf'), { ok: true, entry: { count: 2, obtainedAt: 1000, lastObtainedAt: 1000 } });
  assert.deepEqual(collection.restoreDuplicates('cat-scarf'), { ok: false, reason: 'not-owned' });
  assert.deepEqual(collection.restoreDuplicates('hamster-scarf', -1), { ok: false, reason: 'invalid-amount' });
  assert.deepEqual(collection.restoreDuplicates('dragon-x'), { ok: false, reason: 'unknown-doll' });
});
