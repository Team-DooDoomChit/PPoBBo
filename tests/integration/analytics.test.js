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

/**
 * Vercel Analytics 제한: 속성 값은 문자열·숫자·불리언·null, 이름·키·값은 255자까지,
 * 속성 개수는 Pro 요금제에서 이벤트당 2개
 */
const assertAllowedProps = () => {
  for (const [name, props] of sent) {
    assert.ok(name.length <= 255, name);
    assert.ok(Object.keys(props).length <= 2, `${name}: ${Object.keys(props)}`);
    for (const [key, value] of Object.entries(props)) {
      assert.ok(key.length <= 255, key);
      assert.ok(value === null || ['string', 'number', 'boolean'].includes(typeof value), `${name}.${key}: ${value}`);
      assert.ok(String(value).length <= 255, `${name}.${key}`);
    }
  }
};

// ClawGame이 보내는 것처럼 판 번호(round)를 붙인다
const ready = (machineId, round) => eventBus.emit('claw:state', { machineId, state: 'ready', round });
const won = (machineId, dollId, round) => eventBus.emit('doll:won', { machineId, dollId, round });
const end = (machineId, round) => eventBus.emit('claw:round-end', { machineId, round });

test('한 판: 시작(코인 방식) → 내리기 → 집기 → 획득 → 끝', () => {
  eventBus.emit('game:coin', { machineId: 'bunny', source: 'motion' });
  ready('bunny', 1);
  eventBus.emit('game:drop', { machineId: 'bunny', source: 'keyboard' });
  eventBus.emit('claw:grab', { machineId: 'bunny', success: true, dollId: 'cat-scarf', chance: 0.7, round: 1 });
  won('bunny', 'cat-scarf', 1);
  end('bunny', 1);
  assert.deepEqual(sent, [
    ['round_start', { machine: 'bunny', coin: 'motion' }],
    ['drop', { machine: 'bunny', source: 'keyboard' }],
    ['grab', { target: 'bunny:common', result: 'hit:p0' }],
    ['doll_won', { machine: 'bunny', doll: 'cat-scarf' }],
    ['round_end', { machine: 'bunny', count: 1 }],
  ]);
  assertAllowedProps();
});

test('아래에 인형이 없던 집기는 등급 none, 못 얻은 판은 count 0', () => {
  ready('bear', 1);
  eventBus.emit('claw:grab', { machineId: 'bear', success: false, dollId: null });
  end('bear', 1);
  assert.deepEqual(sent, [
    ['grab', { target: 'bear:none', result: 'miss:p0' }],
    ['round_end', { machine: 'bear', count: 0 }],
  ]);
});

test('집기 이벤트에 그때의 연속 실패 수(천장)를 담고, 5판 이상은 p5', () => {
  for (let round = 1; round <= 2; round++) {
    ready('bear', round);
    end('bear', round);
  }
  eventBus.emit('claw:grab', { machineId: 'bear', success: false, dollId: 'cat-hula' });
  assert.deepEqual(sent.at(-1), ['grab', { target: 'bear:common', result: 'miss:p2' }]);
  for (let round = 3; round <= 8; round++) {
    ready('bear', round);
    end('bear', round);
  }
  eventBus.emit('claw:grab', { machineId: 'bear', success: true, dollId: 'cat-hula' });
  assert.deepEqual(sent.at(-1), ['grab', { target: 'bear:common', result: 'hit:p5' }]);
  assertAllowedProps();
});

test('늦게 떨어진 직전 판 인형은 다음 판 round_end에 세지 않는다', () => {
  ready('bear', 1);
  end('bear', 1);
  ready('bear', 2); // 판이 끝나자마자 코인
  won('bear', 'cat-hula', 1); // 1판에 밀어 둔 인형이 늦게 떨어짐
  end('bear', 2);
  assert.deepEqual(sent, [
    ['round_end', { machine: 'bear', count: 0 }],
    ['doll_won', { machine: 'bear', doll: 'cat-hula' }],
    ['round_end', { machine: 'bear', count: 0 }],
  ]);
});

test('어느 판의 결과도 아닌 인형(대기 중에 굴러 들어감)은 round_end에 세지 않는다', () => {
  ready('bear', 1);
  won('bear', 'cat-hula', null);
  end('bear', 1);
  assert.deepEqual(sent.at(-1), ['round_end', { machine: 'bear', count: 0 }]);
});

test('시작하지 않은 판의 끝은 보내지 않는다', () => {
  end('bear', 1);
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
