import { eventBus } from '../core/EventBus.js';
import { getMachine } from '../data/machines.js';
import { wallet } from './wallet.js';

/**
 * 한 판에 두 개(더블) 보너스. (#93)
 *
 * 물리 기반이라 한 번에 인형 여러 개가 배출구로 떨어질 수 있다.
 * 같은 판에서 두 번째 인형부터 하나 얻을 때마다 보너스 골드를 준다.
 *
 * - 판은 `doll:won`의 판 번호(round)로 구분한다 (src/physics/roundTracker.js).
 *   같이 집힌 인형이 `claw:round-end` 뒤에 조금 늦게 떨어져도(3초 안) 같은 판으로 센다.
 *   바로 다음 판을 시작해도 늦게 떨어진 인형은 직전 판으로 센다.
 * - 어느 판의 결과도 아닌 `doll:won`(round = null)은 세지 않는다.
 *   (판이 끝나고 대기 중에 채워 넣은 인형이 굴러 들어감, 판을 시작하지 않은 기계 등)
 *
 * 이벤트: 'bonus:multi' { machineId, count, bonus, ok }  (count = 그 판에 얻은 인형 수, ok = 골드 지급 성공)
 */
export const DOUBLE_BONUS_GOLD = 100;

// 기계별 마지막으로 센 판 { round, count }
const rounds = new Map();

export const doubleBonus = {
  /** @returns {{ count: number, bonus: number, ok: boolean } | null} 보너스를 준 경우만 */
  won(machineId, round) {
    if (!getMachine(machineId) || round == null) return null;
    const last = rounds.get(machineId);
    if (last && round < last.round) return null; // 이미 지나간 판
    const count = last?.round === round ? last.count + 1 : 1;
    rounds.set(machineId, { round, count });
    if (count < 2) return null;
    const { ok } = wallet.addGold(DOUBLE_BONUS_GOLD, `multi:${machineId}:${count}`);
    const result = { count, bonus: ok ? DOUBLE_BONUS_GOLD : 0, ok };
    eventBus.emit('bonus:multi', { machineId, ...result });
    return result;
  },

  /** 그 판에 얻은 인형 수 */
  getCount(machineId, round) {
    const last = rounds.get(machineId);
    return last?.round === round ? last.count : 0;
  },

  /** 테스트용 */
  reset() {
    rounds.clear();
  },
};

eventBus.on('doll:won', ({ machineId, round }) => doubleBonus.won(machineId, round));
