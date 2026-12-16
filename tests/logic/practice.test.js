import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { useStorageBackend, save } from '../../src/logic/storage.js';
import { setClock } from '../../src/logic/clock.js';
import { practiceProgress } from '../../src/logic/practice.js';

beforeEach(() => {
  useStorageBackend();
  setClock(() => 5_000);
});

test('처음에는 연습을 권하고, 한 번 물어보면 다시 묻지 않는다', () => {
  assert.deepEqual(practiceProgress.get(), { offered: false, completed: false, completedAt: null });
  assert.equal(practiceProgress.shouldOffer(), true);
  assert.equal(practiceProgress.markOffered(), true);
  assert.equal(practiceProgress.shouldOffer(), false);
  assert.equal(practiceProgress.get().completed, false);
});

test('연습을 마치면 완료 시각과 함께 저장한다', () => {
  practiceProgress.markCompleted();
  assert.deepEqual(practiceProgress.get(), { offered: true, completed: true, completedAt: 5_000 });
  assert.equal(practiceProgress.shouldOffer(), false);
});

test('깨진 기록은 처음 상태로 본다', () => {
  save('practice', 'oops');
  assert.equal(practiceProgress.shouldOffer(), true);
  save('practice', { offered: 'yes', completed: 1, completedAt: 'x' });
  assert.deepEqual(practiceProgress.get(), { offered: false, completed: false, completedAt: null });
});
