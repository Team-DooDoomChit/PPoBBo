import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend, save, load } from '../../src/logic/storage.js';
import { settings, normalizeSettings, SETTINGS_DEFAULTS, SETTINGS_LIMITS } from '../../src/logic/settings.js';

beforeEach(() => {
  useStorageBackend();
  settings.reload();
});

test('처음엔 기본값', () => {
  assert.deepEqual(settings.get(), SETTINGS_DEFAULTS);
});

test('일부만 바꾸면 나머지는 그대로이고 저장된다 (새로고침 뒤에도 유지)', () => {
  const r = settings.update({ controlHand: 'left', headTurn: false });
  assert.equal(r.ok, true);
  assert.deepEqual(settings.get(), { ...SETTINGS_DEFAULTS, controlHand: 'left', headTurn: false });
  settings.reload();
  assert.equal(settings.get().controlHand, 'left');
  assert.equal(load('settings', {}).headTurn, false);
});

test('범위를 벗어난 숫자는 잘라서, 잘못된 값은 기본값으로', () => {
  settings.update({ joystickAngle: 99, deadzone: -5 });
  assert.equal(settings.get().joystickAngle, SETTINGS_LIMITS.joystickAngle.max);
  assert.equal(settings.get().deadzone, SETTINGS_LIMITS.deadzone.min);
  settings.update({ joystickAngle: 20.6 });
  assert.equal(settings.get().joystickAngle, 21);
  settings.update({ controlHand: 'both', cameraPosition: 'top', headTurn: 'yes' });
  assert.equal(settings.get().controlHand, SETTINGS_DEFAULTS.controlHand);
  assert.equal(settings.get().cameraPosition, SETTINGS_DEFAULTS.cameraPosition);
  assert.equal(settings.get().headTurn, SETTINGS_DEFAULTS.headTurn);
});

test('저장값이 깨져 있으면 항목별로 기본값을 쓰고 나머지는 살린다', () => {
  save('settings', { controlHand: 'left', joystickAngle: 'x', cameraVisible: false });
  settings.reload();
  assert.deepEqual(settings.get(), { ...SETTINGS_DEFAULTS, controlHand: 'left', cameraVisible: false });
  assert.deepEqual(normalizeSettings(null), SETTINGS_DEFAULTS);
  assert.deepEqual(normalizeSettings([1]), SETTINGS_DEFAULTS);
});

test('기본값의 숫자는 범위 안에 있다', () => {
  for (const [key, { min, max }] of Object.entries(SETTINGS_LIMITS)) {
    assert.ok(SETTINGS_DEFAULTS[key] >= min && SETTINGS_DEFAULTS[key] <= max, key);
  }
});

test('바꾸면 settings:changed, 되돌리기는 기본값', () => {
  const seen = [];
  const off = eventBus.on('settings:changed', ({ settings: s }) => seen.push(s.cameraPosition));
  settings.update({ cameraPosition: 'right' });
  settings.reset();
  off();
  assert.deepEqual(seen, ['right', 'left']);
  assert.deepEqual(settings.get(), SETTINGS_DEFAULTS);
});

test('get()은 읽기 전용 (밖에서 바꿀 수 없다)', () => {
  assert.throws(() => {
    settings.get().headTurn = false; // ES 모듈은 strict 모드라 얼린 객체에 쓰면 오류
  });
  assert.equal(settings.get().headTurn, true);
});

test('저장에 실패하면 바꾸지 않는다', () => {
  useStorageBackend({
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {},
  });
  settings.reload();
  const r = settings.update({ controlHand: 'left' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'save-failed');
  assert.equal(settings.get().controlHand, 'right');
});

test('소리 설정 (#83): 음소거는 켜기/끄기, 음량은 0~100%로 잘라서 저장', () => {
  assert.equal(SETTINGS_DEFAULTS.soundMuted, false);
  settings.update({ soundMuted: true, bgmVolume: 140, sfxVolume: -3 });
  settings.reload();
  assert.equal(settings.get().soundMuted, true);
  assert.equal(settings.get().bgmVolume, 100);
  assert.equal(settings.get().sfxVolume, 0);
  settings.update({ soundMuted: 'yes' });
  assert.equal(settings.get().soundMuted, SETTINGS_DEFAULTS.soundMuted);
});
