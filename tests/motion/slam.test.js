import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SlamDetector } from '../../src/motion/slamDetector.js';

/** y 값 목록을 30fps로 넣고 결과 목록을 돌려준다 */
const run = (d, ys, t0 = 0) => ys.map((y, i) => d.update(y, t0 + i / 30));

test('빠르게 내려치면 한 번 인식', () => {
  const out = run(new SlamDetector(), [0.4, 0.4, 0.45, 0.53, 0.62, 0.7, 0.72, 0.72]);
  assert.equal(out.indexOf(true), 3, '0.12 이상 내려간 첫 프레임(0.4 → 0.53)에서 인식');
  assert.equal(out.lastIndexOf(true), 7, '이후 150ms 동안만 true 유지');
});

test('천천히 내리면 인식하지 않음', () => {
  // 1초에 0.3 내려감 (0.3/초 < 0.9/초)
  const ys = Array.from({ length: 31 }, (_, i) => 0.4 + i * 0.01);
  assert.ok(!run(new SlamDetector(), ys).includes(true));
});

test('조금만 내려가면 빨라도 인식하지 않음', () => {
  assert.ok(!run(new SlamDetector(), [0.4, 0.44, 0.48, 0.5, 0.5]).includes(true));
});

test('위로 빠르게 올리면 인식하지 않음', () => {
  assert.ok(!run(new SlamDetector(), [0.7, 0.6, 0.5, 0.4, 0.3]).includes(true));
});

test('인식 뒤 잠깐(150ms) true를 유지했다가 false', () => {
  const d = new SlamDetector();
  run(d, [0.4, 0.5, 0.6]); // t=2/30에 인식
  assert.equal(d.update(0.6, 0.1), true);
  assert.equal(d.update(0.6, 0.25), false);
});

test('쿨다운 동안은 다시 내려쳐도 인식하지 않고, 지나면 다시 인식', () => {
  const d = new SlamDetector();
  const first = run(d, [0.3, 0.4, 0.5]);
  assert.ok(first.includes(true));
  // 0.3초 뒤 다시 내려침 (쿨다운 0.7초 안)
  assert.ok(!run(d, [0.3, 0.4, 0.5, 0.6], 0.4).includes(true));
  const later = run(d, [0.3, 0.4, 0.5, 0.6], 1.2);
  assert.ok(later.includes(true));
});

test('손이 사라지면 기록을 비운다 (다시 나타난 위치와 이어서 계산하지 않음)', () => {
  const d = new SlamDetector();
  d.update(0.2, 0);
  d.update(null, 0.033);
  assert.equal(d.update(0.8, 0.066), false);
});

// ---------------- 인식률 개선 (#136) ----------------

/** 샘플 목록을 30fps로 넣는다. 숫자는 { y }, null은 손 놓침 */
const feed = (d, samples, t0 = 0) => samples.map((s, i) => d.update(s, t0 + i / 30));
const bad = (y) => ({ y, ok: false }); // 자세가 어긋난 프레임

test('빠르게 움직이다 잠깐(100ms 이하) 손을 놓치거나 자세가 흔들려도 인식', () => {
  assert.ok(feed(new SlamDetector(), [0.4, null, 0.47, 0.53, 0.6]).includes(true), '한 프레임 놓침');
  assert.ok(feed(new SlamDetector(), [0.4, 0.44, bad(0.48), bad(0.52), 0.56]).includes(true), '두 프레임 자세 흔들림');
});

test('100ms보다 오래 놓치면 기록을 비운다', () => {
  const d = new SlamDetector();
  d.update(0.3, 0);
  for (let t = 0.033; t < 0.19; t += 0.033) d.update(null, t);
  assert.equal(d.update(0.5, 0.2), false, '0.3 → 0.5는 빠르기·거리는 넘지만 사이가 끊겼다');
});

test('카메라에서 멀어 손이 작게 보이면 그만큼 덜 내려도 인식', () => {
  const ys = [0.4, 0.43, 0.46, 0.48];
  assert.ok(!feed(new SlamDetector(), ys).includes(true), '화면 기준으로는 모자람');
  assert.ok(feed(new SlamDetector(), ys.map((y) => ({ y, scale: 0.06 }))).includes(true), '손 크기 기준으로는 충분');
});

test('손이 작게 보여도 천천히 내리거나 살짝 흔들리는 건 인식하지 않음', () => {
  const slow = Array.from({ length: 31 }, (_, i) => ({ y: 0.4 + i * 0.01, scale: 0.03 }));
  assert.ok(!feed(new SlamDetector(), slow).includes(true), '천천히');
  const jitter = [0.4, 0.42, 0.44, 0.42, 0.44].map((y) => ({ y, scale: 0.03 }));
  assert.ok(!feed(new SlamDetector(), jitter).includes(true), '화면 기준의 절반(0.06)보다 적게 움직임');
});

const hold = (y, n = 12) => Array(n).fill(y);

test('인식되지 않은 이유: 덜 내려감 / 너무 느림', () => {
  const short = new SlamDetector();
  feed(short, [0.4, 0.44, 0.48, 0.5, ...hold(0.5)]);
  assert.equal(short.lastMiss(16 / 30), 'too-short');

  const slow = new SlamDetector();
  feed(slow, [...Array.from({ length: 9 }, (_, i) => 0.4 + i * 0.02), ...hold(0.56)]);
  assert.equal(slow.lastMiss(21 / 30), 'too-slow');
});

test('인식되지 않은 이유: 누르는 도중 자세가 어긋남 / 손을 놓침', () => {
  const flat = new SlamDetector();
  feed(flat, [0.4, 0.45, ...[0.5, 0.55, 0.6, 0.65, 0.7].map(bad)]);
  assert.equal(flat.lastMiss(7 / 30), 'not-flat');

  const lost = new SlamDetector();
  feed(lost, [0.4, 0.45, null, null, null, null, null]);
  assert.equal(lost.lastMiss(7 / 30), 'lost');
});

test('이유는 잠깐(1.5초)만 남고, 인식되면 지워진다', () => {
  const d = new SlamDetector();
  feed(d, [0.4, 0.44, 0.48, 0.5, ...hold(0.5)]);
  assert.equal(d.lastMiss(1), 'too-short');
  assert.equal(d.lastMiss(2.5), null);

  feed(d, [0.4, 0.44, 0.48, 0.5, ...hold(0.5)], 3);
  assert.ok(feed(d, [0.3, 0.4, 0.5], 4).includes(true));
  assert.equal(d.lastMiss(4.1), null);
});

test('조준하며 천천히 움직이는 건 실패한 시도로 보지 않음', () => {
  const d = new SlamDetector();
  feed(d, [...Array.from({ length: 20 }, (_, i) => 0.4 + i * 0.01), ...hold(0.6)]);
  assert.equal(d.lastMiss(32 / 30), null);
});
