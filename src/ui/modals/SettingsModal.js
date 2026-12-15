import { gameApi } from '../../integration/gameApi.js';
import { eventBus } from '../../core/EventBus.js';
import { h } from '../dom.js';
import { openModal } from '../modal.js';
import { toast } from '../toast.js';
import { failText } from '../failText.js';

/**
 * 설정 (#95): 조작 손·조이스틱 감도·데드존, 고개로 시점 넘기기, 카메라 창 보이기·위치, 소리(#83).
 * 바꾸는 즉시 저장·반영한다 (확인 버튼 없음).
 * 그래픽 품질(#103 성능 모드)은 해당 기능이 생기면 여기에 붙인다.
 */
export function openSettingsModal() {
  const { defaults, limits } = gameApi.getSettingsSchema();
  const modal = openModal({ title: '⚙️ 설정', className: 'modal-settings', onClose: () => off() });

  const update = (partial) => {
    const result = gameApi.updateSettings(partial);
    if (!result.ok) toast(failText(result.reason), { type: 'warn' });
  };

  /** 두세 개 중 하나 고르기 */
  const choice = (key, options) => {
    const buttons = options.map(([value, label]) =>
      h('button', { class: 'seg-btn', type: 'button', 'data-value': value, onClick: () => update({ [key]: value }) }, label),
    );
    const render = (s) =>
      buttons.forEach((b) => {
        const on = b.dataset.value === s[key];
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
    return { el: h('div', { class: 'seg', role: 'group' }, buttons), render };
  };

  /** 켜기/끄기 */
  const toggle = (key, label) => {
    const input = h('input', { type: 'checkbox', onChange: () => update({ [key]: input.checked }) });
    return { el: h('label', { class: 'setting-toggle' }, input, h('span', {}, label)), render: (s) => (input.checked = s[key]) };
  };

  /** 슬라이더 (format: 값 → 표시 문구) */
  const slider = (key, label, format) => {
    const { min, max, step } = limits[key];
    const value = h('span', { class: 'setting-value' });
    const input = h('input', {
      type: 'range', min, max, step, 'aria-label': label,
      onInput: () => update({ [key]: Number(input.value) }),
    });
    return {
      el: h('div', { class: 'setting-slider' }, input, value),
      render: (s) => {
        // 드래그하는 동안 값이 튀지 않도록 다를 때만 넣는다
        if (Number(input.value) !== s[key]) input.value = s[key];
        value.textContent = format(s[key]);
      },
    };
  };

  const row = (title, control, hint) =>
    h('div', { class: 'setting-row' }, h('div', { class: 'setting-title' }, title), control.el, hint && h('p', { class: 'hint' }, hint));

  const controls = {
    hand: choice('controlHand', [['right', '✋ 오른손'], ['left', '🤚 왼손']]),
    angle: slider('joystickAngle', '조이스틱 감도', (v) => `${v}°${v === defaults.joystickAngle ? ' (기본)' : ''}`),
    deadzone: slider('deadzone', '데드존', (v) => `${v}%${v === defaults.deadzone ? ' (기본)' : ''}`),
    headTurn: toggle('headTurn', '고개를 돌려 시점 넘기기'),
    camera: toggle('cameraVisible', '"내 모습" 카메라 창·모션 게이지 보이기 (V 키)'),
    position: choice('cameraPosition', [['left', '↙ 왼쪽 아래'], ['right', '↘ 오른쪽 아래']]),
    muted: toggle('soundMuted', '모든 소리 끄기 (상단 🔊 버튼과 같아요)'),
    bgm: slider('bgmVolume', '배경음 음량', (v) => `${v}%${v === defaults.bgmVolume ? ' (기본)' : ''}`),
    sfx: slider('sfxVolume', '효과음 음량', (v) => `${v}%${v === defaults.sfxVolume ? ' (기본)' : ''}`),
  };

  const render = (s = gameApi.getSettings()) => Object.values(controls).forEach((c) => c.render(s));
  const off = eventBus.on('settings:changed', ({ settings }) => render(settings));

  modal.body.replaceChildren(
    h('h3', { class: 'setting-section' }, '🕹 모션 조작'),
    row('기본 조작 손', controls.hand, '두 손이 다 보일 때 먼저 조작할 손이에요. 한 손만 보이면 그 손으로 조작해요.'),
    row('조이스틱 감도', controls.angle, '끝까지 움직이는 데 필요한 손 기울기예요. 작을수록 조금만 기울여도 빨리 움직여요.'),
    row('데드존', controls.deadzone, '가운데에서 이만큼은 기울여도 움직이지 않아요. 손이 떨려 집게가 흘러가면 늘려 보세요.'),
    row('시점', controls.headTurn),
    h('h3', { class: 'setting-section' }, '📷 카메라 창'),
    row('보이기', controls.camera),
    row('위치', controls.position),
    h('h3', { class: 'setting-section' }, '🔊 소리'),
    row('음소거', controls.muted),
    row('배경음', controls.bgm),
    row('효과음', controls.sfx),
    // modal-action을 붙이지 않는다: 열 때 이 버튼에 포커스가 가면 Enter 한 번에 설정이 초기화된다
    h('button', { class: 'btn btn-ghost setting-reset', type: 'button', onClick: () => gameApi.resetSettings() }, '기본값으로 되돌리기'),
    h('p', { class: 'hint' }, '바꾸면 바로 적용되고 저장돼요. 그래픽 품질은 성능 모드가 추가되면 생겨요.'),
  );
  render();
  return modal;
}
