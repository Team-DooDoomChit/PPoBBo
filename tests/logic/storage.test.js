import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { detectLocalStorage, useStorageBackend, isPersistent, save, load } from '../../src/logic/storage.js';

afterEach(() => useStorageBackend());

/** LocalStorage 흉내: failRead면 읽기부터 막힘(사이트 데이터 차단), failWrite면 쓰기만 실패(용량 초과) */
function fakeStorage({ failRead = false, failWrite = false, initial = {} } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => {
      if (failRead) throw new Error('SecurityError');
      return map.has(k) ? map.get(k) : null;
    },
    setItem: (k, v) => {
      if (failRead || failWrite) throw new Error('QuotaExceededError');
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  };
}

test('LocalStorage를 쓸 수 있으면 그대로 쓴다', () => {
  const ls = fakeStorage();
  assert.equal(detectLocalStorage(ls), ls);
});

test('읽기조차 막혀 있거나 없으면 쓰지 않는다 (메모리로 대체)', () => {
  assert.equal(detectLocalStorage(fakeStorage({ failRead: true })), null);
  assert.equal(detectLocalStorage(undefined), null);
});

test('저장 공간이 가득 차 쓰기만 안 되면 LocalStorage를 그대로 써서 기존 기록을 읽는다', () => {
  const ls = fakeStorage({ failWrite: true, initial: { 'ppobbo:collection': JSON.stringify({ v: 1, data: { a: 1 } }) } });
  assert.equal(detectLocalStorage(ls), ls);
  useStorageBackend(ls);
  assert.deepEqual(load('collection', {}), { a: 1 });
  assert.equal(save('collection', { a: 2 }), false);
});

test('isPersistent: 메모리 저장소면 false, 실제 저장소면 true', () => {
  useStorageBackend();
  assert.equal(isPersistent(), false);
  useStorageBackend(fakeStorage());
  assert.equal(isPersistent(), true);
});
