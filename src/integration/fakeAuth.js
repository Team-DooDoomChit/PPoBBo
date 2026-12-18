import { STORAGE_VERSION } from '../logic/storage.js';

/**
 * 개발 서버 전용 가짜 로그인 (#37). 주소에 ?auth=fake 를 붙이면 Firebase 없이 로그인 UI를 확인할 수 있다.
 * 브라우저 LocalStorage('ppobbo-fake:*')를 클라우드처럼 쓴다. 배포 빌드에서는 쓰지 않는다 (auth.js의 DEV 분기).
 *
 *   ?auth=fake             처음 로그인 → 이 기기 기록이 계정으로 옮겨지는 흐름
 *   ?auth=fake&cloud=1     계정에 이미 기록이 있는 흐름 → 기록 고르기 모달
 */
const USER_KEY = 'ppobbo-fake:user';
const docKey = (uid) => `ppobbo-fake:doc:${uid}`;
const FAKE_USER = { uid: 'fake-user', name: '테스트 계정', photoUrl: null };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createFakeBackend({ storage = globalThis.localStorage, seedCloud = false, delayMs = 400 } = {}) {
  const read = (k) => JSON.parse(storage.getItem(k) ?? 'null');
  const write = (k, v) => storage.setItem(k, JSON.stringify(v));
  const offline = () => globalThis.navigator?.onLine === false;
  let listener = () => {};

  if (seedCloud && !read(docKey(FAKE_USER.uid))) {
    const at = Date.now() - 86_400_000;
    write(docKey(FAKE_USER.uid), {
      v: STORAGE_VERSION,
      data: {
        wallet: { gold: 4321, history: [] },
        collection: { 'hamster-hula': { count: 1, obtainedAt: at } },
      },
      updatedAt: { wallet: at, collection: at },
    });
  }

  const provider = {
    onChange(cb) {
      listener = cb;
      queueMicrotask(() => cb(read(USER_KEY)));
      return () => (listener = () => {});
    },
    async signIn() {
      await wait(delayMs);
      if (offline()) throw Object.assign(new Error('offline'), { reason: 'network' });
      write(USER_KEY, FAKE_USER);
      listener({ ...FAKE_USER });
      return {};
    },
    async signOut() {
      storage.removeItem(USER_KEY);
      listener(null);
    },
  };

  const remote = {
    async get(uid) {
      await wait(delayMs);
      if (offline()) throw new Error('offline');
      return read(docKey(uid));
    },
    async update(uid, fn) {
      await wait(delayMs);
      if (offline()) throw new Error('offline');
      const next = fn(read(docKey(uid)));
      write(docKey(uid), next);
      return next;
    },
  };

  return { provider, remote };
}
