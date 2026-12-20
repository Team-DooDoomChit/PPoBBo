import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prizeBadge, confettiPieces, fxOf, PRIZE_FX } from '../../src/ui/prizeText.js';

test('획득 도장: 처음 얻으면 NEW, 이미 있으면 ×N', () => {
  assert.deepEqual(prizeBadge({ count: 1 }), { kind: 'new', text: 'NEW! 도감 등록' });
  assert.deepEqual(prizeBadge({ count: 3 }), { kind: 'dup', text: '×3' });
});

test('획득 도장: 저장에 실패했거나 개수를 모르면 보여 주지 않는다', () => {
  assert.equal(prizeBadge({ count: 1, saveFailed: true }), null);
  assert.equal(prizeBadge({}), null);
  assert.equal(prizeBadge({ count: 0 }), null);
  assert.equal(prizeBadge({ count: 1.5 }), null);
});

test('등급이 높을수록 연출이 크다', () => {
  assert.ok(PRIZE_FX.common.confetti < PRIZE_FX.rare.confetti && PRIZE_FX.rare.confetti < PRIZE_FX.epic.confetti);
  assert.equal(PRIZE_FX.common.rays, false);
  assert.equal(PRIZE_FX.epic.rays, true);
  assert.ok(PRIZE_FX.epic.sparkles > PRIZE_FX.rare.sparkles);
  assert.equal(fxOf('unknown'), PRIZE_FX.common);
});

test('색종이는 등급별 개수만큼 위쪽으로 퍼진다', () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const rarity of ['common', 'rare', 'epic']) {
    const pieces = confettiPieces(rarity, rand);
    assert.equal(pieces.length, PRIZE_FX[rarity].confetti);
    for (const p of pieces) {
      assert.ok(p.dy < 0, '위로 퍼진다');
      assert.ok(Math.hypot(p.dx, p.dy) <= 262);
      assert.ok(p.delay >= 0 && p.delay <= 0.15);
      assert.match(p.color, /^#[0-9a-f]{6}$/);
    }
    // 왼쪽과 오른쪽에 고르게
    assert.ok(pieces.some((p) => p.dx < 0) && pieces.some((p) => p.dx > 0));
  }
});
