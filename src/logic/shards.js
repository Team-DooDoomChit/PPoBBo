import { eventBus } from '../core/EventBus.js';
import { getDoll } from '../data/dolls.js';
import { load, save, onExternalChange } from './storage.js';
import { collection } from './collection.js';

/**
 * 중복 인형 분해·조각 교환. (#91)
 *
 * - 분해: 같은 인형이 2개 이상일 때 1개는 남기고 분해해 등급별 조각을 받는다.
 * - 교환: 모은 조각으로 아직 없는 인형을 얻는다 (등급별 비용).
 *   교환으로 얻은 인형은 도감에만 저장하고 'doll:won'은 보내지 않는다 (천장·더블 보너스에 영향 없음).
 * - 분해로 받는 조각보다 교환 비용이 커서, 중복을 여러 개 모아야 새 인형 하나를 얻는다.
 *
 * 저장 형식: 조각 수(정수)
 * 이벤트: 'shards:changed' { shards }
 */
export const DISMANTLE_SHARDS = Object.freeze({ common: 10, rare: 30, epic: 80 });
export const EXCHANGE_COST = Object.freeze({ common: 50, rare: 150, epic: 400 });
const KEY = 'shards';

function readShards() {
  const n = load(KEY, 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

/** 조각 수 저장. 성공하면 이벤트 발생 */
function writeShards(n) {
  if (!save(KEY, n)) return false;
  eventBus.emit('shards:changed', { shards: n });
  return true;
}

onExternalChange(KEY, () => eventBus.emit('shards:changed', { shards: readShards() }));

export const shards = {
  getShards() {
    return readShards();
  },

  /** 등급별 분해 보상·교환 비용 */
  getRates() {
    return { dismantle: { ...DISMANTLE_SHARDS }, exchange: { ...EXCHANGE_COST } };
  },

  /**
   * 중복 인형 분해.
   * 인형을 먼저 빼고 조각을 더한다. 조각을 저장하지 못하면 뺀 인형을 되돌린다.
   * 어느 저장이 실패해도 조각이 공짜로 늘어나지 않는다 (되돌리기까지 실패하면 인형만 줄어든다).
   * @returns {{ ok: true, gained: number, shards: number, count: number } | { ok: false, reason: string }}
   */
  dismantle(dollId, amount = 1) {
    const doll = getDoll(dollId);
    if (!doll) return { ok: false, reason: 'unknown-doll' };
    const removed = collection.removeDuplicates(dollId, amount); // 개수·보유·1개 남기기 검사 포함
    if (!removed.ok) return removed;

    const before = readShards();
    const gained = DISMANTLE_SHARDS[doll.rarity] * amount;
    if (!writeShards(before + gained)) {
      if (!collection.restoreDuplicates(dollId, amount).ok) {
        console.warn(`[shards] ${dollId} ${amount}개 분해 중 저장 실패: 인형을 되돌리지 못했습니다`);
      }
      return { ok: false, reason: 'save-failed' };
    }
    return { ok: true, gained, shards: before + gained, count: removed.entry.count };
  },

  /**
   * 조각으로 아직 없는 인형 얻기.
   * 조각을 먼저 빼고 인형을 준다. 도감에 저장하지 못하면 조각을 되돌린다.
   * 어느 저장이 실패해도 인형을 공짜로 얻지 않는다 (되돌리기까지 실패하면 조각만 줄어든다).
   * @returns {{ ok: true, cost: number, shards: number, entry } | { ok: false, reason: string }}
   */
  exchange(dollId) {
    const doll = getDoll(dollId);
    if (!doll) return { ok: false, reason: 'unknown-doll' };
    if (collection.getCollection()[dollId]) return { ok: false, reason: 'already-owned' };
    const before = readShards();
    const cost = EXCHANGE_COST[doll.rarity];
    if (before < cost) return { ok: false, reason: 'not-enough-shards' };
    if (!writeShards(before - cost)) return { ok: false, reason: 'save-failed' };
    const added = collection.addDoll(dollId);
    if (!added.ok) {
      if (!writeShards(before)) console.warn(`[shards] ${dollId} 교환 중 저장 실패: 조각 ${cost}개를 되돌리지 못했습니다`);
      return added;
    }
    return { ok: true, cost, shards: before - cost, entry: added.entry };
  },
};
