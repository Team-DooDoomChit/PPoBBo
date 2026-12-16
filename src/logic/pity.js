import { eventBus } from '../core/EventBus.js';
import { MACHINES, getMachine } from '../data/machines.js';
import { load, save, onExternalChange } from './storage.js';

/**
 * 천장(실패 보정). (#87)
 *
 * 실제 오락실 "확률 기계"처럼 기계마다 연속 실패가 쌓이면 집게 힘(grip)을 조금씩 올려 주고,
 * 그 기계에서 인형을 얻으면 0으로 되돌린다.
 *
 * - 실패 1판: 인형을 얻지 못하고 끝난 판 (`claw:round-end` 전까지 `doll:won`이 없음)
 * - 보정값: 실패 1판마다 PITY_STEP, 최대 PITY_MAX (5판 실패부터 최대)
 * - 인형이 판이 끝난 뒤에 배출구로 늦게 떨어져도 `doll:won`에서 0으로 되돌린다
 *
 * 저장 형식: { [machineId]: 연속 실패 횟수 }
 * 이벤트: 'pity:changed' { machineId, failures, bonus }
 */
export const PITY_STEP = 0.04;
export const PITY_MAX = 0.2;
/** 보정을 더해도 grip이 이 값을 넘지 않는다 (집기·미끄러짐 확률이 0이나 음수가 되지 않게) */
export const MAX_GRIP = 0.98;
const KEY = 'pity';

/** 연속 실패 횟수 → grip 보정값 */
export const gripBonusFor = (failures) => Math.min(Math.max(failures, 0) * PITY_STEP, PITY_MAX);

/** 등급 grip + 보정값 (MAX_GRIP까지) */
export const applyGripBonus = (grip, bonus) => Math.min(grip + Math.max(bonus, 0), Math.max(grip, MAX_GRIP));

function readState() {
  const raw = load(KEY, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, n]) => Number.isSafeInteger(n) && n > 0));
}

const info = (machineId, failures) => ({ machineId, failures, bonus: gripBonusFor(failures) });

function setFailures(machineId, failures) {
  const state = readState();
  if ((state[machineId] ?? 0) === failures) return true;
  const next = { ...state };
  if (failures > 0) next[machineId] = failures;
  else delete next[machineId];
  if (!save(KEY, next)) return false;
  eventBus.emit('pity:changed', info(machineId, failures));
  return true;
}

// 다른 탭에서 바뀌면 이 탭의 표시도 갱신
onExternalChange(KEY, () => {
  const state = readState();
  for (const { id } of MACHINES) eventBus.emit('pity:changed', info(id, state[id] ?? 0));
});

// 기계별 이번 판에 인형을 얻었는지 (판이 시작되면 false)
const roundWon = {};

export const pity = {
  /** @returns {{ machineId, failures: number, bonus: number }} */
  get(machineId) {
    return info(machineId, readState()[machineId] ?? 0);
  },

  getGripBonus(machineId) {
    return this.get(machineId).bonus;
  },

  /** 판이 시작될 때 (집게를 움직일 수 있게 됐을 때) */
  roundStarted(machineId) {
    roundWon[machineId] = false;
  },

  /** 인형을 얻으면 연속 실패를 0으로 */
  won(machineId) {
    if (!getMachine(machineId)) return false;
    roundWon[machineId] = true;
    return setFailures(machineId, 0);
  },

  /** 판이 끝났을 때: 이번 판에 인형을 얻지 못했으면 실패 1 증가 */
  roundEnded(machineId) {
    if (!getMachine(machineId) || roundWon[machineId] !== false) return false;
    roundWon[machineId] = true; // 같은 판을 두 번 세지 않는다
    return setFailures(machineId, (readState()[machineId] ?? 0) + 1);
  },

  /** 테스트용: 진행 중인 판 기록 초기화 */
  resetRounds() {
    for (const id of Object.keys(roundWon)) delete roundWon[id];
  },
};

// 'ready' = CLAW_STATE.READY (물리 모듈을 불러오지 않으려고 값을 그대로 쓴다)
// 연습 판(#85)은 세지 않는다 (ClawGame이 연습 판의 claw:round-end·doll:won은 내지 않는다)
eventBus.on('claw:state', ({ machineId, state, practice }) => state === 'ready' && !practice && pity.roundStarted(machineId));
eventBus.on('doll:won', ({ machineId }) => machineId && pity.won(machineId));
eventBus.on('claw:round-end', ({ machineId }) => pity.roundEnded(machineId));
