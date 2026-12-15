import { EMPTY_METER } from './motionMeter.js';

const ROLE_TEXT = { left: '✋ 왼손 조작', right: '✋ 오른손 조작' };
const PUSH_TEXT = '누르기 → 내리기';
/** 손바닥 누르기가 인식되지 않은 이유별 안내 (#136, SlamDetector.lastMiss) */
export const PUSH_MISS_TEXT = Object.freeze({
  'not-flat': '손을 눕혀요',
  lost: '손을 놓쳤어요',
  'too-slow': '더 빠르게',
  'too-short': '더 길게',
});

/**
 * 모션 인식 상태 게이지. (#84)
 * "내 모습" 카메라 창 옆에 붙어, 지금 손이 어떻게 인식되고 있는지 보여 준다.
 *   - 조작 손 (왼손/오른손), 손이 안 보이면 "손이 안 보여요"
 *   - 조이스틱: 쥐고 있으면 원이 밝아지고, 기울기를 원 안의 점으로
 *   - OK 사인: 유지하는 동안 차오르는 링 (다 차면 코인)
 *   - 손바닥 누르기: 인식 순간 반짝, 다시 인식 안 되는 동안 흐리게 + 남은 시간 막대,
 *     방금 시도가 인식되지 않았으면 이름 자리에 이유 ("더 빠르게" 등, #136)
 * 값은 motionMeter()로 만든다. 위치·크기는 styles/motion.css (.motion-gauge)
 */
export class MotionGauge {
  #last = null;

  constructor() {
    const div = (className, ...children) => {
      const el = document.createElement('div');
      el.className = className;
      el.append(...children);
      return el;
    };
    const label = (text) => div('motion-gauge-label', text);

    this.roleEl = div('motion-gauge-role');
    this.dot = div('motion-gauge-dot');
    this.stickEl = div('motion-gauge-stick', this.dot);
    // 링은 가운데를 마스크로 비우므로 아이콘은 링 밖에 겹쳐 둔다
    this.okEl = div('motion-gauge-ok', div('motion-gauge-ring'), div('motion-gauge-icon', '👌'));
    this.pushBar = div('motion-gauge-bar-fill');
    this.pushEl = div('motion-gauge-push', div('motion-gauge-icon', '🖐'), div('motion-gauge-bar', this.pushBar));
    this.pushLabel = label(PUSH_TEXT);

    this.el = div(
      'motion-gauge',
      this.roleEl,
      div('motion-gauge-item', this.stickEl, label('✊ 쥐고 기울이기')),
      div('motion-gauge-item', this.okEl, label('OK 유지 → 코인')),
      div('motion-gauge-item', this.pushEl, this.pushLabel),
    );
    this.el.setAttribute('aria-hidden', 'true'); // 시각 보조 표시 (같은 정보가 카메라 창 안내 문구에도 있다)
    this.update(EMPTY_METER);
  }

  /** @param {ReturnType<import('./motionMeter.js').motionMeter>} m */
  update(m) {
    const last = this.#last;
    if (!last || last.detected !== m.detected || last.role !== m.role) {
      this.roleEl.textContent = m.detected ? ROLE_TEXT[m.role] ?? '✋ 손 인식 중' : '🙈 손이 안 보여요';
      this.el.classList.toggle('no-hand', !m.detected);
    }
    if (!last || last.grip !== m.grip) this.stickEl.classList.toggle('active', m.grip);
    if (!last || last.stick.x !== m.stick.x || last.stick.y !== m.stick.y) {
      // 앞으로 숙이면(+y) 원 위쪽으로 (위치 계산은 CSS .motion-gauge-dot)
      this.stickEl.style.setProperty('--x', String(m.stick.x));
      this.stickEl.style.setProperty('--y', String(m.stick.y));
    }
    if (!last || last.ok !== m.ok) {
      this.okEl.style.setProperty('--p', String(m.ok));
      this.okEl.classList.toggle('done', m.ok >= 1);
    }
    if (!last || last.push !== m.push || last.pushCooldown !== m.pushCooldown) {
      this.pushEl.classList.toggle('fired', m.push === 'fired');
      this.pushEl.classList.toggle('cooldown', m.push === 'cooldown');
      this.pushBar.style.transform = `scaleX(${1 - m.pushCooldown})`;
    }
    if (!last || last.pushMiss !== m.pushMiss) {
      const hint = PUSH_MISS_TEXT[m.pushMiss];
      this.pushLabel.textContent = hint ? `⚠️ ${hint}` : PUSH_TEXT;
      this.pushLabel.classList.toggle('warn', Boolean(hint));
    }
    this.#last = m;
  }

  /** 카메라가 꺼져 있거나 오류일 때는 숨긴다 */
  setActive(active) {
    this.el.hidden = !active;
    if (!active) this.update(EMPTY_METER);
  }
}
