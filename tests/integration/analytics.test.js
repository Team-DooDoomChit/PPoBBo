import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend } from '../../src/logic/storage.js';
import { pity } from '../../src/logic/pity.js';
import { setupAnalytics } from '../../src/integration/analytics.js';

let sent;
let off;
beforeEach(() => {
  useStorageBackend();
  pity.resetRounds();
  sent = [];
  off = setupAnalytics({ track: (name, props) => sent.push([name, props]) });
});
afterEach(() => off());

/** Vercel Analytics는 속성 값으로 문자열·숫자·불리언·null만 받는다 */
const assertAllowedProps = () => {
  for (const [, props] of sent) {
    for (const value of Object.values(props)) assert.ok(value === null || ['string', 'number', 'boolean'].includes(typeof value), `${value}`);
  }
};

test('한 판: 시작(코인 방식) → 내리기 → 집기 → 획득 → 끝', () => {
  eventBus.emit('game:coin', { machineId: 'chick', source: 'motion' });
  eventBus.emit('game:drop', { machineId: 'chick', source: 'keyboard' });
  eventBus.emit('claw:grab', { machineId: 'chick', success: true, dollId: 'cat-black', chance: 0.7 });
  eventBus.emit('doll:won', { machineId: 'chick', dollId: 'cat-black' });
  eventBus.emit('claw:round-end', { machineId: 'chick' });
  assert.deepEqual(sent, [
    ['round_start', { machine: 'chick', coin: 'motion' }],
    ['drop', { machine: 'chick', source: 'keyboard' }],
    ['grab', { machine: 'chick', rarity: 'rare', success: true, pity: 0 }],
    ['doll_won', { machine: 'chick', doll: 'cat-black', rarity: 'rare' }],
    ['round_end', { machine: 'chick', won: true, count: 1 }],
  ]);
  assertAllowedProps();
});

test('아래에 인형이 없던 집기는 rarity none, 못 얻은 판은 won false', () => {
  eventBus.emit('game:coin', { machineId: 'bear', source: 'button' });
  eventBus.emit('claw:grab', { machineId: 'bear', success: false, dollId: null });
  eventBus.emit('claw:round-end', { machineId: 'bear' });
  assert.deepEqual(sent.slice(1), [
    ['grab', { machine: 'bear', rarity: 'none', success: false, pity: 0 }],
    ['round_end', { machine: 'bear', won: false, count: 0 }],
  ]);
});

test('집기 이벤트에 그때의 연속 실패 수(천장)를 담는다', () => {
  for (let i = 0; i < 2; i++) {
    eventBus.emit('claw:state', { machineId: 'bear', state: 'ready' });
    eventBus.emit('claw:round-end', { machineId: 'bear' });
  }
  eventBus.emit('claw:grab', { machineId: 'bear', success: false, dollId: 'cat-hula' });
  assert.deepEqual(sent.at(-1), ['grab', { machine: 'bear', rarity: 'common', success: false, pity: 2 }]);
});

test('시작하지 않은 판의 끝은 보내지 않는다', () => {
  eventBus.emit('claw:round-end', { machineId: 'bear' });
  assert.deepEqual(sent, []);
});

test('카메라 켜짐·오류 사유', () => {
  eventBus.emit('motion:started');
  eventBus.emit('motion:error', { reason: 'permission-denied' });
  assert.deepEqual(sent, [
    ['camera', { status: 'on', reason: 'none' }],
    ['camera', { status: 'error', reason: 'permission-denied' }],
  ]);
  assertAllowedProps();
});

test('전송이 실패해도 게임 이벤트 처리는 계속된다', () => {
  off();
  off = setupAnalytics({
    track: () => {
      throw new Error('blocked');
    },
  });
  assert.doesNotThrow(() => eventBus.emit('game:coin', { machineId: 'bear', source: 'button' }));
});

test('해제하면 더 보내지 않는다', () => {
  off();
  eventBus.emit('game:coin', { machineId: 'bear', source: 'button' });
  assert.deepEqual(sent, []);
  off = () => {};
});
