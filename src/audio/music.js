/**
 * 배경음 악보 (#83). 음원 파일 없이 직접 만든 곡을 instruments.js의 악기로 연주한다 (라이선스 걱정 없음).
 *
 * 악보 문자열: 칸(step)마다 토큰 하나, 공백으로 구분. 마디 구분용 '|'는 무시한다.
 *   C5, F#4, Bb3    새 음 (여러 음은 '+'로 묶기: C4+E4+G4)
 *   -               앞 음을 한 칸 더 끈다
 *   .               쉼
 *   x               타악기 한 번 (hat·block 같은 음 없는 악기)
 */

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'A4' → 440, 'C#5' → 554.37 … (A4 = 440Hz 기준 평균율) */
export function noteToFreq(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`알 수 없는 음: ${name}`);
  const [, letter, accidental, octave] = m;
  const semitone = NOTE_INDEX[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * 악보 문자열 → { steps, events: [{ step, freqs, len }] }
 * len은 '-'로 이어 끈 칸 수까지 센 길이 (칸 단위).
 */
export function parsePattern(text) {
  const tokens = text.split(/\s+/).filter((t) => t && t !== '|');
  const events = [];
  let last = null;
  tokens.forEach((token, step) => {
    if (token === '-') {
      if (last) last.len += 1;
      return;
    }
    last = null;
    if (token === '.') return;
    const freqs = token === 'x' ? [] : token.split('+').map(noteToFreq);
    last = { step, freqs, len: 1 };
    events.push(last);
  });
  return { steps: tokens.length, events };
}

const bars = (text, times = 8) => `${text} | `.repeat(times);
const chords = (pattern, list) => list.map((c) => pattern.replaceAll('C', c)).join(' | ');

const D = 'D4+F#4+A4+D5';
const A = 'E4+A4+C#5+E5';
const Bm = 'D4+F#4+B4+D5';
const G = 'D4+G4+B4+D5';

/**
 * 곡 목록. stepsPerBeat = 한 박을 몇 칸(tick)으로 나눌지 (4 = 16분음표).
 * 성부마다 div = 한 박에 토큰 몇 개 (2 = 8분음표, 1 = 4분음표). 토큰 하나 = stepsPerBeat / div 칸.
 * instrument는 SoundEngine의 악기 이름, gain은 곡 안에서의 상대 음량, pan은 좌우(-1~1), reverb는 잔향 양.
 */
export const TRACKS = {
  // 🍭 뽀짝 마을: 메인·기계 고르기·도감. 마림바·우쿨렐레·글로켄 + 통통 드럼, D장조 I–V–vi–IV
  lobby: {
    bpm: 120,
    stepsPerBeat: 4,
    voices: [
      {
        instrument: 'marimba', div: 2, gain: 0.55, pan: 0.1, reverb: 0.25,
        pattern: `
          F#5 A5 D6 A5 B5 A5 F#5 -  | E5 - A5 C#6 E6 - C#6 A5    | D6 C#6 B5 - F#5 B5 D6 -  | B5 A5 G5 A5 B5 - D6 .
          F#5 A5 D6 E6 F#6 - E6 D6  | C#6 - E6 - A5 C#6 E6 -     | D6 B5 G5 B5 D6 E6 D6 B5  | A5 - C#6 - E6 - A5 .`,
      },
      {
        instrument: 'glock', div: 2, gain: 0.12, pan: -0.35, reverb: 0.35,
        pattern: `
          . . . . D7 . A6 .  | . . . . C#7 . E7 .  | . . . . B6 . F#6 .  | . . . . G6 . B6 .
          . . . . D7 . A6 .  | . . . . E7 . C#7 .  | . . . . B6 . D7 .   | . . E7 . C#7 . A6 .`,
      },
      { instrument: 'uke', div: 2, gain: 0.2, pan: -0.2, reverb: 0.15, pattern: chords('. C . . . C . .', [D, A, Bm, G, D, A, G, A]) },
      {
        instrument: 'bass', div: 2, gain: 0.6, pan: 0, reverb: 0,
        pattern: `
          D3 . . D3 . . A2 .  | A2 . . A2 . . E2 .  | B2 . . B2 . . F#2 .  | G2 . . G2 . . D3 .
          D3 . . D3 . . A2 .  | A2 . . A2 . . E2 .  | G2 . . G2 . . D3 .   | A2 . . A2 . . C#3 .`,
      },
      { instrument: 'kick', div: 4, gain: 0.3, pattern: bars('x . . . . . . . x . . . . . . .') },
      { instrument: 'shaker', div: 4, gain: 0.1, pan: 0.3, pattern: bars('. . . . x . . . . . . . x . . .') },
    ],
  },

  // 🎈 도파민 크레인: 게임 화면. 토이피아노 리드 + 부드러운 신스 화음 + 가벼운 킥, G장조 128bpm
  game: {
    bpm: 128,
    stepsPerBeat: 4,
    voices: [
      {
        instrument: 'toypiano', div: 2, gain: 0.5, pan: 0.1, reverb: 0.25,
        pattern: `
          G5 B5 D6 G6 F#6 D6 B5 D6  | A5 - F#5 A5 D6 - A5 F#5   | G5 B5 E6 - D6 B5 G5 B5   | E6 D6 C6 B5 C6 - E6 .
          D6 G6 F#6 G6 B6 - A6 G6   | F#6 - D6 - A5 D6 F#6 -    | E6 G6 E6 C6 D6 C6 B5 A5  | A5 B5 C6 D6 E6 F#6 G6 .`,
      },
      {
        instrument: 'glock', div: 2, gain: 0.1, pan: -0.4, reverb: 0.35,
        pattern: `${bars('. . . . . . . .', 4)}
          . B6 . D7 . G7 . D7  | . A6 . D7 . F#7 . D7  | . G6 . C7 . E7 . C7  | . A6 . C7 . D7 . F#7`,
      },
      {
        instrument: 'saw', div: 1, gain: 0.07, pan: 0, reverb: 0.2,
        pattern: chords('C - C -', ['G4+B4+D5', 'F#4+A4+D5', 'G4+B4+E5', 'G4+C5+E5', 'G4+B4+D5', 'F#4+A4+D5', 'G4+C5+E5', 'F#4+A4+D5']),
      },
      {
        instrument: 'bass', div: 2, gain: 0.45, pan: 0, reverb: 0,
        pattern: ['G2 G3', 'D2 D3', 'E2 E3', 'C2 C3', 'G2 G3', 'D2 D3', 'C2 C3', 'D2 D3'].map((o) => `${o} ${o} ${o} ${o}`).join(' | '),
      },
      { instrument: 'kick', div: 4, gain: 0.3, pattern: bars('x . . . . . . . x . . . . . . .') },
      { instrument: 'clap', div: 4, gain: 0.14, pan: 0.05, reverb: 0.25, pattern: bars('. . . . x . . . . . . . x . . .') },
      { instrument: 'hat', div: 4, gain: 0.08, pan: 0.3, pattern: bars('. . x . . . x . . . x . . . x .') },
    ],
  },
};

/**
 * 곡의 모든 성부를 미리 풀어 둔다: [{ instrument, gain, pan, reverb, every, ticks, byTick: Map<tick, event> }]
 * every = 토큰 하나가 차지하는 칸 수, ticks = 성부 전체 칸 수, event.len은 칸 단위로 바꿔 둔다.
 */
export function compileTrack(track) {
  return track.voices.map(({ instrument, gain, pan = 0, reverb = 0, div = track.stepsPerBeat, pattern }) => {
    const every = track.stepsPerBeat / div;
    const { steps, events } = parsePattern(pattern);
    const byTick = new Map(events.map((e) => [e.step * every, { ...e, len: e.len * every }]));
    return { instrument, gain, pan, reverb, every, ticks: steps * every, byTick };
  });
}
