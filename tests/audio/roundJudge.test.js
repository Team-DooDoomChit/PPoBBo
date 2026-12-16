import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createRoundJudge } from '../../src/audio/roundJudge.js';

/** setTimeout 대신 손으로 돌리는 타이머 */
function setup() {
  const fails = [];
  const pending = [];
  const judge = createRoundJudge({ onFail: (e) => fails.push(e), schedule: (fn) => pending.push(fn) });
  const flush = () => pending.splice(0).forEach((fn) => fn());
  return { judge, fails, flush };
}

test('인형을 못 얻고 판이 끝나면 실패 소리', () => {
  const { judge, fails, flush } = setup();
  judge.ended('m1', 1);
  flush();
  assert.deepEqual(fails, [{ machineId: 'm1', round: 1 }]);
});

test('판 중에 얻었으면 실패 아님', () => {
  const { judge, fails, flush } = setup();
  judge.won(2);
  judge.ended('m1', 2);
  flush();
  assert.deepEqual(fails, []);
});

test('판이 끝난 직후(기다리는 동안) 늦게 떨어진 인형도 성공으로 센다', () => {
  const { judge, fails, flush } = setup();
  judge.ended('m1', 3);
  judge.won(3);
  flush();
  assert.deepEqual(fails, []);
});

test('다른 판의 인형이나 판 번호가 없는 인형은 세지 않는다', () => {
  const { judge, fails, flush } = setup();
  judge.won(9);
  judge.won(null);
  judge.ended('m1', 4);
  judge.ended('m1', null);
  flush();
  assert.deepEqual(fails, [{ machineId: 'm1', round: 4 }]);
});
