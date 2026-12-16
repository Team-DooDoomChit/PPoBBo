import { wallet } from '../logic/wallet.js';
import { attendance } from '../logic/attendance.js';
import { nightShift } from '../logic/nightShift.js';
import { collection } from '../logic/collection.js';
import { pity } from '../logic/pity.js';
import { shards } from '../logic/shards.js';
import { settings, SETTINGS_DEFAULTS, SETTINGS_LIMITS } from '../logic/settings.js';
import { isPersistent } from '../logic/storage.js';
import '../logic/doubleBonus.js'; // 더블 보너스(#93): doll:won을 구독해 골드를 준다

/**
 * 게임 로직 연동 어댑터.
 *
 * UI는 이 객체만 호출한다.
 *   - #11 골드·충전·출석, #12 야간 근무, #13 도감: src/logic 모듈 연결 완료 (LocalStorage 저장)
 *   - 반환 형태만 유지하면 내부 구현(예: DB)을 바꿔도 UI 수정 없음
 *
 * 이벤트 계약
 *   gold:changed        { gold }        골드가 바뀔 때 (#11)
 *   collection:changed  { collection }  도감이 바뀔 때
 *   collection:error    { dollId, reason }  획득한 인형 저장 실패 (저장 공간 부족 등)
 *   pity:changed        { machineId, failures, bonus }  기계별 연속 실패·집게 힘 보정이 바뀔 때 (#87)
 *   bonus:multi         { machineId, count, bonus, ok }  한 판에 두 개 이상 얻어 보너스 골드를 받을 때 (#93)
 *   shards:changed      { shards }      인형 조각 수가 바뀔 때 (#91)
 *   settings:changed    { settings }    설정이 바뀔 때 (#95)
 */
export const gameApi = {
  // ---------- 골드 / 충전 (#11) ----------

  getGold: () => wallet.getGold(),

  /** @returns {{ ok: boolean, gold: number }} 잔액 부족 시 ok=false */
  spendGold: (amount, reason) => wallet.spendGold(amount, reason),

  addGold: (amount, reason) => wallet.addGold(amount, reason),

  getChargePackages: () => wallet.getChargePackages(),

  /** 실제 결제 연동 전까지는 결제 성공으로 간주한다. */
  chargeGold: (packageId) => wallet.chargeGold(packageId),

  // ---------- 출석체크 (#11) ----------

  /** @returns {{ rewards: number[], streak: number, claimedToday: boolean, todayIndex: number }} */
  getAttendance: () => attendance.getAttendance(),

  claimAttendance: () => attendance.claimAttendance(),

  // ---------- 야간 근무 (#12) ----------

  getNightShiftStatus: () => nightShift.getStatus(),

  startNightShift: () => nightShift.start(),

  /** 시청 시간 충족 + 탭 이탈 없음 + 일일 제한 이내일 때만 수당 지급 */
  completeNightShift: (sessionId) => nightShift.complete(sessionId),

  cancelNightShift: (sessionId) => nightShift.cancel(sessionId),

  /** 시청 중 탭 이탈로 이미 실패가 확정됐는지 (UI에서 바로 안내할 때 사용, 선택) */
  isNightShiftInterrupted: (sessionId) => nightShift.isInterrupted(sessionId),

  // ---------- 저장소 (#135) ----------

  /** 새로고침해도 기록이 남는지. false면 이 브라우저에서는 메모리에만 저장된다 */
  isStoragePersistent: () => isPersistent(),

  // ---------- 도감 (#13) ----------

  /** @returns {{ [dollId]: { count, obtainedAt, lastObtainedAt } }} */
  getCollection: () => collection.getCollection(),

  /** @returns {{ ok: boolean, entry?, isNew?: boolean, reason?: string }} */
  addDoll: (dollId) => collection.addDoll(dollId),

  /** @returns {{ owned, total, rate }} machineId 생략 시 전체 */
  getCollectionStats: (machineId) => collection.getStats(machineId),

  // ---------- 천장 (#87) ----------

  /** @returns {{ machineId, failures: number, bonus: number }} bonus > 0이면 집게 힘이 올라간 상태 */
  getPity: (machineId) => pity.get(machineId),

  // ---------- 중복 인형 분해·조각 교환 (#91) ----------

  getShards: () => shards.getShards(),

  /** @returns {{ dismantle: { [rarity]: number }, exchange: { [rarity]: number } }} 등급별 분해 보상·교환 비용 */
  getShardRates: () => shards.getRates(),

  /**
   * 중복 인형 분해 (1개는 남긴다)
   * @returns {{ ok: true, gained, shards, count } | { ok: false, reason: 'not-owned' | 'last-doll' | 'save-failed' | ... }}
   */
  dismantleDoll: (dollId, amount = 1) => shards.dismantle(dollId, amount),

  /**
   * 조각으로 아직 없는 인형 얻기
   * @returns {{ ok: true, cost, shards, entry } | { ok: false, reason: 'already-owned' | 'not-enough-shards' | 'save-failed' | ... }}
   */
  exchangeDoll: (dollId) => shards.exchange(dollId),

  // ---------- 설정 (#95) ----------

  /** @returns {{ controlHand, joystickAngle, deadzone, headTurn, cameraVisible, cameraPosition, soundMuted, bgmVolume, sfxVolume }} 읽기 전용 */
  getSettings: () => settings.get(),

  /** 기본값과 슬라이더 범위 */
  getSettingsSchema: () => ({ defaults: SETTINGS_DEFAULTS, limits: SETTINGS_LIMITS }),

  /** @returns {{ ok: boolean, settings, reason?: 'save-failed' }} 일부만 바꾼다 */
  updateSettings: (partial) => settings.update(partial),

  resetSettings: () => settings.reset(),
};

// 'doll:won' → 도감 저장은 src/logic/collection.js에서 구독한다.
