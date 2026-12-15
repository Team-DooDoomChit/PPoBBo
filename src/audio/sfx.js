/**
 * 효과음 모음 (#83). SoundEngine의 악기(마림바·글로켄·우쿨렐레·드럼)로 그 자리에서 연주한다.
 * 발랄하되 시끄럽지 않게: 장조 5음계, 짧은 아르페지오, 한 번에 겹치는 소리는 적게.
 */

const PENTA_HIGH = ['C7', 'D7', 'E7', 'G7', 'A7', 'C8'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const spread = () => Math.random() * 1.4 - 0.7; // 좌우 아무 데나

/** 코인 '띠링' 하나 */
function ding(a, at, pan = 0, gain = 0.32) {
  a.inst('glock', 'B6', { at, gain, pan, reverb: 0.3 });
  a.inst('glock', 'E7', { at: at + 0.07, gain, pan, reverb: 0.35 });
  a.noise({ at, dur: 0.06, gain: 0.05, filter: 'highpass', freq: 7000, pan });
}

/** 반짝반짝 색종이: 높은 음을 아무 때·아무 쪽에서 */
function confetti(a, from, count, length) {
  for (let i = 0; i < count; i++) {
    a.inst('glock', pick(PENTA_HIGH), { at: from + Math.random() * length, gain: 0.12 + Math.random() * 0.1, pan: spread(), reverb: 0.5 });
  }
}

export const SFX = {
  /** 버튼: 작은 마림바 '톡' (누를 때마다 음이 조금씩 다르다) */
  button(a) {
    a.inst('marimba', pick(['C6', 'D6', 'E6', 'G6', 'A6']), { gain: 0.25, reverb: 0.1 });
  },

  /** 창 열림: 글로켄 '뽀롱~' */
  modal(a) {
    a.inst('glock', 'E6', { gain: 0.3, pan: -0.2, reverb: 0.4 });
    a.inst('glock', 'B6', { at: 0.07, gain: 0.3, pan: 0.2, reverb: 0.45 });
  },

  /** 코인: '짤랑 띠링~♪' */
  coin(a) {
    a.noise({ dur: 0.07, gain: 0.12, filter: 'bandpass', freq: 6000, q: 3 });
    ding(a, 0.02, 0, 0.38);
    a.inst('marimba', 'E6', { at: 0.02, gain: 0.25 });
  },

  /** 집게 내려가기: 마림바 '또로로롱~' 내려가는 글리산도 */
  drop(a) {
    ['G6', 'E6', 'D6', 'C6', 'A5', 'G5'].forEach((n, i) =>
      a.inst('marimba', n, { at: i * 0.05, gain: 0.24 - i * 0.015, pan: 0.3 - i * 0.1, reverb: 0.15 }),
    );
  },

  /** 집게 오므리기: 나무 '딱!' */
  close(a) {
    a.inst('marimba', 'G4', { gain: 0.35, rate: 1.0 });
    a.inst('marimba', 'D7', { gain: 0.2 });
  },

  /** 집게 올라가기: 우쿨렐레 '도레미~' */
  lift(a) {
    ['C5', 'E5', 'G5'].forEach((n, i) => a.inst('uke', n, { at: i * 0.07, gain: 0.25, reverb: 0.2 }));
  },

  /** 잡았다!: 글로켄 '뾰로롱!' */
  grab(a) {
    ['C6', 'E6', 'G6', 'C7'].forEach((n, i) => a.inst('glock', n, { at: i * 0.05, gain: 0.24, pan: -0.3 + i * 0.2, reverb: 0.3 }));
  },

  /** 놓쳤다: 마림바 '똑 또르' */
  miss(a) {
    a.inst('marimba', 'E5', { gain: 0.35 });
    a.inst('marimba', 'C5', { at: 0.12, gain: 0.35 });

  },

  /** 떨어졌다: '휘이익~ 쿵' */
  slip(a) {
    a.tone({ freq: 1200, slideTo: 300, dur: 0.42, gain: 0.06, vibrato: [8, 20], reverb: 0.15 });
    a.inst('kick', 0, { at: 0.42, gain: 0.25 });
  },

  /** 집게 벌리기 */
  release(a) {
    a.inst('uke', 'G5', { gain: 0.25, reverb: 0.15 });
  },

  /** 배출구에 '퐁' */
  chute(a) {
    a.inst('kick', 0, { gain: 0.25 });
    a.inst('glock', 'G6', { at: 0.05, gain: 0.25, reverb: 0.3 });
  },

  /** 성공!: 빰 빰 빠~밤! + 작은 반짝이 + 코인 두 개 */
  win(a) {
    // 빰 빰 빠~밤!
    const hits = [
      [0, ['C5', 'E5', 'G5'], 0.14],
      [0.18, ['C5', 'E5', 'G5'], 0.14],
      [0.36, ['E5', 'G5', 'C6'], 0.7],
    ];
    for (const [at, chord, dur] of hits) {
      a.inst('toypiano', chord.at(-1), { at, gain: 0.3, reverb: 0.25 });
      a.saw(chord, { at, dur, gain: 0.09, reverb: 0.25 });
    }
    a.inst('kick', 0, { at: 0.36, gain: 0.3 });
    // 마지막 화음 위로 글로켄 반짝
    ['C6', 'E6', 'G6', 'C7', 'E7'].forEach((n, i) =>
      a.inst('glock', n, { at: 0.36 + i * 0.06, gain: 0.18, pan: -0.4 + i * 0.2, reverb: 0.35 }),
    );
    confetti(a, 0.5, 5, 0.8);
    for (let i = 0; i < 2; i++) ding(a, 0.7 + i * 0.16, spread(), 0.12);
  },

  /** 더블 보너스: 레벨업 계단 + 코인 세 개 */
  bonus(a) {
    ['G5', 'C6', 'E6', 'G6', 'C7'].forEach((n, i) => a.inst('toypiano', n, { at: 0.1 + i * 0.07, gain: 0.22, reverb: 0.25 }));
    for (let i = 0; i < 3; i++) ding(a, 0.3 + i * 0.12, spread(), 0.12);
  },

  /** 실패: 마림바 '또… 로… 로… 롱' (풀 죽지만 귀엽게) */
  fail(a) {
    ['G5', 'F#5', 'F5', 'E5'].forEach((n, i) => a.inst('marimba', n, { at: i * 0.2, gain: 0.28 - i * 0.03, pan: 0.3 - i * 0.2, reverb: 0.2 }));
  },

  /** 남은 시간 3·2·1초: 나무 '똑' */
  tick(a) {
    a.inst('marimba', 'C7', { gain: 0.22 });
  },

  /** 마지막 1초: 글로켄 '띵' */
  tickLast(a) {
    a.inst('glock', 'G6', { gain: 0.22, reverb: 0.25 });
  },
};
