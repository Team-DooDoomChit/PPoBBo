import { eventBus } from '../core/EventBus.js';
import { getMachine } from '../data/machines.js';
import { wallet } from './wallet.js';

/**
 * 한 판에 두 개(더블) 보너스. (#93)
 *
 * 물리 기반이라 한 번에 인형 여러 개가 배출구로 떨어질 수 있다.
 * 같은 판에서 두 번째 인형부터 하나 얻을 때마다 보너스 골드를 준다.
 *
 * - 판: 집게를 움직일 수 있게 된 때(`claw:state` ready)부터 다음 판이 시작될 때까지.
 *   같이 집힌 인형이 `claw:round-end` 뒤에 조금 늦게 떨어져도 같은 판으로 센다.
 * - 판을 한 번도 시작하지 않은 기계의 `doll:won`은 세지 않는다.
 *
 * 이벤트: 'bonus:multi' { machineId, count, bonus, ok }  (count = 이번 판에 얻은 인형 수, ok = 골드 지급 성공)
 */
export const DOUBLE_BONUS_GOLD = 100;

// 기계별 이번 판에 얻은 인형 수 (판이 시작되지 않았으면 없음)
const rounds = new Map();

export const doubleBonus = {
  roundStarted(machineId) {
    rounds.set(machineId, 0);
  },

  /** @returns {{ count: number, bonus: number, ok: boolean } | null} 보너스를 준 경우만 */
  won(machineId) {
    if (!getMachine(machineId) || !rounds.has(machineId)) return null;
    const count = rounds.get(machineId) + 1;
    rounds.set(machineId, count);
    if (count < 2) return null;
    const { ok } = wallet.addGold(DOUBLE_BONUS_GOLD, `multi:${machineId}:${count}`);
    const result = { count, bonus: ok ? DOUBLE_BONUS_GOLD : 0, ok };
    eventBus.emit('bonus:multi', { machineId, ...result });
    return result;
  },

  /** 이번 판에 얻은 인형 수 */
  getCount(machineId) {
    return rounds.get(machineId) ?? 0;
  },

  /** 테스트용 */
  reset() {
    rounds.clear();
  },
};

// 'ready' = CLAW_STATE.READY (물리 모듈을 불러오지 않으려고 값을 그대로 쓴다)
eventBus.on('claw:state', ({ machineId, state }) => state === 'ready' && doubleBonus.roundStarted(machineId));
eventBus.on('doll:won', ({ machineId }) => doubleBonus.won(machineId));
