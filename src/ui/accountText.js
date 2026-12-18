import { formatGold } from './dom.js';

/**
 * 로그인·동기화 안내 문구 (#37). DOM을 쓰지 않아 테스트에서 바로 확인한다.
 */

/** signInWithGoogle() 실패 reason → { text, type }. 창을 닫은 경우는 조용히 넘어간다 (text: null) */
export function signInFailText(reason) {
  switch (reason) {
    case 'cancelled':
      return { text: null, type: 'info' };
    case 'network':
      return { text: '인터넷 연결을 확인한 뒤 다시 로그인해 주세요', type: 'warn' };
    case 'unauthorized-domain':
      return { text: '이 주소에서는 아직 로그인할 수 없어요 (허용 도메인 설정 필요)', type: 'warn' };
    case 'too-many-requests':
      return { text: '로그인 시도가 많아요. 잠시 후 다시 해 주세요', type: 'warn' };
    case 'unavailable':
    case 'disabled':
      return { text: '로그인 기능을 불러오지 못했어요. 잠시 후 다시 시도하거나 새로고침해 주세요', type: 'warn' };
    default:
      return { text: '로그인하지 못했어요. 다시 시도해 주세요', type: 'warn' };
  }
}

const SYNC = {
  off: { icon: '', label: '게스트', hint: '이 기기에만 저장돼요' },
  syncing: { icon: '⏳', label: '저장 중', hint: '계정에 기록을 올리는 중이에요' },
  saved: { icon: '☁️', label: '저장됨', hint: '계정에 안전하게 저장됐어요' },
  offline: { icon: '📴', label: '오프라인', hint: '이 기기에 저장해 두고, 연결되면 계정에 올려요' },
  error: { icon: '⚠️', label: '다시 시도 중', hint: '저장에 실패해 곧 다시 올려요. 기록은 이 기기에 남아 있어요' },
  'needs-merge': { icon: '❗', label: '기록 선택 필요', hint: '어떤 기록으로 이어 할지 골라 주세요' },
};

/** sync:status 값 → 작은 표시용 { icon, label, hint } */
export const syncStatusText = (status) => SYNC[status] ?? SYNC.off;

/** { gold, dolls, streak } → 요약 줄 목록 */
export function summaryLines({ gold = 0, dolls = 0, streak = 0 } = {}) {
  return [`🪙 ${formatGold(gold)} 골드`, `🧸 인형 ${dolls}종`, `📅 연속 출석 ${streak}일`];
}

/** 마지막 저장 시각(ms) → '2026. 12. 18. 오후 3:20' 형태. 없으면 null */
export function savedAtText(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

/** 처음 로그인해 이 기기 기록을 계정으로 옮겼을 때 안내 */
export function guestMovedText({ gold = 0, dolls = 0 } = {}) {
  return `☁️ 이 기기의 기록을 계정으로 옮겼어요 (🪙 ${formatGold(gold)} · 인형 ${dolls}종)`;
}

/** 로그아웃 결과 안내 */
export function signOutText({ unsynced = false } = {}) {
  return unsynced
    ? { text: '아직 못 올린 기록은 이 기기에 보관했어요. 같은 계정으로 다시 로그인하면 올라가요', type: 'warn', duration: 4200 }
    : { text: '로그아웃했어요. 다시 로그인하면 기록을 이어 할 수 있어요', type: 'info', duration: 2400 };
}

/** 로그인 직후 첫 기록 받기가 끝났다고 볼 상태 (오프라인·실패여도 이 기기 기록으로 일단 플레이) */
export const isSettledStatus = (status) => status === 'saved' || status === 'offline' || status === 'error';

/**
 * 로그인 화면(#37 로그인 필수)에 무엇을 보일지.
 *   'hidden'   게임 화면 (로그인 기능이 꺼져 있으면 항상: 게스트로 플레이)
 *   'checking' 이 브라우저에 남은 로그인 확인 중
 *   'login'    로그인 버튼
 *   'loading'  로그인했고 계정 기록 받는 중
 *   'merge'    이 기기·계정 기록이 둘 다 있어 고르기
 */
export function gateView({ enabled, authReady, user, status, settled }) {
  if (!enabled) return 'hidden';
  if (!authReady) return 'checking';
  if (!user) return 'login';
  if (status === 'needs-merge') return 'merge';
  if (!settled) return 'loading';
  return 'hidden';
}
