/**
 * 손을 아래로 빠르게 내리는 동작 판정. (#34, #47 손바닥 누르기에 사용, #136 인식률 개선)
 *
 * 최근 windowMs 안에서 손이 minDrop 이상, minSpeed 이상의 빠르기로 내려갔으면 한 번 인식한다.
 * 인식 뒤 pulseMs 동안 true를 유지해 다음 단계가 눌림 순간을 놓치지 않게 하고,
 * cooldownMs 동안은 다시 인식하지 않는다 (한 번 내려칠 때 여러 번 인식되지 않도록).
 *
 * - 거리·빠르기 기준은 화면 높이 비율(minDrop, minSpeed)과 손 크기 비율(minDropHands, minSpeedHands) 중
 *   쉬운 쪽을 쓴다. 카메라에서 멀어 손이 작게 보여도 같은 동작이면 인식된다.
 * - 빠르게 움직이면 인식이 흔들리므로, maxGapMs 이하로 잠깐 손을 놓치거나 자세가 어긋난 프레임은
 *   건너뛰고 기록을 이어 간다. 그보다 길면 기록을 비운다.
 * - 한 프레임에 maxJumpSpeed보다 빠르게 튀면(손을 놓쳤다가 다른 곳에서 잡힘) 이어서 계산하지 않는다.
 * - 손을 천천히 내리는 건(조준 중 손 위치 조정) 빠르기 기준에 걸려 인식하지 않는다.
 *
 * 인식하지 못한 시도는 이유를 missMs 동안 알려 준다 (lastMiss, #136 게이지 표시):
 *   'not-flat' 자세가 어긋남 / 'lost' 손을 놓침 / 'too-slow' 너무 느림 / 'too-short' 덜 내려감
 */
export const SLAM_DEFAULTS = Object.freeze({
  windowMs: 300,
  minDrop: 0.12, // 화면 높이 비율
  minSpeed: 0.9, // 화면 높이 / 초
  minDropHands: 0.8, // 손 크기 비율 (손이 작게 보일 때)
  minSpeedHands: 6, // 손 크기 / 초
  handsFloor: 0.5, // 손 크기 기준으로 낮춰도 화면 기준의 이 비율 밑으로는 내리지 않는다 (작은 떨림 오인식 방지)
  pulseMs: 150,
  cooldownMs: 700,
  maxGapMs: 100,
  maxJumpSpeed: 8, // 화면 높이 / 초 (한 프레임 사이)
  // 기준 거리의 attemptRatio 이상을 기준 빠르기의 attemptSpeedRatio 이상으로 내리면 누르려는 시도로 본다
  // (조준하며 천천히 내리는 건 시도가 아님)
  attemptRatio: 0.4,
  attemptSpeedRatio: 0.5,
  missMs: 1500,
});

export const SLAM_MISS = Object.freeze(['not-flat', 'lost', 'too-slow', 'too-short']);

/**
 * @typedef {{ y: number, scale?: number, ok?: boolean }} SlamSample
 *   y: 손 위치 (0 = 화면 위, 1 = 아래), scale: 화면에 보이는 손 크기 (화면 높이 비율),
 *   ok: 누르는 자세인지 (false면 자세가 어긋난 프레임으로 건너뜀)
 */

export class SlamDetector {
  #samples = []; // { y, t, scale }
  #firedAt = -Infinity;
  #badSince = null; // 손을 놓쳤거나 자세가 어긋나기 시작한 시각
  #badReason = null;
  #attempt = null; // 진행 중인 시도 { dropRatio } (가장 많이 내려간 비율)
  #miss = null; // 마지막으로 인식하지 못한 시도 { reason, t }

  constructor(options = {}) {
    this.options = { ...SLAM_DEFAULTS, ...options };
  }

  reset() {
    this.#samples = [];
    this.#firedAt = -Infinity;
    this.#badSince = null;
    this.#badReason = null;
    this.#attempt = null;
    this.#miss = null;
  }

