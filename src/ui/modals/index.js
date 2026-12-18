import { eventBus } from '../../core/EventBus.js';
import { gameApi } from '../../integration/gameApi.js';
import { openAttendanceModal } from './AttendanceModal.js';
import { openChargeModal } from './ChargeModal.js';
import { openNightShiftModal } from './NightShiftModal.js';
import { openSettingsModal } from './SettingsModal.js';
import { openHowToModal } from './HowToModal.js';

const MODALS = {
  attendance: openAttendanceModal,
  charge: openChargeModal,
  nightShift: openNightShiftModal,
  settings: openSettingsModal,
  howTo: openHowToModal,
};

/**
 * HUD에 모달 버튼을 추가하고 'ui:open-modal' { name } 이벤트로도 열 수 있게 한다.
 * 오늘 출석하지 않았다면 시작 시 출석체크 팝업을 띄운다.
 */
export function setupModals(hud, { loginRequired = false } = {}) {
  hud.addAction('📅', openAttendanceModal, '출석체크');
  hud.addAction('⚙️', openSettingsModal, '설정');
  // 골드를 버는 곳은 골드 옆에 (#37 디자인 정리)
  hud.addGoldAction('🌙', openNightShiftModal, '야간 근무');
  hud.addGoldAction('＋', openChargeModal, '골드 충전', { inPill: true });

  eventBus.on('ui:open-modal', ({ name }) => MODALS[name]?.());

  // 오늘 출석 전이면 출석체크 창을 띄운다 (첫 로딩·입장 연출이 끝난 뒤에)
  // 로그인이 필요하면 로그인하고 계정 기록을 받은 뒤에 (게스트 기록에 출석하지 않도록, #37)
  let appReady = false;
  let playReady = !loginRequired;
  const checkAttendance = () => {
    if (appReady && playReady && !gameApi.getAttendance().claimedToday) openAttendanceModal();
  };
  eventBus.once('app:ready', () => {
    appReady = true;
    checkAttendance();
  });
  eventBus.on('auth:play-ready', () => {
    playReady = true;
    checkAttendance();
  });
}
