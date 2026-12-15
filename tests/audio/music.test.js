import { test } from 'node:test';
import assert from 'node:assert/strict';

import { noteToFreq, parsePattern, compileTrack, TRACKS } from '../../src/audio/music.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≈ ${b}`);

test('음 이름 → 주파수 (A4 = 440Hz 평균율)', () => {
  close(noteToFreq('A4'), 440);
  close(noteToFreq('A5'), 880);
  close(noteToFreq('C4'), 261.63);
  close(noteToFreq('F#4'), noteToFreq('Gb4'));
  close(noteToFreq('Bb3'), 233.08);
  assert.throws(() => noteToFreq('H4'));
  assert.throws(() => noteToFreq('C'));
});

test('악보: 음·이어 끌기(-)·쉼(.)·타악기(x)·화음(+), 마디 구분(|)은 무시', () => {
  const { steps, events } = parsePattern('C5 - - . | E4+G4 x . -');
  assert.equal(steps, 8);
  assert.deepEqual(
    events.map(({ step, len, freqs }) => [step, len, freqs.length]),
    [[0, 3, 1], [4, 1, 2], [5, 1, 0]],
  );
});

test('곡마다 모든 성부의 길이(칸)가 같고, 한 마디 단위로 끝난다', () => {
  for (const [name, track] of Object.entries(TRACKS)) {
    const voices = compileTrack(track);
    const lengths = new Set(voices.map((v) => v.ticks));
    assert.equal(lengths.size, 1, `${name}: 성부 길이가 다름 ${voices.map((v) => `${v.instrument}=${v.ticks}`)}`);
    assert.equal([...lengths][0] % (track.stepsPerBeat * 4), 0, `${name}: 마디가 덜 끝남`);
    assert.ok(voices.every((v) => v.byTick.size > 0), `${name}: 빈 성부`);
    assert.ok(voices.every((v) => Number.isInteger(v.every)), `${name}: div가 stepsPerBeat를 나누지 못함`);
  }
});

test('8분음표 성부(div 2)는 두 칸마다, 이어 끈 길이도 칸으로 바뀐다', () => {
  const [voice] = compileTrack({ stepsPerBeat: 4, voices: [{ instrument: 'marimba', div: 2, gain: 1, pattern: 'C5 - E5 .' }] });
  assert.equal(voice.ticks, 8);
  assert.deepEqual([...voice.byTick.entries()].map(([tick, e]) => [tick, e.len]), [[0, 4], [4, 2]]);
});

test('배경음 음이 들리는 범위 (너무 낮거나 높지 않게)', () => {
  for (const track of Object.values(TRACKS)) {
    for (const voice of compileTrack(track)) {
      for (const event of voice.byTick.values()) for (const f of event.freqs) assert.ok(f > 40 && f < 5000, `${f}Hz`);
    }
  }
});