  /**
   * @param {SlamSample | number | null} sample 손 위치. 숫자만 주면 { y, ok: true }. 손이 없으면 null
   * @param {number} t 시각(초)
   * @returns {boolean} 내려치기 직후 pulseMs 동안 true
   */
  update(sample, t) {
    const s = typeof sample === 'number' ? { y: sample } : sample;
    const good = s != null && Number.isFinite(s.y) && s.ok !== false;
    if (good) this.#addSample(s, t);
    else this.#skip(s == null ? 'lost' : 'not-flat', t);
    return (t - this.#firedAt) * 1000 < this.options.pulseMs;
  }

  /**
   * 다시 인식할 수 있을 때까지 남은 비율 1 ~ 0 (#84 게이지). 방금 인식했으면 1, 쿨다운이 끝났으면 0.
   * @param t 시각(초)
   */
  cooldown(t) {
    const since = (t - this.#firedAt) * 1000;
    return since >= this.options.cooldownMs ? 0 : Math.min(1, 1 - since / this.options.cooldownMs);
  }

  /**
   * 최근 missMs 안에 인식하지 못한 시도의 이유 (없으면 null)
   * @param t 시각(초)
   * @returns {'not-flat' | 'lost' | 'too-slow' | 'too-short' | null}
   */
  lastMiss(t) {
    return this.#miss && (t - this.#miss.t) * 1000 < this.options.missMs ? this.#miss.reason : null;
  }

  #addSample({ y, scale }, t) {
    const { windowMs, maxJumpSpeed, cooldownMs, attemptRatio } = this.options;
    this.#badSince = null;
    this.#badReason = null;
    const prev = this.#samples.at(-1);
    // 손을 놓쳤다가 다른 곳에서 잡힌 것처럼 튀면 이어서 계산하지 않는다
    if (prev && t > prev.t && Math.abs(y - prev.y) / (t - prev.t) > maxJumpSpeed) this.#samples = [];
    this.#samples.push({ y, t, scale: Number.isFinite(scale) && scale > 0 ? scale : null });
    while (this.#samples.length && (t - this.#samples[0].t) * 1000 > windowMs) this.#samples.shift();

    if ((t - this.#firedAt) * 1000 < cooldownMs) return;
    const { fired, dropRatio } = this.#detect(y, t);
    if (fired) {
      this.#firedAt = t;
      this.#samples = []; // 같은 움직임으로 다시 인식하지 않도록
      this.#attempt = null;
      this.#miss = null;
      return;
    }
    if (dropRatio >= attemptRatio) {
      this.#attempt = { dropRatio: Math.max(dropRatio, this.#attempt?.dropRatio ?? 0) };
    } else if (this.#attempt) {
      this.#endAttempt(null, t); // 내려가던 움직임이 끝남
    }
  }

  #skip(reason, t) {
    this.#badSince ??= t;
    this.#badReason ??= reason;
    if (!this.#samples.length || (t - this.#badSince) * 1000 <= this.options.maxGapMs) return;
    this.#samples = [];
    if (this.#attempt) this.#endAttempt(this.#badReason, t);
    this.#badReason = null;
  }

  #endAttempt(reason, t) {
    // 충분히 내려갔는데 인식되지 않았다면 빠르기가 모자랐던 것
    this.#miss = { reason: reason ?? (this.#attempt.dropRatio >= 1 ? 'too-slow' : 'too-short'), t };
    this.#attempt = null;
  }

  /**
   * @returns {{ fired: boolean, dropRatio: number }}
   *   dropRatio = 시도로 볼 만큼 빠르게 내려간 구간 중 기준 거리 대비 가장 많이 내려간 비율
   */
  #detect(y, t) {
    const { minDrop, minSpeed, minDropHands, minSpeedHands, handsFloor, attemptSpeedRatio } = this.options;
    const scale = this.#samples.at(-1).scale;
    const need = (screen, hands) => (scale ? Math.max(screen * handsFloor, Math.min(screen, hands * scale)) : screen);
    const needDrop = need(minDrop, minDropHands);
    const needSpeed = need(minSpeed, minSpeedHands);
    let dropRatio = 0;
    for (const s of this.#samples) {
      const drop = y - s.y;
      const dt = t - s.t;
      if (dt <= 0 || drop <= 0) continue;
      const speed = drop / dt;
      if (drop >= needDrop && speed >= needSpeed) return { fired: true, dropRatio: drop / needDrop };
      if (speed >= needSpeed * attemptSpeedRatio) dropRatio = Math.max(dropRatio, drop / needDrop);
    }
    return { fired: false, dropRatio };
  }
}
