import { eventBus } from '../core/EventBus.js';
import { load, save, onExternalChange } from './storage.js';

/**
 * 사용자 설정. (#95)
 *
 * - 바꾸면 바로 저장하고 'settings:changed' { settings }를 보낸다. 모션·카메라 창·시점 쪽이 구독해 바로 반영한다.
 * - 값이 깨졌거나 범위를 벗어나면 항목별로 기본값을 쓴다 (다른 항목은 살린다).
 * - 매 프레임 읽어도 되도록 메모리에 들고 있고, 다른 탭에서 바꾸면 다시 읽는다.
 *
 *   controlHand     두 손이 다 보일 때 먼저 조작 손으로 삼을 손 ('right' | 'left')
 *   joystickAngle   조이스틱을 끝까지(±1) 기울이는 손 각도 (도). 작을수록 민감
 *   deadzone        가운데에서 움직이지 않는 범위 (%)
 *   headTurn        고개를 돌려 시점 넘기기
 *   cameraVisible   게임 중 "내 모습" 카메라 창·모션 게이지 보이기 (V 키와 같다)
 *   cameraPosition  카메라 창 위치 ('left' | 'right', 아래쪽)
 *   soundMuted      모든 소리 끄기 (#83, 상단 바 🔊 버튼과 같다)
 *   bgmVolume       배경음 음량 (%)
 *   sfxVolume       효과음 음량 (%)
 */
export const SETTINGS_DEFAULTS = Object.freeze({
  controlHand: 'right',
  joystickAngle: 26,
  deadzone: 20,
  headTurn: true,
  cameraVisible: true,
  cameraPosition: 'left',
  soundMuted: false,
  bgmVolume: 40,
  sfxVolume: 70,
});

export const SETTINGS_LIMITS = Object.freeze({
  joystickAngle: Object.freeze({ min: 15, max: 40, step: 1 }),
  deadzone: Object.freeze({ min: 0, max: 40, step: 5 }),
  bgmVolume: Object.freeze({ min: 0, max: 100, step: 10 }),
  sfxVolume: Object.freeze({ min: 0, max: 100, step: 10 }),
});

const KEY = 'settings';
const CHOICES = { controlHand: ['right', 'left'], cameraPosition: ['left', 'right'] };

/** 저장된 값 → 올바른 설정 (항목별로 검사) */
export function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = { ...SETTINGS_DEFAULTS };
  for (const [key, options] of Object.entries(CHOICES)) if (options.includes(src[key])) out[key] = src[key];
  for (const [key, { min, max }] of Object.entries(SETTINGS_LIMITS)) {
    if (Number.isFinite(src[key])) out[key] = Math.min(max, Math.max(min, Math.round(src[key])));
  }
  for (const key of ['headTurn', 'cameraVisible', 'soundMuted']) if (typeof src[key] === 'boolean') out[key] = src[key];
  return Object.freeze(out);
}

let state = normalizeSettings(load(KEY, {}));

function emit() {
  eventBus.emit('settings:changed', { settings: state });
}

onExternalChange(KEY, () => {
  state = normalizeSettings(load(KEY, {}));
  emit();
});

export const settings = {
  /** @returns 지금 설정 (읽기 전용) */
  get() {
    return state;
  },

  /**
   * 일부만 바꾼다. 범위를 벗어난 값은 잘라서 저장한다.
   * @returns {{ ok: true, settings } | { ok: false, reason: 'save-failed', settings }}
   */
  update(partial) {
    const next = normalizeSettings({ ...state, ...partial });
    if (!save(KEY, next)) return { ok: false, reason: 'save-failed', settings: state };
    state = next;
    emit();
    return { ok: true, settings: state };
  },

  /** 기본값으로 되돌리기 */
  reset() {
    return this.update(SETTINGS_DEFAULTS);
  },

  /** 테스트용: 저장소에서 다시 읽기 */
  reload() {
    state = normalizeSettings(load(KEY, {}));
  },
};
