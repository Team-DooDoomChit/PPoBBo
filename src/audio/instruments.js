/**
 * 악기 소리를 미리 계산해 두는 모듈 (#83). 오실레이터 삐- 소리 대신 진짜 악기처럼 들리게 한다.
 *
 * - 줄 뜯기(우쿨렐레·베이스): Karplus-Strong. 잡음 한 줌을 짧은 줄(지연선)에 넣고 돌리며 부드럽게 깎는다.
 * - 마림바·글로켄슈필·토이피아노: 실제 악기의 배음 비율(모드)을 각각 다른 빠르기로 사라지게 더한다.
 * - 드럼(킥·클랩·하이햇·셰이커)·잔향(리버브) 응답.
 *
 * 모두 Float32Array를 돌려주는 순수 함수라 브라우저 없이 테스트할 수 있다.
 * 결과: { data, rate } — rate는 원하는 음높이로 맞추는 재생 속도 (줄 뜯기만 1이 아니다).
 */

/** 끝을 짧게 줄이고, 가장 큰 값이 peak가 되게 맞춘다 */
function finish(data, sr, peak = 0.9) {
  const fade = Math.min(data.length, Math.floor(sr * 0.02));
  for (let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade;
  let max = 0;
  for (const v of data) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < data.length; i++) data[i] *= peak / max;
  return data;
}

/** Karplus-Strong 줄 뜯기. damping: 클수록 오래 울림, bright: 0~1 (클수록 찰랑) */
export function renderPluck(freq, sr, { dur = 1.2, damping = 0.996, bright = 0.6, random = Math.random } = {}) {
  const n = Math.max(2, Math.round(sr / freq - 0.5));
  const actual = sr / (n + 0.5); // 평균 필터가 반 칸 늦추므로 실제 음높이
  const line = new Float32Array(n);
  let prev = 0;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    prev += bright * (random() * 2 - 1 - prev);
    line[i] = prev;
    mean += prev / n;
  }
  for (let i = 0; i < n; i++) line[i] -= mean; // 직류 성분 빼기 (퍽 소리 방지)

  const out = new Float32Array(Math.floor(dur * sr));
  let idx = 0;
  for (let i = 0; i < out.length; i++) {
    const cur = line[idx];
    const next = line[idx + 1 === n ? 0 : idx + 1];
    line[idx] = damping * 0.5 * (cur + next);
    out[i] = cur;
    idx = idx + 1 === n ? 0 : idx + 1;
  }
  return { data: finish(out, sr), rate: freq / actual };
}

/** 배음 모드 합성: modes = [[주파수 비율, 크기, 사라지는 시간(초)], ...], click = 채로 치는 '톡' 잡음 크기 */
export function renderModal(freq, sr, modes, { dur = 1.2, click = 0, random = Math.random } = {}) {
  const out = new Float32Array(Math.floor(dur * sr));
  const attack = Math.floor(sr * 0.0015);
  for (const [ratio, amp, decay] of modes) {
    const f = freq * ratio;
    if (f > sr * 0.45) continue; // 너무 높은 배음은 빼기 (찌그러짐 방지)
    // sin을 매번 부르지 않고 회전으로 이어 간다 (훨씬 빠르다)
    const w = (2 * Math.PI * f) / sr;
    const cos = Math.cos(w);
    const sin = Math.sin(w);
    const k = Math.exp(-1 / (decay * sr));
    let x = 1;
    let y = 0;
    let env = amp;
    for (let i = 0; i < out.length; i++) {
      out[i] += env * y * (i < attack ? i / attack : 1);
      const nx = x * cos - y * sin;
      y = x * sin + y * cos;
      x = nx;
      env *= k;
      if (env < 1e-5) break;
    }
  }
  if (click) {
    const k = Math.exp(-1 / (0.0025 * sr));
    let env = click;
    let lp = 0;
    for (let i = 0; i < out.length && env > 1e-4; i++) {
      lp += 0.35 * (random() * 2 - 1 - lp);
      out[i] += env * lp;
      env *= k;
    }
  }
  return { data: finish(out, sr), rate: 1 };
}

