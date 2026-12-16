import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PRACTICE_STEPS, TILT_DIRECTIONS, createPracticeTracker, tiltDirection } from '../../src/motion/practiceSteps.js';
import { HEAD_STEP } from '../../src/integration/MotionBinding.js';

const DT = 1 / 30;
const hand = (extra = {}) => ({ detected: true, grip: false, stick: { x: 0, y: 0 }, ok: 0, push: 'ready', headYaw: 0, ...extra });

/** frames 프레임 동안 같은 신호를 넣고, 끝난 단계 id들을 돌려준다 */
function feed(tracker, signals, frames = 1) {
  const done = [];
  for (let i = 0; i < frames; i++) {
    const id = tracker.update(signals, DT);
    if (id) done.push(id);
  }
  return done;
}

test('단계 순서: 쥐기 → 기울이기 → 펴기 → 누르기 → OK → 고개 돌리기', () => {
  assert.deepEqual(PRACTICE_STEPS.map((s) => s.id), ['grip', 'tilt', 'release', 'push', 'ok', 'head']);
  assert.ok(PRACTICE_STEPS.every((s) => s.title && s.hint && s.icon));
});

test('기울인 방향: 큰 축을 따르고, 문턱보다 작으면 없음', () => {
  assert.equal(tiltDirection({ x: 0.1, y: 0.2 }), null);
  assert.equal(tiltDirection({ x: -0.8, y: 0.3 }), 'left');
  assert.equal(tiltDirection({ x: 0.6, y: 0 }), 'right');
  assert.equal(tiltDirection({ x: 0.2, y: 0.7 }), 'front');
  assert.equal(tiltDirection({ x: 0, y: -0.9 }), 'back');
});

test('고개 문턱은 시점이 넘어가는 각도와 같다', () => {
  const tracker = createPracticeTracker({ headTrigger: HEAD_STEP.trigger });
  for (let i = 0; i < 5; i++) tracker.skip();
  assert.equal(tracker.current.id, 'head');
  assert.deepEqual(feed(tracker, hand({ headYaw: HEAD_STEP.trigger - 0.01 })), []);
  assert.deepEqual(feed(tracker, hand({ headYaw: -HEAD_STEP.trigger })), ['head']);
});

test('처음부터 끝까지 동작으로 통과한다', () => {
  const tracker = createPracticeTracker();
  // ① 잠깐 쥔 것은 무시, 0.3초 이상 쥐어야 통과
  assert.deepEqual(feed(tracker, hand({ grip: true }), 3), []);
  assert.deepEqual(feed(tracker, hand(), 1), []);
  assert.deepEqual(feed(tracker, hand({ grip: true }), 12), ['grip']);
  // ② 쥔 채로 네 방향. 펴고 기울인 건 세지 않는다
  feed(tracker, hand({ stick: { x: -1, y: 0 } }), 2);
  assert.deepEqual(tracker.tilted, []);
  feed(tracker, hand({ grip: true, stick: { x: 0, y: 0.8 } }));
  feed(tracker, hand({ grip: true, stick: { x: 0, y: -0.8 } }));
  feed(tracker, hand({ grip: true, stick: { x: -0.8, y: 0 } }));
  assert.deepEqual(tracker.tilted, ['front', 'back', 'left']);
  assert.deepEqual(feed(tracker, hand({ grip: true, stick: { x: 0.8, y: 0 } })), ['tilt']);
  // ③ 쥔 채로 넘어왔으니 펴는 순간 통과
  assert.deepEqual(feed(tracker, hand({ grip: true }), 3), []);
  assert.deepEqual(feed(tracker, hand()), ['release']);
  // ④ 누르기 인식 순간
  assert.deepEqual(feed(tracker, hand({ push: 'cooldown' })), []);
  assert.deepEqual(feed(tracker, hand({ push: 'fired' })), ['push']);
  // ⑤ OK 진행도가 다 차야
  assert.deepEqual(feed(tracker, hand({ ok: 0.7 })), []);
  assert.deepEqual(feed(tracker, hand({ ok: 1 })), ['ok']);
  // ⑥ 고개 돌리기
  assert.deepEqual(feed(tracker, hand({ headYaw: 0.4 })), ['head']);
  assert.equal(tracker.finished, true);
  assert.equal(tracker.current, null);
  assert.deepEqual(tracker.results, PRACTICE_STEPS.map(() => 'done'));
});

test('앞 단계에서 하던 동작이 다음 단계를 저절로 통과시키지 않는다', () => {
  const tracker = createPracticeTracker();
  for (let i = 0; i < 3; i++) tracker.skip();
  assert.equal(tracker.current.id, 'push');
  // 누르기 단계에서 OK를 유지한 채 OK 단계로 넘어가면, OK를 한 번 풀었다가 다시 해야 통과
  feed(tracker, hand({ ok: 1 }), 3);
  tracker.skip();
  assert.equal(tracker.current.id, 'ok');
  assert.deepEqual(feed(tracker, hand({ ok: 1 }), 5), []);
  feed(tracker, hand({ ok: 0.2 }));
  assert.deepEqual(feed(tracker, hand({ ok: 1 }), 3), ['ok'], '다시 한 순간 한 번만');

  // 고개를 돌린 채로 고개 단계에 들어오면, 정면을 거쳐 다시 돌려야 통과
  assert.equal(tracker.current.id, 'head');
  const t2 = createPracticeTracker();
  for (let i = 0; i < 4; i++) t2.skip();
  feed(t2, hand({ headYaw: 0.5 }));
  t2.skip();
  assert.deepEqual(feed(t2, hand({ headYaw: 0.5 }), 3), []);
  feed(t2, hand());
  assert.deepEqual(feed(t2, hand({ headYaw: 0.5 })), ['head']);
});

test('펴기 단계: 손이 화면 밖으로 나가서 놓친 것은 편 것이 아니다', () => {
  const tracker = createPracticeTracker();
  tracker.skip();
  tracker.skip();
  assert.equal(tracker.current.id, 'release');
  feed(tracker, hand({ grip: true }));
  assert.deepEqual(feed(tracker, { detected: false }), []);
  feed(tracker, hand({ grip: true }));
  assert.deepEqual(feed(tracker, hand()), ['release']);
});

test('건너뛰기·다시 하기', () => {
  const tracker = createPracticeTracker();
  assert.equal(tracker.skip(), 'grip');
  feed(tracker, hand({ grip: true, stick: { x: 1, y: 0 } }));
  assert.deepEqual(tracker.tilted, ['right']);
  assert.equal(tracker.skip(), 'tilt');
  assert.deepEqual(tracker.tilted, [], '다음 단계로 가면 방향 기록을 비운다');
  for (let i = 0; i < 4; i++) tracker.skip();
  assert.equal(tracker.finished, true);
  assert.equal(tracker.skip(), null);
  assert.deepEqual(tracker.results, PRACTICE_STEPS.map(() => 'skipped'));
  tracker.restart();
  assert.equal(tracker.index, 0);
  assert.deepEqual(tracker.results, PRACTICE_STEPS.map(() => 'pending'));
  assert.equal(TILT_DIRECTIONS.length, 4);
});
