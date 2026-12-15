import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend, save } from '../../src/logic/storage.js';
import { pity, gripBonusFor, applyGripBonus, PITY_STEP, PITY_MAX, MAX_GRIP } from '../../src/logic/pity.js';
import { RARITY } from '../../src/data/dolls.js';

beforeEach(() => {
  useStorageBackend();
  pity.resetRounds();
});

/** 한 판: 시작 → (won이면 인형 획득) → 끝 */
function playRound(machineId, won = false) {
  eventBus.emit('claw:state', { machineId, state: 'ready' });
  if (won) eventBus.emit('doll:won', { machineId, dollId: 'x' });
  eventBus.emit('claw:round-end', { machineId });
}

test('보정 곡선: 실패 1판마다 PITY_STEP씩, PITY_MAX에서 멈춘다', () => {
  assert.equal(gripBonusFor(0), 0);
  assert.equal(gripBonusFor(1), PITY_STEP);
  assert.equal(gripBonusFor(3), 3 * PITY_STEP);
  assert.equal(gripBonusFor(100), PITY_MAX);
  assert.equal(gripBonusFor(-2), 0);
  // 실패가 늘수록 줄어들지 않는다
  for (let n = 0; n < 20; n++) assert.ok(gripBonusFor(n + 1) >= gripBonusFor(n));
});

test('보정을 더한 grip은 MAX_GRIP을 넘지 않고, 원래 grip보다 작아지지 않는다', () => {
  for (const { grip } of Object.values(RARITY)) {
    assert.equal(applyGripBonus(grip, 0), grip);
    assert.ok(applyGripBonus(grip, PITY_MAX) > grip);
    assert.ok(applyGripBonus(grip, PITY_MAX) <= MAX_GRIP);
  }
  assert.equal(applyGripBonus(0.5, PITY_MAX), 0.5 + PITY_MAX);
  assert.equal(applyGripBonus(0.9, PITY_MAX), MAX_GRIP);
  assert.equal(applyGripBonus(0.9, -1), 0.9);
});

test('처음엔 보정이 없다', () => {
  assert.deepEqual(pity.get('bear'), { machineId: 'bear', failures: 0, bonus: 0 });
});

test('인형을 못 얻고 끝난 판마다 실패가 쌓이고 집게 힘이 올라간다', () => {
  playRound('bear');
  playRound('bear');
  assert.equal(pity.get('bear').failures, 2);
  assert.equal(pity.getGripBonus('bear'), 2 * PITY_STEP);
});

test('인형을 얻으면 0으로 돌아간다', () => {
  playRound('bear');
  playRound('bear');
  playRound('bear', true);
  assert.deepEqual(pity.get('bear'), { machineId: 'bear', failures: 0, bonus: 0 });
});

test('판이 끝난 뒤에 인형이 늦게 떨어져도 0으로 돌아간다', () => {
  playRound('bear');
  playRound('bear');
  eventBus.emit('doll:won', { machineId: 'bear', dollId: 'x' });
  assert.equal(pity.get('bear').failures, 0);
});

test('기계마다 따로 센다', () => {
  playRound('bear');
  playRound('bear');
  playRound('chick');
  playRound('chick', true);
  assert.equal(pity.get('bear').failures, 2);
  assert.equal(pity.get('chick').failures, 0);
  assert.equal(pity.get('bunny').failures, 0);
});

test('판을 시작하지 않았거나 같은 판의 끝이 두 번 와도 한 번만 센다', () => {
  eventBus.emit('claw:round-end', { machineId: 'bear' });
  assert.equal(pity.get('bear').failures, 0);
  playRound('bear');
  eventBus.emit('claw:round-end', { machineId: 'bear' });
  assert.equal(pity.get('bear').failures, 1);
});

test('바뀔 때 pity:changed 이벤트를 보낸다', () => {
  const seen = [];
  const off = eventBus.on('pity:changed', (p) => seen.push(p));
  playRound('bear');
  playRound('bear', true);
  playRound('bear', true); // 이미 0이면 다시 보내지 않는다
  off();
  assert.deepEqual(seen, [
    { machineId: 'bear', failures: 1, bonus: PITY_STEP },
    { machineId: 'bear', failures: 0, bonus: 0 },
  ]);
});

test('새로고침 뒤에도 유지되고, 깨진 값은 무시한다', () => {
  save('pity', { bear: 3, bunny: -1, chick: 'x' });
  assert.equal(pity.get('bear').failures, 3);
  assert.equal(pity.get('bunny').failures, 0);
  assert.equal(pity.get('chick').failures, 0);
  save('pity', [1, 2]);
  assert.equal(pity.get('bear').failures, 0);
});

test('없는 기계는 세지 않는다', () => {
  playRound('dragon');
  assert.equal(pity.get('dragon').failures, 0);
});
