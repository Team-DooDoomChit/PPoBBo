/**
 * 게임 데이터 저장소 (LocalStorage).
 *
 * - 키마다 { v, data } 형태로 저장해 버전이 바뀌면 기본값으로 초기화한다.
 * - LocalStorage를 쓸 수 없는 환경(시크릿 모드, 사이트 데이터 차단, 일부 인앱 브라우저, 테스트)에서는
 *   메모리에 저장한다. 이때는 새로고침하면 기록이 사라지므로 isPersistent()로 알려 준다 (#135).
 * - 저장 공간이 가득 차서 쓰기만 안 되는 경우에는 LocalStorage를 그대로 써서 기존 기록을 계속 읽는다.
 * - 나중에 DB로 바꿀 때는 load/save만 교체하면 된다. (#13)
 */
const PREFIX = 'ppobbo:';
export const STORAGE_VERSION = 1;

function createMemoryBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

/** @returns {Storage | null} 쓸 수 있는 LocalStorage (읽기조차 막혀 있으면 null) */
export function detectLocalStorage(ls = globalThis.localStorage) {
  try {
    if (!ls) return null;
    ls.getItem(`${PREFIX}__probe`); // 읽기가 막혀 있으면 여기서 예외
  } catch {
    return null;
  }
  try {
    const probe = `${PREFIX}__probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
  } catch {
    // 쓰기만 실패: 저장 공간이 가득 찬 경우 등. 메모리로 바꾸면 기존 기록을 못 읽어 다 사라진 것처럼 보이므로
    // 그대로 쓴다 (저장 실패는 save()가 false로 알려 준다)
  }
  return ls;
}

const detected = detectLocalStorage();
let backend = detected ?? createMemoryBackend();
let persistent = Boolean(detected);

/**
 * 새로고침해도 기록이 남는 저장소를 쓰는지 (#135).
 * false면 메모리에만 저장 중이라 새로고침하면 골드·출석·도감이 사라진다.
 */
export const isPersistent = () => persistent;

/** 테스트용: 저장소 교체 (인자 없으면 새 메모리 저장소, persistent = false) */
export function useStorageBackend(next) {
  backend = next ?? createMemoryBackend();
  persistent = Boolean(next);
}

/** 저장된 값이 없거나, 깨졌거나, 버전이 다르면 fallback 반환 */
export function load(key, fallback) {
  try {
    const raw = backend.getItem(PREFIX + key);
    if (raw == null) return structuredClone(fallback);
    const parsed = JSON.parse(raw);
    if (parsed?.v !== STORAGE_VERSION) return structuredClone(fallback);
    return parsed.data;
  } catch {
    return structuredClone(fallback);
  }
}

export function save(key, data) {
  try {
    backend.setItem(PREFIX + key, JSON.stringify({ v: STORAGE_VERSION, data }));
    return true;
  } catch {
    return false; // 용량 초과 등: 게임은 계속 진행
  }
}

/**
 * 다른 탭에서 같은 키를 바꾸면 callback 호출 (브라우저 'storage' 이벤트).
 * 저장소 전체가 지워진 경우(e.key === null)도 포함한다.
 * @returns 해제 함수
 */
export function onExternalChange(key, callback) {
  const handler = (e) => {
    if (e.key === null || e.key === PREFIX + key) callback();
  };
  globalThis.addEventListener?.('storage', handler);
  return () => globalThis.removeEventListener?.('storage', handler);
}

export function remove(key) {
  try {
    backend.removeItem(PREFIX + key);
  } catch {
    /* 무시 */
  }
}
