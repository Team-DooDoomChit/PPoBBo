import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BoolDebouncer } from '../../src/motion/filters.js';
import { SlamDetector, SLAM_DEFAULTS } from '../../src/motion/slamDetector.js';
import { HandTracker, HAND_DEFAULTS } from '../../src/motion/HandTracker.js';
import { MotionBridge } from '../../src/motion/MotionBridge.js';
import { motionMeter, EMPTY_METER } from '../../src/motion/motionMeter.js';

const fakeInput = () => ({ update() {}, reset() {} });
const hand = (over = {}) => ({ detected: true, isFist: false, isOk: false, isPush: false, tilt: { x: 0, y: 0 }, ...over });

test('BoolDebouncer.progress: 켜지려는 동안 0 → 1로 차오른다', () => {
  const d = new BoolDebouncer({ onMs: 250, offMs: 120 });
  assert.equal(d.progress(0), 0);
  d.update(true, 0);
  assert.equal(d.progress(0), 0);
  assert.ok(Math.abs(d.progress(0.125) - 0.5) < 1e-9);
  d.update(true, 0.25);
  assert.equal(d.value, true);
  assert.equal(d.progress(0.3), 1);
  d.update(false, 0.3); // 꺼지려는 중에도 아직 켜져 있으면 1
  assert.equal(d.progress(0.3), 1);
});

test('BoolDebouncer.progress: 중간에 놓으면 0으로 돌아간다', () => {
  const d = new BoolDebouncer({ onMs: 250 });
  d.update(true, 0);
  d.update(false, 0.1);
  assert.equal(d.progress(0.1), 0);
});

test('SlamDetector.cooldown: 인식 직후 1에서 쿨다운이 끝나면 0', () => {
  const s = new SlamDetector();
  assert.equal(s.cooldown(0), 0);
  s.update(0.3, 0);
  assert.equal(s.update(0.5, 0.1), true); // 0.1초에 0.2 내려감 → 인식
  assert.equal(s.cooldown(0.1), 1);
  const half = 0.1 + SLAM_DEFAULTS.cooldownMs / 2000;
  assert.ok(Math.abs(s.cooldown(half) - 0.5) < 1e-9);
  assert.equal(s.cooldown(0.1 + SLAM_DEFAULTS.cooldownMs / 1000), 0);
});

test('HandTracker.meter: 처음엔 OK 진행도·누르기 쿨다운 모두 0', () => {
  const tracker = new HandTracker();
  assert.deepEqual(tracker.meter(0), { okProgress: 0, pushCooldown: 0, pushMiss: null });
  assert.equal(HAND_DEFAULTS.okOnMs, 250); // 게이지 링이 이 시간 동안 찬다
});

test('MotionBridge.stick: 마지막으로 보낸 조이스틱 값, 놓으면 0', () => {
  const b = new MotionBridge(fakeInput());
  assert.deepEqual(b.stick, { x: 0, y: 0 });
  b.push({ hand: hand({ isFist: true }), role: 'right' });
  b.push({ hand: hand({ isFist: true, tilt: { x: 0.45, y: 0 } }), role: 'right' });
  assert.equal(b.stick.x, 1);
  b.release();
  assert.deepEqual(b.stick, { x: 0, y: 0 });
});

test('motionMeter: 손이 안 보이면 모두 꺼짐', () => {
  const m = motionMeter({ hand: null, role: 'right', gripping: true, stick: { x: 1, y: 1 }, meter: { okProgress: 0.5, pushCooldown: 0 } });
  assert.deepEqual(m, { detected: false, role: null, grip: false, stick: { x: 0, y: 0 }, ok: 0, push: 'ready', pushCooldown: 0, pushMiss: null });
  assert.deepEqual(EMPTY_METER, m);
});

test('motionMeter: 쥐고 있을 때만 조이스틱 점이 움직이고, -1 ~ 1로 자른다', () => {
  const open = motionMeter({ hand: hand(), role: 'left', gripping: false, stick: { x: 0.5, y: 0 } });
  assert.equal(open.role, 'left');
  assert.equal(open.grip, false);
  assert.deepEqual(open.stick, { x: 0, y: 0 });
  const held = motionMeter({ hand: hand({ isFist: true }), role: 'right', gripping: true, stick: { x: 2, y: -0.5 } });
  assert.equal(held.grip, true);
  assert.deepEqual(held.stick, { x: 1, y: -0.5 });
});

test('motionMeter: OK 진행도, 인식되면 1', () => {
  assert.equal(motionMeter({ hand: hand(), role: 'right', gripping: false, stick: { x: 0, y: 0 }, meter: { okProgress: 0.4, pushCooldown: 0 } }).ok, 0.4);
  assert.equal(motionMeter({ hand: hand({ isOk: true }), role: 'right', gripping: false, stick: { x: 0, y: 0 }, meter: { okProgress: 0, pushCooldown: 0 } }).ok, 1);
});

test('motionMeter: 누르기 인식 순간 fired, 쿨다운 동안 cooldown, 끝나면 ready', () => {
  const base = { role: 'right', gripping: false, stick: { x: 0, y: 0 } };
  assert.equal(motionMeter({ ...base, hand: hand({ isPush: true }), meter: { okProgress: 0, pushCooldown: 1 } }).push, 'fired');
  const cool = motionMeter({ ...base, hand: hand(), meter: { okProgress: 0, pushCooldown: 0.4 } });
  assert.equal(cool.push, 'cooldown');
  assert.equal(cool.pushCooldown, 0.4);
  assert.equal(motionMeter({ ...base, hand: hand(), meter: { okProgress: 0, pushCooldown: 0 } }).push, 'ready');
});

test('motionMeter: 누르기가 인식되지 않은 이유는 손이 보이고 준비 상태일 때만 (#136)', () => {
  const base = { role: 'right', gripping: false, stick: { x: 0, y: 0 } };
  const miss = (h, meter) => motionMeter({ ...base, hand: h, meter: { okProgress: 0, pushCooldown: 0, ...meter } }).pushMiss;
  assert.equal(miss(hand(), { pushMiss: 'too-slow' }), 'too-slow');
  assert.equal(miss(null, { pushMiss: 'too-slow' }), null, '손이 안 보임');
  assert.equal(miss(hand({ isPush: true }), { pushMiss: 'too-slow' }), null, '방금 인식');
  assert.equal(miss(hand(), { pushMiss: 'unknown' }), null, '모르는 값');
  assert.equal(miss(hand(), {}), null);
});
