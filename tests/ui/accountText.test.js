import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInFailText, syncStatusText, summaryLines, savedAtText, guestMovedText, signOutText, gateView, isSettledStatus } from '../../src/ui/accountText.js';

test('로그인 실패 문구: 창을 닫은 경우는 조용히, 나머지는 이유별 안내', () => {
  assert.equal(signInFailText('cancelled').text, null);
  for (const reason of ['network', 'unauthorized-domain', 'too-many-requests', 'unavailable', 'disabled', 'unknown', 'weird']) {
    const { text, type } = signInFailText(reason);
    assert.ok(text, reason);
    assert.equal(type, 'warn');
  }
  assert.notEqual(signInFailText('network').text, signInFailText('unknown').text);
});

test('동기화 상태 문구: 모든 상태에 이름이 있고 모르는 값은 게스트로', () => {
  for (const status of ['off', 'syncing', 'saved', 'offline', 'error', 'needs-merge']) {
    assert.ok(syncStatusText(status).label, status);
  }
  assert.equal(syncStatusText('saved').label, '저장됨');
  assert.equal(syncStatusText('nope'), syncStatusText('off'));
});

test('기록 요약·저장 시각·옮김 안내', () => {
  assert.deepEqual(summaryLines({ gold: 12345, dolls: 3, streak: 2 }), ['🪙 12,345 골드', '🧸 인형 3종', '📅 연속 출석 2일']);
  assert.equal(savedAtText(null), null);
  assert.equal(savedAtText(0), null);
  assert.ok(savedAtText(Date.UTC(2026, 11, 18)));
  assert.match(guestMovedText({ gold: 1000, dolls: 4 }), /1,000.*4종/);
});

test('로그아웃 안내: 못 올린 기록이 있으면 보관했다고 알린다', () => {
  assert.match(signOutText({ unsynced: true }).text, /보관/);
  assert.equal(signOutText({ unsynced: true }).type, 'warn');
  assert.match(signOutText({ unsynced: false }).text, /로그아웃/);
});

test('로그인 화면: 로그인 기능이 꺼져 있으면 게스트로 플레이 (화면 없음)', () => {
  assert.equal(gateView({ enabled: false, authReady: false, user: null, status: 'off', settled: false }), 'hidden');
});

test('로그인 화면: 확인 중 → 로그인 → 기록 받는 중 → 게임', () => {
  const base = { enabled: true, authReady: true, user: null, status: 'off', settled: false };
  const user = { uid: 'a', name: '뽀' };
  assert.equal(gateView({ ...base, authReady: false }), 'checking');
  assert.equal(gateView(base), 'login');
  assert.equal(gateView({ ...base, user, status: 'syncing' }), 'loading');
  assert.equal(gateView({ ...base, user, status: 'saved', settled: true }), 'hidden');
  // 플레이 중 저장(syncing)은 화면을 다시 덮지 않는다
  assert.equal(gateView({ ...base, user, status: 'syncing', settled: true }), 'hidden');
});

test('로그인 화면: 이 기기·계정 기록이 둘 다 있으면 고르기 전까지 덮는다', () => {
  const s = { enabled: true, authReady: true, user: { uid: 'a' }, status: 'needs-merge' };
  assert.equal(gateView({ ...s, settled: false }), 'merge');
  assert.equal(gateView({ ...s, settled: true }), 'merge');
});

test('첫 기록 받기가 끝난 것으로 보는 상태: 저장됨·오프라인·실패', () => {
  assert.equal(isSettledStatus('saved'), true);
  assert.equal(isSettledStatus('offline'), true);
  assert.equal(isSettledStatus('error'), true);
  assert.equal(isSettledStatus('syncing'), false);
  assert.equal(isSettledStatus('off'), false);
  assert.equal(isSettledStatus('needs-merge'), false);
});