// 실제 악기의 배음 비율 (대략)
export const MARIMBA = [[1, 1, 0.42], [3.93, 0.32, 0.09], [9.2, 0.1, 0.03]];
export const GLOCK = [[1, 1, 1.3], [2.76, 0.42, 0.45], [5.4, 0.22, 0.2], [8.93, 0.1, 0.09]];
export const TOY_PIANO = [[1, 1, 0.75], [2.01, 0.5, 0.35], [3.02, 0.22, 0.16], [5.1, 0.12, 0.06]];

/** 한 극 저역/고역 필터 (드럼 잡음 다듬기) */
function onePole(data, sr, cutoff, high) {
  const a = Math.exp((-2 * Math.PI * cutoff) / sr);
  let lp = 0;
  for (let i = 0; i < data.length; i++) {
    lp = (1 - a) * data[i] + a * lp;
    data[i] = high ? data[i] - lp : lp;
  }
  return data;
}

const noise = (len, random) => Float32Array.from({ length: len }, () => random() * 2 - 1);

/** 쿵: 음높이가 빠르게 떨어지는 사인 + 톡 */
export function renderKick(sr, { random = Math.random } = {}) {
  const out = new Float32Array(Math.floor(0.42 * sr));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (48 + 130 * Math.exp(-t / 0.035))) / sr;
    out[i] = Math.sin(phase) * Math.exp(-t / 0.16) + (t < 0.004 ? (random() * 2 - 1) * 0.3 * (1 - t / 0.004) : 0);
  }
  return { data: finish(out, sr), rate: 1 };
}

/** 짝: 손뼉 여러 번이 겹친 잡음 + 짧은 꼬리 */
export function renderClap(sr, { random = Math.random } = {}) {
  const out = onePole(onePole(noise(Math.floor(0.3 * sr), random), sr, 900, true), sr, 5000, false);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const bursts = [0, 0.011, 0.022].reduce((s, b) => s + (t >= b ? Math.exp(-(t - b) / 0.006) : 0), 0);
    out[i] *= Math.min(1, bursts) * 0.8 + (t >= 0.022 ? Math.exp(-(t - 0.022) / 0.07) * 0.6 : 0);
  }
  return { data: finish(out, sr, 0.8), rate: 1 };
}

/** 츠: 하이햇 (open이면 길게) */
export function renderHat(sr, { open = false, random = Math.random } = {}) {
  const out = onePole(noise(Math.floor((open ? 0.3 : 0.08) * sr), random), sr, 7000, true);
  const decay = open ? 0.09 : 0.022;
  for (let i = 0; i < out.length; i++) out[i] *= Math.exp(-i / sr / decay);
  return { data: finish(out, sr, 0.7), rate: 1 };
}

/** 착: 셰이커 (살짝 부풀었다 사라짐) */
export function renderShaker(sr, { random = Math.random } = {}) {
  const out = onePole(noise(Math.floor(0.12 * sr), random), sr, 4500, true);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] *= Math.min(1, t / 0.012) * Math.exp(-t / 0.035);
  }
  return { data: finish(out, sr, 0.6), rate: 1 };
}

/** 잔향 응답 (좌우 따로): 점점 어두워지며 사라지는 잡음 */
export function renderImpulse(sr, { seconds = 1.8, decay = 0.45, random = Math.random } = {}) {
  return [0, 1].map(() => {
    const out = noise(Math.floor(seconds * sr), random);
    let lp = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      const a = Math.min(0.97, 0.2 + t * 0.6); // 뒤로 갈수록 고음이 먼저 사라진다
      lp = (1 - a) * out[i] + a * lp;
      out[i] = lp * Math.exp(-t / decay) * (t < 0.008 ? t / 0.008 : 1);
    }
    return finish(out, sr, 0.5);
  });
}
