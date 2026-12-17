import { eventBus } from '../../core/EventBus.js';
import { gameApi } from '../../integration/gameApi.js';
import { openAttendanceModal } from './AttendanceModal.js';
import { openChargeModal } from './ChargeModal.js';
import { openNightShiftModal } from './NightShiftModal.js';
import { openSettingsModal } from './SettingsModal.js';

const MODALS = {
  attendance: openAttendanceModal,
  charge: openChargeModal,
  nightShift: openNightShiftModal,
  settings: openSettingsModal,
};

/**
 * HUD에 모달 버튼을 추가하고 'ui:open-modal' { name } 이벤트로도 열 수 있게 한다.
 * 오늘 출석하지 않았다면 시작 시 출석체크 팝업을 띄운다.
 */
export function setupModals(hud) {
  hud.addAction('📅', openAttendanceModal, '출석체크');
  hud.addAction('🌙', openNightShiftModal, '야간 근무');
  hud.addAction('💰 충전', openChargeModal, '골드 충전');
  hud.addAction('⚙️', openSettingsModal, '설정');

  eventBus.on('ui:open-modal', ({ name }) => MODALS[name]?.());

  // 오늘 출석 전이면 출석체크 창을 띄운다 (첫 로딩·입장 연출이 끝난 뒤에)
  eventBus.once('app:ready', () => {
    if (!gameApi.getAttendance().claimedToday) openAttendanceModal();
  });
}
