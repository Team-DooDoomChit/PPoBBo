/**
 * 모션 연습 모드 단계 판정. (#85)
 *
 * 브라우저에 의존하지 않는 순수 모듈이라 Node 테스트가 가능하다.
 * 매 프레임 update(signals, dt)를 부르면, 지금 단계의 동작이 인식된 프레임에 그 단계 id를 돌려준다.
 *
 * signals (setupMotion().getMeter()와 inputState.headYaw에서 만든다)
 *   detected  조작 손이 보이는지
 *   grip      조이스틱을 쥐고 있는지 (주먹)
 *   stick     { x, y } 조이스틱 값 (-1 ~ 1, y > 0 = 안쪽 = 앞으로 숙이기)
 *   ok        OK 사인 진행도 (0 ~ 1, 1 = 코인)
 *   push      손바닥 누르기 상태 ('fired' = 인식된 순간)
 *   headYaw   고개 좌우 각도 (라디안)
 *
 * 눌림·쥠 같은 순간은 단계와 상관없이 매 프레임 이전 값과 비교한다.
 * 그래서 앞 단계에서 하던 동작(예: 주먹을 쥔 채로)이 다음 단계를 저절로 통과시키지 않는다.
 */
export const PRACTICE_STEPS = Object.freeze([
  Object.freeze({ id: 'grip', icon: '✊', title: '주먹 쥐기', hint: '카메라에 손을 보이고 주먹을 꽉 쥐어 보세요. 조이스틱을 잡은 거예요' }),
  Object.freeze({ id: 'tilt', icon: '🕹️', title: '쥔 채로 기울이기', hint: '주먹을 쥔 채로 손을 앞·뒤·왼쪽·오른쪽으로 기울여 집게를 움직여 보세요' }),
  Object.freeze({ id: 'release', icon: '🖐', title: '펴서 멈추기', hint: '쥐고 있던 손을 쫙 펴면 집게가 바로 멈춰요' }),
  Object.freeze({ id: 'push', icon: '⬇️', title: '손바닥 누르기', hint: '손바닥을 아래로 향해 수평으로 펴고, 아래로 꾹 눌러 집게를 내려 보세요' }),
  Object.freeze({ id: 'ok', icon: '👌', title: 'OK 사인', hint: 'OK 사인을 잠깐 유지하면 코인이 들어가요 (연습에서는 골드를 쓰지 않아요)' }),
  Object.freeze({ id: 'head', icon: '🙂', title: '고개 돌리기', hint: '고개를 왼쪽이나 오른쪽으로 확실히 돌리면 시점이 넘어가요' }),
]);

/** 기울이기 단계에서 채워야 하는 방향. front = 앞으로 숙이기(안쪽), back = 뒤로 젖히기(내 쪽) */
export const TILT_DIRECTIONS = Object.freeze(['front', 'back', 'left', 'right']);

export const PRACTICE_DEFAULTS = Object.freeze({
  gripHold: 0.3, // 이만큼(초) 쥐고 있어야 주먹 쥐기 통과 (스치듯 쥔 것 무시)
  tilt: 0.5, // 조이스틱을 이만큼 기울이면 그 방향 통과
  headTrigger: 0.25, // 고개 각도(라디안). MotionBinding HEAD_STEP.trigger와 같게 둔다 (시점이 넘어가는 각도)
});

/** 조이스틱 값 → 기울인 방향 (없으면 null) */
export function tiltDirection({ x = 0, y = 0 } = {}, threshold = PRACTICE_DEFAULTS.tilt) {
  if (Math.max(Math.abs(x), Math.abs(y)) < threshold) return null;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y > 0 ? 'front' : 'back';
}

/**
 * @returns {{
 *   update(signals: object, dt: number): string | null,
 *   skip(): string | null,
 *   restart(): void,
 *   readonly index: number,
 *   readonly current: typeof PRACTICE_STEPS[number] | null,
 *   readonly finished: boolean,
 *   readonly results: ('pending' | 'done' | 'skipped')[],
 *   readonly tilted: string[],
 * }}
 */
export function createPracticeTracker(options = {}) {
  const opt = { ...PRACTICE_DEFAULTS, ...options };
  let index = 0;
  let results = PRACTICE_STEPS.map(() => 'pending');
  let tilted = new Set();
  let gripTime = 0;
  let prev = { detected: false, grip: false, push: false, ok: false, turned: false };

  function finish(status) {
    const id = PRACTICE_STEPS[index].id;
    results[index] = status;
    index += 1;
    gripTime = 0;
    tilted = new Set();
    return id;
  }

  /** 지금 단계의 동작이 이번 프레임에 끝났는지 */
  function check(stepId, now, dt) {
    switch (stepId) {
      case 'grip':
        gripTime = now.grip ? gripTime + dt : 0;
        return gripTime >= opt.gripHold;
      case 'tilt': {
        const dir = now.grip ? tiltDirection(now.stick, opt.tilt) : null;
        if (dir) tilted.add(dir);
        return TILT_DIRECTIONS.every((d) => tilted.has(d));
      }
      case 'release':
        // 손이 보이는 채로 쥔 손을 폈을 때만 (손이 화면 밖으로 나가서 놓친 것은 아님)
        return prev.grip && !now.grip && now.detected;
      case 'push':
        return now.push && !prev.push;
      case 'ok':
        return now.ok && !prev.ok;
      case 'head':
        return now.turned && !prev.turned;
      default:
        return false;
    }
  }

  return {
    update(signals = {}, dt = 0) {
      const now = {
        detected: Boolean(signals.detected),
        grip: Boolean(signals.detected && signals.grip),
        stick: signals.stick ?? { x: 0, y: 0 },
        push: signals.push === 'fired',
        ok: (signals.ok ?? 0) >= 1,
        turned: Math.abs(signals.headYaw ?? 0) >= opt.headTrigger,
      };
      const step = PRACTICE_STEPS[index];
      const done = step && check(step.id, now, dt) ? finish('done') : null;
      prev = now;
      return done;
    },

    /** 지금 단계 건너뛰기. 건너뛴 단계 id (다 끝났으면 null) */
    skip() {
      return index < PRACTICE_STEPS.length ? finish('skipped') : null;
    },

    restart() {
      index = 0;
      results = PRACTICE_STEPS.map(() => 'pending');
      tilted = new Set();
      gripTime = 0;
    },

    get index() {
      return index;
    },
    get current() {
      return PRACTICE_STEPS[index] ?? null;
    },
    get finished() {
      return index >= PRACTICE_STEPS.length;
    },
    get results() {
      return [...results];
    },
    get tilted() {
      return TILT_DIRECTIONS.filter((d) => tilted.has(d));
    },
  };
}
