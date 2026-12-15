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

const start = (machineId) => eventBus.emit('claw:state', { machineId, state: 'ready' });
const win = (machineId) => eventBus.emit('doll:won', { machineId, dollId: 'x' });
const end = (machineId) => eventBus.emit('claw:round-end', { machineId });

test('한 판에 하나만 얻으면 보너스가 없다', () => {
  start('bear');
  win('bear');
  end('bear');
  assert.equal(wallet.getGold(), INITIAL_GOLD);
});

test('한 판에 두 개를 얻으면 보너스 골드와 bonus:multi 이벤트', () => {
  const seen = [];
  const off = eventBus.on('bonus:multi', (p) => seen.push(p));
  start('bear');
  win('bear');
  win('bear');
  end('bear');
  off();
  assert.equal(wallet.getGold(), INITIAL_GOLD + DOUBLE_BONUS_GOLD);
  assert.deepEqual(seen, [{ machineId: 'bear', count: 2, bonus: DOUBLE_BONUS_GOLD, ok: true }]);
});

test('세 개면 두 번째·세 번째마다 보너스', () => {
  start('bear');
  win('bear');
  win('bear');
  win('bear');
  assert.equal(wallet.getGold(), INITIAL_GOLD + 2 * DOUBLE_BONUS_GOLD);
  assert.equal(doubleBonus.getCount('bear'), 3);
});

test('판이 끝난 뒤 늦게 떨어진 인형도 같은 판으로 센다', () => {
  start('bear');
  win('bear');
  end('bear');
  win('bear');
  assert.equal(wallet.getGold(), INITIAL_GOLD + DOUBLE_BONUS_GOLD);
});

test('판마다 새로 센다', () => {
  start('bear');
  win('bear');
  end('bear');
  start('bear');
  win('bear');
  end('bear');
  assert.equal(wallet.getGold(), INITIAL_GOLD);
});

test('기계마다 따로 세고, 판을 시작하지 않은 기계는 세지 않는다', () => {
  start('bear');
  win('bear');
  win('chick');
  win('chick');
  assert.equal(wallet.getGold(), INITIAL_GOLD);
  assert.equal(doubleBonus.getCount('chick'), 0);
});
