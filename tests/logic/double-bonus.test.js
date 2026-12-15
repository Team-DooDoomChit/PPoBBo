import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend } from '../../src/logic/storage.js';
import { wallet, INITIAL_GOLD } from '../../src/logic/wallet.js';
import { doubleBonus, DOUBLE_BONUS_GOLD } from '../../src/logic/doubleBonus.js';

beforeEach(() => {
  useStorageBackend();
  wallet.reload();
  doubleBonus.reset();
});

// doll:won의 round = 그 인형이 나온 판 번호 (ClawGame이 붙인다, null = 어느 판도 아님)
const win = (machineId, round) => eventBus.emit('doll:won', { machineId, dollId: 'x', round });

test('한 판에 하나만 얻으면 보너스가 없다', () => {
  win('bear', 1);
  assert.equal(wallet.getGold(), INITIAL_GOLD);
});

test('한 판에 두 개를 얻으면 보너스 골드와 bonus:multi 이벤트', () => {
  const seen = [];
  const off = eventBus.on('bonus:multi', (p) => seen.push(p));
  win('bear', 1);
  win('bear', 1);
  off();
  assert.equal(wallet.getGold(), INITIAL_GOLD + DOUBLE_BONUS_GOLD);
  assert.deepEqual(seen, [{ machineId: 'bear', count: 2, bonus: DOUBLE_BONUS_GOLD, ok: true }]);
});

test('세 개면 두 번째·세 번째마다 보너스', () => {
  win('bear', 1);
  win('bear', 1);
  win('bear', 1);
  assert.equal(wallet.getGold(), INITIAL_GOLD + 2 * DOUBLE_BONUS_GOLD);
  assert.equal(doubleBonus.getCount('bear', 1), 3);
});

test('판마다 새로 센다', () => {
  win('bear', 1);
  win('bear', 2);
  assert.equal(wallet.getGold(), INITIAL_GOLD);
  assert.equal(doubleBonus.getCount('bear', 2), 1);
});

test('어느 판의 결과도 아닌 인형(대기 중에 굴러 들어감)은 세지 않는다', () => {
  win('bear', 1);
  win('bear', null);
  win('bear', undefined);
  assert.equal(wallet.getGold(), INITIAL_GOLD);
  assert.equal(doubleBonus.getCount('bear', 1), 1);
});

test('다음 판이 시작된 뒤 늦게 떨어진 인형도 직전 판으로 센다', () => {
  // 1판에서 2개: 1개는 판 중에, 1개는 바로 2판을 시작한 뒤에 떨어짐 (둘 다 round 1)
  win('bear', 1);
  win('bear', 1);
  // 2판에서는 1개만 얻음
  win('bear', 2);
  assert.equal(wallet.getGold(), INITIAL_GOLD + DOUBLE_BONUS_GOLD);
  assert.equal(doubleBonus.getCount('bear', 2), 1);
});

test('이미 지나간 판 번호는 세지 않는다', () => {
  win('bear', 2);
  win('bear', 1);
  assert.equal(wallet.getGold(), INITIAL_GOLD);
});

test('기계마다 따로 센다', () => {
  win('bear', 1);
  win('chick', 2);
  win('chick', 3);
  assert.equal(wallet.getGold(), INITIAL_GOLD);
});
