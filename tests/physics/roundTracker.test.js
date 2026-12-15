import { test } from 'node:test';
import assert from 'node:assert/strict';

import { RoundTracker, ROUND_GRACE } from '../../src/physics/roundTracker.js';

/** ready → descending … → idle → round-end 한 판 */
function playRound(t) {
  t.onState('ready');
  const round = t.current;
  t.onState('descending');
  t.onState('grabbing');
  t.onState('releasing');
  t.onState('idle');
  t.onRoundEnd();
  return round;
}

test('판을 시작하지 않았으면 어느 판도 아니다', () => {
  const t = new RoundTracker();
  assert.equal(t.current, null);
  assert.equal(t.attribute(), null);
});

test('코인만 넣고 집게를 내리기 전에는 어느 판도 아니고, 내린 뒤부터 그 판으로 센다', () => {
  const t = new RoundTracker();
  t.onState('ready');
  assert.equal(t.attribute(), null);
  t.onState('descending');
  assert.equal(t.attribute(), t.current);
});

test('판이 끝난 뒤 유예 시간 안에 떨어지면 그 판, 지나면 어느 판도 아니다', () => {
  const t = new RoundTracker();
  const round = playRound(t);
  t.tick(ROUND_GRACE - 0.1);
  assert.equal(t.attribute(), round);
  t.tick(0.2);
  assert.equal(t.attribute(), null); // 대기 중에 채워 넣은 인형이 굴러 들어감
});

test('판이 끝나자마자 다음 판을 시작해도 유예 시간 동안은 직전 판으로 센다', () => {
  const t = new RoundTracker();
  const first = playRound(t);
  t.tick(0.5);
  t.onState('ready');
  const second = t.current;
  assert.notEqual(second, first);
  assert.equal(t.attribute(), first);
  t.onState('descending');
  t.tick(ROUND_GRACE);
  assert.equal(t.attribute(), second);
});

test('판 번호는 세션(기계)이 달라도 겹치지 않는다', () => {
  const a = new RoundTracker();
  const b = new RoundTracker();
  const ra = playRound(a);
  const rb = playRound(b);
  assert.ok(rb > ra);
});

test('round-end가 두 번 와도 판이 바뀌지 않는다', () => {
  const t = new RoundTracker();
  const round = playRound(t);
  t.onRoundEnd();
  assert.equal(t.attribute(), round);
});
