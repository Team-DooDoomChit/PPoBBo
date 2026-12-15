/**
 * 모션 인식 상태 게이지에 보여 줄 값. (#84)
 *
 * 브라우저에 의존하지 않는 순수 함수라 Node 테스트가 가능하다.
 * 그리기는 MotionGauge가 한다. 연습 모드(#85) 등에서도 같은 값을 쓸 수 있다 (setupMotion().getMeter()).
 *
 * @param {object} input
 * @param {object | null} input.hand 조작 손의 HandTracker 상태 (없으면 null)
 * @param {'left' | 'right' | null} input.role 조작 손
 * @param {boolean} input.gripping 조이스틱을 쥐고 있는지 (MotionBridge.gripping)
 * @param {{ x: number, y: number }} input.stick 조이스틱 값 (MotionBridge.stick)
 * @param {{ okProgress: number, pushCooldown: number }} [input.meter] HandTracker.meter(t)
 * @returns {{
 *   detected: boolean,
 *   role: 'left' | 'right' | null,
 *   grip: boolean,
 *   stick: { x: number, y: number },
 *   ok: number,
 *   push: 'fired' | 'cooldown' | 'ready',
 *   pushCooldown: number,
 * }}
 *   ok: OK 사인 진행도 0 ~ 1 (1 = 코인), push: 누르기 인식 순간(fired) / 다시 인식 안 되는 동안(cooldown) / 준비(ready)
 */
export function motionMeter({ hand, role, gripping, stick, meter = { okProgress: 0, pushCooldown: 0 } }) {
  const detected = Boolean(hand?.detected);
  const pushCooldown = clamp01(meter.pushCooldown);
  let push = 'ready';
  if (hand?.isPush) push = 'fired';
  else if (pushCooldown > 0) push = 'cooldown';
  return {
    detected,
    role: detected ? role : null,
    grip: detected && Boolean(gripping),
    stick: detected && gripping ? { x: clampStick(stick?.x), y: clampStick(stick?.y) } : { x: 0, y: 0 },
    ok: detected ? (hand.isOk ? 1 : clamp01(meter.okProgress)) : 0,
    push,
    pushCooldown,
  };
}

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const clampStick = (v) => Math.min(1, Math.max(-1, Number(v) || 0));

/** 아무것도 인식되지 않은 상태 (카메라가 켜지기 전) */
export const EMPTY_METER = Object.freeze(motionMeter({ hand: null, role: null, gripping: false, stick: { x: 0, y: 0 } }));
