import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  renderPluck, renderModal, renderKick, renderClap, renderHat, renderShaker, renderImpulse, MARIMBA, GLOCK, TOY_PIANO,
} from '../../src/audio/instruments.js';

const SR = 48000;

/** 고정된 난수 (테스트 결과가 매번 같게) */
function seeded(seed = 1) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

const peak = (data, from = 0, to = data.length) => {
  let m = 0;
  for (let i = from; i < to; i++) m = Math.max(m, Math.abs(data[i]));
  return m;
};

/** 자기상관으로 잰 음높이 (배음이 많아도 기본음을 찾는다): 가장 닮은 지연 중 가장 짧은 것 */
function pitch(data, sr, from, to) {
  const corr = (lag) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += data[i] * data[i + lag];
    return sum;
  };
  const lags = [];
  for (let lag = Math.floor(sr / 2000); lag <= Math.ceil(sr / 50); lag++) lags.push([lag, corr(lag)]);
  const best = Math.max(...lags.map(([, c]) => c));
  // 처음으로 최대의 90%를 넘는 봉우리
  let i = lags.findIndex(([, c]) => c >= best * 0.9);
  while (i + 1 < lags.length && lags[i + 1][1] > lags[i][1]) i++;
  // 봉우리 양옆으로 포물선 보간
  const [lag, c0] = lags[i];
  const [cm, cp] = [lags[i - 1]?.[1] ?? c0, lags[i + 1]?.[1] ?? c0];
  const shift = (cm - cp) / (2 * (cm - 2 * c0 + cp) || 1);
  return sr / (lag + shift);
}

test('모든 악기: 값이 숫자이고, 찢어지지 않으며(≤1), 끝은 조용하다', () => {
  const random = seeded();
  const sounds = {
    uke: renderPluck(440, SR, { random }),
    bass: renderPluck(98, SR, { damping: 0.994, bright: 0.32, random }),
    marimba: renderModal(523.25, SR, MARIMBA, { click: 0.25, random }),
    glock: renderModal(1568, SR, GLOCK, { dur: 1.8, random }),
    toypiano: renderModal(784, SR, TOY_PIANO, { random }),
    kick: renderKick(SR, { random }),
    clap: renderClap(SR, { random }),
    hat: renderHat(SR, { random }),
    shaker: renderShaker(SR, { random }),
  };
  for (const [name, { data, rate }] of Object.entries(sounds)) {
    assert.ok(data.every(Number.isFinite), `${name}: NaN`);
    assert.ok(peak(data) <= 1 && peak(data) > 0.3, `${name}: 크기 ${peak(data)}`);
    assert.ok(Math.abs(data.at(-1)) < 1e-3, `${name}: 끝이 뚝 끊김`);
    assert.ok(rate > 0.9 && rate < 1.1, `${name}: 재생 속도 ${rate}`);
  }
});

test('줄 뜯기: 재생 속도(rate)를 곱하면 원하는 음높이가 된다', () => {
  for (const freq of [110, 440, 987.77]) {
    const { data, rate } = renderPluck(freq, SR, { random: seeded(3), bright: 0.2 });
    const measured = pitch(data, SR, 2400, 7200) * rate;
    assert.ok(Math.abs(measured / freq - 1) < 0.03, `${freq}Hz → ${measured.toFixed(1)}Hz`);
  }
});

test('마림바: 음높이가 맞고, 처음보다 0.5초 뒤가 훨씬 작다 (톡 치고 사라짐)', () => {
  const { data } = renderModal(440, SR, MARIMBA, { random: seeded() });
  const measured = pitch(data, SR, 2400, 7200);
  assert.ok(Math.abs(measured / 440 - 1) < 0.03, `${measured}`);
  assert.ok(peak(data, 24000, 26400) < peak(data, 0, 2400) * 0.4);
});

test('잔향: 좌우 두 채널, 뒤로 갈수록 작아진다', () => {
  const [l, r] = renderImpulse(SR, { random: seeded(5) });
  assert.equal(l.length, r.length);
  assert.notDeepEqual(l.slice(0, 100), r.slice(0, 100));
  assert.ok(peak(l, l.length - 4800) < peak(l, 0, 9600) * 0.1);
});
