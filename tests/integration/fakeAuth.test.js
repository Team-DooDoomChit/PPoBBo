import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeBackend } from '../../src/integration/fakeAuth.js';
import { createAuth } from '../../src/integration/auth.js';
import { STORAGE_VERSION } from '../../src/logic/storage.js';

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map };
}

test('개발용 가짜 로그인: 로그인·로그아웃과 클라우드 문서 읽기/쓰기', async () => {
  const storage = memoryStorage();
  const { provider, remote } = createFakeBackend({ storage, delayMs: 0 });
  const seen = [];
  provider.onChange((u) => seen.push(u?.uid ?? null));
  await new Promise((r) => setTimeout(r));
  await provider.signIn();
  await provider.signOut();
  assert.deepEqual(seen, [null, 'fake-user', null]);

  assert.equal(await remote.get('fake-user'), null);
  await remote.update('fake-user', () => ({ v: STORAGE_VERSION, data: { wallet: { gold: 5 } }, updatedAt: {} }));
  assert.equal((await remote.get('fake-user')).data.wallet.gold, 5);
});

test('cloud=1이면 계정 기록을 미리 넣어 둔다 (기록 고르기 확인용)', async () => {
  const storage = memoryStorage();
  const { remote } = createFakeBackend({ storage, delayMs: 0, seedCloud: true });
  assert.equal((await remote.get('fake-user')).data.wallet.gold, 4321);
});

test('가짜 백엔드로 만든 auth는 로그인 기능이 켜진다', () => {
  const api = createAuth(createFakeBackend({ storage: memoryStorage(), delayMs: 0 }));
  assert.equal(api.enabled, true);
  api._sync.dispose();
});

test('저장된 로그인 상태를 처음 확인하면 isReady가 true가 된다 (로그인 화면을 띄울지 정할 때)', async () => {
  const api = createAuth(createFakeBackend({ storage: memoryStorage(), delayMs: 0 }));
  assert.equal(api.isReady(), false);
  await api.whenReady();
  assert.equal(api.isReady(), true);
  assert.equal(api.getUser(), null);
  api._sync.dispose();
  const off = createAuth();
  assert.equal(off.isReady(), true, '로그인 기능이 꺼져 있으면 바로 준비됨');
});
